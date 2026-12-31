import {
  clampInt,
  createMulberry32,
  createVersionedStore,
  getDailySeed,
  isIsoDateKey,
  type StorageLike,
} from '@galera/save';
import { FRUIT_SPECS, MAX_FRUIT_TIER, getFruitSpec } from './fruits';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type GameMode = 'normal' | 'daily';

export const CRATE_WIDTH = 440;
export const CRATE_HEIGHT = 560;
export const DANGER_Y = 98;
export const SPAWN_Y = 40;
export const OVERFLOW_GRACE_SEC = 2.5;
export const DROP_COOLDOWN_SEC = 0.42;
export const COMBO_WINDOW_SEC = 1.85;
export const DROP_PLACEMENT_POINTS = 10;

const GRAVITY = 1280;
const FIXED_DT = 1 / 120;
const MAX_SUBSTEPS_PER_FRAME = 6;
const PBD_ITERS = 10;
const WALL_RESTITUTION = 0.16;
const FRUIT_RESTITUTION = 0.12;
const RESTITUTION_THRESHOLD = 135;
const LINEAR_DAMP_RATE = 0.35;
const ANGULAR_DAMP_RATE = 2.4;
const FLOOR_ROLL_DAMP = Math.exp(-3.8 * FIXED_DT);
const MERGE_CONTACT_PAD = 1.25;
const MAX_SPEED = 1400;
const MAX_ANG_VEL = 7.0;
const LINEAR_DAMP_STEP = Math.exp(-LINEAR_DAMP_RATE * FIXED_DT);
const ANGULAR_DAMP_STEP = Math.exp(-ANGULAR_DAMP_RATE * FIXED_DT);

export interface FruitBody {
  id: number;
  tier: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  angle: number;
  angVel: number;
  age: number;
  squash: number;
  justMerged: boolean;
}

export type SimEvent =
  | { type: 'drop'; id: number; tier: number; x: number; y: number; points: number }
  | {
      type: 'merge';
      id: number;
      tier: number;
      x: number;
      y: number;
      points: number;
      combo: number;
      multiplier: number;
    }
  | { type: 'super-safra'; x: number; y: number; points: number; combo: number }
  | { type: 'bounce'; tier: number; x: number; y: number; speed: number }
  | { type: 'shake'; remainingShakes: number }
  | { type: 'new-best-fruit'; tier: number }
  | { type: 'danger-tick'; ratio: number }
  | { type: 'gameover'; score: number; highestTier: number };

export interface FeiraSaveData {
  bestScore: number;
  dailyDate: string;
  dailyBest: number;
  highestTierUnlocked: number;
  bestCombo: number;
  totalMerges: number;
}

export interface FeiraState {
  phase: GamePhase;
  mode: GameMode;
  seed: number;
  dailyCode: string;
  dailyDate: string;
  score: number;
  bestScore: number;
  dailyBest: number;
  elapsedSec: number;
  aimX: number;
  currentTier: number;
  nextTier: number;
  dropCooldown: number;
  comboCount: number;
  comboTimer: number;
  feverMultiplier: number;
  feverHeat: number;
  maxCombo: number;
  mergesThisRun: number;
  dropsThisRun: number;
  highestTierThisRun: number;
  highestTierUnlocked: number;
  shakesLeft: number;
  shakeCharge: number;
  shakeRecharged: boolean;
  dangerTimer: number;
  dangerRatio: number;
  hitstopTimer: number;
  fruits: FruitBody[];
}

export function createFeiraStore(storage?: StorageLike) {
  return createVersionedStore<FeiraSaveData>({
    key: 'galera.feira-da-fruta.v1',
    version: 1,
    storage,
    defaultState: () => ({
      bestScore: 0,
      dailyDate: '',
      dailyBest: 0,
      highestTierUnlocked: 0,
      bestCombo: 0,
      totalMerges: 0,
    }),
    sanitize: (raw) => ({
      bestScore: clampInt(raw.bestScore, 0, 9_999_999, 0),
      dailyDate: isIsoDateKey(raw.dailyDate) ? raw.dailyDate : '',
      dailyBest: clampInt(raw.dailyBest, 0, 9_999_999, 0),
      highestTierUnlocked: clampInt(raw.highestTierUnlocked, 0, MAX_FRUIT_TIER, 0),
      bestCombo: clampInt(raw.bestCombo, 0, 999, 0),
      totalMerges: clampInt(raw.totalMerges, 0, 9_999_999, 0),
    }),
  });
}

export const feiraSaveStore = createFeiraStore();

export function computeFeverMultiplier(comboCount: number): number {
  if (comboCount >= 4) return 3;
  if (comboCount === 3) return 2;
  if (comboCount === 2) return 1.5;
  return 1;
}

export class FeiraSim {
  state: FeiraState;
  private rng: () => number;
  private nextFruitId = 1;
  private events: SimEvent[] = [];
  private attractDropTimer = 0;
  private physicsAccum = 0;
  private lastDangerTickBucket = 0;
  private persistedMergesThisRun = 0;
  private readonly store: ReturnType<typeof createFeiraStore>;

  constructor(options: { store?: ReturnType<typeof createFeiraStore>; date?: Date } = {}) {
    this.store = options.store ?? feiraSaveStore;
    const saved = this.store.load();
    const daily = getDailySeed('galera-feira-da-fruta', options.date);
    const dailyBest = saved.dailyDate === daily.dateKey ? saved.dailyBest : 0;

    this.rng = createMulberry32(daily.seed);
    this.state = {
      phase: 'title',
      mode: 'normal',
      seed: daily.seed,
      dailyCode: daily.code,
      dailyDate: daily.dateKey,
      score: 0,
      bestScore: saved.bestScore,
      dailyBest,
      elapsedSec: 0,
      aimX: CRATE_WIDTH * 0.5,
      currentTier: 0,
      nextTier: 1,
      dropCooldown: 0,
      comboCount: 0,
      comboTimer: 0,
      feverMultiplier: 1,
      feverHeat: 0,
      maxCombo: 0,
      mergesThisRun: 0,
      dropsThisRun: 0,
      highestTierThisRun: 0,
      highestTierUnlocked: saved.highestTierUnlocked,
      shakesLeft: 1,
      shakeCharge: 0,
      shakeRecharged: false,
      dangerTimer: 0,
      dangerRatio: 0,
      hitstopTimer: 0,
      fruits: [],
    };
    this.seedAttractCrate();
  }

  private seedAttractCrate() {
    this.state.fruits = [];
    this.nextFruitId = 1;
    const demoFruits: Array<{ tier: number; x: number; y: number }> = [
      { tier: 5, x: 145, y: CRATE_HEIGHT - 64 },
      { tier: 4, x: 280, y: CRATE_HEIGHT - 54 },
      { tier: 3, x: 215, y: CRATE_HEIGHT - 125 },
      { tier: 2, x: 112, y: CRATE_HEIGHT - 150 },
      { tier: 1, x: 325, y: CRATE_HEIGHT - 130 },
      { tier: 0, x: 245, y: CRATE_HEIGHT - 190 },
    ];
    for (const d of demoFruits) {
      const spec = getFruitSpec(d.tier);
      this.state.fruits.push({
        id: this.nextFruitId++,
        tier: d.tier,
        x: d.x,
        y: d.y,
        vx: 0,
        vy: 0,
        radius: spec.radius,
        mass: spec.mass,
        angle: (d.tier - 2.5) * 0.14,
        angVel: 0,
        age: 2,
        squash: 0,
        justMerged: false,
      });
    }
    this.state.currentTier = 2;
    this.state.nextTier = 0;
    this.state.aimX = CRATE_WIDTH * 0.5;
    this.attractDropTimer = 0.9;
    this.physicsAccum = 0;
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  private rollNextTier(): number {
    const r = this.rng();
    const allowGoiaba = this.state.score >= 280 || this.state.dropsThisRun >= 10;
    if (allowGoiaba) {
      if (r < 0.25) return 0;
      if (r < 0.5) return 1;
      if (r < 0.72) return 2;
      if (r < 0.89) return 3;
      return 4;
    }
    if (r < 0.32) return 0;
    if (r < 0.6) return 1;
    if (r < 0.83) return 2;
    return 3;
  }

  private clampAimX(x: number, tier = this.state.currentTier): number {
    const r = getFruitSpec(tier).radius;
    const pad = r + 6;
    return Math.max(pad, Math.min(CRATE_WIDTH - pad, x));
  }

  start(mode: GameMode = 'normal', options: { seedOverride?: number; date?: Date } = {}) {
    const daily = getDailySeed('galera-feira-da-fruta', options.date);
    const seed =
      options.seedOverride !== undefined
        ? options.seedOverride >>> 0
        : mode === 'daily'
          ? daily.seed
          : (Date.now() ^ daily.seed ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.rng = createMulberry32(seed);
    this.nextFruitId = 1;
    this.events = [];
    this.physicsAccum = 0;
    this.lastDangerTickBucket = 0;
    this.persistedMergesThisRun = 0;

    const saved = this.store.load();
    const dailyBest = saved.dailyDate === daily.dateKey ? saved.dailyBest : 0;

    this.state = {
      ...this.state,
      phase: 'playing',
      mode,
      seed,
      dailyCode: daily.code,
      dailyDate: daily.dateKey,
      score: 0,
      bestScore: Math.max(this.state.bestScore, saved.bestScore),
      dailyBest,
      elapsedSec: 0,
      aimX: CRATE_WIDTH * 0.5,
      currentTier: 0,
      nextTier: 0,
      dropCooldown: 0,
      comboCount: 0,
      comboTimer: 0,
      feverMultiplier: 1,
      feverHeat: 0,
      maxCombo: 0,
      mergesThisRun: 0,
      dropsThisRun: 0,
      highestTierThisRun: 0,
      highestTierUnlocked: Math.max(this.state.highestTierUnlocked, saved.highestTierUnlocked),
      shakesLeft: 1,
      shakeCharge: 0,
      shakeRecharged: false,
      dangerTimer: 0,
      dangerRatio: 0,
      hitstopTimer: 0,
      fruits: [],
    };
    this.state.currentTier = this.rollNextTier();
    this.state.nextTier = this.rollNextTier();
    this.state.aimX = this.clampAimX(CRATE_WIDTH * 0.5, this.state.currentTier);
  }

  setPaused(paused: boolean) {
    if (this.state.phase === 'playing' && paused) {
      this.state.phase = 'paused';
    } else if (this.state.phase === 'paused' && !paused) {
      this.state.phase = 'playing';
    }
  }

  setAimX(x: number) {
    if (!Number.isFinite(x)) return;
    this.state.aimX = this.clampAimX(x);
  }

  moveAim(dxNorm: number, dtRaw: number) {
    if (!Number.isFinite(dxNorm) || !Number.isFinite(dtRaw) || dtRaw <= 0) return;
    const dt = Math.min(dtRaw, 0.05);
    const speed = 340;
    this.setAimX(this.state.aimX + Math.max(-1, Math.min(1, dxNorm)) * speed * dt);
  }

  drop(overrideX?: number): boolean {
    if (this.state.phase !== 'playing') return false;
    if (this.state.dropCooldown > 0) return false;

    if (overrideX !== undefined && Number.isFinite(overrideX)) {
      this.setAimX(overrideX);
    }

    const tier = this.state.currentTier;
    const spec = getFruitSpec(tier);
    const spawnX = this.clampAimX(this.state.aimX, tier);
    const body: FruitBody = {
      id: this.nextFruitId++,
      tier,
      x: spawnX,
      y: SPAWN_Y,
      vx: (this.rng() - 0.5) * 14,
      vy: 45,
      radius: spec.radius,
      mass: spec.mass,
      angle: (this.rng() - 0.5) * 0.3,
      angVel: (this.rng() - 0.5) * 0.8,
      age: 0,
      squash: 0.2,
      justMerged: false,
    };

    this.state.fruits.push(body);
    this.state.dropsThisRun++;
    this.state.dropCooldown = DROP_COOLDOWN_SEC;
    if (tier > this.state.highestTierThisRun) {
      this.state.highestTierThisRun = tier;
    }

    this.addScore(DROP_PLACEMENT_POINTS);
    this.events.push({
      type: 'drop',
      id: body.id,
      tier,
      x: body.x,
      y: body.y,
      points: DROP_PLACEMENT_POINTS,
    });

    this.state.currentTier = this.state.nextTier;
    this.state.nextTier = this.rollNextTier();
    this.state.aimX = this.clampAimX(this.state.aimX, this.state.currentTier);
    return true;
  }

  triggerShake(): boolean {
    if (this.state.phase !== 'playing') return false;
    if (this.state.shakesLeft <= 0) return false;
    this.state.shakesLeft--;

    for (const f of this.state.fruits) {
      const dir = f.x < CRATE_WIDTH * 0.5 ? 1 : -1;
      const jitter = (this.rng() - 0.5) * 160;
      f.vx += dir * (170 + this.rng() * 110) + jitter;
      f.vy -= 185 + this.rng() * 95;
      f.angVel += (this.rng() - 0.5) * 6;
      f.squash = Math.max(f.squash, 0.25);
    }

    // Tactical breather on the danger timer
    this.state.dangerTimer = Math.max(0, this.state.dangerTimer - 0.85);
    this.state.dangerRatio = Math.min(1, this.state.dangerTimer / OVERFLOW_GRACE_SEC);
    this.events.push({ type: 'shake', remainingShakes: this.state.shakesLeft });
    return true;
  }

  triggerGameOver() {
    if (this.state.phase === 'gameover') return;
    this.state.phase = 'gameover';
    this.persistSave();
    this.events.push({
      type: 'gameover',
      score: this.state.score,
      highestTier: this.state.highestTierThisRun,
    });
  }

  step(dtRaw: number, input: { dx?: number; dy?: number; action?: string } = {}) {
    if (!Number.isFinite(dtRaw) || dtRaw <= 0) return;
    const dt = Math.min(dtRaw, 0.05);

    if (this.state.phase === 'title') {
      this.stepAttract(dt);
      return;
    }
    if (this.state.phase !== 'playing') return;

    this.state.elapsedSec += dt;

    if (input.dx) {
      this.moveAim(input.dx, dt);
    }

    if (this.state.dropCooldown > 0) {
      this.state.dropCooldown = Math.max(0, this.state.dropCooldown - dt);
    }

    if (input.action === 'primary' || input.action === 'drop') {
      this.drop();
    } else if (input.action === 'shake') {
      this.triggerShake();
    }

    if (this.state.comboTimer > 0) {
      this.state.comboTimer = Math.max(0, this.state.comboTimer - dt);
      if (this.state.comboTimer === 0) {
        this.state.comboCount = 0;
        this.state.feverMultiplier = 1;
      }
    }
    const targetHeat = this.state.comboCount >= 2 ? Math.min(1, (this.state.comboCount - 1) / 3) : 0;
    this.state.feverHeat += (targetHeat - this.state.feverHeat) * Math.min(1, dt * 6);

    if (this.state.hitstopTimer > 0) {
      this.state.hitstopTimer = Math.max(0, this.state.hitstopTimer - dt);
      return;
    }

    this.stepPhysics(dt, true);
    this.updateOverflowDanger(dt);
  }

  private stepAttract(dt: number) {
    this.state.elapsedSec += dt;
    this.state.aimX = this.clampAimX(
      CRATE_WIDTH * 0.5 + Math.sin(this.state.elapsedSec * 1.15) * (CRATE_WIDTH * 0.3),
      this.state.currentTier,
    );
    this.attractDropTimer -= dt;
    if (this.attractDropTimer <= 0) {
      this.attractDropTimer = 1.65;
      if (this.state.fruits.length >= 14) {
        this.seedAttractCrate();
      } else {
        const tier = this.state.currentTier;
        const spec = getFruitSpec(tier);
        this.state.fruits.push({
          id: this.nextFruitId++,
          tier,
          x: this.state.aimX,
          y: SPAWN_Y,
          vx: (this.rng() - 0.5) * 18,
          vy: 40,
          radius: spec.radius,
          mass: spec.mass,
          angle: 0,
          angVel: (this.rng() - 0.5) * 1.2,
          age: 0,
          squash: 0.2,
          justMerged: false,
        });
        this.state.currentTier = this.state.nextTier;
        this.state.nextTier = Math.floor(this.rng() * 4);
      }
    }
    this.stepPhysics(dt, false);
  }

  private stepPhysics(dt: number, scoreEnabled: boolean) {
    for (const f of this.state.fruits) {
      f.age += dt;
      f.justMerged = false;
      if (f.squash > 0) {
        f.squash = Math.max(0, f.squash - dt * 2.8);
      }
    }

    this.physicsAccum += dt;
    let steps = 0;
    while (this.physicsAccum >= FIXED_DT - 1e-9 && steps < MAX_SUBSTEPS_PER_FRAME) {
      this.physicsAccum = Math.max(0, this.physicsAccum - FIXED_DT);
      this.stepPhysicsSubstep(FIXED_DT, scoreEnabled, steps === 0);
      steps++;
    }
    if (steps === 0 && dt > 0) {
      const h = Math.min(dt, FIXED_DT);
      this.physicsAccum = 0;
      this.stepPhysicsSubstep(h, scoreEnabled, true);
    }
  }

  private stepPhysicsSubstep(h: number, scoreEnabled: boolean, emitBounce: boolean) {
    const fruits = this.state.fruits;
    const count = fruits.length;
    if (count === 0) return;

    // 1. Predict positions (Symplectic Euler with frame-rate-independent damping)
    for (let i = 0; i < count; i++) {
      const f = fruits[i];
      f.vy += GRAVITY * h;
      f.vx *= LINEAR_DAMP_STEP;
      f.vy *= LINEAR_DAMP_STEP;
      f.angVel *= ANGULAR_DAMP_STEP;

      const spdSq = f.vx * f.vx + f.vy * f.vy;
      if (spdSq > MAX_SPEED * MAX_SPEED) {
        const s = MAX_SPEED / Math.sqrt(spdSq);
        f.vx *= s;
        f.vy *= s;
      }
      if (f.angVel > MAX_ANG_VEL) f.angVel = MAX_ANG_VEL;
      else if (f.angVel < -MAX_ANG_VEL) f.angVel = -MAX_ANG_VEL;

      f.x += f.vx * h;
      f.y += f.vy * h;
      f.angle += f.angVel * h;
    }

    // 2. Detect same-tier contact merges before iterative position projection
    const mergePairs: Array<[number, number]> = [];
    const claimedIds = new Set<number>();
    for (let i = 0; i < count; i++) {
      const a = fruits[i];
      if (a.justMerged || claimedIds.has(a.id)) continue;
      for (let j = i + 1; j < count; j++) {
        const b = fruits[j];
        if (a.tier !== b.tier || b.justMerged || claimedIds.has(b.id)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const contactDist = a.radius + b.radius + MERGE_CONTACT_PAD;
        if (dx * dx + dy * dy <= contactDist * contactDist) {
          claimedIds.add(a.id);
          claimedIds.add(b.id);
          mergePairs.push([a.id, b.id]);
          break;
        }
      }
    }

    if (mergePairs.length > 0) {
      this.applyMerges(mergePairs, scoreEnabled);
    }

    const active = this.state.fruits;
    const n = active.length;
    if (n === 0) return;

    // Save pre-projection positions and velocities so PBD derives strictly energy-dissipating velocities
    const prevX = new Float64Array(n);
    const prevY = new Float64Array(n);
    const preVx = new Float64Array(n);
    const preVy = new Float64Array(n);
    const invEffMass = new Float64Array(n);
    const hitFloor = new Uint8Array(n);
    const hitWall = new Int8Array(n); // -1 left, +1 right
    const hitCount = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      const f = active[i];
      prevX[i] = f.x - f.vx * h;
      prevY[i] = f.y - f.vy * h;
      preVx[i] = f.vx;
      preVy[i] = f.vy;
      // Softened effective mass exponent (0.65) keeps heavy-on-light stacks rock-solid without tunneling
      invEffMass[i] = 1 / Math.pow(f.mass, 0.65);
    }

    // 3. Alternating forward/backward Position-Based Dynamics (PBD) projection sweeps
    for (let iter = 0; iter < PBD_ITERS; iter++) {
      const forward = (iter & 1) === 0;

      // 3a. Pairwise circle separation
      for (let step = 0; step < n; step++) {
        const i = forward ? step : n - 1 - step;
        const a = active[i];
        const imA = invEffMass[i];
        for (let j = i + 1; j < n; j++) {
          const b = active[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist) continue;

          let nx: number;
          let ny: number;
          let dist: number;
          if (distSq < 1e-8) {
            nx = a.id % 2 === 0 ? 1 : -1;
            ny = 0;
            dist = 0;
          } else {
            dist = Math.sqrt(distSq);
            nx = dx / dist;
            ny = dy / dist;
          }

          const imB = invEffMass[j];
          const totalIm = imA + imB;
          const overlap = minDist - dist;
          const corr = overlap / totalIm;

          a.x -= nx * corr * imA;
          a.y -= ny * corr * imA;
          b.x += nx * corr * imB;
          b.y += ny * corr * imB;

          hitCount[i]++;
          hitCount[j]++;
        }
      }

      // 3b. Hard crate wall & floor containment inside every sweep
      for (let i = 0; i < n; i++) {
        const f = active[i];
        if (f.x - f.radius < 0) {
          f.x = f.radius;
          hitWall[i] = -1;
        } else if (f.x + f.radius > CRATE_WIDTH) {
          f.x = CRATE_WIDTH - f.radius;
          hitWall[i] = 1;
        }
        if (f.y + f.radius > CRATE_HEIGHT) {
          f.y = CRATE_HEIGHT - f.radius;
          hitFloor[i] = 1;
        }
      }
    }

    // 4. Derive post-projection velocities from solved positions (resting stacks converge to exact 0.00 px/s!)
    const invH = 1 / h;
    for (let i = 0; i < n; i++) {
      const f = active[i];
      let vx = (f.x - prevX[i]) * invH;
      let vy = (f.y - prevY[i]) * invH;

      // Controlled bouncy restitution ONLY on energetic impacts (zero resting micro-bounce)
      if (hitFloor[i]) {
        const impact = preVy[i];
        if (impact > RESTITUTION_THRESHOLD && vy >= -10) {
          vy = -impact * WALL_RESTITUTION;
        } else if (vy > 0) {
          vy = 0;
        }
        if (scoreEnabled && emitBounce && impact > 260) {
          f.squash = Math.max(f.squash, Math.min(0.28, impact / 1600));
          this.events.push({ type: 'bounce', tier: f.tier, x: f.x, y: f.y, speed: impact });
        }
        // Smooth rolling friction on floor
        vx *= FLOOR_ROLL_DAMP;
        const targetRoll = vx / Math.max(12, f.radius);
        f.angVel += (targetRoll - f.angVel) * 0.28;
      }

      if (hitWall[i] === -1 && preVx[i] < -RESTITUTION_THRESHOLD && vx <= 10) {
        vx = -preVx[i] * WALL_RESTITUTION;
      } else if (hitWall[i] === 1 && preVx[i] > RESTITUTION_THRESHOLD && vx >= -10) {
        vx = -preVx[i] * WALL_RESTITUTION;
      }

      if (hitCount[i] > 0) {
        // Gentle fruit-to-fruit friction and spin damping when in contact
        vx *= 0.992;
        vy *= 0.995;
        const rollTarget = (vx / Math.max(14, f.radius)) * 0.65;
        f.angVel += (rollTarget - f.angVel) * 0.16;
      }

      // Clamp any extreme separation impulse velocity so tight pinches never teleport or launch fruits
      const spdSq = vx * vx + vy * vy;
      if (spdSq > MAX_SPEED * MAX_SPEED) {
        const s = MAX_SPEED / Math.sqrt(spdSq);
        vx *= s;
        vy *= s;
      }

      // Clean sleep threshold for supported / contacting fruits
      if ((hitFloor[i] || hitCount[i] > 0) && spdSq < 16 && Math.abs(f.angVel) < 0.18) {
        vx *= 0.5;
        vy *= 0.5;
        f.angVel *= 0.5;
        if (vx * vx + vy * vy < 1.5) {
          vx = 0;
          vy = 0;
        }
        if (Math.abs(f.angVel) < 0.03) {
          f.angVel = 0;
        }
      }

      f.vx = vx;
      f.vy = vy;
    }

    // 5. Gentle elastic rebound on fresh energetic fruit-fruit collisions only
    for (let i = 0; i < n; i++) {
      if (!hitCount[i]) continue;
      const a = active[i];
      for (let j = i + 1; j < n; j++) {
        if (!hitCount[j]) continue;
        const b = active[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius + 0.5;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist || distSq < 1e-8) continue;
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const preRelN = (preVx[j] - preVx[i]) * nx + (preVy[j] - preVy[i]) * ny;
        if (preRelN < -RESTITUTION_THRESHOLD) {
          const bounceSpeed = -preRelN * FRUIT_RESTITUTION;
          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const tot = invA + invB;
          a.vx -= (nx * bounceSpeed * invA) / tot;
          a.vy -= (ny * bounceSpeed * invA) / tot;
          b.vx += (nx * bounceSpeed * invB) / tot;
          b.vy += (ny * bounceSpeed * invB) / tot;
        }
      }
    }
  }

  private applyMerges(pairs: Array<[number, number]>, scoreEnabled: boolean) {
    const byId = new Map(this.state.fruits.map((f) => [f.id, f]));
    const removeIds = new Set<number>();
    const spawned: FruitBody[] = [];

    for (const [idA, idB] of pairs) {
      const a = byId.get(idA);
      const b = byId.get(idB);
      if (!a || !b || removeIds.has(idA) || removeIds.has(idB)) continue;
      removeIds.add(idA);
      removeIds.add(idB);

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;

      if (scoreEnabled) {
        this.state.comboCount++;
        this.state.comboTimer = COMBO_WINDOW_SEC;
        this.state.feverMultiplier = computeFeverMultiplier(this.state.comboCount);
        if (this.state.comboCount > this.state.maxCombo) {
          this.state.maxCombo = this.state.comboCount;
        }
        this.state.mergesThisRun++;
      }

      if (a.tier >= MAX_FRUIT_TIER) {
        // Two Jaca Gigantes merge into a legendary Super Safra burst!
        const pts = Math.round(getFruitSpec(MAX_FRUIT_TIER).mergeScore * this.state.feverMultiplier);
        if (scoreEnabled) {
          this.addScore(pts);
          this.state.hitstopTimer = 0.055;
          this.events.push({
            type: 'super-safra',
            x: mx,
            y: my,
            points: pts,
            combo: this.state.comboCount,
          });
        }
        continue;
      }

      const nextTier = a.tier + 1;
      const spec = getFruitSpec(nextTier);
      const clampedX = Math.max(spec.radius, Math.min(CRATE_WIDTH - spec.radius, mx));
      const clampedY = Math.max(spec.radius + 8, Math.min(CRATE_HEIGHT - spec.radius, my));

      const merged: FruitBody = {
        id: this.nextFruitId++,
        tier: nextTier,
        x: clampedX,
        y: clampedY,
        vx: (a.vx + b.vx) * 0.2,
        vy: Math.min(-28, (a.vy + b.vy) * 0.2 - 18),
        radius: spec.radius,
        mass: spec.mass,
        angle: 0,
        angVel: (this.rng() - 0.5) * 0.5,
        age: 0.5,
        squash: 0.34,
        justMerged: true,
      };
      spawned.push(merged);

      // Gentle radial nudge so newly enlarged fruits ease neighbors aside cleanly without launching stacks
      for (const other of this.state.fruits) {
        if (removeIds.has(other.id)) continue;
        const odx = other.x - clampedX;
        const ody = other.y - clampedY;
        const d = Math.hypot(odx, ody);
        const reach = spec.radius + other.radius + 36;
        if (d > 1 && d < reach) {
          const strength = ((reach - d) / reach) * 48;
          other.vx += (odx / d) * strength;
          other.vy += (ody / d) * strength - 8;
        }
      }

      if (scoreEnabled) {
        const pts = Math.round(spec.mergeScore * this.state.feverMultiplier);
        this.addScore(pts);
        this.state.hitstopTimer = Math.max(this.state.hitstopTimer, nextTier >= 6 ? 0.042 : 0.026);

        if (nextTier > this.state.highestTierThisRun) {
          this.state.highestTierThisRun = nextTier;
          if (nextTier > this.state.highestTierUnlocked) {
            this.state.highestTierUnlocked = nextTier;
          }
          if (nextTier >= 4) {
            this.events.push({ type: 'new-best-fruit', tier: nextTier });
          }
        }

        // Every 12 merges recharges a tactical Sacudir Caixote (up to max 2)
        if (this.state.shakesLeft < 2) {
          this.state.shakeCharge++;
          if (this.state.shakeCharge >= 12) {
            this.state.shakeCharge = 0;
            this.state.shakesLeft = Math.min(2, this.state.shakesLeft + 1);
            this.state.shakeRecharged = true;
          }
        } else {
          this.state.shakeCharge = 0;
        }

        this.events.push({
          type: 'merge',
          id: merged.id,
          tier: nextTier,
          x: clampedX,
          y: clampedY,
          points: pts,
          combo: this.state.comboCount,
          multiplier: this.state.feverMultiplier,
        });
      }
    }

    if (removeIds.size > 0) {
      this.state.fruits = this.state.fruits.filter((f) => !removeIds.has(f.id));
    }
    for (const s of spawned) {
      this.state.fruits.push(s);
    }
    if (scoreEnabled && removeIds.size > 0) {
      this.persistSave();
    }
  }

  private updateOverflowDanger(dt: number) {
    const anyOverflowing = this.state.fruits.some(
      (f) => f.age > 0.85 && f.y - f.radius < DANGER_Y && f.vy > -180,
    );

    if (anyOverflowing) {
      this.state.dangerTimer += dt;
      this.state.dangerRatio = Math.min(1, this.state.dangerTimer / OVERFLOW_GRACE_SEC);
      const bucket = Math.floor(this.state.dangerTimer * 2);
      if (bucket > this.lastDangerTickBucket) {
        this.lastDangerTickBucket = bucket;
        this.events.push({ type: 'danger-tick', ratio: this.state.dangerRatio });
      }
      if (this.state.dangerTimer >= OVERFLOW_GRACE_SEC) {
        this.triggerGameOver();
      }
    } else {
      this.state.dangerTimer = Math.max(0, this.state.dangerTimer - dt * 1.8);
      this.state.dangerRatio = Math.min(1, this.state.dangerTimer / OVERFLOW_GRACE_SEC);
      if (this.state.dangerTimer === 0) {
        this.lastDangerTickBucket = 0;
      }
    }
  }

  private addScore(points: number) {
    this.state.score += points;
    let dirty = false;
    if (this.state.score > this.state.bestScore) {
      this.state.bestScore = this.state.score;
      dirty = true;
    }
    if (this.state.mode === 'daily' && this.state.score > this.state.dailyBest) {
      this.state.dailyBest = this.state.score;
      dirty = true;
    }
    if (dirty) {
      this.persistSave();
    }
  }

  private persistSave() {
    const prev = this.store.load();
    const mergeDelta = Math.max(0, this.state.mergesThisRun - this.persistedMergesThisRun);
    this.persistedMergesThisRun = this.state.mergesThisRun;
    this.store.save({
      bestScore: Math.max(prev.bestScore, this.state.bestScore),
      dailyDate: this.state.dailyDate,
      dailyBest:
        prev.dailyDate === this.state.dailyDate
          ? Math.max(prev.dailyBest, this.state.dailyBest)
          : this.state.dailyBest,
      highestTierUnlocked: Math.max(prev.highestTierUnlocked, this.state.highestTierUnlocked),
      bestCombo: Math.max(prev.bestCombo, this.state.maxCombo),
      totalMerges: prev.totalMerges + mergeDelta,
    });
  }
}

export { FRUIT_SPECS };
