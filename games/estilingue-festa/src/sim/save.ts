import {
  clampInt,
  createVersionedStore,
  isIsoDateKey,
  type StorageLike,
  type VersionedStore,
} from '@galera/save';

export const SAVE_KEY = 'galera:estilingue-festa:save:v1';
export const MAX_SAFE_SCORE = 99_999_999;

export interface QuermesseSaveData {
  bestScore: number;
  bestStars: number;
  bestStage: number;
  pinatasPopped: number;
  totalRuns: number;
  dailyDate: string;
  dailyBest: number;
  dailyBestStars: number;
}

export interface SaveDeltaUpdate {
  bestScore?: number;
  bestStars?: number;
  bestStage?: number;
  dailyDate?: string;
  dailyBest?: number;
  dailyBestStars?: number;
  deltaRuns?: number;
  deltaPinatas?: number;
}

export function createDefaultSaveData(): QuermesseSaveData {
  return {
    bestScore: 0,
    bestStars: 0,
    bestStage: 0,
    pinatasPopped: 0,
    totalRuns: 0,
    dailyDate: '',
    dailyBest: 0,
    dailyBestStars: 0,
  };
}

export function sanitizeSaveData(raw: Record<string, unknown>): QuermesseSaveData {
  const dailyDate = isIsoDateKey(raw.dailyDate) ? raw.dailyDate : '';
  return {
    bestScore: clampInt(raw.bestScore, 0, MAX_SAFE_SCORE, 0),
    bestStars: clampInt(raw.bestStars, 0, 999, 0),
    bestStage: clampInt(raw.bestStage, 0, 999, 0),
    pinatasPopped: clampInt(raw.pinatasPopped, 0, 999_999, 0),
    totalRuns: clampInt(raw.totalRuns, 0, 999_999, 0),
    dailyDate,
    dailyBest: dailyDate ? clampInt(raw.dailyBest, 0, MAX_SAFE_SCORE, 0) : 0,
    dailyBestStars: dailyDate ? clampInt(raw.dailyBestStars, 0, 15, 0) : 0,
  };
}

/**
 * Pure monotonic merge ensuring:
 * 1. Global records never regress and all incoming values are strictly sanitized/clamped.
 * 2. An older UTC dailyDate session can NEVER overwrite a newer persisted dailyDate.
 * 3. Same-day daily updates take the maximum daily score & stars.
 */
export function mergeSaveData(persisted: QuermesseSaveData, incoming: QuermesseSaveData): QuermesseSaveData {
  const safePersisted = sanitizeSaveData(persisted as unknown as Record<string, unknown>);
  const safeIncoming = sanitizeSaveData(incoming as unknown as Record<string, unknown>);

  let dailyDate = safePersisted.dailyDate;
  let dailyBest = safePersisted.dailyBest;
  let dailyBestStars = safePersisted.dailyBestStars;

  const pValid = isIsoDateKey(safePersisted.dailyDate);
  const iValid = isIsoDateKey(safeIncoming.dailyDate);

  if (iValid && (!pValid || safeIncoming.dailyDate > safePersisted.dailyDate)) {
    dailyDate = safeIncoming.dailyDate;
    dailyBest = safeIncoming.dailyBest;
    dailyBestStars = safeIncoming.dailyBestStars;
  } else if (iValid && pValid && safeIncoming.dailyDate === safePersisted.dailyDate) {
    dailyDate = safePersisted.dailyDate;
    dailyBest = Math.max(safePersisted.dailyBest, safeIncoming.dailyBest);
    dailyBestStars = Math.max(safePersisted.dailyBestStars, safeIncoming.dailyBestStars);
  } else if (!pValid) {
    dailyDate = '';
    dailyBest = 0;
    dailyBestStars = 0;
  }

  return {
    bestScore: Math.min(MAX_SAFE_SCORE, Math.max(safePersisted.bestScore, safeIncoming.bestScore)),
    bestStars: Math.min(999, Math.max(safePersisted.bestStars, safeIncoming.bestStars)),
    bestStage: Math.min(999, Math.max(safePersisted.bestStage, safeIncoming.bestStage)),
    pinatasPopped: Math.min(999_999, Math.max(safePersisted.pinatasPopped, safeIncoming.pinatasPopped)),
    totalRuns: Math.min(999_999, Math.max(safePersisted.totalRuns, safeIncoming.totalRuns)),
    dailyDate,
    dailyBest: Math.min(MAX_SAFE_SCORE, dailyBest),
    dailyBestStars: Math.min(15, dailyBestStars),
  };
}

export function createQuermesseSaveStore(storage?: StorageLike): VersionedStore<QuermesseSaveData> {
  return createVersionedStore<QuermesseSaveData>({
    key: SAVE_KEY,
    version: 1,
    storage,
    defaultState: createDefaultSaveData,
    sanitize: (raw) => sanitizeSaveData(raw),
  });
}

/**
 * Reloads fresh storage state before applying monotonic high-water marks AND additive deltas
 * (deltaRuns, deltaPinatas), so concurrent browser tabs never drop each other's increments.
 * Falls back safely to `fallbackInMemory` if storage throws on read/write.
 */
export function persistSaveUpdate(
  store: VersionedStore<QuermesseSaveData>,
  fallbackInMemory: QuermesseSaveData,
  update: SaveDeltaUpdate,
): QuermesseSaveData {
  const fromStorage = store.load();
  const base = mergeSaveData(fallbackInMemory, fromStorage);

  const deltaRuns = clampInt(update.deltaRuns ?? 0, 0, 1000, 0);
  const deltaPinatas = clampInt(update.deltaPinatas ?? 0, 0, 1000, 0);

  const incoming: QuermesseSaveData = {
    bestScore: Math.max(base.bestScore, clampInt(update.bestScore ?? 0, 0, MAX_SAFE_SCORE, 0)),
    bestStars: Math.max(base.bestStars, clampInt(update.bestStars ?? 0, 0, 999, 0)),
    bestStage: Math.max(base.bestStage, clampInt(update.bestStage ?? 0, 0, 999, 0)),
    pinatasPopped: Math.min(999_999, base.pinatasPopped + deltaPinatas),
    totalRuns: Math.min(999_999, base.totalRuns + deltaRuns),
    dailyDate: isIsoDateKey(update.dailyDate) ? update.dailyDate : base.dailyDate,
    dailyBest: isIsoDateKey(update.dailyDate)
      ? clampInt(update.dailyBest ?? 0, 0, MAX_SAFE_SCORE, 0)
      : base.dailyBest,
    dailyBestStars: isIsoDateKey(update.dailyDate)
      ? clampInt(update.dailyBestStars ?? 0, 0, 15, 0)
      : base.dailyBestStars,
  };

  const merged = mergeSaveData(base, incoming);
  store.save(merged);
  return merged;
}
