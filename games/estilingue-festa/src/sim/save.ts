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
 * 1. Global records never regress.
 * 2. An older UTC dailyDate session can NEVER overwrite a newer persisted dailyDate.
 * 3. Same-day daily updates take the maximum daily score & stars.
 */
export function mergeSaveData(persisted: QuermesseSaveData, incoming: QuermesseSaveData): QuermesseSaveData {
  let dailyDate = persisted.dailyDate;
  let dailyBest = persisted.dailyBest;
  let dailyBestStars = persisted.dailyBestStars;

  const pValid = isIsoDateKey(persisted.dailyDate);
  const iValid = isIsoDateKey(incoming.dailyDate);

  if (iValid && (!pValid || incoming.dailyDate > persisted.dailyDate)) {
    dailyDate = incoming.dailyDate;
    dailyBest = incoming.dailyBest;
    dailyBestStars = incoming.dailyBestStars;
  } else if (iValid && pValid && incoming.dailyDate === persisted.dailyDate) {
    dailyDate = persisted.dailyDate;
    dailyBest = Math.max(persisted.dailyBest, incoming.dailyBest);
    dailyBestStars = Math.max(persisted.dailyBestStars, incoming.dailyBestStars);
  } else if (!pValid) {
    dailyDate = '';
    dailyBest = 0;
    dailyBestStars = 0;
  }

  return {
    bestScore: Math.min(MAX_SAFE_SCORE, Math.max(persisted.bestScore, incoming.bestScore)),
    bestStars: Math.min(999, Math.max(persisted.bestStars, incoming.bestStars)),
    bestStage: Math.min(999, Math.max(persisted.bestStage, incoming.bestStage)),
    pinatasPopped: Math.min(999_999, Math.max(persisted.pinatasPopped, incoming.pinatasPopped)),
    totalRuns: Math.min(999_999, Math.max(persisted.totalRuns, incoming.totalRuns)),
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

export function persistMonotonicSave(
  store: VersionedStore<QuermesseSaveData>,
  incoming: QuermesseSaveData,
): QuermesseSaveData {
  const current = store.load();
  const merged = mergeSaveData(current, incoming);
  store.save(merged);
  return merged;
}
