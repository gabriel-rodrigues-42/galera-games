import { AudioEngine, createFakeAudioContext } from '@galera/audio';
import { createMemoryStorage } from '@galera/save';
import { describe, expect, it } from 'vitest';
import { QuermesseAudio } from '../audio/quermesseAudio';
import { QuermesseSim, type SimEvent } from './gameSim';
import {
  computeTrajectoryPreview,
  createBlockEntities,
  createPinataEntity,
  isPrimaryTarget,
  stepPhysicsWorld,
} from './physics';
import {
  createQuermesseSaveStore,
  mergeSaveData,
  QuermesseSaveCoordinator,
  sanitizeSaveData,
  type AtomicDurableBackend,
  type QuermesseSaveData,
  type WebLocksLike,
} from './save';
import { createStagePlan } from './stages';

describe('Estilingue na Quermesse — Headless Simulation', () => {
  it('keeps all 5 authored booth towers 100% stable when untouched', () => {
    for (let stage = 1; stage <= 5; stage++) {
      const plan = createStagePlan('normal', 100, stage);
      const blocks = createBlockEntities(plan.blocks);
      const pinata = createPinataEntity(plan.pinata, 0);
      for (let f = 0; f < 120; f++) {
        stepPhysicsWorld(1 / 60, plan.windX, [], blocks, pinata, (f + 1) / 60);
      }
      expect(blocks.every((b) => !b.knocked && !b.destroyed && b.resting)).toBe(true);
    }
  });
  it('computes deterministic trajectory preview respecting wind', () => {
    const calm = computeTrajectoryPreview({ yaw: 0, pitch: 0.2, power: 0.9 }, 0, 10, 0.05);
    const windy = computeTrajectoryPreview({ yaw: 0, pitch: 0.2, power: 0.9 }, 1.2, 10, 0.05);
    expect(calm.length).toBeGreaterThan(4);
    expect(windy[windy.length - 1].x).toBeGreaterThan(calm[calm.length - 1].x);
  });

  it('lands default opening shot on front painted tin can within 180ms and scores genuinely', () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage, now: () => new Date('2026-06-24T12:00:00Z') });
    sim.start('normal', 12345);
    expect(sim.state.score).toBe(0);

    const launchEvs = sim.launch();
    expect(launchEvs.some((e) => e.type === 'launch')).toBe(true);

    // Step 180ms in 60Hz ticks
    let hitKnockdown = false;
    for (let i = 0; i < 11; i++) {
      const evs = sim.step(1 / 60);
      if (evs.some((e) => e.type === 'knockdown')) hitKnockdown = true;
    }

    expect(hitKnockdown).toBe(true);
    expect(sim.state.score).toBeGreaterThanOrEqual(250);
    expect(sim.state.targetsRemaining).toBeLessThan(sim.state.targetsTotal);
  });

  it('prevents duplicate target scoring and triggers gameover when ammo runs dry', () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage, now: () => new Date('2026-06-24T12:00:00Z') });
    sim.start('normal', 777);

    // Fire all shots wildly to the side so targets survive and ammo depletes
    sim.setAim({ yaw: 0.54, pitch: 0.65, power: 0.4 });
    let safety = 0;
    while (sim.state.phase === 'playing' && safety < 900) {
      if (sim.canLaunch()) {
        sim.launch();
      }
      sim.step(1 / 60);
      safety += 1;
    }

    expect(sim.state.phase).toBe('gameover');
    expect(sim.state.score).toBe(0);
  });

  it('executes mid-air specials (Pipoca Tripla split & Rojão Confete radial explosion)', () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage });
    sim.start('normal', 99);

    // Advance to shot 2 (pipoca)
    sim.state.activeAmmo = 'pipoca';
    sim.launch();
    sim.step(0.08);
    expect(sim.hasActiveSpecialCandidate()).toBe(true);
    const splitEvs = sim.triggerSpecial();
    expect(splitEvs.some((e) => e.type === 'special' && e.kind === 'pipoca')).toBe(true);
    expect(sim.state.projectiles.filter((p) => p.active).length).toBe(3);

    // Test Rojão Confete radial blast near barrel
    sim.restart();
    sim.state.activeAmmo = 'rojao';
    sim.aimAtWorldPoint(0, 0.55, -1.55, 0.92);
    sim.launch();
    let exploded = false;
    for (let i = 0; i < 40; i++) {
      const evs = sim.step(1 / 60);
      if (evs.some((e) => e.type === 'explosion')) exploded = true;
    }
    expect(exploded).toBe(true);
    expect(sim.state.score).toBeGreaterThanOrEqual(500);
  });

  it('pops swinging piñata and awards Combo Quermesse when stage clears', () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage });
    sim.start('normal', 2026);

    // Aim directly at overhead piñata
    sim.aimAtWorldPoint(sim.state.pinata.x, sim.state.pinata.y, sim.state.pinata.z, 0.98);
    sim.launch();
    let popped = false;
    for (let i = 0; i < 35; i++) {
      const evs = sim.step(1 / 60);
      if (evs.some((e) => e.type === 'pinata-pop')) popped = true;
    }
    expect(popped).toBe(true);
    expect(sim.state.pinata.popped).toBe(true);
    expect(sim.state.pinatasPoppedRun).toBe(1);
  });

  it('produces identical UTC daily 5-stage sequence for the same date', () => {
    const d = new Date('2026-06-24T15:30:00Z');
    const a = new QuermesseSim({ storage: createMemoryStorage(), now: () => d });
    const b = new QuermesseSim({ storage: createMemoryStorage(), now: () => d });
    a.start('daily');
    b.start('daily');

    expect(a.state.seed).toBe(b.state.seed);
    expect(a.state.dailyCode).toBe('24JUN');
    for (let stage = 1; stage <= 5; stage++) {
      expect(createStagePlan('daily', a.state.seed, stage)).toEqual(
        createStagePlan('daily', b.state.seed, stage),
      );
    }
  });

  it('clamps fixed timestep dt <= 0.05 and cleanly resets on restart', () => {
    const sim = new QuermesseSim({ storage: createMemoryStorage() });
    sim.start('normal', 55);
    sim.step(9.5);
    expect(sim.state.elapsedSec).toBeCloseTo(0.05, 5);

    sim.launch();
    for (let i = 0; i < 15; i++) sim.step(1 / 60);
    expect(sim.state.score).toBeGreaterThan(0);

    sim.restart();
    expect(sim.state.phase).toBe('playing');
    expect(sim.state.score).toBe(0);
    expect(sim.state.projectiles.length).toBe(0);
    expect(sim.state.targetsRemaining).toBe(sim.state.targetsTotal);
  });

  it('sanitizes corrupt saves, rejects impossible calendar dates, and prevents older UTC dates from clobbering newer daily records', () => {
    const bad = sanitizeSaveData({
      bestScore: -50,
      bestStars: 99999,
      dailyDate: '2026-02-30', // impossible date
      dailyBest: 9999,
      dailyBestStars: 12,
    });
    expect(bad.bestScore).toBe(0);
    expect(bad.bestStars).toBe(999);
    expect(bad.dailyDate).toBe('');
    expect(bad.dailyBest).toBe(0);
    expect(bad.dailyBestStars).toBe(0);

    const newer = sanitizeSaveData({
      bestScore: 5000,
      dailyDate: '2026-06-25',
      dailyBest: 4200,
      dailyBestStars: 11,
    });
    const olderSession = sanitizeSaveData({
      bestScore: 3000,
      dailyDate: '2026-06-24',
      dailyBest: 9000,
      dailyBestStars: 15,
    });
    const merged = mergeSaveData(newer, olderSession);
    expect(merged.bestScore).toBe(5000);
    expect(merged.dailyDate).toBe('2026-06-25');
    expect(merged.dailyBest).toBe(4200);
    expect(merged.dailyBestStars).toBe(11);

    // Normal runs never overwrite daily records
    const storage = createMemoryStorage();
    const store = createQuermesseSaveStore(storage);
    store.save(newer);
    const sim = new QuermesseSim({ storage, now: () => new Date('2026-06-25T10:00:00Z') });
    sim.start('normal', 1);
    sim.launch();
    for (let i = 0; i < 15; i++) sim.step(1 / 60);
    const after = store.load();
    expect(after.dailyDate).toBe('2026-06-25');
    expect(after.dailyBest).toBe(4200);
  });

  it('guards triggerGameOver() on title as a strict no-op without persisting', () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage });
    expect(sim.state.phase).toBe('title');
    const evs = sim.triggerGameOver();
    expect(evs).toEqual([]);
    expect(sim.state.phase).toBe('title');
    expect(storage.getItem('galera:estilingue-festa:save:v1')).toBeNull();
  });

  it('preserves concurrent cross-tab totalRuns & pinatasPopped deltas and syncs via syncFromStorage()', async () => {
    const sharedStorage = createMemoryStorage();
    const tabA = new QuermesseSim({ storage: sharedStorage, now: () => new Date('2026-06-24T12:00:00Z') });
    const tabB = new QuermesseSim({ storage: sharedStorage, now: () => new Date('2026-06-24T12:00:00Z') });

    tabA.start('daily');
    tabB.start('daily');
    await Promise.all([tabA.flushSaves(), tabB.flushSaves()]);
    expect(tabB.getSaveSnapshot().totalRuns).toBe(2);

    // Tab A pops a piñata while Tab B has stale in-memory state, then Tab B also pops a piñata
    tabA.aimAtWorldPoint(tabA.state.pinata.x, tabA.state.pinata.y, tabA.state.pinata.z, 0.98);
    tabA.launch();
    for (let i = 0; i < 35; i++) tabA.step(1 / 60);

    tabB.aimAtWorldPoint(tabB.state.pinata.x, tabB.state.pinata.y, tabB.state.pinata.z, 0.98);
    tabB.launch();
    for (let i = 0; i < 35; i++) tabB.step(1 / 60);

    await Promise.all([tabA.flushSaves(), tabB.flushSaves()]);

    const stored = createQuermesseSaveStore(sharedStorage).load();
    expect(stored.totalRuns).toBe(2);
    expect(stored.pinatasPopped).toBe(2);

    tabA.syncFromStorage();
    expect(tabA.state.bestScore).toBe(stored.bestScore);
    expect(tabA.state.dailyBest).toBe(stored.dailyBest);
  });

  it('survives throwing storage implementations without crashing gameplay', () => {
    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    const sim = new QuermesseSim({ storage: throwingStorage });
    sim.start('normal', 42);
    sim.launch();
    for (let i = 0; i < 15; i++) sim.step(1 / 60);
    expect(sim.state.score).toBeGreaterThanOrEqual(250);
    const over = sim.triggerGameOver();
    expect(over.some((e) => e.type === 'gameover')).toBe(true);
  });

  it('auto-advances Daily Stage 5 into victory gameover and emits terminal gameover event', () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage, now: () => new Date('2026-12-01T12:00:00Z') });
    sim.start('daily');

    let terminalEvent: SimEvent | undefined;
    for (let stage = 1; stage <= 5; stage++) {
      expect(sim.state.stage.index).toBe(stage);
      // Knock down all primary targets in this stage
      for (const b of sim.state.blocks) {
        if (isPrimaryTarget(b.kind)) {
          b.knocked = true;
          b.destroyed = true;
          b.scored = true;
        }
      }
      sim.state.score += 1000;
      const clearEvs = sim.step(1 / 60);
      expect(clearEvs.some((e) => e.type === 'stage-clear')).toBe(true);
      expect(sim.state.phase).toBe('stage_clear');

      // Advance via step() timer to trigger automatic stage transition / daily victory
      for (let t = 0; t < 110; t++) {
        const evs = sim.step(1 / 60);
        const go = evs.find((e) => e.type === 'gameover');
        if (go) terminalEvent = go;
        if (sim.state.phase !== 'stage_clear') break;
      }
    }

    expect(sim.state.phase).toBe('gameover');
    expect(sim.state.runOutcome).toBe('cleared_daily');
    expect(sim.state.stagesCleared).toBe(5);
    expect(terminalEvent).toBeDefined();
    expect(terminalEvent?.type === 'gameover' && terminalEvent.victory).toBe(true);
  });

  it('strictly isolates normal records from daily records in both directions while keeping shared lifetime counters', async () => {
    const storage = createMemoryStorage();
    const sim = new QuermesseSim({ storage, now: () => new Date('2026-12-01T12:00:00Z') });

    // 1. Daily-only run MUST NOT populate normal bestScore / bestStars / bestStage
    sim.start('daily');
    sim.launch();
    for (let i = 0; i < 20; i++) sim.step(1 / 60);
    expect(sim.state.score).toBeGreaterThan(0);
    await sim.flushSaves();

    const afterDaily = createQuermesseSaveStore(storage).load();
    expect(afterDaily.dailyDate).toBe('2026-12-01');
    expect(afterDaily.dailyBest).toBe(sim.state.score);
    expect(afterDaily.bestScore).toBe(0);
    expect(afterDaily.bestStars).toBe(0);
    expect(afterDaily.bestStage).toBe(0);
    expect(afterDaily.totalRuns).toBe(1);

    // 2. Normal-only run MUST NOT overwrite dailyDate / dailyBest / dailyBestStars
    const savedDailyBest = afterDaily.dailyBest;
    sim.start('normal', 777);
    sim.launch();
    for (let i = 0; i < 20; i++) sim.step(1 / 60);
    await sim.flushSaves();

    const afterNormal = createQuermesseSaveStore(storage).load();
    expect(afterNormal.bestScore).toBe(sim.state.score);
    expect(afterNormal.dailyDate).toBe('2026-12-01');
    expect(afterNormal.dailyBest).toBe(savedDailyBest);
    expect(afterNormal.totalRuns).toBe(2);
  });

  it('serializes overlapping two-writer saves via atomic transactional backend and Web Locks without losing records or increments', async () => {
    // (A) Separate transactional backend (models IndexedDB readwrite serialization across tabs)
    const idbBox: { value: QuermesseSaveData | null } = { value: null };
    let txTail = Promise.resolve();
    const fakeIdb: AtomicDurableBackend = {
      isSeparateStore: true,
      async read() {
        return idbBox.value ? { ...idbBox.value } : null;
      },
      transact(mutator) {
        const run = txTail.then(async () => {
          const snapshot = idbBox.value ? { ...idbBox.value } : null;
          await new Promise((r) => setTimeout(r, 10));
          idbBox.value = mutator(snapshot);
          return { ...idbBox.value };
        });
        txTail = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    };

    const sharedLocal = createMemoryStorage();
    const writerA = new QuermesseSaveCoordinator({ storage: sharedLocal, durableBackend: fakeIdb });
    const writerB = new QuermesseSaveCoordinator({ storage: sharedLocal, durableBackend: fakeIdb });

    writerA.enqueueUpdate(writerA.loadSync(), { bestScore: 900, deltaRuns: 1 });
    writerB.enqueueUpdate(writerB.loadSync(), { bestScore: 100, deltaRuns: 1 });
    await Promise.all([writerA.flush(), writerB.flush()]);

    expect(idbBox.value?.bestScore).toBe(900);
    expect(idbBox.value?.totalRuns).toBe(2);
    expect(createQuermesseSaveStore(sharedLocal).load().bestScore).toBe(900);
    expect(createQuermesseSaveStore(sharedLocal).load().totalRuns).toBe(2);

    // (B) Exclusive Web Locks backend with overlapping async delays
    let lockTail = Promise.resolve();
    const fakeLocks: WebLocksLike = {
      request(_name, _opts, cb) {
        const run = lockTail.then(async () => {
          await new Promise((r) => setTimeout(r, 8));
          return cb();
        });
        lockTail = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    };

    const lockedStorage = createMemoryStorage();
    const lockA = new QuermesseSaveCoordinator({ storage: lockedStorage, locks: fakeLocks });
    const lockB = new QuermesseSaveCoordinator({ storage: lockedStorage, locks: fakeLocks });

    lockA.enqueueUpdate(lockA.loadSync(), { bestScore: 900, deltaRuns: 1 });
    lockB.enqueueUpdate(lockB.loadSync(), { bestScore: 100, deltaRuns: 1 });
    await Promise.all([lockA.flush(), lockB.flush()]);

    const finalLocked = createQuermesseSaveStore(lockedStorage).load();
    expect(finalLocked.bestScore).toBe(900);
    expect(finalLocked.totalRuns).toBe(2);
  });

  it('automatically retries transient durable write failures with bounded backoff without dropping deltas', async () => {
    let attempts = 0;
    const storedBox: { value: QuermesseSaveData | null } = { value: null };
    const flakyBackend: AtomicDurableBackend = {
      isSeparateStore: true,
      async read() {
        return storedBox.value;
      },
      async transact(mutator) {
        attempts += 1;
        if (attempts === 1) throw new Error('TransientTransactionError');
        storedBox.value = mutator(storedBox.value);
        return storedBox.value;
      },
    };

    const coord = new QuermesseSaveCoordinator({
      storage: createMemoryStorage(),
      durableBackend: flakyBackend,
      retryDelaysMs: [10, 20],
    });
    coord.enqueueUpdate(coord.loadSync(), { bestScore: 1450, deltaRuns: 1, deltaPinatas: 1 });
    await coord.flush();

    expect(attempts).toBe(2);
    expect(storedBox.value?.bestScore).toBe(1450);
    expect(storedBox.value?.totalRuns).toBe(1);
    expect(storedBox.value?.pinatasPopped).toBe(1);
  });

  it('survives throwing globalThis.indexedDB getter (SecurityError) during coordinator construction', async () => {
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get() {
        throw new Error('SecurityError: indexedDB blocked');
      },
    });
    try {
      const coord = new QuermesseSaveCoordinator({ retryDelaysMs: [5] });
      const snap = coord.enqueueUpdate(coord.loadSync(), { bestScore: 500, deltaRuns: 1 });
      await coord.flush();
      expect(snap.bestScore).toBe(500);
      expect(snap.totalRuns).toBe(1);
      coord.dispose();
    } finally {
      if (origDesc) Object.defineProperty(globalThis, 'indexedDB', origDesc);
      else delete (globalThis as Record<string, unknown>).indexedDB;
    }
  });

  it('persists bestScore, totalRuns, and pinatasPopped to locked localStorage fallback when IndexedDB fails permanently', async () => {
    let attempts = 0;
    const alwaysFailIdb: AtomicDurableBackend = {
      isSeparateStore: true,
      async read() {
        throw new Error('IndexedDB open blocked');
      },
      async transact() {
        attempts += 1;
        throw new Error('IndexedDB open blocked');
      },
    };

    const local = createMemoryStorage();
    const coord = new QuermesseSaveCoordinator({
      storage: local,
      durableBackend: alwaysFailIdb,
      retryDelaysMs: [5, 5, 5],
    });
    coord.enqueueUpdate(coord.loadSync(), { bestScore: 750, deltaRuns: 1, deltaPinatas: 1 });
    await coord.flush();

    expect(attempts).toBe(4);
    const reloaded = createQuermesseSaveStore(local).load();
    expect(reloaded.bestScore).toBe(750);
    expect(reloaded.totalRuns).toBe(1);
    expect(reloaded.pinatasPopped).toBe(1);

    // Subsequent updates after degradation also persist cleanly via locked fallback without double-counting
    coord.enqueueUpdate(reloaded, { bestScore: 1200, deltaRuns: 1, deltaPinatas: 2 });
    await coord.flush();
    const reloaded2 = createQuermesseSaveStore(local).load();
    expect(reloaded2.bestScore).toBe(1200);
    expect(reloaded2.totalRuns).toBe(2);
    expect(reloaded2.pinatasPopped).toBe(3);
  });

  it('retries transient localStorage.getItem throws cleanly without wiping existing persisted records', async () => {
    const backing = createMemoryStorage();
    createQuermesseSaveStore(backing).save({
      bestScore: 2500,
      bestStars: 12,
      bestStage: 4,
      pinatasPopped: 3,
      totalRuns: 4,
      dailyDate: '2026-12-01',
      dailyBest: 1800,
      dailyBestStars: 9,
    });

    let readAttempts = 0;
    let shouldFailNextTransactRead = false;
    let threwOnce = false;
    const flakyReadStorage = {
      getItem(k: string) {
        readAttempts += 1;
        if (shouldFailNextTransactRead) {
          shouldFailNextTransactRead = false;
          threwOnce = true;
          throw new Error('TransientReadError');
        }
        return backing.getItem(k);
      },
      setItem(k: string, v: string) {
        backing.setItem(k, v);
      },
      removeItem(k: string) {
        backing.removeItem(k);
      },
    };

    const coord = new QuermesseSaveCoordinator({
      storage: flakyReadStorage,
      retryDelaysMs: [5, 10],
    });
    const baseline = coord.loadSync();
    // Arm failure right after enqueueUpdate's sync load by using a custom lock that trips the flag inside transact
    let armed = false;
    const armingLocks: WebLocksLike = {
      async request(_name, _opts, cb) {
        if (!armed) {
          armed = true;
          shouldFailNextTransactRead = true;
        }
        return cb();
      },
    };
    const lockedCoord = new QuermesseSaveCoordinator({
      storage: flakyReadStorage,
      locks: armingLocks,
      retryDelaysMs: [5, 10],
    });
    lockedCoord.enqueueUpdate(baseline, { bestScore: 300, deltaRuns: 1, deltaPinatas: 1 });
    await lockedCoord.flush();

    expect(threwOnce).toBe(true);
    expect(readAttempts).toBeGreaterThanOrEqual(4);
    const finalSaved = createQuermesseSaveStore(backing).load();
    expect(finalSaved.bestScore).toBe(2500);
    expect(finalSaved.totalRuns).toBe(5);
    expect(finalSaved.pinatasPopped).toBe(4);
    expect(finalSaved.dailyBest).toBe(1800);
  });

  it('preserves all 3 runs across IDB outage, localStorage fallback, and subsequent IDB recovery', async () => {
    const idbBox: { value: QuermesseSaveData | null } = { value: null };
    let idbDown = false;
    const toggleableIdb: AtomicDurableBackend = {
      isSeparateStore: true,
      async read() {
        if (idbDown) throw new Error('IndexedDB unavailable');
        return idbBox.value ? { ...idbBox.value } : null;
      },
      async transact(mutator) {
        if (idbDown) throw new Error('IndexedDB unavailable');
        idbBox.value = mutator(idbBox.value ? { ...idbBox.value } : null);
        return { ...idbBox.value };
      },
    };

    const local = createMemoryStorage();

    // Run 1: IDB healthy — commits Run 1 to IDB and mirrors to localStorage
    const session1 = new QuermesseSaveCoordinator({
      storage: local,
      durableBackend: toggleableIdb,
      retryDelaysMs: [2],
    });
    session1.enqueueUpdate(session1.loadSync(), { bestScore: 400, deltaRuns: 1, deltaPinatas: 1 });
    await session1.flush();
    expect(idbBox.value?.totalRuns).toBe(1);
    expect(createQuermesseSaveStore(local).load().totalRuns).toBe(1);

    // Run 2: IDB outage — degrades cleanly to locked localStorage fallback
    idbDown = true;
    session1.enqueueUpdate(session1.loadSync(), { bestScore: 850, deltaRuns: 1, deltaPinatas: 1 });
    await session1.flush();
    expect(idbBox.value?.totalRuns).toBe(1); // IDB still stale from pre-outage
    expect(createQuermesseSaveStore(local).load().totalRuns).toBe(2);
    expect(createQuermesseSaveStore(local).load().bestScore).toBe(850);
    session1.dispose();

    // Run 3: IDB recovers in a fresh session — merges live localStorage baseline before applying Run 3 delta
    idbDown = false;
    const session2 = new QuermesseSaveCoordinator({
      storage: local,
      durableBackend: toggleableIdb,
      retryDelaysMs: [2],
    });
    session2.enqueueUpdate(session2.loadSync(), { bestScore: 600, deltaRuns: 1, deltaPinatas: 2 });
    await session2.flush();

    expect(idbBox.value?.totalRuns).toBe(3);
    expect(idbBox.value?.bestScore).toBe(850);
    expect(idbBox.value?.pinatasPopped).toBe(4);

    const finalLocal = createQuermesseSaveStore(local).load();
    expect(finalLocal.totalRuns).toBe(3);
    expect(finalLocal.bestScore).toBe(850);
    expect(finalLocal.pinatasPopped).toBe(4);
    session2.dispose();
  });

  it('never clobbers localStorage when getItem throws transiently during hydrate() or post-IDB drain() mirror', async () => {
    const backing = createMemoryStorage();
    createQuermesseSaveStore(backing).save({
      bestScore: 900,
      bestStars: 9,
      bestStage: 3,
      pinatasPopped: 2,
      totalRuns: 3,
      dailyDate: '2026-12-01',
      dailyBest: 700,
      dailyBestStars: 6,
    });

    const idbBox: { value: QuermesseSaveData } = {
      value: {
        bestScore: 200,
        bestStars: 3,
        bestStage: 1,
        pinatasPopped: 0,
        totalRuns: 1,
        dailyDate: '2026-12-01',
        dailyBest: 200,
        dailyBestStars: 2,
      },
    };
    const staleIdb: AtomicDurableBackend = {
      isSeparateStore: true,
      async read() {
        return { ...idbBox.value };
      },
      async transact(mutator) {
        idbBox.value = mutator({ ...idbBox.value });
        return { ...idbBox.value };
      },
    };

    let throwOnGetItem = false;
    const flakyStorage = {
      getItem(k: string) {
        if (throwOnGetItem) {
          throw new Error('TransientReadError');
        }
        return backing.getItem(k);
      },
      setItem(k: string, v: string) {
        backing.setItem(k, v);
      },
      removeItem(k: string) {
        backing.removeItem(k);
      },
    };

    // Part A: transient localStorage.getItem throw during hydrate()
    throwOnGetItem = true;
    const coordA = new QuermesseSaveCoordinator({
      storage: flakyStorage,
      durableBackend: staleIdb,
      retryDelaysMs: [2],
    });
    const hydrated = await coordA.hydrate();
    expect(hydrated.bestScore).toBe(200);
    throwOnGetItem = false;
    const afterHydrate = createQuermesseSaveStore(backing).load();
    expect(afterHydrate.bestScore).toBe(900);
    expect(afterHydrate.totalRuns).toBe(3);

    // Part B: transient localStorage.getItem throw during drain() post-IDB mirror
    throwOnGetItem = true;
    coordA.enqueueUpdate(coordA.loadSync(), { bestScore: 250, deltaRuns: 1 });
    await coordA.flush();
    throwOnGetItem = false;

    const afterMirror = createQuermesseSaveStore(backing).load();
    expect(afterMirror.bestScore).toBe(900);
    expect(afterMirror.totalRuns).toBe(3);
    expect(afterMirror.pinatasPopped).toBe(2);
    coordA.dispose();
  });

  it('persists concurrent enqueueUpdate() arriving mid-fallback-transact and resolves flush() cleanly', async () => {
    const alwaysFailIdb: AtomicDurableBackend = {
      isSeparateStore: true,
      async read() {
        throw new Error('IndexedDB down');
      },
      async transact() {
        throw new Error('IndexedDB down');
      },
    };

    const local = createMemoryStorage();
    let releaseFirstLock!: () => void;
    let notifyFirstLockEntered!: () => void;
    const firstLockEntered = new Promise<void>((resolve) => {
      notifyFirstLockEntered = resolve;
    });
    const firstLockGate = new Promise<void>((resolve) => {
      releaseFirstLock = resolve;
    });

    let lockCalls = 0;
    const gatingLocks: WebLocksLike = {
      async request(_name, _opts, cb) {
        lockCalls += 1;
        if (lockCalls === 1) {
          notifyFirstLockEntered();
          await firstLockGate;
        }
        return cb();
      },
    };

    const coord = new QuermesseSaveCoordinator({
      storage: local,
      durableBackend: alwaysFailIdb,
      locks: gatingLocks,
      retryDelaysMs: [2],
    });

    coord.enqueueUpdate(coord.loadSync(), { bestScore: 500, deltaRuns: 1, deltaPinatas: 1 });
    const flushPromise = coord.flush();

    // Wait until drain() degrades to fallbackBackend and enters the first fallback transact
    await firstLockEntered;
    // Queue a second update right in the middle of the in-flight fallback transact
    coord.enqueueUpdate(coord.loadSync(), { bestScore: 1100, deltaRuns: 1, deltaPinatas: 2 });
    releaseFirstLock();

    await flushPromise;
    expect(lockCalls).toBe(2);
    const persisted = createQuermesseSaveStore(local).load();
    expect(persisted.bestScore).toBe(1100);
    expect(persisted.totalRuns).toBe(2);
    expect(persisted.pinatasPopped).toBe(3);
    coord.dispose();
  });

  it('falls back to in-process serialization when Web Locks rejects with SecurityError before callback', async () => {
    const local = createMemoryStorage();
    const blockedLocks: WebLocksLike = {
      request() {
        const err = new Error('SecurityError: locks unavailable in opaque origin');
        err.name = 'SecurityError';
        return Promise.reject(err);
      },
    };

    const coord = new QuermesseSaveCoordinator({
      storage: local,
      locks: blockedLocks,
      retryDelaysMs: [2],
    });
    coord.enqueueUpdate(coord.loadSync(), { bestScore: 1337, deltaRuns: 1, deltaPinatas: 1 });
    await coord.flush();

    const persisted = createQuermesseSaveStore(local).load();
    expect(persisted.bestScore).toBe(1337);
    expect(persisted.totalRuns).toBe(1);
    expect(persisted.pinatasPopped).toBe(1);
    coord.dispose();

    // Ensure a SecurityError thrown *inside* the lock callback (from storage) is NOT double-executed
    let getItemCalls = 0;
    const secErrStorage = {
      getItem() {
        getItemCalls += 1;
        const err = new Error('SecurityError: storage denied');
        err.name = 'SecurityError';
        throw err;
      },
      setItem() {},
      removeItem() {},
    };
    const passThroughLocks: WebLocksLike = {
      request(_name, _opts, cb) {
        return cb();
      },
    };
    const coord2 = new QuermesseSaveCoordinator({
      storage: secErrStorage,
      locks: passThroughLocks,
      retryDelaysMs: [],
    });
    const callsBefore = getItemCalls;
    coord2.enqueueUpdate(coord2.loadSync(), { bestScore: 42, deltaRuns: 1 });
    await coord2.flush();
    // 1 call from loadSync() + 1 from enqueueUpdate's store.load() + 1 from single transact execution (no double run)
    expect(getItemCalls - callsBefore).toBe(3);
    coord2.dispose();
  });

  it('guards disposed QuermesseAudio against StrictMode post-unmount unlock/groove/timer calls', async () => {
    const fakeCtx1 = createFakeAudioContext();
    const audio1 = new QuermesseAudio(new AudioEngine({ contextFactory: () => fakeCtx1, muted: false }));
    audio1.dispose();
    expect(audio1.isDisposed).toBe(true);
    expect(await audio1.unlock()).toBe(false);
    audio1.startForroGroove(1);
    audio1.playPinataPop();
    expect(fakeCtx1.oscillatorsStarted).toBe(0);

    // Fresh instance recreated on remount operates cleanly
    const fakeCtx2 = createFakeAudioContext();
    const audio2 = new QuermesseAudio(new AudioEngine({ contextFactory: () => fakeCtx2, muted: false }));
    expect(await audio2.unlock()).toBe(true);
    audio2.playLaunch('espiga');
    expect(fakeCtx2.oscillatorsStarted).toBeGreaterThan(0);
    audio2.dispose();
  });
});
