import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '@galera/save';
import { GOLDEN_MIN, MAX_HEARTS, PastelSim, createPastelSaveStore, mergePastelSaveData } from './pastelSim';
import { computeShiftGrade, getWaveSpec } from './recipes';

describe('Pastel Express! headless simulation', () => {
  it('starts with an opening golden pastel & waiting customer so first Express action scores genuinely', () => {
    const storage = createMemoryStorage();
    const sim = new PastelSim({ storage, seed: 4242 });
    expect(sim.state.phase).toBe('title');

    const startEvents = sim.start('normal');
    expect(sim.state.phase).toBe('playing');
    expect(sim.state.customers[0]).not.toBeNull();
    expect(sim.state.fryers[0].state).toBe('golden');
    expect(startEvents.some((e) => e.type === 'shift-start')).toBe(true);

    const serveEvents = sim.smartExpressAction();
    expect(serveEvents.some((e) => e.type === 'order-complete')).toBe(true);
    expect(sim.state.score).toBeGreaterThan(100);
    expect(sim.state.servedCount).toBe(1);
    expect(sim.state.goldenCount).toBe(1);
    expect(sim.state.combo).toBe(1);

    // Repeating Express action with no ready order cannot generate free score
    const scoreAfterFirst = sim.state.score;
    sim.smartExpressAction();
    sim.smartExpressAction();
    expect(sim.state.score).toBe(scoreAfterFirst);
  });

  it('transitions fryer from raw -> golden -> done -> burnt with clamped fixed timesteps', () => {
    const storage = createMemoryStorage();
    const sim = new PastelSim({ storage, seed: 99 });
    sim.start('normal');
    sim.smartExpressAction(); // clear slot 0

    const dropEv = sim.dropFilling('queijo');
    expect(dropEv[0]?.type).toBe('drop-fryer');
    expect(sim.state.fryers[0].state).toBe('frying');

    // Step with oversized dt (should clamp to <= 0.05s per call)
    sim.step(5.0);
    expect(sim.state.elapsedSec).toBeCloseTo(0.05, 4);
    expect(sim.state.fryers[0].progress).toBeLessThan(0.1);

    let sawGolden = false;
    let sawDone = false;
    let sawBurnt = false;
    for (let i = 0; i < 120; i++) {
      sim.step(0.04);
      const st = sim.state.fryers[0].state;
      if (st === 'golden') sawGolden = true;
      if (st === 'done') sawDone = true;
      if (st === 'burnt') {
        sawBurnt = true;
        break;
      }
    }
    expect(sawGolden).toBe(true);
    expect(sawDone).toBe(true);
    expect(sawBurnt).toBe(true);
    expect(sim.state.burntCount).toBe(1);

    // Discarding burnt frees slot and resets combo
    const discEv = sim.discardAnyBurnt();
    expect(discEv.some((e) => e.type === 'discard-burnt')).toBe(true);
    expect(sim.state.fryers[0].state).toBe('empty');
  });

  it('brews Caldo de Cana and completes combo orders with higher payouts & combo escalation', () => {
    const storage = createMemoryStorage();
    const sim = new PastelSim({ storage, seed: 1234 });
    sim.start('normal');
    sim.smartExpressAction(); // serve opening customer

    // Force a combo order on slot 1
    sim.state.customers[1] = {
      id: 999,
      slot: 1,
      customerId: 'tonho',
      filling: 'palmito',
      wantsDrink: true,
      pastelServed: false,
      drinkServed: false,
      pastelGolden: false,
      patience: 20,
      maxPatience: 20,
      arrivalAge: 0,
      mood: 'happy',
    };

    sim.dropFilling('palmito');
    sim.pressDrink();
    expect(sim.state.drinkPress.brewing).toBe(true);

    // Advance until drink ready and pastel hits golden window
    for (let i = 0; i < 70; i++) {
      sim.step(0.04);
      if (sim.state.fryers[0].progress >= GOLDEN_MIN) break;
    }
    expect(sim.state.drinkPress.readyCups).toBe(1);
    expect(sim.state.fryers[0].state).toBe('golden');

    const prevScore = sim.state.score;
    const evs = sim.pullFryer(0);
    const completed = evs.find((e) => e.type === 'order-complete');
    expect(completed).toBeDefined();
    expect(sim.state.score).toBeGreaterThan(prevScore + 200);
    expect(sim.state.drinksServed).toBe(1);
    expect(sim.state.combo).toBe(2);
    expect(sim.state.feverMultiplier).toBeGreaterThan(1);
  });

  it('triggers reputation game over after 3 angry customers and resets cleanly on restart', () => {
    const storage = createMemoryStorage();
    const sim = new PastelSim({ storage, seed: 777 });
    sim.start('normal');
    expect(sim.state.hearts).toBe(MAX_HEARTS);

    for (let step = 0; step < 3000 && sim.state.phase === 'playing'; step++) {
      sim.step(0.05);
    }

    expect(sim.state.phase).toBe('gameover');
    expect(sim.state.endReason).toBe('reputation');
    expect(sim.state.hearts).toBe(0);
    expect(sim.state.lostCustomers).toBe(MAX_HEARTS);

    // Restart cleanly
    sim.start('normal');
    expect(sim.state.phase).toBe('playing');
    expect(sim.state.score).toBe(0);
    expect(sim.state.hearts).toBe(MAX_HEARTS);
    expect(sim.state.combo).toBe(0);
    expect(sim.state.lostCustomers).toBe(0);
  });

  it('produces identical UTC Daily Shift orders for the same date', () => {
    const fixedDate = () => new Date('2026-12-31T15:00:00.000Z');
    const simA = new PastelSim({ storage: createMemoryStorage(), now: fixedDate });
    const simB = new PastelSim({ storage: createMemoryStorage(), now: fixedDate });

    simA.start('daily');
    simB.start('daily');

    expect(simA.state.seed).toBe(simB.state.seed);
    expect(simA.state.dailyCode).toBe(simB.state.dailyCode);
    expect(simA.state.customers[0]?.filling).toBe(simB.state.customers[0]?.filling);
    expect(simA.state.customers[0]?.customerId).toBe(simB.state.customers[0]?.customerId);

    for (let i = 0; i < 120; i++) {
      simA.step(0.05);
      simB.step(0.05);
      if (i % 5 === 0) {
        simA.smartExpressAction();
        simB.smartExpressAction();
      }
    }
    expect(simA.state.score).toBe(simB.state.score);
    expect(simA.state.servedCount).toBe(simB.state.servedCount);
  });

  it('sanitizes invalid calendar dates and never lets an older UTC session overwrite a newer daily record', () => {
    const storage = createMemoryStorage({
      'galera.pastel-express.v1': JSON.stringify({
        _v: 1,
        data: {
          bestScore: 999,
          dailyDate: '2026-02-30', // impossible calendar date!
          dailyBest: 888,
          dailyBests: {
            '2026-02-30': 888,
            '2026-12-31': 1400,
          },
        },
      }),
    });

    const store = createPastelSaveStore(storage);
    const loaded = store.load();
    expect(loaded.dailyBests['2026-02-30']).toBeUndefined();
    expect(loaded.dailyDate).toBe('2026-12-31');
    expect(loaded.dailyBest).toBe(1400);

    // An older session (2026-12-30) saving a daily score must NOT erase 2026-12-31's record
    const olderSim = new PastelSim({
      storage,
      now: () => new Date('2026-12-30T23:00:00.000Z'),
      seed: 101,
    });
    olderSim.start('daily');
    olderSim.smartExpressAction(); // scores and persists for 2026-12-30

    const afterOlderSave = store.load();
    expect(afterOlderSave.dailyDate).toBe('2026-12-31');
    expect(afterOlderSave.dailyBest).toBe(1400);
    expect(afterOlderSave.dailyBests['2026-12-30']).toBeGreaterThan(0);

    // Merge helper is commutative & associative
    const mergedAB = mergePastelSaveData(loaded, afterOlderSave);
    const mergedBA = mergePastelSaveData(afterOlderSave, loaded);
    expect(mergedAB).toEqual(mergedBA);
  });

  it('escalates rush waves and computes shift grades accurately', () => {
    expect(getWaveSpec(5).wave).toBe(1);
    expect(getWaveSpec(30).wave).toBe(2);
    expect(getWaveSpec(60).wave).toBe(3);
    expect(getWaveSpec(85).wave).toBe(4);

    expect(computeShiftGrade(2400, 12, 8, 0)).toBe('S');
    expect(computeShiftGrade(1400, 7, 3, 1)).toBe('A');
    expect(computeShiftGrade(700, 4, 1, 1)).toBe('B');
    expect(computeShiftGrade(200, 1, 0, 3)).toBe('C');
  });

  it('preserves in-memory high scores across transient storage read failures and ignores non-finite dt', () => {
    const backing = createMemoryStorage();
    let failReads = false;
    const flakyStorage = {
      getItem(k: string) {
        if (failReads) throw new Error('transient read error');
        return backing.getItem(k);
      },
      setItem(k: string, v: string) {
        backing.setItem(k, v);
      },
      removeItem(k: string) {
        backing.removeItem(k);
      },
    };

    const sim = new PastelSim({ storage: flakyStorage, seed: 55 });
    sim.start('normal');
    sim.smartExpressAction();
    const firstBest = sim.state.bestScore;
    expect(firstBest).toBeGreaterThan(0);

    // Non-finite dt must be safely ignored
    const prevElapsed = sim.state.elapsedSec;
    sim.step(Number.NaN);
    sim.step(Number.POSITIVE_INFINITY);
    expect(sim.state.elapsedSec).toBe(prevElapsed);

    // Simulate transient read failure on restart: in-memory bestScore must survive!
    failReads = true;
    sim.start('normal');
    expect(sim.state.bestScore).toBe(firstBest);
    failReads = false;

    // Simulate another tab writing a higher bestScore: lower serve must NOT trigger false new-best
    const store = createPastelSaveStore(backing);
    store.save({ ...store.load(), bestScore: 5000 });
    const evs = sim.smartExpressAction();
    expect(evs.some((e) => e.type === 'new-best')).toBe(false);
    expect(sim.state.bestScore).toBe(5000);
  });
});
