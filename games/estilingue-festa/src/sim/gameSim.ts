import { getDailySeed, hashFnv1a, type StorageLike, type VersionedStore } from '@galera/save';
import {
  clampAim,
  computeTrajectoryPreview,
  createBlockEntities,
  createPinataEntity,
  createProjectile,
  isPrimaryTarget,
  SLING_ORIGIN,
  stepPhysicsWorld,
  triggerProjectileSpecial,
  updatePinataPose,
  type AimState,
  type BlockEntity,
  type PhysicsEvent,
  type PinataEntity,
  type ProjectileEntity,
  type Vec3,
} from './physics';
import {
  MAX_SAFE_SCORE,
  mergeSaveData,
  QuermesseSaveCoordinator,
  type AtomicDurableBackend,
  type QuermesseSaveData,
  type WebLocksLike,
} from './save';
import { createStagePlan, DAILY_STAGE_COUNT, type AmmoKind, type StageBlueprint } from './stages';

export type GameMode = 'normal' | 'daily';
export type GamePhase = 'title' | 'playing' | 'stage_clear' | 'paused' | 'gameover' | 'victory';

export const DEFAULT_AIM: AimState = { yaw: 0, pitch: 0.08, power: 0.92 };
export const UNUSED_SHOT_BONUS = 500;
export const COMBO_QUERMESSE_BONUS = 500;

export interface StageClearSummary {
  stageIndex: number;
  stageName: string;
  stars: number;
  shotsUnused: number;
  shotBonus: number;
  pinataBonus: number;
  comboQuermesse: boolean;
}

export interface QuermesseState {
  phase: GamePhase;
  previousPhase: 'playing' | 'stage_clear';
  mode: GameMode;
  seed: number;
  dailyDate: string;
  dailyCode: string;

  score: number;
  bestScore: number;
  dailyBest: number;
  dailyBestStars: number;
  totalStars: number;
  stagesCleared: number;
  pinatasPoppedRun: number;
  comboCount: number;
  elapsedSec: number;

  stage: StageBlueprint;
  ammoRemaining: AmmoKind[];
  activeAmmo: AmmoKind | null;
  lastLaunchedAmmo: AmmoKind;
  shotsFiredInStage: number;
  shotCooldownSec: number;
  settleTimerSec: number;
  stageClearTimerSec: number;

  aim: AimState;
  isPulling: boolean;
  pullRatio: number;
  trajectory: Vec3[];

  projectiles: ProjectileEntity[];
  blocks: BlockEntity[];
  pinata: PinataEntity;

  targetsTotal: number;
  targetsRemaining: number;
  lastBanner: string;
  lastClear: StageClearSummary | null;
  runOutcome: 'ongoing' | 'cleared_daily' | 'out_of_ammo';
}

export type SimEvent =
  | PhysicsEvent
  | { type: 'launch'; kind: AmmoKind; aim: AimState }
  | { type: 'combo-quermesse'; bonus: number }
  | { type: 'stage-clear'; summary: StageClearSummary }
  | { type: 'gameover'; score: number; stars: number; victory: boolean }
  | { type: 'new-best'; score: number };

export interface QuermesseSimOptions {
  storage?: StorageLike;
  durableBackend?: AtomicDurableBackend | null;
  locks?: WebLocksLike | null;
  retryDelaysMs?: readonly number[];
  now?: () => Date;
  seed?: number;
}

export class QuermesseSim {
  readonly coordinator: QuermesseSaveCoordinator;
  readonly store: VersionedStore<QuermesseSaveData>;
  private readonly now: () => Date;
  private saveData: QuermesseSaveData;
  private nextProjectileId = { value: 1 };
  private qaAimCycle = 0;

  state: QuermesseState;

  constructor(options: QuermesseSimOptions = {}) {
    this.coordinator = new QuermesseSaveCoordinator({
      storage: options.storage,
      durableBackend: options.durableBackend,
      locks: options.locks,
      retryDelaysMs: options.retryDelaysMs,
      onCommitted: (committed) => {
        this.applyCommittedSave(committed);
      },
    });
    this.store = this.coordinator.store;
    this.now = options.now ?? (() => new Date());
    this.saveData = this.coordinator.loadSync();

    const daily = getDailySeed('galera-estilingue-festa', this.now());
    const initSeed = options.seed ?? daily.seed;
    const stage = createStagePlan('normal', initSeed, 1);
    const blocks = createBlockEntities(stage.blocks);
    const targetsTotal = blocks.filter((b) => isPrimaryTarget(b.kind)).length;
    const dailyBestToday = this.saveData.dailyDate === daily.dateKey ? this.saveData.dailyBest : 0;
    const dailyStarsToday = this.saveData.dailyDate === daily.dateKey ? this.saveData.dailyBestStars : 0;

    this.state = {
      phase: 'title',
      previousPhase: 'playing',
      mode: 'normal',
      seed: initSeed,
      dailyDate: daily.dateKey,
      dailyCode: daily.code,

      score: 0,
      bestScore: this.saveData.bestScore,
      dailyBest: dailyBestToday,
      dailyBestStars: dailyStarsToday,
      totalStars: 0,
      stagesCleared: 0,
      pinatasPoppedRun: 0,
      comboCount: 0,
      elapsedSec: 0,

      stage,
      ammoRemaining: stage.ammoQueue.slice(1),
      activeAmmo: stage.ammoQueue[0] ?? null,
      lastLaunchedAmmo: stage.ammoQueue[0] ?? 'espiga',
      shotsFiredInStage: 0,
      shotCooldownSec: 0,
      settleTimerSec: 0,
      stageClearTimerSec: 0,

      aim: { ...DEFAULT_AIM },
      isPulling: false,
      pullRatio: 0,
      trajectory: computeTrajectoryPreview(DEFAULT_AIM, stage.windX),

      projectiles: [],
      blocks,
      pinata: createPinataEntity(stage.pinata, 0),

      targetsTotal,
      targetsRemaining: targetsTotal,
      lastBanner: '',
      lastClear: null,
      runOutcome: 'ongoing',
    };
  }

  getSaveSnapshot(): QuermesseSaveData {
    return { ...this.saveData };
  }

  private applyCommittedSave(committed: QuermesseSaveData): void {
    this.saveData = mergeSaveData(this.saveData, committed);
    if (!this.state) return;
    this.state.bestScore = Math.max(this.state.bestScore, this.saveData.bestScore);
    if (this.saveData.dailyDate === this.state.dailyDate) {
      this.state.dailyBest = Math.max(this.state.dailyBest, this.saveData.dailyBest);
      this.state.dailyBestStars = Math.max(this.state.dailyBestStars, this.saveData.dailyBestStars);
    }
  }

  /**
   * Synchronizes high-water marks from storage (e.g., on cross-tab `storage` events).
   */
  syncFromStorage(): void {
    const fresh = this.store.load();
    this.applyCommittedSave(fresh);
  }

  async hydrateDurableSave(): Promise<QuermesseSaveData> {
    const merged = await this.coordinator.hydrate();
    this.applyCommittedSave(merged);
    return merged;
  }

  flushSaves(): Promise<void> {
    return this.coordinator.flush();
  }

  dispose(): void {
    this.coordinator.dispose();
  }

  start(mode: GameMode = 'normal', explicitSeed?: number): void {
    const daily = getDailySeed('galera-estilingue-festa', this.now());
    this.saveData = this.coordinator.enqueueUpdate(this.saveData, { deltaRuns: 1 });
    const seed =
      explicitSeed ??
      (mode === 'daily'
        ? daily.seed
        : hashFnv1a(`normal:${this.now().getTime()}:${this.saveData.totalRuns}`));

    this.qaAimCycle = 0;
    this.nextProjectileId.value = 1;

    this.state.phase = 'playing';
    this.state.previousPhase = 'playing';
    this.state.mode = mode;
    this.state.seed = seed;
    this.state.dailyDate = daily.dateKey;
    this.state.dailyCode = daily.code;
    this.state.score = 0;
    this.state.bestScore = this.saveData.bestScore;
    this.state.dailyBest = this.saveData.dailyDate === daily.dateKey ? this.saveData.dailyBest : 0;
    this.state.dailyBestStars = this.saveData.dailyDate === daily.dateKey ? this.saveData.dailyBestStars : 0;
    this.state.totalStars = 0;
    this.state.stagesCleared = 0;
    this.state.pinatasPoppedRun = 0;
    this.state.comboCount = 0;
    this.state.elapsedSec = 0;
    this.state.lastBanner = '';
    this.state.lastClear = null;
    this.state.runOutcome = 'ongoing';

    this.loadStage(1);
  }

  restart(): void {
    this.start(this.state.mode);
  }

  pause(): void {
    if (this.state.phase === 'playing' || this.state.phase === 'stage_clear') {
      this.state.previousPhase = this.state.phase;
      this.state.phase = 'paused';
    }
  }

  resume(): void {
    if (this.state.phase === 'paused') {
      this.state.phase = this.state.previousPhase;
    }
  }

  returnToTitle(): void {
    this.state.phase = 'title';
    this.state.isPulling = false;
    this.state.pullRatio = 0;
    this.loadStage(1);
  }

  private loadStage(stageIndex: number): void {
    const plan = createStagePlan(this.state.mode, this.state.seed, stageIndex);
    const blocks = createBlockEntities(plan.blocks);
    const targetsTotal = blocks.filter((b) => isPrimaryTarget(b.kind)).length;

    this.state.stage = plan;
    this.state.ammoRemaining = plan.ammoQueue.slice(1);
    this.state.activeAmmo = plan.ammoQueue[0] ?? null;
    this.state.lastLaunchedAmmo = plan.ammoQueue[0] ?? 'espiga';
    this.state.shotsFiredInStage = 0;
    this.state.shotCooldownSec = 0;
    this.state.settleTimerSec = 0;
    this.state.stageClearTimerSec = 0;
    this.state.projectiles = [];
    this.state.blocks = blocks;
    this.state.pinata = createPinataEntity(plan.pinata, this.state.elapsedSec);
    this.state.targetsTotal = targetsTotal;
    this.state.targetsRemaining = targetsTotal;
    this.state.aim = { ...DEFAULT_AIM };
    this.state.isPulling = false;
    this.state.pullRatio = 0;
    this.state.trajectory = computeTrajectoryPreview(this.state.aim, plan.windX);
  }

  setAim(partial: Partial<AimState>, pulling?: boolean): void {
    this.state.aim = clampAim({
      yaw: partial.yaw ?? this.state.aim.yaw,
      pitch: partial.pitch ?? this.state.aim.pitch,
      power: partial.power ?? this.state.aim.power,
    });
    if (pulling !== undefined) {
      this.state.isPulling = pulling;
      this.state.pullRatio = pulling ? this.state.aim.power : 0;
    }
    this.state.trajectory = computeTrajectoryPreview(this.state.aim, this.state.stage.windX);
  }

  adjustAim(dYaw: number, dPitch: number, dPower = 0): void {
    this.setAim({
      yaw: this.state.aim.yaw + dYaw,
      pitch: this.state.aim.pitch + dPitch,
      power: this.state.aim.power + dPower,
    });
  }

  /**
   * Computes a clean physical aim vector toward a specific world point (used by QA bot & quick-assist).
   */
  aimAtWorldPoint(tx: number, ty: number, tz: number, power = 0.92): void {
    const dx = tx - SLING_ORIGIN.x;
    const dz = Math.max(0.8, SLING_ORIGIN.z - tz);
    const horiz = Math.hypot(dx, dz);
    const speed = 13.5 + (27.5 - 13.5) * Math.max(0.35, Math.min(1, power));
    const flightT = horiz / Math.max(8, speed);
    // Compensate gravity and wind physically
    const compensatedX = dx - 0.5 * this.state.stage.windX * flightT * flightT;
    const compensatedY = ty - SLING_ORIGIN.y - 0.5 * -22 * flightT * flightT;
    const yaw = Math.atan2(compensatedX, dz);
    const pitch = Math.atan2(compensatedY, horiz);
    this.setAim({ yaw, pitch, power }, false);
  }

  canLaunch(): boolean {
    if (this.state.phase !== 'playing') return false;
    if (!this.state.activeAmmo) return false;
    if (this.state.shotCooldownSec > 0) return false;
    const anyFlight = this.state.projectiles.some((p) => p.active);
    return !anyFlight;
  }

  hasActiveSpecialCandidate(): boolean {
    return (
      this.state.phase === 'playing' &&
      this.state.projectiles.some((p) => p.active && !p.specialUsed && !p.isSubmunition && p.age >= 0.05)
    );
  }

  projectedStars(): number {
    const totalAmmo = this.state.stage.ammoQueue.length;
    const shots = Math.max(1, this.state.shotsFiredInStage);
    if (shots <= Math.max(2, totalAmmo - 3)) return 3;
    if (shots <= Math.max(3, totalAmmo - 1)) return 2;
    return 1;
  }

  private countRemainingTargets(): number {
    let count = 0;
    const blocks = this.state.blocks;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (!b.knocked && !b.destroyed && isPrimaryTarget(b.kind)) {
        count += 1;
      }
    }
    return count;
  }

  private completeStageIfCleared(): SimEvent[] {
    const remaining = this.countRemainingTargets();
    this.state.targetsRemaining = remaining;
    if (remaining > 0 || this.state.phase !== 'playing') return [];

    const shotsUnused = (this.state.activeAmmo ? 1 : 0) + this.state.ammoRemaining.length;
    const stars = this.projectedStars();
    const shotBonus = shotsUnused * UNUSED_SHOT_BONUS;
    const comboQuermesse = this.state.pinata.popped;
    const pinataBonus = comboQuermesse ? COMBO_QUERMESSE_BONUS : 0;

    this.state.score = Math.min(MAX_SAFE_SCORE, this.state.score + shotBonus + pinataBonus);
    this.state.totalStars += stars;
    this.state.stagesCleared += 1;

    const summary: StageClearSummary = {
      stageIndex: this.state.stage.index,
      stageName: this.state.stage.name,
      stars,
      shotsUnused,
      shotBonus,
      pinataBonus,
      comboQuermesse,
    };
    this.state.lastClear = summary;
    this.state.lastBanner = comboQuermesse
      ? 'COMBO QUERMESSE! FESTA COMPLETA!'
      : `BARRACA LIMPA! ${'★'.repeat(stars)}`;
    this.state.phase = 'stage_clear';
    this.state.stageClearTimerSec = 0;

    const out: SimEvent[] = [];
    if (comboQuermesse) {
      out.push({ type: 'combo-quermesse', bonus: pinataBonus });
    }
    out.push({ type: 'stage-clear', summary });
    out.push(...this.persistScores());
    return out;
  }

  launch(): SimEvent[] {
    if (!this.canLaunch() || !this.state.activeAmmo) return [];
    const kind = this.state.activeAmmo;
    const aim = clampAim(this.state.aim);
    const proj = createProjectile(this.nextProjectileId.value++, kind, aim);
    this.state.projectiles = [proj];
    this.state.lastLaunchedAmmo = kind;
    this.state.activeAmmo = this.state.ammoRemaining.shift() ?? null;
    this.state.shotsFiredInStage += 1;
    this.state.shotCooldownSec = 0.25;
    this.state.settleTimerSec = 0;
    this.state.isPulling = false;
    this.state.pullRatio = 0;
    this.state.comboCount = 0;
    return [{ type: 'launch', kind, aim }];
  }

  triggerSpecial(): SimEvent[] {
    if (this.state.phase !== 'playing') return [];
    const events: PhysicsEvent[] = [];
    const ok = triggerProjectileSpecial(
      this.state.projectiles,
      this.nextProjectileId,
      this.state.blocks,
      this.state.pinata,
      events,
    );
    if (!ok) return [];
    const applied = this.applyPhysicsEvents(events);
    const clearEvs = this.completeStageIfCleared();
    return clearEvs.length > 0 ? [...applied, ...clearEvs] : applied;
  }

  fireOrSpecial(): SimEvent[] {
    if (this.state.phase === 'stage_clear') {
      return this.advanceFromStageClear();
    }
    if (this.hasActiveSpecialCandidate()) {
      return this.triggerSpecial();
    }
    return this.launch();
  }

  advanceFromStageClear(): SimEvent[] {
    if (this.state.phase !== 'stage_clear') return [];
    if (this.state.mode === 'daily' && this.state.stage.index >= DAILY_STAGE_COUNT) {
      return this.finishRun('cleared_daily');
    }
    this.state.phase = 'playing';
    this.state.lastBanner = '';
    this.loadStage(this.state.stage.index + 1);
    return [];
  }

  triggerGameOver(): SimEvent[] {
    if (this.state.phase === 'title' || this.state.phase === 'gameover' || this.state.phase === 'victory') {
      return [];
    }
    return this.finishRun('out_of_ammo');
  }

  private finishRun(outcome: 'cleared_daily' | 'out_of_ammo'): SimEvent[] {
    const victory = outcome === 'cleared_daily';
    this.state.runOutcome = outcome;
    this.state.phase = 'gameover';
    this.state.isPulling = false;
    this.state.pullRatio = 0;
    const extraEvents = this.persistScores();
    return [
      ...extraEvents,
      { type: 'gameover', score: this.state.score, stars: this.state.totalStars, victory },
    ];
  }

  private persistScores(deltaPinatas = 0): SimEvent[] {
    const events: SimEvent[] = [];
    const isDaily = this.state.mode === 'daily';
    const prevRecord = isDaily
      ? this.saveData.dailyDate === this.state.dailyDate
        ? this.saveData.dailyBest
        : 0
      : this.saveData.bestScore;

    // Strictly isolate normal records (bestScore/bestStars/bestStage) from daily records (dailyDate/dailyBest/dailyBestStars).
    // Shared lifetime counters (deltaPinatas, totalRuns) apply across both modes.
    this.saveData = this.coordinator.enqueueUpdate(
      this.saveData,
      isDaily
        ? {
            deltaPinatas,
            dailyDate: this.state.dailyDate,
            dailyBest: this.state.score,
            dailyBestStars: Math.min(15, this.state.totalStars),
          }
        : {
            bestScore: this.state.score,
            bestStars: this.state.totalStars,
            bestStage: this.state.stagesCleared,
            deltaPinatas,
          },
    );
    this.state.bestScore = this.saveData.bestScore;
    if (this.saveData.dailyDate === this.state.dailyDate) {
      this.state.dailyBest = this.saveData.dailyBest;
      this.state.dailyBestStars = this.saveData.dailyBestStars;
    }
    const nextRecord = isDaily ? this.state.dailyBest : this.state.bestScore;
    if (nextRecord > prevRecord) {
      events.push({ type: 'new-best', score: nextRecord });
    }
    return events;
  }

  private applyPhysicsEvents(physEvents: PhysicsEvent[]): SimEvent[] {
    const out: SimEvent[] = [...physEvents];
    let scoreChanged = false;
    let pinatasDelta = 0;

    for (const ev of physEvents) {
      if (ev.type === 'knockdown') {
        this.state.comboCount += 1;
        const comboBonus = this.state.comboCount >= 3 ? (this.state.comboCount - 2) * 50 : 0;
        this.state.score = Math.min(MAX_SAFE_SCORE, this.state.score + ev.points + comboBonus);
        scoreChanged = true;
      } else if (ev.type === 'pinata-pop') {
        this.state.score = Math.min(MAX_SAFE_SCORE, this.state.score + ev.points);
        this.state.pinatasPoppedRun += 1;
        this.state.lastBanner = 'PIÑATA ESTOURADA! +750';
        pinatasDelta += 1;
        scoreChanged = true;
      }
    }

    if (scoreChanged || pinatasDelta > 0) {
      out.push(...this.persistScores(pinatasDelta));
    }
    return out;
  }

  /**
   * Drives deterministic QA / assistive stepInput while still exercising authentic aim + ballistic launch + mid-air special.
   */
  stepInput(input: { dx?: number; dy?: number; action?: string } = {}): SimEvent[] {
    if (this.state.phase === 'stage_clear') {
      return this.advanceFromStageClear();
    }
    if (this.state.phase !== 'playing') return [];

    const events: SimEvent[] = [];

    if (this.hasActiveSpecialCandidate() && input.action === 'primary') {
      events.push(...this.triggerSpecial());
      return events;
    }

    // Aim cleanly toward remaining standing primary target or swinging piñata when firing
    if (input.action === 'primary' && this.canLaunch()) {
      const standing = this.state.blocks.filter((b) => !b.destroyed && !b.knocked && isPrimaryTarget(b.kind));
      const barrel = this.state.blocks.find((b) => !b.destroyed && !b.knocked && b.kind === 'barrel');
      this.qaAimCycle += 1;

      if (!this.state.pinata.popped && this.qaAimCycle % 4 === 0) {
        this.aimAtWorldPoint(this.state.pinata.x, this.state.pinata.y, this.state.pinata.z, 0.94);
      } else if (barrel && this.qaAimCycle % 2 === 0) {
        this.aimAtWorldPoint(barrel.x, barrel.y, barrel.z, 0.92);
      } else if (standing.length > 0) {
        const pick = standing[this.qaAimCycle % standing.length];
        this.aimAtWorldPoint(pick.x, pick.y, pick.z, 0.93);
      } else {
        this.adjustAim((input.dx ?? 0) * 0.08, (input.dy ?? 0) * 0.05);
      }
      events.push(...this.launch());
      return events;
    }

    if (input.dx || input.dy) {
      this.adjustAim((input.dx ?? 0) * 0.06, -(input.dy ?? 0) * 0.04);
    }
    return events;
  }

  step(dtRaw: number): SimEvent[] {
    const dt = Math.min(Math.max(Number.isFinite(dtRaw) ? dtRaw : 0, 0), 0.05);
    if (dt === 0) return [];

    // Animate swinging piñata on title screen too for vibrant Frame 0 life!
    if (this.state.phase === 'title') {
      this.state.elapsedSec += dt;
      updatePinataPose(this.state.pinata, this.state.elapsedSec);
      return [];
    }

    if (this.state.phase === 'stage_clear') {
      this.state.elapsedSec += dt;
      this.state.stageClearTimerSec += dt;
      updatePinataPose(this.state.pinata, this.state.elapsedSec);
      if (this.state.stageClearTimerSec >= 1.55) {
        return this.advanceFromStageClear();
      }
      return [];
    }

    if (this.state.phase !== 'playing') return [];

    this.state.elapsedSec += dt;
    this.state.shotCooldownSec = Math.max(0, this.state.shotCooldownSec - dt);

    const physEvents = stepPhysicsWorld(
      dt,
      this.state.stage.windX,
      this.state.projectiles,
      this.state.blocks,
      this.state.pinata,
      this.state.elapsedSec,
    );
    const events = physEvents.length > 0 ? this.applyPhysicsEvents(physEvents) : [];

    // Check stage clear without hot-loop filter allocations
    const clearEvs = this.completeStageIfCleared();
    if (clearEvs.length > 0) {
      return events.length > 0 ? [...events, ...clearEvs] : clearEvs;
    }

    // Check out-of-ammo settle -> game over
    let anyProjectileActive = false;
    for (let i = 0; i < this.state.projectiles.length; i++) {
      if (this.state.projectiles[i].active) {
        anyProjectileActive = true;
        break;
      }
    }
    let anyBlockMoving = false;
    for (let i = 0; i < this.state.blocks.length; i++) {
      const b = this.state.blocks[i];
      if (!b.destroyed && !b.resting && Math.hypot(b.vx, b.vy, b.vz) > 0.75) {
        anyBlockMoving = true;
        break;
      }
    }

    if (!this.state.activeAmmo && this.state.ammoRemaining.length === 0 && !anyProjectileActive) {
      if (!anyBlockMoving) {
        this.state.settleTimerSec += dt;
      } else {
        this.state.settleTimerSec += dt * 0.35;
      }
      if (this.state.settleTimerSec >= 1.1) {
        events.push(...this.finishRun('out_of_ammo'));
      }
    }

    return events;
  }
}
