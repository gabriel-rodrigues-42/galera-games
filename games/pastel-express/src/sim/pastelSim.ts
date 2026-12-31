import {
  clampInt,
  createMulberry32,
  createVersionedStore,
  getDailySeed,
  isIsoDateKey,
  type StorageLike,
  type VersionedStore,
} from '@galera/save';
import {
  CUSTOMER_IDS,
  CUSTOMER_SPECS,
  FILLING_IDS,
  FILLING_SPECS,
  computeShiftGrade,
  getWaveSpec,
  gradeToRank,
  type CustomerId,
  type FillingId,
  type ShiftGrade,
} from './recipes';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type GameMode = 'normal' | 'daily';
export type FryerVisualState = 'empty' | 'frying' | 'golden' | 'done' | 'burnt';
export type CustomerMood = 'happy' | 'waiting' | 'urgent';

export const FRYER_SLOTS = 3;
export const RACK_SLOTS = 2;
export const CUSTOMER_SLOTS = 3;
export const MAX_DRINKS = 2;
export const MAX_HEARTS = 3;
export const NORMAL_SHIFT_SEC = 90;
export const DAILY_SHIFT_SEC = 120;
export const GOLDEN_MIN = 0.72;
export const GOLDEN_MAX = 0.92;
export const DONE_MAX = 1.0;
export const DRINK_BREW_SEC = 0.95;
export const MAX_SAFE_SCORE = 999_999_999;
export const MAX_DAILY_HISTORY = 14;

export interface FryerSlot {
  index: number;
  state: FryerVisualState;
  filling: FillingId | null;
  progress: number;
  fryDuration: number;
}

export interface RackItem {
  id: number;
  filling: FillingId;
  golden: boolean;
}

export interface DrinkPressState {
  brewing: boolean;
  progress: number;
  readyCups: number;
}

export interface CustomerOrder {
  id: number;
  slot: number;
  customerId: CustomerId;
  filling: FillingId;
  wantsDrink: boolean;
  pastelServed: boolean;
  drinkServed: boolean;
  pastelGolden: boolean;
  patience: number;
  maxPatience: number;
  arrivalAge: number;
  mood: CustomerMood;
}

export interface PastelSaveData {
  bestScore: number;
  bestCombo: number;
  bestServed: number;
  bestGolden: number;
  bestGradeRank: number;
  dailyDate: string;
  dailyBest: number;
  dailyBests: Record<string, number>;
}

export interface PastelState {
  phase: GamePhase;
  mode: GameMode;
  seed: number;
  dailyDate: string;
  dailyCode: string;

  score: number;
  bestScore: number;
  dailyBest: number;
  elapsedSec: number;
  shiftDurationSec: number;
  timeLeftSec: number;

  wave: number;
  waveLabel: string;
  tempoScale: number;

  hearts: number;
  maxHearts: number;
  combo: number;
  maxCombo: number;
  feverMultiplier: number;
  goldenStreak: number;
  servedCount: number;
  goldenCount: number;
  drinksServed: number;
  burntCount: number;
  lostCustomers: number;
  grade: ShiftGrade;
  endReason: 'time' | 'reputation' | null;

  focusedCustomerSlot: number;
  fryers: FryerSlot[];
  rack: RackItem[];
  drinkPress: DrinkPressState;
  customers: (CustomerOrder | null)[];
  nextSpawnTimer: number;
  hitstopTimer: number;
}

export type PastelSimEvent =
  | { type: 'shift-start'; mode: GameMode; dailyCode: string }
  | { type: 'wave-up'; wave: number; label: string }
  | { type: 'drop-fryer'; slot: number; filling: FillingId }
  | { type: 'fryer-golden'; slot: number; filling: FillingId }
  | { type: 'fryer-burnt'; slot: number; filling: FillingId }
  | { type: 'pull-to-rack'; slot: number; filling: FillingId; golden: boolean }
  | { type: 'discard-burnt'; slot: number }
  | { type: 'drink-start' }
  | { type: 'drink-ready'; readyCups: number }
  | { type: 'customer-arrive'; slot: number; customerId: CustomerId; filling: FillingId; wantsDrink: boolean }
  | { type: 'partial-serve'; slot: number; item: 'pastel' | 'drink'; golden: boolean }
  | {
      type: 'order-complete';
      slot: number;
      customerId: CustomerId;
      filling: FillingId;
      points: number;
      golden: boolean;
      hadDrink: boolean;
      combo: number;
      multiplier: number;
    }
  | { type: 'customer-angry'; slot: number; customerId: CustomerId; heartsLeft: number }
  | { type: 'invalid-action'; reason: string }
  | { type: 'new-best'; score: number }
  | { type: 'gameover'; score: number; grade: ShiftGrade; reason: 'time' | 'reputation' };

function normalizeDailyBests(
  rawMap: unknown,
  legacyDate: unknown,
  legacyBest: unknown,
): { dailyBests: Record<string, number>; dailyDate: string; dailyBest: number } {
  const merged = new Map<string, number>();

  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const [key, val] of Object.entries(rawMap as Record<string, unknown>)) {
      if (!isIsoDateKey(key)) continue;
      const clamped = clampInt(val, 0, MAX_SAFE_SCORE, 0);
      if (clamped > 0) {
        merged.set(key, Math.max(merged.get(key) ?? 0, clamped));
      }
    }
  }

  if (isIsoDateKey(legacyDate)) {
    const clamped = clampInt(legacyBest, 0, MAX_SAFE_SCORE, 0);
    if (clamped > 0) {
      merged.set(legacyDate, Math.max(merged.get(legacyDate) ?? 0, clamped));
    }
  }

  const sortedKeys = Array.from(merged.keys())
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .slice(0, MAX_DAILY_HISTORY);

  const dailyBests: Record<string, number> = {};
  for (const k of sortedKeys) {
    dailyBests[k] = merged.get(k)!;
  }

  const latestDate = sortedKeys[0] ?? '';
  const latestBest = latestDate ? dailyBests[latestDate] : 0;
  return { dailyBests, dailyDate: latestDate, dailyBest: latestBest };
}

/**
 * Pure join-semilattice (CRDT) merge for save snapshots.
 * Associative, commutative, and idempotent: older UTC dates can never overwrite newer
 * daily records and concurrent writes never lose higher scores.
 */
export function mergePastelSaveData(a: PastelSaveData, b: PastelSaveData): PastelSaveData {
  const combined: Record<string, number> = {};
  for (const [k, v] of Object.entries(a.dailyBests)) {
    if (isIsoDateKey(k) && v > 0) combined[k] = Math.max(combined[k] ?? 0, clampInt(v, 0, MAX_SAFE_SCORE, 0));
  }
  for (const [k, v] of Object.entries(b.dailyBests)) {
    if (isIsoDateKey(k) && v > 0) combined[k] = Math.max(combined[k] ?? 0, clampInt(v, 0, MAX_SAFE_SCORE, 0));
  }
  const normalized = normalizeDailyBests(combined, a.dailyDate, a.dailyBest);
  const normalizedB = normalizeDailyBests(normalized.dailyBests, b.dailyDate, b.dailyBest);

  return {
    bestScore: Math.max(
      clampInt(a.bestScore, 0, MAX_SAFE_SCORE, 0),
      clampInt(b.bestScore, 0, MAX_SAFE_SCORE, 0),
    ),
    bestCombo: Math.max(clampInt(a.bestCombo, 0, 999, 0), clampInt(b.bestCombo, 0, 999, 0)),
    bestServed: Math.max(clampInt(a.bestServed, 0, 9999, 0), clampInt(b.bestServed, 0, 9999, 0)),
    bestGolden: Math.max(clampInt(a.bestGolden, 0, 9999, 0), clampInt(b.bestGolden, 0, 9999, 0)),
    bestGradeRank: Math.max(clampInt(a.bestGradeRank, 0, 4, 0), clampInt(b.bestGradeRank, 0, 4, 0)),
    dailyDate: normalizedB.dailyDate,
    dailyBest: normalizedB.dailyBest,
    dailyBests: normalizedB.dailyBests,
  };
}

export const SAVE_STORAGE_KEY = 'galera.pastel-express.v1';
const WRITER_KEY_PREFIX = `${SAVE_STORAGE_KEY}:tab:`;
const LOCK_NAME = `${SAVE_STORAGE_KEY}:lock`;
const MAX_RETRY_ATTEMPTS = 5;
const BASE_RETRY_MS = 150;

export interface EnumerableStorageLike extends StorageLike {
  readonly length?: number;
  key?(index: number): string | null;
}

export interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T> | T): Promise<T>;
}

const memoryWriterKeyIndex = new WeakMap<StorageLike, Set<string>>();
let writerCounter = 0;

function createWriterId(): string {
  writerCounter += 1;
  try {
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      typeof globalThis.crypto.randomUUID === 'function'
    ) {
      return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 24);
    }
  } catch {
    /* fallback when crypto.randomUUID is unavailable */
  }
  const r1 = Math.floor(Math.random() * 0xffffffff).toString(36);
  const r2 = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `w${Date.now().toString(36)}_${writerCounter}_${r1}${r2}`;
}

function getDefaultStorageSafe(): EnumerableStorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage as unknown as EnumerableStorageLike;
    }
  } catch {
    /* blocked in private mode / sandbox */
  }
  return null;
}

function getDefaultLocksSafe(): LockManagerLike | null {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.locks &&
      typeof navigator.locks.request === 'function'
    ) {
      return navigator.locks as unknown as LockManagerLike;
    }
  } catch {
    /* Web Locks API unavailable */
  }
  return null;
}

function recordWriterKey(storage: StorageLike, key: string) {
  let set = memoryWriterKeyIndex.get(storage);
  if (!set) {
    set = new Set<string>();
    memoryWriterKeyIndex.set(storage, set);
  }
  set.add(key);
}

function listWriterKeys(storage: EnumerableStorageLike): { ok: true; keys: string[] } | { ok: false } {
  const keys = new Set<string>();
  const indexed = memoryWriterKeyIndex.get(storage);
  if (indexed) {
    for (const k of indexed) keys.add(k);
  }
  try {
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const len = storage.length;
      for (let i = 0; i < len; i++) {
        const k = storage.key(i);
        if (typeof k === 'string' && k.startsWith(WRITER_KEY_PREFIX)) {
          keys.add(k);
        }
      }
    }
    return { ok: true, keys: Array.from(keys) };
  } catch {
    return { ok: false };
  }
}

export interface PastelSaveStore extends VersionedStore<PastelSaveData> {
  readJoined(): { ok: true; data: PastelSaveData } | { ok: false };
  writeSlot(writerId: string, state: PastelSaveData): boolean;
  writeCanonical(state: PastelSaveData): boolean;
  reclaimDominatedSlots(excludeWriterId: string, dominatedBy: PastelSaveData): number;
}

export function createPastelSaveStore(storage?: EnumerableStorageLike): PastelSaveStore {
  const resolveStorage = (): EnumerableStorageLike | null => storage ?? getDefaultStorageSafe();

  const base = createVersionedStore<PastelSaveData>({
    key: SAVE_STORAGE_KEY,
    version: 1,
    storage,
    defaultState: () => ({
      bestScore: 0,
      bestCombo: 0,
      bestServed: 0,
      bestGolden: 0,
      bestGradeRank: 0,
      dailyDate: '',
      dailyBest: 0,
      dailyBests: {},
    }),
    sanitize: (raw) => {
      const daily = normalizeDailyBests(raw.dailyBests, raw.dailyDate, raw.dailyBest);
      return {
        bestScore: clampInt(raw.bestScore, 0, MAX_SAFE_SCORE, 0),
        bestCombo: clampInt(raw.bestCombo, 0, 999, 0),
        bestServed: clampInt(raw.bestServed, 0, 9999, 0),
        bestGolden: clampInt(raw.bestGolden, 0, 9999, 0),
        bestGradeRank: clampInt(raw.bestGradeRank, 0, 4, 0),
        dailyDate: daily.dailyDate,
        dailyBest: daily.dailyBest,
        dailyBests: daily.dailyBests,
      };
    },
  });

  const readJoined = (): { ok: true; data: PastelSaveData } | { ok: false } => {
    const target = resolveStorage();
    if (!target) return { ok: false };
    try {
      const canonicalRaw = target.getItem(SAVE_STORAGE_KEY);
      let joined = base.parse(canonicalRaw);

      const writerList = listWriterKeys(target);
      if (!writerList.ok) return { ok: false };

      for (const wk of writerList.keys) {
        const wRaw = target.getItem(wk);
        if (wRaw !== null) {
          joined = mergePastelSaveData(joined, base.parse(wRaw));
        }
      }
      return { ok: true, data: joined };
    } catch {
      return { ok: false };
    }
  };

  const writeSlot = (writerId: string, state: PastelSaveData): boolean => {
    const target = resolveStorage();
    if (!target) return false;
    const slotKey = `${WRITER_KEY_PREFIX}${writerId}`;
    try {
      target.setItem(slotKey, JSON.stringify({ _v: 1, data: state }));
      recordWriterKey(target, slotKey);
      return true;
    } catch {
      return false;
    }
  };

  const writeCanonical = (state: PastelSaveData): boolean => {
    return base.save(state);
  };

  const reclaimDominatedSlots = (excludeWriterId: string, dominatedBy: PastelSaveData): number => {
    const target = resolveStorage();
    if (!target) return 0;
    const listed = listWriterKeys(target);
    if (!listed.ok) return 0;
    const excludeKey = `${WRITER_KEY_PREFIX}${excludeWriterId}`;
    let removed = 0;
    for (const wk of listed.keys) {
      if (wk === excludeKey) continue;
      try {
        const raw = target.getItem(wk);
        if (raw === null) continue;
        const parsed = base.parse(raw);
        const joined = mergePastelSaveData(dominatedBy, parsed);
        // Only remove if every single field & dailyBest of parsed is already subsumed by dominatedBy
        const sameScalar =
          joined.bestScore === dominatedBy.bestScore &&
          joined.bestCombo === dominatedBy.bestCombo &&
          joined.bestServed === dominatedBy.bestServed &&
          joined.bestGolden === dominatedBy.bestGolden &&
          joined.bestGradeRank === dominatedBy.bestGradeRank &&
          joined.dailyDate === dominatedBy.dailyDate &&
          joined.dailyBest === dominatedBy.dailyBest;
        const sameDaily =
          sameScalar &&
          Object.keys(joined.dailyBests).length === Object.keys(dominatedBy.dailyBests).length &&
          Object.keys(joined.dailyBests).every((k) => joined.dailyBests[k] === dominatedBy.dailyBests[k]);
        if (sameDaily) {
          target.removeItem(wk);
          memoryWriterKeyIndex.get(target)?.delete(wk);
          removed++;
        }
      } catch {
        /* ignore unreadable slot during reclaim */
      }
    }
    return removed;
  };

  return {
    parse: base.parse,
    readJoined,
    writeSlot,
    writeCanonical,
    reclaimDominatedSlots,
    load() {
      const res = readJoined();
      return res.ok ? res.data : base.parse(null);
    },
    save(state: PastelSaveData) {
      return writeCanonical(state);
    },
    reset() {
      const target = resolveStorage();
      if (target) {
        const listed = listWriterKeys(target);
        if (listed.ok) {
          for (const wk of listed.keys) {
            try {
              target.removeItem(wk);
            } catch {
              /* ignore cleanup errors */
            }
          }
        }
        memoryWriterKeyIndex.delete(target);
      }
      return base.reset();
    },
  };
}

export interface PastelSimOptions {
  storage?: EnumerableStorageLike;
  locks?: LockManagerLike | null;
  writerId?: string;
  now?: () => Date;
  seed?: number;
}

function makeEmptyFryers(): FryerSlot[] {
  return Array.from({ length: FRYER_SLOTS }, (_, index) => ({
    index,
    state: 'empty' as const,
    filling: null,
    progress: 0,
    fryDuration: 3.0,
  }));
}

function computeComboMultiplier(combo: number): number {
  const steps = Math.min(Math.max(combo - 1, 0), 8);
  return Number((1 + steps * 0.25).toFixed(2));
}

export class PastelSim {
  private readonly store: PastelSaveStore;
  private readonly locks: LockManagerLike | null;
  private readonly writerId: string;
  private readonly nowFn: () => Date;
  private readonly fixedSeed?: number;
  private rng: () => number;
  private saveData: PastelSaveData;
  private nextEntityId = 1;
  private announcedNewBest = false;
  private pendingPersist = false;
  private retryAttempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lockWriteChain: Promise<void> = Promise.resolve();
  private disposed = false;

  state: PastelState;

  constructor(options: PastelSimOptions = {}) {
    this.store = createPastelSaveStore(options.storage);
    this.locks = options.locks === undefined ? getDefaultLocksSafe() : options.locks;
    this.writerId = options.writerId ?? createWriterId();
    this.nowFn = options.now ?? (() => new Date());
    this.fixedSeed = options.seed;
    const initialRead = this.store.readJoined();
    this.saveData = initialRead.ok ? initialRead.data : this.store.parse(null);

    const daily = getDailySeed('pastel-express', this.nowFn());
    const initSeed = this.fixedSeed ?? daily.seed;
    this.rng = createMulberry32(initSeed);

    const todayDailyBest = this.saveData.dailyBests[daily.dateKey] ?? 0;

    this.state = {
      phase: 'title',
      mode: 'normal',
      seed: initSeed,
      dailyDate: daily.dateKey,
      dailyCode: daily.code,

      score: 0,
      bestScore: this.saveData.bestScore,
      dailyBest: todayDailyBest,
      elapsedSec: 0,
      shiftDurationSec: NORMAL_SHIFT_SEC,
      timeLeftSec: NORMAL_SHIFT_SEC,

      wave: 1,
      waveLabel: 'Manhã Calma',
      tempoScale: 1.0,

      hearts: MAX_HEARTS,
      maxHearts: MAX_HEARTS,
      combo: 0,
      maxCombo: 0,
      feverMultiplier: 1.0,
      goldenStreak: 0,
      servedCount: 0,
      goldenCount: 0,
      drinksServed: 0,
      burntCount: 0,
      lostCustomers: 0,
      grade: 'C',
      endReason: null,

      focusedCustomerSlot: 0,
      fryers: makeEmptyFryers(),
      rack: [],
      drinkPress: { brewing: false, progress: 0, readyCups: 0 },
      customers: [null, null, null],
      nextSpawnTimer: 1.2,
      hitstopTimer: 0,
    };
  }

  getSaveData(): PastelSaveData {
    return {
      ...this.saveData,
      dailyBests: { ...this.saveData.dailyBests },
    };
  }

  hasPendingPersist(): boolean {
    return this.pendingPersist;
  }

  dispose() {
    this.disposed = true;
    this.clearRetryTimer();
  }

  private clearRetryTimer() {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleRetryPersist() {
    if (this.disposed || this.retryTimer !== null || this.retryAttempts >= MAX_RETRY_ATTEMPTS) {
      return;
    }
    const delayMs = BASE_RETRY_MS * 2 ** this.retryAttempts;
    this.retryAttempts += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.disposed || !this.pendingPersist) return;
      this.flushPendingSave();
    }, delayMs);
  }

  private isEqualSave(a: PastelSaveData, b: PastelSaveData): boolean {
    if (
      a.bestScore !== b.bestScore ||
      a.bestCombo !== b.bestCombo ||
      a.bestServed !== b.bestServed ||
      a.bestGolden !== b.bestGolden ||
      a.bestGradeRank !== b.bestGradeRank ||
      a.dailyDate !== b.dailyDate ||
      a.dailyBest !== b.dailyBest
    ) {
      return false;
    }
    const keysA = Object.keys(a.dailyBests);
    const keysB = Object.keys(b.dailyBests);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (a.dailyBests[k] !== b.dailyBests[k]) return false;
    }
    return true;
  }

  /**
   * Executes a single read-merge-write pass with zero blind overwrites:
   * 1. Fails closed on any read error (never writes over unreadable storage).
   * 2. Persists our monotonic per-writer CRDT slot first and verifies it succeeded.
   *    If slot write fails near quota:
   *    - Under an exclusive Web Lock (`underLock === true`), safely reclaims strictly
   *      dominated stale slots and retries `writeSlot()`.
   *    - Without a durable slot (`!slotOk`), refuses to report committed and refuses to
   *      issue an unguarded canonical write outside a Web Lock, retaining `pendingPersist`
   *      until durable reconciliation succeeds.
   * 3. Re-reads all slots + canonical immediately before writing canonical, then
   *    re-verifies post-write and reconciles if an interleaved write raised any field.
   */
  private commitJoinedSync(underLock = false): { committed: boolean; priorDiskBest: number } {
    const read1 = this.store.readJoined();
    if (!read1.ok) {
      return { committed: false, priorDiskBest: this.saveData.bestScore };
    }

    const priorDiskBest = read1.data.bestScore;
    let merged = mergePastelSaveData(read1.data, this.saveData);
    this.saveData = merged;

    // 1. Persist our non-colliding per-writer CRDT slot first (never ignore failure!)
    let slotOk = this.store.writeSlot(this.writerId, merged);
    if (!slotOk && underLock) {
      // Safe under exclusive Web Lock: ensure canonical holds the join, reclaim dominated
      // stale slots to free quota, and retry our slot write.
      if (this.store.writeCanonical(merged)) {
        const reclaimed = this.store.reclaimDominatedSlots(this.writerId, merged);
        if (reclaimed > 0) {
          slotOk = this.store.writeSlot(this.writerId, merged);
        }
      }
    }
    if (!slotOk) {
      // Do NOT perform an unguarded canonical write or clear pendingPersist when slot write failed.
      this.state.bestScore = this.saveData.bestScore;
      this.state.dailyBest = this.saveData.dailyBests[this.state.dailyDate] ?? 0;
      return { committed: false, priorDiskBest };
    }

    // 2. Bounded read-merge-write + post-write reconciliation loop for canonical key
    let canonicalOk = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const preRead = this.store.readJoined();
      if (!preRead.ok) {
        return { committed: false, priorDiskBest };
      }
      merged = mergePastelSaveData(preRead.data, this.saveData);
      this.saveData = merged;

      if (!this.store.writeCanonical(merged)) {
        return { committed: false, priorDiskBest };
      }
      // Keep writer slot durably synchronized with the merged join
      if (!this.store.writeSlot(this.writerId, merged)) {
        return { committed: false, priorDiskBest };
      }

      const postRead = this.store.readJoined();
      if (!postRead.ok) {
        return { committed: false, priorDiskBest };
      }
      const reconciled = mergePastelSaveData(postRead.data, merged);
      this.saveData = reconciled;
      if (this.isEqualSave(reconciled, merged)) {
        canonicalOk = true;
        break;
      }
    }

    this.state.bestScore = this.saveData.bestScore;
    this.state.dailyBest = this.saveData.dailyBests[this.state.dailyDate] ?? 0;
    return { committed: canonicalOk, priorDiskBest };
  }

  /**
   * Synchronizes with external storage changes (e.g. another tab's `storage` event)
   * and flushes any deferred save once transient errors recover.
   */
  flushPendingSave(): boolean {
    if (this.disposed) return false;
    if (this.locks) {
      const quickRead = this.store.readJoined();
      if (!quickRead.ok) {
        this.pendingPersist = true;
        this.scheduleRetryPersist();
        return false;
      }
      this.saveData = mergePastelSaveData(quickRead.data, this.saveData);
      this.state.bestScore = this.saveData.bestScore;
      this.state.dailyBest = this.saveData.dailyBests[this.state.dailyDate] ?? 0;
      this.pendingPersist = true;
      this.store.writeSlot(this.writerId, this.saveData);
      this.enqueueLockedReconcile();
      return true;
    }
    const res = this.commitJoinedSync(false);
    if (res.committed) {
      this.pendingPersist = false;
      this.retryAttempts = 0;
      this.clearRetryTimer();
      return true;
    }
    this.pendingPersist = true;
    this.scheduleRetryPersist();
    return false;
  }

  syncFromStorage(): boolean {
    const read = this.store.readJoined();
    if (!read.ok) return false;
    this.saveData = mergePastelSaveData(this.saveData, read.data);
    this.state.bestScore = this.saveData.bestScore;
    this.state.dailyBest = this.saveData.dailyBests[this.state.dailyDate] ?? 0;
    if (this.pendingPersist) {
      this.flushPendingSave();
    }
    return true;
  }

  private enqueueLockedReconcile() {
    if (!this.locks || this.disposed) return;
    const locks = this.locks;
    this.lockWriteChain = this.lockWriteChain
      .then(() =>
        locks.request(LOCK_NAME, () => {
          if (this.disposed) return;
          const res = this.commitJoinedSync(true);
          if (res.committed) {
            this.pendingPersist = false;
            this.retryAttempts = 0;
            this.clearRetryTimer();
          } else {
            this.pendingPersist = true;
            this.scheduleRetryPersist();
          }
        }),
      )
      .catch(() => {
        if (this.disposed) return;
        const res = this.commitJoinedSync(false);
        if (res.committed) {
          this.pendingPersist = false;
          this.retryAttempts = 0;
          this.clearRetryTimer();
        } else {
          this.pendingPersist = true;
          this.scheduleRetryPersist();
        }
      });
  }

  whenPersistSettled(): Promise<void> {
    return this.lockWriteChain;
  }

  private persistProgress(isFinal = false): number {
    const priorMemoryBest = this.saveData.bestScore;
    // Fresh save progress gets a fresh bounded retry budget even after a prior exhausted outage
    this.retryAttempts = 0;

    const candidateDailyBests: Record<string, number> = { ...this.saveData.dailyBests };
    if (this.state.mode === 'daily' && this.state.score > 0 && isIsoDateKey(this.state.dailyDate)) {
      candidateDailyBests[this.state.dailyDate] = Math.max(
        candidateDailyBests[this.state.dailyDate] ?? 0,
        this.state.score,
      );
    }

    const gradeRank = isFinal ? gradeToRank(this.state.grade) : 0;
    const normalized = normalizeDailyBests(candidateDailyBests, '', 0);

    const candidate: PastelSaveData = {
      bestScore: Math.max(this.saveData.bestScore, this.state.score),
      bestCombo: Math.max(this.saveData.bestCombo, this.state.maxCombo),
      bestServed: Math.max(this.saveData.bestServed, this.state.servedCount),
      bestGolden: Math.max(this.saveData.bestGolden, this.state.goldenCount),
      bestGradeRank: Math.max(this.saveData.bestGradeRank, gradeRank),
      dailyDate: normalized.dailyDate,
      dailyBest: normalized.dailyBest,
      dailyBests: normalized.dailyBests,
    };

    // Update in-memory monotonic state immediately so HUD reflects progress cleanly
    this.saveData = mergePastelSaveData(this.saveData, candidate);
    this.state.bestScore = this.saveData.bestScore;
    this.state.dailyBest = this.saveData.dailyBests[this.state.dailyDate] ?? 0;

    if (this.locks) {
      // Mark pending until the Web Lock reconcile durably commits both slot & canonical
      this.pendingPersist = true;
      const quickRead = this.store.readJoined();
      if (!quickRead.ok) {
        this.scheduleRetryPersist();
        return priorMemoryBest;
      }
      const priorKnownBest = Math.max(priorMemoryBest, quickRead.data.bestScore);
      this.saveData = mergePastelSaveData(quickRead.data, this.saveData);
      this.state.bestScore = this.saveData.bestScore;
      this.state.dailyBest = this.saveData.dailyBests[this.state.dailyDate] ?? 0;
      this.store.writeSlot(this.writerId, this.saveData);
      this.enqueueLockedReconcile();
      return priorKnownBest;
    }

    // Without Web Locks: synchronous fail-closed read + mandatory per-writer slot + reconciled canonical write
    const res = this.commitJoinedSync(false);
    const priorKnownBest = Math.max(priorMemoryBest, res.priorDiskBest);
    if (res.committed) {
      this.pendingPersist = false;
      this.retryAttempts = 0;
      this.clearRetryTimer();
    } else {
      this.pendingPersist = true;
      this.scheduleRetryPersist();
    }
    return priorKnownBest;
  }

  start(mode: GameMode = 'normal'): PastelSimEvent[] {
    const daily = getDailySeed('pastel-express', this.nowFn());
    const seed =
      this.fixedSeed !== undefined
        ? this.fixedSeed
        : mode === 'daily'
          ? daily.seed
          : (Date.now() ^ daily.seed ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;

    this.rng = createMulberry32(seed);
    this.nextEntityId = 1;
    this.announcedNewBest = false;
    this.syncFromStorage();

    const duration = mode === 'daily' ? DAILY_SHIFT_SEC : NORMAL_SHIFT_SEC;
    const wave0 = getWaveSpec(0);

    const firstFilling = FILLING_IDS[Math.floor(this.rng() * FILLING_IDS.length)];
    const firstCustomerId = CUSTOMER_IDS[Math.floor(this.rng() * CUSTOMER_IDS.length)];
    const firstCustomerSpec = CUSTOMER_SPECS[firstCustomerId];
    const firstMaxPatience = wave0.basePatienceSec * firstCustomerSpec.patienceScale;

    const fryers = makeEmptyFryers();
    // Morning's first pastel is sizzling right inside the golden sweet spot so the player
    // immediately experiences a tactile Fritura Dourada serve on their first tap/Space!
    fryers[0] = {
      index: 0,
      state: 'golden',
      filling: firstFilling,
      progress: 0.8,
      fryDuration: FILLING_SPECS[firstFilling].fryDurationSec,
    };

    const firstOrder: CustomerOrder = {
      id: this.nextEntityId++,
      slot: 0,
      customerId: firstCustomerId,
      filling: firstFilling,
      wantsDrink: false,
      pastelServed: false,
      drinkServed: false,
      pastelGolden: false,
      patience: firstMaxPatience,
      maxPatience: firstMaxPatience,
      arrivalAge: 0,
      mood: 'happy',
    };

    this.state = {
      phase: 'playing',
      mode,
      seed,
      dailyDate: daily.dateKey,
      dailyCode: daily.code,

      score: 0,
      bestScore: this.saveData.bestScore,
      dailyBest: this.saveData.dailyBests[daily.dateKey] ?? 0,
      elapsedSec: 0,
      shiftDurationSec: duration,
      timeLeftSec: duration,

      wave: wave0.wave,
      waveLabel: wave0.label,
      tempoScale: wave0.tempoScale,

      hearts: MAX_HEARTS,
      maxHearts: MAX_HEARTS,
      combo: 0,
      maxCombo: 0,
      feverMultiplier: 1.0,
      goldenStreak: 0,
      servedCount: 0,
      goldenCount: 0,
      drinksServed: 0,
      burntCount: 0,
      lostCustomers: 0,
      grade: 'C',
      endReason: null,

      focusedCustomerSlot: 0,
      fryers,
      rack: [],
      drinkPress: { brewing: false, progress: 0, readyCups: 0 },
      customers: [firstOrder, null, null],
      nextSpawnTimer: 1.4,
      hitstopTimer: 0,
    };

    return [
      { type: 'shift-start', mode, dailyCode: daily.code },
      {
        type: 'customer-arrive',
        slot: 0,
        customerId: firstCustomerId,
        filling: firstFilling,
        wantsDrink: false,
      },
    ];
  }

  togglePause(): boolean {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
      return true;
    }
    if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
      return true;
    }
    return false;
  }

  cycleFocus(delta: number) {
    if (this.state.phase !== 'playing') return;
    const step = delta >= 0 ? 1 : -1;
    this.state.focusedCustomerSlot =
      (this.state.focusedCustomerSlot + step + CUSTOMER_SLOTS) % CUSTOMER_SLOTS;
  }

  private spawnCustomerInSlot(slot: number, events: PastelSimEvent[]) {
    const wave = getWaveSpec(this.state.elapsedSec);
    const activeIds = new Set(
      this.state.customers.filter((c): c is CustomerOrder => c !== null).map((c) => c.customerId),
    );
    const availableCustomers = CUSTOMER_IDS.filter((id) => !activeIds.has(id));
    const pool = availableCustomers.length > 0 ? availableCustomers : CUSTOMER_IDS;
    const customerId = pool[Math.floor(this.rng() * pool.length)];
    const filling = FILLING_IDS[Math.floor(this.rng() * FILLING_IDS.length)];
    const wantsDrink = this.rng() < wave.drinkChance;
    const spec = CUSTOMER_SPECS[customerId];
    const maxPatience = wave.basePatienceSec * spec.patienceScale;

    this.state.customers[slot] = {
      id: this.nextEntityId++,
      slot,
      customerId,
      filling,
      wantsDrink,
      pastelServed: false,
      drinkServed: false,
      pastelGolden: false,
      patience: maxPatience,
      maxPatience,
      arrivalAge: 0,
      mood: 'happy',
    };

    events.push({
      type: 'customer-arrive',
      slot,
      customerId,
      filling,
      wantsDrink,
    });
  }

  private findMostUrgentCustomer(predicate: (c: CustomerOrder) => boolean): CustomerOrder | null {
    let best: CustomerOrder | null = null;
    for (const c of this.state.customers) {
      if (!c || !predicate(c)) continue;
      if (!best || c.patience / c.maxPatience < best.patience / best.maxPatience) {
        best = c;
      }
    }
    return best;
  }

  private completeOrderIfReady(customer: CustomerOrder, events: PastelSimEvent[]): boolean {
    if (!customer.pastelServed) return false;
    if (customer.wantsDrink && !customer.drinkServed) return false;

    this.state.combo += 1;
    if (this.state.combo > this.state.maxCombo) {
      this.state.maxCombo = this.state.combo;
    }
    this.state.feverMultiplier = computeComboMultiplier(this.state.combo);

    if (customer.pastelGolden) {
      this.state.goldenCount += 1;
      this.state.goldenStreak += 1;
    } else {
      this.state.goldenStreak = 0;
    }

    const spec = FILLING_SPECS[customer.filling];
    const drinkBonus = customer.wantsDrink ? 45 : 0;
    const patienceRatio = Math.max(0, Math.min(1, customer.patience / customer.maxPatience));
    const tipBonus = Math.round(patienceRatio * 40);
    const goldenMult = customer.pastelGolden ? 1.5 : 1.0;

    const rawPoints = Math.round(
      (spec.basePoints + drinkBonus + tipBonus) * goldenMult * this.state.feverMultiplier,
    );
    const points = Math.max(10, rawPoints);

    this.state.score = Math.min(MAX_SAFE_SCORE, this.state.score + points);
    this.state.servedCount += 1;
    this.state.customers[customer.slot] = null;
    this.state.hitstopTimer = customer.pastelGolden ? 0.055 : 0.03;

    // Schedule swift next customer arrival when counter gets empty
    const remaining = this.state.customers.filter(Boolean).length;
    if (remaining === 0) {
      this.state.nextSpawnTimer = Math.min(this.state.nextSpawnTimer, 0.45);
    }

    events.push({
      type: 'order-complete',
      slot: customer.slot,
      customerId: customer.customerId,
      filling: customer.filling,
      points,
      golden: customer.pastelGolden,
      hadDrink: customer.wantsDrink,
      combo: this.state.combo,
      multiplier: this.state.feverMultiplier,
    });

    const priorKnownBest = this.persistProgress(false);
    if (!this.announcedNewBest && this.state.score > priorKnownBest && priorKnownBest > 0) {
      this.announcedNewBest = true;
      events.push({ type: 'new-best', score: this.state.score });
    }

    return true;
  }

  private deliverDrinkToCustomer(customer: CustomerOrder, events: PastelSimEvent[]): boolean {
    if (!customer.wantsDrink || customer.drinkServed || this.state.drinkPress.readyCups <= 0) {
      return false;
    }
    this.state.drinkPress.readyCups -= 1;
    this.state.drinksServed += 1;
    customer.drinkServed = true;
    events.push({ type: 'partial-serve', slot: customer.slot, item: 'drink', golden: false });
    this.completeOrderIfReady(customer, events);
    return true;
  }

  dropFilling(filling: FillingId): PastelSimEvent[] {
    const events: PastelSimEvent[] = [];
    if (this.state.phase !== 'playing') return events;

    const open = this.state.fryers.find((f) => f.state === 'empty');
    if (!open) {
      events.push({ type: 'invalid-action', reason: 'fryer-full' });
      return events;
    }

    const spec = FILLING_SPECS[filling];
    open.state = 'frying';
    open.filling = filling;
    open.progress = 0;
    open.fryDuration = spec.fryDurationSec;

    events.push({ type: 'drop-fryer', slot: open.index, filling });
    return events;
  }

  pullFryer(slotIndex: number): PastelSimEvent[] {
    const events: PastelSimEvent[] = [];
    if (this.state.phase !== 'playing') return events;
    const fryer = this.state.fryers[slotIndex];
    if (!fryer || fryer.state === 'empty') {
      events.push({ type: 'invalid-action', reason: 'fryer-empty' });
      return events;
    }

    if (fryer.state === 'burnt') {
      fryer.state = 'empty';
      fryer.filling = null;
      fryer.progress = 0;
      this.state.combo = 0;
      this.state.feverMultiplier = 1.0;
      this.state.goldenStreak = 0;
      events.push({ type: 'discard-burnt', slot: slotIndex });
      return events;
    }

    if (fryer.state === 'frying') {
      events.push({ type: 'invalid-action', reason: 'not-ready' });
      return events;
    }

    // Fryer is 'golden' or 'done'
    const filling = fryer.filling!;
    const golden = fryer.state === 'golden';

    // Prefer immediate auto-serve to the most urgent customer requesting this filling
    const targetCustomer = this.findMostUrgentCustomer((c) => !c.pastelServed && c.filling === filling);

    if (targetCustomer) {
      fryer.state = 'empty';
      fryer.filling = null;
      fryer.progress = 0;

      targetCustomer.pastelServed = true;
      targetCustomer.pastelGolden = golden;
      events.push({ type: 'partial-serve', slot: targetCustomer.slot, item: 'pastel', golden });

      // If this customer also wants a drink and one is chilled, auto-pair immediately!
      if (targetCustomer.wantsDrink && !targetCustomer.drinkServed && this.state.drinkPress.readyCups > 0) {
        this.deliverDrinkToCustomer(targetCustomer, events);
      } else {
        this.completeOrderIfReady(targetCustomer, events);
      }
      return events;
    }

    // Otherwise stage onto the warm serving rack if space exists
    if (this.state.rack.length < RACK_SLOTS) {
      fryer.state = 'empty';
      fryer.filling = null;
      fryer.progress = 0;
      this.state.rack.push({ id: this.nextEntityId++, filling, golden });
      events.push({ type: 'pull-to-rack', slot: slotIndex, filling, golden });
      return events;
    }

    events.push({ type: 'invalid-action', reason: 'rack-full' });
    return events;
  }

  pullBestFryer(): PastelSimEvent[] {
    if (this.state.phase !== 'playing') return [];
    // Priority: golden matching customer > golden > done matching customer > done > burnt
    const goldenMatch = this.state.fryers.find(
      (f) =>
        f.state === 'golden' &&
        f.filling !== null &&
        this.state.customers.some((c) => c && !c.pastelServed && c.filling === f.filling),
    );
    if (goldenMatch) return this.pullFryer(goldenMatch.index);

    const anyGolden = this.state.fryers.find((f) => f.state === 'golden');
    if (anyGolden) return this.pullFryer(anyGolden.index);

    const doneMatch = this.state.fryers.find(
      (f) =>
        f.state === 'done' &&
        f.filling !== null &&
        this.state.customers.some((c) => c && !c.pastelServed && c.filling === f.filling),
    );
    if (doneMatch) return this.pullFryer(doneMatch.index);

    const anyDone = this.state.fryers.find((f) => f.state === 'done');
    if (anyDone) return this.pullFryer(anyDone.index);

    const anyBurnt = this.state.fryers.find((f) => f.state === 'burnt');
    if (anyBurnt) return this.pullFryer(anyBurnt.index);

    return [{ type: 'invalid-action', reason: 'no-ready-fryer' }];
  }

  discardAnyBurnt(): PastelSimEvent[] {
    if (this.state.phase !== 'playing') return [];
    const burnt = this.state.fryers.find((f) => f.state === 'burnt');
    if (!burnt) return [{ type: 'invalid-action', reason: 'no-burnt' }];
    return this.pullFryer(burnt.index);
  }

  pressDrink(): PastelSimEvent[] {
    const events: PastelSimEvent[] = [];
    if (this.state.phase !== 'playing') return events;

    // If a cup is already chilled and a customer needs a drink, serve it immediately!
    if (this.state.drinkPress.readyCups > 0) {
      const thirsty = this.findMostUrgentCustomer((c) => c.wantsDrink && !c.drinkServed);
      if (thirsty) {
        this.deliverDrinkToCustomer(thirsty, events);
      }
    }

    if (!this.state.drinkPress.brewing && this.state.drinkPress.readyCups < MAX_DRINKS) {
      this.state.drinkPress.brewing = true;
      this.state.drinkPress.progress = 0;
      events.push({ type: 'drink-start' });
    } else if (events.length === 0) {
      events.push({ type: 'invalid-action', reason: 'drink-busy-or-full' });
    }

    return events;
  }

  serveCustomer(slotIndex: number): PastelSimEvent[] {
    const events: PastelSimEvent[] = [];
    if (this.state.phase !== 'playing') return events;
    const customer = this.state.customers[slotIndex];
    if (!customer) {
      events.push({ type: 'invalid-action', reason: 'empty-counter-slot' });
      return events;
    }

    this.state.focusedCustomerSlot = slotIndex;
    let acted = false;

    // 1. Try delivering pastel from golden/done fryer first, then rack
    if (!customer.pastelServed) {
      const fryerMatch =
        this.state.fryers.find((f) => f.state === 'golden' && f.filling === customer.filling) ??
        this.state.fryers.find((f) => f.state === 'done' && f.filling === customer.filling);
      if (fryerMatch) {
        const golden = fryerMatch.state === 'golden';
        fryerMatch.state = 'empty';
        fryerMatch.filling = null;
        fryerMatch.progress = 0;
        customer.pastelServed = true;
        customer.pastelGolden = golden;
        events.push({ type: 'partial-serve', slot: slotIndex, item: 'pastel', golden });
        acted = true;
      } else {
        const rackIdx = this.state.rack.findIndex((r) => r.filling === customer.filling);
        if (rackIdx >= 0) {
          const item = this.state.rack.splice(rackIdx, 1)[0];
          customer.pastelServed = true;
          customer.pastelGolden = item.golden;
          events.push({ type: 'partial-serve', slot: slotIndex, item: 'pastel', golden: item.golden });
          acted = true;
        }
      }
    }

    // 2. Try delivering chilled Caldo de Cana if requested
    if (customer.wantsDrink && !customer.drinkServed && this.state.drinkPress.readyCups > 0) {
      this.deliverDrinkToCustomer(customer, events);
      acted = true;
    } else if (acted) {
      this.completeOrderIfReady(customer, events);
    }

    // 3. If nothing ready matched, smart-queue the needed item for effortless mobile ergonomics
    if (!acted) {
      if (!customer.pastelServed) {
        const alreadyCooking = this.state.fryers.some(
          (f) => f.state === 'frying' && f.filling === customer.filling,
        );
        if (!alreadyCooking) {
          const dropEv = this.dropFilling(customer.filling);
          if (dropEv.some((e) => e.type === 'drop-fryer')) return dropEv;
        }
      }
      if (customer.wantsDrink && !customer.drinkServed && !this.state.drinkPress.brewing) {
        return this.pressDrink();
      }
      events.push({ type: 'invalid-action', reason: 'order-in-progress' });
    }

    return events;
  }

  /**
   * Express one-tap / Space action: prioritizes golden serves, then ready serves,
   * burnt cleanup, needed drinks, and dropping missing orders into open fryer slots.
   */
  smartExpressAction(): PastelSimEvent[] {
    if (this.state.phase !== 'playing') return [];

    // 0. Respect focused customer slot first if they can be immediately served
    const focused = this.state.customers[this.state.focusedCustomerSlot];
    if (focused) {
      const canServeFocusedPastel =
        !focused.pastelServed &&
        (this.state.fryers.some(
          (f) => (f.state === 'golden' || f.state === 'done') && f.filling === focused.filling,
        ) ||
          this.state.rack.some((r) => r.filling === focused.filling));
      const canServeFocusedDrink =
        focused.wantsDrink && !focused.drinkServed && this.state.drinkPress.readyCups > 0;
      if (canServeFocusedPastel || canServeFocusedDrink) {
        return this.serveCustomer(focused.slot);
      }
    }

    // 1. Pull golden pastel matching any waiting customer
    const goldenMatch = this.state.fryers.find(
      (f) =>
        f.state === 'golden' &&
        f.filling !== null &&
        this.state.customers.some((c) => c && !c.pastelServed && c.filling === f.filling),
    );
    if (goldenMatch) return this.pullFryer(goldenMatch.index);

    // 2. Serve a customer who can receive a rack pastel or ready drink right now
    const servable = this.findMostUrgentCustomer(
      (c) =>
        (!c.pastelServed && this.state.rack.some((r) => r.filling === c.filling)) ||
        (c.wantsDrink && !c.drinkServed && this.state.drinkPress.readyCups > 0),
    );
    if (servable) return this.serveCustomer(servable.slot);

    // 3. Pull any done pastel matching a customer, or any golden/done pastel to rack
    const doneMatch = this.state.fryers.find(
      (f) =>
        f.state === 'done' &&
        f.filling !== null &&
        this.state.customers.some((c) => c && !c.pastelServed && c.filling === f.filling),
    );
    if (doneMatch) return this.pullFryer(doneMatch.index);

    if (this.state.rack.length < RACK_SLOTS) {
      const readyFryer = this.state.fryers.find((f) => f.state === 'golden' || f.state === 'done');
      if (readyFryer) return this.pullFryer(readyFryer.index);
    }

    // 4. Discard burnt pastel to free slot
    const burnt = this.state.fryers.find((f) => f.state === 'burnt');
    if (burnt) return this.pullFryer(burnt.index);

    // 5. Brew Caldo de Cana if any customer wants a drink and none ready/brewing
    const needsDrink = this.state.customers.some((c) => c && c.wantsDrink && !c.drinkServed);
    if (needsDrink && this.state.drinkPress.readyCups === 0 && !this.state.drinkPress.brewing) {
      return this.pressDrink();
    }

    // 6. Drop missing filling for the most urgent customer into an open fryer slot
    const hasOpenFryer = this.state.fryers.some((f) => f.state === 'empty');
    if (hasOpenFryer) {
      const neededCustomer = this.findMostUrgentCustomer((c) => {
        if (c.pastelServed) return false;
        const countNeeded = this.state.customers.filter(
          (other) => other && !other.pastelServed && other.filling === c.filling,
        ).length;
        const countAvailable =
          this.state.fryers.filter(
            (f) => f.state !== 'empty' && f.state !== 'burnt' && f.filling === c.filling,
          ).length + this.state.rack.filter((r) => r.filling === c.filling).length;
        return countAvailable < countNeeded;
      });
      if (neededCustomer) {
        return this.dropFilling(neededCustomer.filling);
      }
    }

    return [];
  }

  step(dtRaw: number): PastelSimEvent[] {
    const events: PastelSimEvent[] = [];
    if (this.state.phase !== 'playing' || !Number.isFinite(dtRaw)) return events;

    const dt = Math.min(Math.max(dtRaw, 0), 0.05);
    if (dt <= 0) return events;

    if (this.state.hitstopTimer > 0) {
      this.state.hitstopTimer = Math.max(0, this.state.hitstopTimer - dt);
    }

    this.state.elapsedSec += dt;
    this.state.timeLeftSec = Math.max(0, this.state.shiftDurationSec - this.state.elapsedSec);

    const waveSpec = getWaveSpec(this.state.elapsedSec);
    if (waveSpec.wave !== this.state.wave) {
      this.state.wave = waveSpec.wave;
      this.state.waveLabel = waveSpec.label;
      this.state.tempoScale = waveSpec.tempoScale;
      events.push({ type: 'wave-up', wave: waveSpec.wave, label: waveSpec.label });
    }

    // 1. Update fryer slots
    for (const fryer of this.state.fryers) {
      if (fryer.state === 'empty' || fryer.state === 'burnt') continue;
      const prevState = fryer.state;
      fryer.progress += (dt * waveSpec.frySpeedMult) / Math.max(0.5, fryer.fryDuration);

      if (fryer.progress >= DONE_MAX) {
        fryer.state = 'burnt';
        fryer.progress = 1.05;
        this.state.burntCount += 1;
        this.state.combo = 0;
        this.state.feverMultiplier = 1.0;
        this.state.goldenStreak = 0;
        events.push({ type: 'fryer-burnt', slot: fryer.index, filling: fryer.filling! });
      } else if (fryer.progress >= GOLDEN_MAX) {
        fryer.state = 'done';
      } else if (fryer.progress >= GOLDEN_MIN) {
        fryer.state = 'golden';
        if (prevState !== 'golden') {
          events.push({ type: 'fryer-golden', slot: fryer.index, filling: fryer.filling! });
        }
      }
    }

    // 2. Update sugarcane drink press
    if (this.state.drinkPress.brewing) {
      this.state.drinkPress.progress += dt / DRINK_BREW_SEC;
      if (this.state.drinkPress.progress >= 1) {
        this.state.drinkPress.brewing = false;
        this.state.drinkPress.progress = 0;
        this.state.drinkPress.readyCups = Math.min(MAX_DRINKS, this.state.drinkPress.readyCups + 1);
        events.push({ type: 'drink-ready', readyCups: this.state.drinkPress.readyCups });

        // Auto-deliver drink to any customer who already has their pastel and is just waiting on Caldo de Cana
        const waitingOnlyDrink = this.findMostUrgentCustomer(
          (c) => c.pastelServed && c.wantsDrink && !c.drinkServed,
        );
        if (waitingOnlyDrink) {
          this.deliverDrinkToCustomer(waitingOnlyDrink, events);
        }
      }
    }

    // 3. Auto-match any rack item to newly arrived waiting customers? No — keep player agency via tap/Space!

    // 4. Update customer patience
    for (let i = 0; i < CUSTOMER_SLOTS; i++) {
      const customer = this.state.customers[i];
      if (!customer) continue;
      customer.arrivalAge += dt;
      customer.patience = Math.max(0, customer.patience - dt);
      const ratio = customer.patience / customer.maxPatience;
      customer.mood = ratio > 0.52 ? 'happy' : ratio > 0.25 ? 'waiting' : 'urgent';

      if (customer.patience <= 0) {
        this.state.customers[i] = null;
        this.state.hearts = Math.max(0, this.state.hearts - 1);
        this.state.lostCustomers += 1;
        this.state.combo = 0;
        this.state.feverMultiplier = 1.0;
        this.state.goldenStreak = 0;
        events.push({
          type: 'customer-angry',
          slot: i,
          customerId: customer.customerId,
          heartsLeft: this.state.hearts,
        });

        if (this.state.hearts <= 0) {
          this.finishShift('reputation', events);
          return events;
        }
      }
    }

    // 5. Spawn new customers (zero-alloc count)
    let activeCount = 0;
    for (let i = 0; i < CUSTOMER_SLOTS; i++) {
      if (this.state.customers[i] !== null) activeCount++;
    }
    if (activeCount < waveSpec.maxCustomers) {
      this.state.nextSpawnTimer -= dt;
      if (this.state.nextSpawnTimer <= 0 || activeCount === 0) {
        const emptySlot = this.state.customers.findIndex((c) => c === null);
        if (emptySlot >= 0) {
          this.spawnCustomerInSlot(emptySlot, events);
          this.state.nextSpawnTimer = waveSpec.spawnIntervalSec;
        }
      }
    }

    // 6. Check shift timer
    if (this.state.timeLeftSec <= 0) {
      this.finishShift('time', events);
    }

    return events;
  }

  private finishShift(reason: 'time' | 'reputation', events: PastelSimEvent[]) {
    this.state.phase = 'gameover';
    this.state.endReason = reason;
    this.state.grade = computeShiftGrade(
      this.state.score,
      this.state.servedCount,
      this.state.goldenCount,
      this.state.lostCustomers,
    );
    this.persistProgress(true);
    events.push({
      type: 'gameover',
      score: this.state.score,
      grade: this.state.grade,
      reason,
    });
  }

  triggerGameOver(): PastelSimEvent[] {
    const events: PastelSimEvent[] = [];
    if (this.state.phase === 'gameover') return events;
    this.finishShift('time', events);
    return events;
  }

  /**
   * Deterministic bot driver used by `window.__galeraQA.stepInput(...)` during 45s+ QA.
   * Plays genuine kitchen loops: drops needed fillings, presses Caldo de Cana, pulls golden
   * pastéis, and serves escalating waves.
   */
  stepInput(input: { dx?: number; dy?: number; action?: string }): PastelSimEvent[] {
    if (this.state.phase === 'title') {
      return this.start(this.state.mode);
    }
    if (this.state.phase === 'paused') {
      this.togglePause();
      return [];
    }
    if (this.state.phase === 'gameover') {
      return this.start(this.state.mode);
    }

    if (input.dx && input.dx !== 0) {
      this.cycleFocus(input.dx > 0 ? 1 : -1);
    }

    return this.smartExpressAction();
  }
}
