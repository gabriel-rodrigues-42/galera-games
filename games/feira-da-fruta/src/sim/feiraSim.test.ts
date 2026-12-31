import { createMemoryStorage } from '@galera/save';
import { describe, expect, it, vi } from 'vitest';
import {
  CRATE_HEIGHT,
  CRATE_WIDTH,
  DANGER_Y,
  DROP_COOLDOWN_SEC,
  DROP_PLACEMENT_POINTS,
  FeiraSim,
  OVERFLOW_GRACE_SEC,
  computeFeverMultiplier,
  createFeiraStore,
} from './feiraSim';
import { FRUIT_SPECS, MAX_FRUIT_TIER, getFruitSpec } from './fruits';
import { shareFeiraScore } from '../share/feiraShare';

describe('Feira da Fruta! headless simulation', () => {
  it('produces identical deterministic drop queues for the same UTC daily date', () => {
    const fixedDate = new Date('2026-12-30T15:00:00Z');
    const a = new FeiraSim({ store: createFeiraStore(createMemoryStorage()), date: fixedDate });
    const b = new FeiraSim({ store: createFeiraStore(createMemoryStorage()), date: fixedDate });

    a.start('daily', { date: fixedDate });
    b.start('daily', { date: fixedDate });

    const seqA: number[] = [];
    const seqB: number[] = [];
    const cooldownTicks = Math.ceil((DROP_COOLDOWN_SEC + 0.05) / 0.05);
    for (let i = 0; i < 8; i++) {
      seqA.push(a.state.currentTier);
      seqB.push(b.state.currentTier);
      expect(a.drop(100 + i * 30)).toBe(true);
      expect(b.drop(100 + i * 30)).toBe(true);
      for (let t = 0; t < cooldownTicks; t++) {
        a.step(0.05);
        b.step(0.05);
      }
    }

    expect(a.state.seed).toBe(b.state.seed);
    expect(a.state.dropsThisRun).toBe(8);
    expect(seqA).toEqual(seqB);
  });

  it('drops fruits, merges identical tiers, increments combo/Fever multiplier, and keeps bodies inside crate', () => {
    const store = createFeiraStore(createMemoryStorage());
    const sim = new FeiraSim({ store });
    sim.start('normal', { seedOverride: 424242 });

    // Force two identical tier-0 fruits dropped at the same X
    sim.state.currentTier = 0;
    sim.state.nextTier = 0;
    expect(sim.drop(CRATE_WIDTH * 0.5)).toBe(true);
    expect(sim.state.score).toBe(DROP_PLACEMENT_POINTS);

    // Let first fruit settle on the floor
    for (let i = 0; i < 40; i++) sim.step(0.03);
    expect(sim.state.fruits.length).toBe(1);
    expect(sim.state.fruits[0].y + sim.state.fruits[0].radius).toBeLessThanOrEqual(CRATE_HEIGHT + 0.1);

    // Drop second tier-0 fruit directly onto the first to trigger merge -> tier 1
    sim.state.currentTier = 0;
    expect(sim.drop(sim.state.fruits[0].x)).toBe(true);
    for (let i = 0; i < 45; i++) sim.step(0.03);

    expect(sim.state.fruits.length).toBe(1);
    expect(sim.state.fruits[0].tier).toBe(1);
    expect(sim.state.mergesThisRun).toBe(1);
    expect(sim.state.score).toBeGreaterThan(DROP_PLACEMENT_POINTS * 2);
    expect(computeFeverMultiplier(1)).toBe(1);
    expect(computeFeverMultiplier(2)).toBe(1.5);
    expect(computeFeverMultiplier(3)).toBe(2);
    expect(computeFeverMultiplier(4)).toBe(3);
  });

  it('enforces single-use Sacudir Caixote jolt and resets cleanly on restart', () => {
    const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
    sim.start('normal', { seedOverride: 99 });
    sim.drop(220);
    for (let i = 0; i < 30; i++) sim.step(0.03);

    expect(sim.state.shakesLeft).toBe(1);
    expect(sim.triggerShake()).toBe(true);
    expect(sim.state.shakesLeft).toBe(0);
    expect(sim.triggerShake()).toBe(false);

    sim.start('normal', { seedOverride: 100 });
    expect(sim.state.shakesLeft).toBe(1);
    expect(sim.state.score).toBe(0);
    expect(sim.state.fruits.length).toBe(0);
  });

  it('triggers gameover cleanly after settled fruit remains above DANGER_Y for OVERFLOW_GRACE_SEC', () => {
    const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
    sim.start('normal', { seedOverride: 123 });
    // Stack distinct non-matching large tiers so the top fruit genuinely sits above DANGER_Y
    const stackTiers = [9, 8, 7, 6];
    let curY = CRATE_HEIGHT;
    for (let k = 0; k < stackTiers.length; k++) {
      const t = stackTiers[k];
      const sp = FRUIT_SPECS[t];
      curY -= sp.radius;
      sim.state.fruits.push({
        id: 200 + k,
        tier: t,
        x: CRATE_WIDTH * 0.5,
        y: curY,
        vx: 0,
        vy: 0,
        radius: sp.radius,
        mass: sp.mass,
        angle: 0,
        angVel: 0,
        age: 2,
        squash: 0,
        justMerged: false,
      });
      curY -= sp.radius;
    }

    const topBody = sim.state.fruits[sim.state.fruits.length - 1];
    expect(topBody.y - topBody.radius).toBeLessThan(DANGER_Y);

    for (let i = 0; i < Math.ceil((OVERFLOW_GRACE_SEC + 1.2) / 0.04); i++) {
      sim.step(0.04);
      if (sim.state.phase === 'gameover') break;
    }

    expect(sim.state.phase).toBe('gameover');
  });

  it('rejects impossible calendar dates and clamps corrupt values in save store', () => {
    const mem = createMemoryStorage({
      'galera.feira-da-fruta.v1': JSON.stringify({
        _v: 1,
        data: {
          bestScore: -999,
          dailyDate: '2026-02-31',
          dailyBest: 9999999999,
          highestTierUnlocked: 99,
          bestCombo: -4,
          totalMerges: 'nan',
        },
      }),
    });
    const store = createFeiraStore(mem);
    const loaded = store.load();
    expect(loaded.bestScore).toBe(0);
    expect(loaded.dailyDate).toBe('');
    expect(loaded.dailyBest).toBe(9_999_999);
    expect(loaded.highestTierUnlocked).toBe(MAX_FRUIT_TIER);
    expect(loaded.bestCombo).toBe(0);
    expect(loaded.totalMerges).toBe(0);
  });

  it('handles share cancellation, unsupported files share, PNG failure, and WhatsApp fallback cleanly', async () => {
    const payload = {
      score: 1450,
      bestScore: 2200,
      highestTier: 6,
      maxCombo: 4,
      mode: 'daily' as const,
      dailyCode: '30DEZ',
    };

    // 1. User cancels native share (AbortError)
    const cancelled = await shareFeiraScore(payload, {
      canvas: { toBlob: (cb) => cb(new Blob(['png'], { type: 'image/png' })) },
      navigatorOverride: {
        canShare: () => true,
        share: async () => {
          const err = new Error('cancelled');
          err.name = 'AbortError';
          throw err;
        },
      },
    });
    expect(cancelled).toEqual({ method: 'cancelled', ok: false });

    // 2. Unsupported files share falls back to text web share
    const textShare = vi.fn(async () => {});
    const textOutcome = await shareFeiraScore(payload, {
      canvas: { toBlob: (cb) => cb(new Blob(['png'], { type: 'image/png' })) },
      navigatorOverride: {
        canShare: () => false,
        share: textShare,
      },
    });
    expect(textOutcome).toEqual({ method: 'web-share-text', ok: true });
    expect(textShare).toHaveBeenCalledTimes(1);

    // 3. PNG generation failure + no navigator.share falls back cleanly to WhatsApp URL
    const opened: string[] = [];
    const waOutcome = await shareFeiraScore(payload, {
      canvas: { toBlob: (cb) => cb(null) },
      navigatorOverride: {},
      openUrl: (u) => opened.push(u),
    });
    expect(waOutcome.ok).toBe(true);
    expect(waOutcome.method).toBe('whatsapp');
    expect(opened[0]).toContain('https://wa.me/?text=');
  });

  it('sustains a sweeping 45-second QA play loop with merges and rising score', () => {
    const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
    sim.start('daily', { date: new Date('2026-12-30T12:00:00Z') });

    for (let step = 0; step < 900; step++) {
      // 900 * 0.05 = 45 seconds
      const dx = step % 30 < 15 ? 1 : -1;
      const action = step % 14 === 0 ? 'primary' : undefined;
      sim.step(0.05, { dx, action });
    }

    expect(sim.state.score).toBeGreaterThan(200);
    expect(sim.state.mergesThisRun).toBeGreaterThan(0);
    expect(sim.state.dropsThisRun).toBeGreaterThan(10);
  });

  it('requires a full 12 merges to recharge Sacudir after spending a shake at max charges, and ignores NaN dt', () => {
    const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
    sim.start('normal', { seedOverride: 777 });
    sim.state.shakesLeft = 2;
    sim.state.shakeCharge = 0;

    // Trigger a merge while already at max shakes (2) — must NOT pre-bank shakeCharge to 12
    const sp0 = FRUIT_SPECS[0];
    sim.state.fruits.push(
      {
        id: 1,
        tier: 0,
        x: 200,
        y: CRATE_HEIGHT - sp0.radius,
        vx: 0,
        vy: 0,
        radius: sp0.radius,
        mass: sp0.mass,
        angle: 0,
        angVel: 0,
        age: 1,
        squash: 0,
        justMerged: false,
      },
      {
        id: 2,
        tier: 0,
        x: 200 + sp0.radius * 1.5,
        y: CRATE_HEIGHT - sp0.radius,
        vx: 0,
        vy: 0,
        radius: sp0.radius,
        mass: sp0.mass,
        angle: 0,
        angVel: 0,
        age: 1,
        squash: 0,
        justMerged: false,
      },
    );
    sim.step(0.05);
    expect(sim.state.shakesLeft).toBe(2);
    expect(sim.state.shakeCharge).toBe(0);

    // Spend one shake (2 -> 1), then trigger 1 merge -> must NOT immediately refill to 2
    expect(sim.triggerShake()).toBe(true);
    expect(sim.state.shakesLeft).toBe(1);
    sim.state.fruits.push(
      {
        id: 10,
        tier: 0,
        x: 100,
        y: CRATE_HEIGHT - sp0.radius,
        vx: 0,
        vy: 0,
        radius: sp0.radius,
        mass: sp0.mass,
        angle: 0,
        angVel: 0,
        age: 1,
        squash: 0,
        justMerged: false,
      },
      {
        id: 11,
        tier: 0,
        x: 100 + sp0.radius * 1.4,
        y: CRATE_HEIGHT - sp0.radius,
        vx: 0,
        vy: 0,
        radius: sp0.radius,
        mass: sp0.mass,
        angle: 0,
        angVel: 0,
        age: 1,
        squash: 0,
        justMerged: false,
      },
    );
    sim.step(0.04);
    sim.step(0.04);
    expect(sim.state.shakesLeft).toBe(1);
    expect(sim.state.shakeCharge).toBe(1);

    // NaN timestep must not poison elapsedSec or fruit coordinates
    const prevElapsed = sim.state.elapsedSec;
    sim.step(Number.NaN, { dx: Number.NaN });
    expect(sim.state.elapsedSec).toBe(prevElapsed);
    expect(Number.isFinite(sim.state.aimX)).toBe(true);
  });

  it('guards getFruitSpec(NaN) and separates exact-overlap non-matching fruits cleanly', () => {
    expect(getFruitSpec(Number.NaN)).toEqual(FRUIT_SPECS[0]);
    expect(getFruitSpec(Number.POSITIVE_INFINITY)).toEqual(FRUIT_SPECS[0]);
    expect(getFruitSpec(Number.NEGATIVE_INFINITY)).toEqual(FRUIT_SPECS[0]);

    const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
    sim.start('normal', { seedOverride: 888 });
    const sp0 = FRUIT_SPECS[0];
    const sp1 = FRUIT_SPECS[1];
    const cx = CRATE_WIDTH * 0.5;
    const cy = CRATE_HEIGHT * 0.5;

    sim.state.fruits.push(
      {
        id: 1,
        tier: 0,
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        radius: sp0.radius,
        mass: sp0.mass,
        angle: 0,
        angVel: 0,
        age: 1,
        squash: 0,
        justMerged: false,
      },
      {
        id: 2,
        tier: 1,
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        radius: sp1.radius,
        mass: sp1.mass,
        angle: 0,
        angVel: 0,
        age: 1,
        squash: 0,
        justMerged: false,
      },
    );

    sim.step(0.05);
    const [a, b] = sim.state.fruits;
    expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
    expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(sp0.radius + sp1.radius - 1);
  });

  it('settles a crowded heavy non-matching stack to rest with zero infinite bounce or spin loop', () => {
    const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
    sim.start('normal', { seedOverride: 42 });

    // Non-matching heavy stack (10:1+ mass ratio) pinching light fruits between heavy tiers & floor
    const setup = [
      { tier: 9, x: 105, y: CRATE_HEIGHT - 95 },
      { tier: 8, x: 335, y: CRATE_HEIGHT - 83 },
      { tier: 0, x: 210, y: CRATE_HEIGHT - 17 },
      { tier: 1, x: 245, y: CRATE_HEIGHT - 22 },
      { tier: 2, x: 225, y: CRATE_HEIGHT - 64 },
      { tier: 3, x: 75, y: CRATE_HEIGHT - 215 },
      { tier: 4, x: 225, y: CRATE_HEIGHT - 140 },
      { tier: 5, x: 350, y: CRATE_HEIGHT - 215 },
      { tier: 6, x: 165, y: CRATE_HEIGHT - 255 },
      { tier: 7, x: 295, y: CRATE_HEIGHT - 305 },
    ];
    let id = 10;
    sim.state.fruits = setup.map((s) => ({
      id: id++,
      tier: s.tier,
      x: s.x,
      y: s.y,
      vx: 0,
      vy: 0,
      radius: FRUIT_SPECS[s.tier].radius,
      mass: FRUIT_SPECS[s.tier].mass,
      angle: 0,
      angVel: 0,
      age: 2,
      squash: 0,
      justMerged: false,
    }));

    // Step 8 seconds with zero player input so even slow-settling wedged fruits finish rolling into pockets
    for (let f = 0; f < 480; f++) {
      sim.step(1 / 60);
    }

    let maxSpeed = 0;
    let maxAngVel = 0;
    let maxOverlap = 0;
    for (const f of sim.state.fruits) {
      maxSpeed = Math.max(maxSpeed, Math.hypot(f.vx, f.vy));
      maxAngVel = Math.max(maxAngVel, Math.abs(f.angVel));
      expect(f.x - f.radius).toBeGreaterThanOrEqual(-0.01);
      expect(f.x + f.radius).toBeLessThanOrEqual(CRATE_WIDTH + 0.01);
      expect(f.y + f.radius).toBeLessThanOrEqual(CRATE_HEIGHT + 0.01);
    }
    for (let i = 0; i < sim.state.fruits.length; i++) {
      for (let j = i + 1; j < sim.state.fruits.length; j++) {
        const a = sim.state.fruits[i];
        const b = sim.state.fruits[j];
        const ov = a.radius + b.radius - Math.hypot(b.x - a.x, b.y - a.y);
        if (ov > maxOverlap) maxOverlap = ov;
      }
    }

    expect(maxSpeed).toBeLessThan(2);
    expect(maxAngVel).toBeLessThan(0.05);
    expect(maxOverlap).toBeLessThan(1.5);
  });

  it('produces frame-rate-independent physics at 60Hz vs 120Hz and fits two Jaca Gigantes side-by-side', () => {
    const jaca = FRUIT_SPECS[MAX_FRUIT_TIER];
    expect(jaca.radius * 4).toBeLessThanOrEqual(CRATE_WIDTH);

    const runAtHz = (hz: number) => {
      const sim = new FeiraSim({ store: createFeiraStore(createMemoryStorage()) });
      sim.start('normal', { seedOverride: 31415 });
      sim.drop(180);
      for (let i = 0; i < hz * 2; i++) sim.step(1 / hz);
      sim.drop(210);
      for (let i = 0; i < hz * 2; i++) sim.step(1 / hz);
      return sim.state.fruits.map((f) => ({ tier: f.tier, x: f.x, y: f.y }));
    };

    const at60 = runAtHz(60);
    const at120 = runAtHz(120);
    expect(at60.length).toBe(at120.length);
    for (let i = 0; i < at60.length; i++) {
      expect(at60[i].tier).toBe(at120[i].tier);
      expect(Math.abs(at60[i].x - at120[i].x)).toBeLessThan(0.5);
      expect(Math.abs(at60[i].y - at120[i].y)).toBeLessThan(0.5);
    }
  });
});
