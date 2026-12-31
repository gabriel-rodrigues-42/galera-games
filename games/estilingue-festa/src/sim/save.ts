import {
  clampInt,
  createVersionedStore,
  isIsoDateKey,
  type StorageLike,
  type VersionedStore,
} from '@galera/save';

export const SAVE_KEY = 'galera:estilingue-festa:save:v1';
export const IDB_DB_NAME = 'galera-estilingue-festa-db';
export const IDB_STORE_NAME = 'saves';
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

export interface AtomicDurableBackend {
  /** True when the backend has its own storage separate from the synchronous localStorage mirror. */
  readonly isSeparateStore: boolean;
  read(): Promise<QuermesseSaveData | null>;
  transact(mutator: (current: QuermesseSaveData | null) => QuermesseSaveData): Promise<QuermesseSaveData>;
  close?(): void;
}

export interface WebLocksLike {
  request<T>(name: string, options: { mode: 'exclusive' }, callback: () => Promise<T>): Promise<T>;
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

/**
 * Pure delta applicator: applies monotonic high-water marks AND additive deltas
 * (`deltaRuns`, `deltaPinatas`) onto an authoritative base record.
 */
export function applySaveDelta(baseRaw: QuermesseSaveData, update: SaveDeltaUpdate): QuermesseSaveData {
  const base = sanitizeSaveData(baseRaw as unknown as Record<string, unknown>);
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

  return mergeSaveData(base, incoming);
}

/**
 * Combines two unacknowledged deltas safely when queueing retries after transient I/O errors.
 */
export function combineSaveDeltas(a: SaveDeltaUpdate, b: SaveDeltaUpdate): SaveDeltaUpdate {
  let dailyDate = a.dailyDate;
  let dailyBest = a.dailyBest;
  let dailyBestStars = a.dailyBestStars;

  const aDate = isIsoDateKey(a.dailyDate) ? a.dailyDate : '';
  const bDate = isIsoDateKey(b.dailyDate) ? b.dailyDate : '';
  if (bDate && (!aDate || bDate > aDate)) {
    dailyDate = bDate;
    dailyBest = b.dailyBest;
    dailyBestStars = b.dailyBestStars;
  } else if (aDate && bDate && bDate === aDate) {
    dailyDate = aDate;
    dailyBest = Math.max(a.dailyBest ?? 0, b.dailyBest ?? 0);
    dailyBestStars = Math.max(a.dailyBestStars ?? 0, b.dailyBestStars ?? 0);
  }

  return {
    bestScore:
      a.bestScore !== undefined || b.bestScore !== undefined
        ? Math.max(a.bestScore ?? 0, b.bestScore ?? 0)
        : undefined,
    bestStars:
      a.bestStars !== undefined || b.bestStars !== undefined
        ? Math.max(a.bestStars ?? 0, b.bestStars ?? 0)
        : undefined,
    bestStage:
      a.bestStage !== undefined || b.bestStage !== undefined
        ? Math.max(a.bestStage ?? 0, b.bestStage ?? 0)
        : undefined,
    dailyDate,
    dailyBest,
    dailyBestStars,
    deltaRuns: Math.min(1000, (a.deltaRuns ?? 0) + (b.deltaRuns ?? 0)),
    deltaPinatas: Math.min(1000, (a.deltaPinatas ?? 0) + (b.deltaPinatas ?? 0)),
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
 * Native browser IndexedDB backend using single atomic `readwrite` transactions.
 * IndexedDB strictly serializes overlapping `readwrite` transactions across all tabs
 * without relying on non-atomic localStorage spinlocks.
 */
export function createIndexedDbBackend(
  dbName = IDB_DB_NAME,
  storeName = IDB_STORE_NAME,
  key = SAVE_KEY,
): AtomicDurableBackend | null {
  let idbFactory: IDBFactory | null = null;
  try {
    if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis) {
      idbFactory = globalThis.indexedDB ?? null;
    }
  } catch {
    return null;
  }
  if (!idbFactory || typeof idbFactory.open !== 'function') return null;

  let dbPromise: Promise<IDBDatabase> | null = null;
  const openDb = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      try {
        const req = idbFactory.open(dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          dbPromise = null;
          reject(req.error ?? new Error('IndexedDB open failed'));
        };
      } catch (err) {
        dbPromise = null;
        reject(err);
      }
    });
    return dbPromise;
  };

  return {
    isSeparateStore: true,
    async read() {
      const db = await openDb();
      return new Promise<QuermesseSaveData | null>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result;
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            resolve(sanitizeSaveData(val as Record<string, unknown>));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
      });
    },
    async transact(mutator) {
      const db = await openDb();
      return new Promise<QuermesseSaveData>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        let committed: QuermesseSaveData = createDefaultSaveData();

        const getReq = store.get(key);
        getReq.onsuccess = () => {
          const raw = getReq.result;
          const current =
            raw && typeof raw === 'object' && !Array.isArray(raw)
              ? sanitizeSaveData(raw as Record<string, unknown>)
              : null;
          committed = sanitizeSaveData(mutator(current) as unknown as Record<string, unknown>);
          store.put(committed, key);
        };
        getReq.onerror = () => reject(getReq.error ?? new Error('IndexedDB get failed'));
        tx.oncomplete = () => resolve(committed);
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB tx failed'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB tx aborted'));
      });
    },
    close() {
      if (dbPromise) {
        void dbPromise
          .then((db) => db.close())
          .catch(() => {
            /* ignore close errors */
          });
        dbPromise = null;
      }
    },
  };
}

// Per-storage in-process serialization queue so overlapping async writers sharing a StorageLike never interleave
const storageQueues = new WeakMap<object, Promise<void>>();

function runSerialized<T>(queueKey: object, fn: () => Promise<T>): Promise<T> {
  const prev = storageQueues.get(queueKey);
  if (!prev) {
    let result: Promise<T>;
    try {
      result = fn();
    } catch (err) {
      return Promise.reject(err);
    }
    const tail = result.then(
      () => {
        if (storageQueues.get(queueKey) === tail) storageQueues.delete(queueKey);
      },
      () => {
        if (storageQueues.get(queueKey) === tail) storageQueues.delete(queueKey);
      },
    );
    storageQueues.set(queueKey, tail);
    return result;
  }

  const next = prev.catch(() => undefined).then(fn);
  const tail = next.then(
    () => {
      if (storageQueues.get(queueKey) === tail) storageQueues.delete(queueKey);
    },
    () => {
      if (storageQueues.get(queueKey) === tail) storageQueues.delete(queueKey);
    },
  );
  storageQueues.set(queueKey, tail);
  return next;
}

function getDefaultLocks(): WebLocksLike | null {
  try {
    if (
      typeof navigator !== 'undefined' &&
      'locks' in navigator &&
      navigator.locks &&
      typeof navigator.locks.request === 'function'
    ) {
      return navigator.locks as unknown as WebLocksLike;
    }
  } catch {
    /* Web Locks unavailable */
  }
  return null;
}

function resolveDefaultLocalStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    /* localStorage unavailable in restricted context */
  }
  return null;
}

function isSecurityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message) : '';
  return name === 'SecurityError' || message.includes('SecurityError');
}

function readLocalStorageStrict(
  store: VersionedStore<QuermesseSaveData>,
  explicitStorage?: StorageLike,
): QuermesseSaveData | null {
  const storage = explicitStorage ?? resolveDefaultLocalStorage();
  if (!storage) return null;
  const raw = storage.getItem(SAVE_KEY);
  return raw === null ? null : store.parse(raw);
}

/**
 * Fallback atomic backend over `StorageLike` serialized by exclusive Web Locks (when present)
 * AND a per-storage in-process async mutex queue (preventing overlapping updates).
 * Reads `storage.getItem(SAVE_KEY)` directly without swallowing read exceptions so a transient
 * `getItem` throw rejects and triggers bounded retry instead of overwriting saved records with zeros.
 */
export function createLockedStorageBackend(
  store: VersionedStore<QuermesseSaveData>,
  queueKey: object,
  locks?: WebLocksLike | null,
  explicitStorage?: StorageLike,
): AtomicDurableBackend {
  const resolvedLocks = locks === undefined ? getDefaultLocks() : locks;

  return {
    isSeparateStore: false,
    async read() {
      return readLocalStorageStrict(store, explicitStorage);
    },
    transact(mutator) {
      const execute = () => {
        const storage = explicitStorage ?? resolveDefaultLocalStorage();
        if (!storage) {
          return Promise.reject(new Error('Storage unavailable'));
        }
        let current: QuermesseSaveData | null;
        try {
          const raw = storage.getItem(SAVE_KEY);
          current = raw === null ? null : store.parse(raw);
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error('Storage read failed'));
        }
        const next = sanitizeSaveData(mutator(current) as unknown as Record<string, unknown>);
        if (!store.save(next)) {
          return Promise.reject(new Error('Storage write failed'));
        }
        return Promise.resolve(next);
      };

      if (resolvedLocks) {
        let callbackRan = false;
        try {
          return resolvedLocks
            .request(SAVE_KEY, { mode: 'exclusive' }, () => {
              callbackRan = true;
              return runSerialized(queueKey, execute);
            })
            .catch((err: unknown) => {
              if (!callbackRan && isSecurityError(err)) {
                return runSerialized(queueKey, execute);
              }
              throw err;
            });
        } catch (err: unknown) {
          if (!callbackRan && isSecurityError(err)) {
            return runSerialized(queueKey, execute);
          }
          return Promise.reject(err);
        }
      }
      return runSerialized(queueKey, execute);
    },
  };
}

export interface SaveCoordinatorOptions {
  storage?: StorageLike;
  durableBackend?: AtomicDurableBackend | null;
  locks?: WebLocksLike | null;
  retryDelaysMs?: readonly number[];
  onCommitted?: (data: QuermesseSaveData) => void;
}

const DEFAULT_RETRY_DELAYS_MS = [120, 350, 800] as const;

/**
 * Coordinates instant synchronous `localStorage` bootstrap/mirroring with strictly serialized
 * atomic durable transactions (IndexedDB `readwrite` transaction in browsers, or Web Lock +
 * serialized queue fallback) and bounded automatic retries on transient failures.
 */
export class QuermesseSaveCoordinator {
  readonly store: VersionedStore<QuermesseSaveData>;
  private readonly explicitStorage?: StorageLike;
  private readonly durable: AtomicDurableBackend;
  private readonly fallbackBackend: AtomicDurableBackend;
  private readonly ownsDurable: boolean;
  private readonly retryDelaysMs: readonly number[];
  private readonly onCommitted?: (data: QuermesseSaveData) => void;
  private readonly initialLegacyBaseline: QuermesseSaveData;

  private durableDegraded = false;
  private pendingDelta: SaveDeltaUpdate | null = null;
  private flushing = false;
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private flushWaiters: Array<() => void> = [];

  constructor(options: SaveCoordinatorOptions = {}) {
    this.explicitStorage = options.storage;
    this.store = createQuermesseSaveStore(options.storage);
    this.initialLegacyBaseline = this.store.load();
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.onCommitted = options.onCommitted;
    this.fallbackBackend = createLockedStorageBackend(
      this.store,
      options.storage ?? this.store,
      options.locks,
      options.storage,
    );

    if (options.durableBackend) {
      this.durable = options.durableBackend;
      this.ownsDurable = false;
    } else if (!options.storage) {
      const idb = createIndexedDbBackend();
      if (idb) {
        this.durable = idb;
        this.ownsDurable = true;
      } else {
        this.durable = this.fallbackBackend;
        this.ownsDurable = false;
      }
    } else {
      this.durable = this.fallbackBackend;
      this.ownsDurable = false;
    }
  }

  loadSync(): QuermesseSaveData {
    return this.store.load();
  }

  private readLiveLocalBaseline(): QuermesseSaveData {
    try {
      const storage = this.explicitStorage ?? resolveDefaultLocalStorage();
      if (!storage) return this.initialLegacyBaseline;
      const raw = storage.getItem(SAVE_KEY);
      return raw === null ? createDefaultSaveData() : this.store.parse(raw);
    } catch {
      return this.initialLegacyBaseline;
    }
  }

  async hydrate(): Promise<QuermesseSaveData> {
    let localData: QuermesseSaveData | null = null;
    let localReadOk = false;
    try {
      localData = readLocalStorageStrict(this.store, this.explicitStorage);
      localReadOk = true;
    } catch {
      /* transient localStorage.getItem failure: leave localReadOk=false so localStorage is never overwritten */
    }

    const syncBaseline = localReadOk ? (localData ?? createDefaultSaveData()) : this.initialLegacyBaseline;

    try {
      const durableData = await this.durable.read();
      if (!durableData) {
        return syncBaseline;
      }
      let merged = mergeSaveData(syncBaseline, durableData);
      if (this.durable.isSeparateStore && localReadOk && !this.disposed) {
        try {
          merged = await this.fallbackBackend.transact((current) =>
            mergeSaveData(current ?? createDefaultSaveData(), durableData),
          );
        } catch {
          /* Transient mirror failure must never clobber localStorage or fail hydrate */
        }
      }
      if (!this.disposed) {
        this.onCommitted?.(merged);
      }
      return merged;
    } catch {
      return syncBaseline;
    }
  }

  /**
   * Queues an exact delta for atomic durable commit.
   * When backed by a separate transactional store (IndexedDB), also mirrors optimistically
   * to `localStorage` for zero-lag synchronous reload persistence while IndexedDB commits
   * the exact delta ONCE without double-counting.
   */
  enqueueUpdate(fallbackInMemory: QuermesseSaveData, update: SaveDeltaUpdate): QuermesseSaveData {
    const syncBase = mergeSaveData(fallbackInMemory, this.store.load());
    const optimistic = applySaveDelta(syncBase, update);
    if (this.durable.isSeparateStore && !this.durableDegraded) {
      // Optimistically mirror idempotent high-water marks only when localStorage can be read cleanly
      // (a transient getItem throw skips the optimistic write rather than clobbering persisted records).
      try {
        const storage = this.explicitStorage ?? resolveDefaultLocalStorage();
        if (storage) {
          const raw = storage.getItem(SAVE_KEY);
          const currentLocal = raw === null ? createDefaultSaveData() : this.store.parse(raw);
          const idempotentMirror = applySaveDelta(currentLocal, {
            bestScore: update.bestScore,
            bestStars: update.bestStars,
            bestStage: update.bestStage,
            dailyDate: update.dailyDate,
            dailyBest: update.dailyBest,
            dailyBestStars: update.dailyBestStars,
          });
          this.store.save(idempotentMirror);
        }
      } catch {
        /* Skip optimistic mirror on transient read failure; durable transaction handles authoritative commit */
      }
    }

    this.pendingDelta = this.pendingDelta ? combineSaveDeltas(this.pendingDelta, update) : { ...update };
    this.retryCount = 0;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    void this.drain();
    return optimistic;
  }

  flush(): Promise<void> {
    if (!this.flushing && !this.pendingDelta && !this.retryTimer) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.flushWaiters.push(resolve);
      if (!this.flushing && this.pendingDelta && !this.retryTimer) {
        void this.drain();
      }
    });
  }

  private resolveWaiters(): void {
    if (this.flushing || this.pendingDelta || this.retryTimer) return;
    const waiters = this.flushWaiters.splice(0, this.flushWaiters.length);
    for (const w of waiters) w();
  }

  private async drain(): Promise<void> {
    if (this.disposed || this.flushing) return;
    this.flushing = true;

    try {
      while (!this.disposed && this.pendingDelta) {
        const deltaToCommit = this.pendingDelta;
        this.pendingDelta = null;

        try {
          const activeBackend = this.durableDegraded ? this.fallbackBackend : this.durable;
          const committed = await activeBackend.transact((current) => {
            const base = activeBackend.isSeparateStore
              ? mergeSaveData(current ?? createDefaultSaveData(), this.readLiveLocalBaseline())
              : (current ?? createDefaultSaveData());
            return applySaveDelta(base, deltaToCommit);
          });
          if (this.disposed) break;
          if (activeBackend.isSeparateStore) {
            let mirrored = committed;
            try {
              mirrored = await this.fallbackBackend.transact((current) =>
                mergeSaveData(current ?? createDefaultSaveData(), committed),
              );
            } catch {
              /* Mirror error must never fail an already-committed IDB tx or clobber localStorage */
            }
            if (!this.disposed) {
              this.onCommitted?.(mirrored);
            }
          } else {
            this.onCommitted?.(committed);
          }
          this.retryCount = 0;
        } catch {
          if (this.disposed) {
            this.pendingDelta = null;
            this.retryCount = 0;
            break;
          }
          this.pendingDelta = this.pendingDelta
            ? combineSaveDeltas(deltaToCommit, this.pendingDelta)
            : deltaToCommit;

          if (this.retryCount < this.retryDelaysMs.length) {
            const delay = this.retryDelaysMs[this.retryCount];
            this.retryCount += 1;
            this.retryTimer = setTimeout(() => {
              this.retryTimer = null;
              void this.drain();
            }, delay);
            break;
          } else if (this.durable.isSeparateStore && !this.durableDegraded) {
            this.durableDegraded = true;
            this.retryCount = 0;
            continue;
          } else {
            this.pendingDelta = null;
            this.retryCount = 0;
            break;
          }
        }
      }
    } finally {
      this.flushing = false;
      this.resolveWaiters();
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.pendingDelta = null;
    const waiters = this.flushWaiters.splice(0, this.flushWaiters.length);
    for (const w of waiters) w();
    if (this.ownsDurable) {
      this.durable.close?.();
    }
  }
}
