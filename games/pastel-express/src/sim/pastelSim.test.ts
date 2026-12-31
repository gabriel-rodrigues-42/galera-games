import { describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '@galera/save';
import {
  GOLDEN_MIN,
  MAX_HEARTS,
  PastelSim,
  SAVE_STORAGE_KEY,
  createPastelSaveStore,
  mergePastelSaveData,
  type EnumerableStorageLike,
  type LockManagerLike,
} from './pastelSim';
import { computeShiftGrade, getWaveSpec } from './recipes';

function createEnumerableMemoryStorage(initial: Record<string, string> = {}): EnumerableStorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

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
    sim.dispose();
  });

  it('defers writes on transient read failure (never clobbering a newer UTC daily record) and retries cleanly', () => {
    vi.useFakeTimers();
    try {
      const backing = createEnumerableMemoryStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          _v: 1,
          data: {
            bestScore: 803,
            dailyDate: '2026-12-31',
            dailyBest: 803,
            dailyBests: { '2026-12-31': 803 },
          },
        }),
      });

      let failReads = true;
      let writesWhileFailing = 0;
      const flaky: EnumerableStorageLike = {
        get length() {
          return backing.length;
        },
        key: (i) => backing.key!(i),
        getItem(k) {
          if (failReads) throw new Error('transient read error');
          return backing.getItem(k);
        },
        setItem(k, v) {
          if (failReads) writesWhileFailing++;
          backing.setItem(k, v);
        },
        removeItem: (k) => backing.removeItem(k),
      };

      // Older UTC session scores ~218 while reads transiently throw
      const olderSim = new PastelSim({
        storage: flaky,
        locks: null,
        writerId: 'older-tab',
        now: () => new Date('2026-12-30T23:00:00.000Z'),
        seed: 7,
      });
      olderSim.start('daily');
      olderSim.smartExpressAction();

      // Zero writes occurred while read failed; newer 803 record on disk is 100% intact
      expect(writesWhileFailing).toBe(0);
      expect(olderSim.hasPendingPersist()).toBe(true);
      const rawWhileFailing = createPastelSaveStore(backing).load();
      expect(rawWhileFailing.bestScore).toBe(803);
      expect(rawWhileFailing.dailyDate).toBe('2026-12-31');
      expect(rawWhileFailing.dailyBest).toBe(803);

      // Transient error clears -> bounded automatic retry merges without overwriting 803 / 2026-12-31
      failReads = false;
      vi.advanceTimersByTime(200);

      expect(olderSim.hasPendingPersist()).toBe(false);
      const afterRetry = createPastelSaveStore(backing).load();
      expect(afterRetry.bestScore).toBe(803);
      expect(afterRetry.dailyDate).toBe('2026-12-31');
      expect(afterRetry.dailyBest).toBe(803);
      expect(afterRetry.dailyBests['2026-12-30']).toBe(olderSim.state.score);
      olderSim.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves higher concurrent score under interleaved read-merge-write without Web Locks', () => {
    const backing = createEnumerableMemoryStorage();

    const simB = new PastelSim({
      storage: backing,
      locks: null,
      writerId: 'tab-b',
      seed: 202,
    });
    simB.start('normal');

    let injectedInterleave = false;
    const interleavedStorageForA: EnumerableStorageLike = {
      get length() {
        return backing.length;
      },
      key: (i) => backing.key!(i),
      getItem: (k) => backing.getItem(k),
      removeItem: (k) => backing.removeItem(k),
      setItem(k, v) {
        // Inject Tab B completing a 1,186 write RIGHT BEFORE Tab A writes canonical (803)
        if (!injectedInterleave && k === SAVE_STORAGE_KEY) {
          injectedInterleave = true;
          const highRecord = {
            bestScore: 1186,
            bestCombo: 5,
            bestServed: 6,
            bestGolden: 4,
            bestGradeRank: 3,
            dailyDate: '2026-12-31',
            dailyBest: 1186,
            dailyBests: { '2026-12-31': 1186 },
          };
          const storeB = createPastelSaveStore(backing);
          storeB.writeSlot('tab-b', highRecord);
          storeB.writeCanonical(highRecord);
        }
        backing.setItem(k, v);
      },
    };

    const simA = new PastelSim({
      storage: interleavedStorageForA,
      locks: null,
      writerId: 'tab-a',
      seed: 101,
    });
    simA.start('normal');
    simA.smartExpressAction(); // triggers persistProgress on Tab A with ~218 (< 1186)

    expect(injectedInterleave).toBe(true);
    // Post-write reconciliation MUST restore canonical AND joined view to 1186!
    const canonicalOnly = JSON.parse(backing.getItem(SAVE_STORAGE_KEY)!).data;
    expect(canonicalOnly.bestScore).toBe(1186);
    expect(createPastelSaveStore(backing).load().bestScore).toBe(1186);
    expect(simA.state.bestScore).toBe(1186);

    simA.dispose();
    simB.dispose();
  });

  it('serializes concurrent cross-tab writes cleanly when Web Locks is available', async () => {
    const backing = createEnumerableMemoryStorage();
    let chain = Promise.resolve();
    const lockQueue: LockManagerLike = {
      request<T>(_name: string, cb: () => Promise<T> | T): Promise<T> {
        const next = chain.then(() => cb());
        chain = next.then(
          () => undefined,
          () => undefined,
        );
        return next;
      },
    };

    const simA = new PastelSim({ storage: backing, locks: lockQueue, writerId: 'lock-a', seed: 11 });
    const simB = new PastelSim({ storage: backing, locks: lockQueue, writerId: 'lock-b', seed: 22 });

    simA.start('normal');
    simB.start('normal');
    simA.smartExpressAction();
    // Advance simB to score higher than simA
    simB.smartExpressAction();
    for (let i = 0; i < 160; i++) {
      simB.step(0.05);
      if (i % 6 === 0) simB.smartExpressAction();
    }
    const peakScore = Math.max(simA.state.score, simB.state.score);
    expect(peakScore).toBeGreaterThan(simA.state.score);

    await Promise.all([simA.whenPersistSettled(), simB.whenPersistSettled()]);
    const persisted = createPastelSaveStore(backing).load();
    expect(persisted.bestScore).toBe(peakScore);

    simA.dispose();
    simB.dispose();
  });

  it('assigns independently unique writer IDs even when sessionStorage is cloned across tabs', () => {
    const backing = createEnumerableMemoryStorage();
    const clonedSession = createMemoryStorage({ 'galera.pastel-express.writerId': 'cloned-tab-id' });
    const prevSession = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: clonedSession,
      configurable: true,
    });
    try {
      const simA = new PastelSim({ storage: backing, locks: null, seed: 76 });
      const simB = new PastelSim({ storage: backing, locks: null, seed: 51 });
      simA.start('daily');
      simB.start('daily');
      simA.smartExpressAction();
      simB.smartExpressAction();

      // Must have 2 distinct :tab: keys (never colliding on cloned sessionStorage ID)
      const tabKeys: string[] = [];
      for (let i = 0; i < (backing.length ?? 0); i++) {
        const k = backing.key!(i);
        if (k && k.startsWith(`${SAVE_STORAGE_KEY}:tab:`)) tabKeys.push(k);
      }
      expect(tabKeys.length).toBe(2);
      expect(tabKeys).not.toContain(`${SAVE_STORAGE_KEY}:tab:cloned-tab-id`);
      simA.dispose();
      simB.dispose();
    } finally {
      if (prevSession) {
        Object.defineProperty(globalThis, 'sessionStorage', prevSession);
      } else {
        delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
      }
    }
  });

  it('handles near-quota slot-write failures without clobbering higher canonical state and retries when quota frees', () => {
    vi.useFakeTimers();
    try {
      const backing = createEnumerableMemoryStorage({
        [SAVE_STORAGE_KEY]: JSON.stringify({
          _v: 1,
          data: {
            bestScore: 1186,
            dailyDate: '2026-12-31',
            dailyBest: 1186,
            dailyBests: { '2026-12-31': 1186 },
          },
        }),
      });

      let blockSlotWrites = true;
      const nearQuotaStorage: EnumerableStorageLike = {
        get length() {
          return backing.length;
        },
        key: (i) => backing.key!(i),
        getItem: (k) => backing.getItem(k),
        removeItem: (k) => backing.removeItem(k),
        setItem(k, v) {
          if (blockSlotWrites && k.startsWith(`${SAVE_STORAGE_KEY}:tab:`)) {
            throw new Error('QuotaExceededError');
          }
          backing.setItem(k, v);
        },
      };

      // Lower-scoring tab tries to persist while slot writes fail near quota
      const simA = new PastelSim({
        storage: nearQuotaStorage,
        locks: null,
        writerId: 'quota-tab-a',
        now: () => new Date('2026-12-30T23:00:00.000Z'),
        seed: 101,
      });
      simA.start('daily');
      simA.smartExpressAction();

      // Must retain pendingPersist=true and MUST NOT regress canonical 1186 -> lower score
      expect(simA.hasPendingPersist()).toBe(true);
      const canonicalDuringQuota = JSON.parse(backing.getItem(SAVE_STORAGE_KEY)!).data;
      expect(canonicalDuringQuota.bestScore).toBe(1186);
      expect(canonicalDuringQuota.dailyDate).toBe('2026-12-31');

      // Once quota frees up, automatic retry commits both slot and merged canonical cleanly
      blockSlotWrites = false;
      vi.advanceTimersByTime(200);

      expect(simA.hasPendingPersist()).toBe(false);
      const afterQuota = createPastelSaveStore(backing).load();
      expect(afterQuota.bestScore).toBe(1186);
      expect(afterQuota.dailyDate).toBe('2026-12-31');
      expect(afterQuota.dailyBests['2026-12-30']).toBe(simA.state.score);
      simA.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('never deletes another tab slot under Web Locks quota pressure even when popup updates synchronously and closes', async () => {
    const backing = createEnumerableMemoryStorage();
    let chain = Promise.resolve();
    const lockQueue: LockManagerLike = {
      request<T>(_name: string, cb: () => Promise<T> | T): Promise<T> {
        const next = chain.then(() => cb());
        chain = next.then(
          () => undefined,
          () => undefined,
        );
        return next;
      },
    };

    const fixedNow = () => new Date('2026-12-31T15:00:00.000Z');
    // 1. Popup tab (seed 51) persists its initial opening score (~218)
    const sim51 = new PastelSim({
      storage: backing,
      locks: lockQueue,
      writerId: 'popup-51',
      now: fixedNow,
      seed: 51,
    });
    sim51.start('daily');
    sim51.smartExpressAction();
    await sim51.whenPersistSettled();
    const first51Score = sim51.state.score;
    expect(first51Score).toBeGreaterThan(150);

    // 2. Storage hits quota for NEW keys (sim76's new slot fails), while updating existing popup-51 slot in-place succeeds
    let removedKeys = 0;
    const quotaStorageFor76: EnumerableStorageLike = {
      get length() {
        return backing.length;
      },
      key: (i) => backing.key!(i),
      getItem: (k) => backing.getItem(k),
      removeItem(k) {
        removedKeys++;
        backing.removeItem(k);
      },
      setItem(k, v) {
        if (k === `${SAVE_STORAGE_KEY}:tab:tab-76`) {
          throw new Error('QuotaExceededError');
        }
        backing.setItem(k, v);
      },
    };

    const sim76 = new PastelSim({
      storage: quotaStorageFor76,
      locks: lockQueue,
      writerId: 'tab-76',
      now: fixedNow,
      seed: 76,
    });
    sim76.start('daily');
    sim76.smartExpressAction(); // enters locked reconcile under quota pressure

    // 3. Concurrently, popup-51 advances to a higher score (e.g. ~480+), synchronously writes its slot, and closes BEFORE its lock settles!
    for (let i = 0; i < 120 && sim51.state.score <= first51Score; i++) {
      sim51.step(0.05);
      if (i % 4 === 0) sim51.smartExpressAction();
    }
    const higher51Score = sim51.state.score;
    expect(higher51Score).toBeGreaterThan(first51Score);
    sim51.dispose(); // popup closes immediately before its queued lock reconcile runs

    await sim76.whenPersistSettled();
    expect(removedKeys).toBe(0);
    expect(sim76.hasPendingPersist()).toBe(true);

    // 4. Reload reads joined storage and preserves popup-51's higher overall AND daily score!
    const reloaded = createPastelSaveStore(backing).load();
    expect(reloaded.bestScore).toBe(higher51Score);
    expect(reloaded.dailyDate).toBe('2026-12-31');
    expect(reloaded.dailyBest).toBe(higher51Score);

    sim76.dispose();
  });
});
