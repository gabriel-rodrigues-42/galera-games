export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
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

export function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clampNumber(value: unknown, min: number, max: number, fallback = min): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function isIsoDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const MONTHS_PT = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
] as const;

export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPtBrDailyCode(date: Date = new Date()): string {
  const d = String(date.getUTCDate()).padStart(2, '0');
  const m = MONTHS_PT[date.getUTCMonth()];
  return `${d}${m}`;
}

export function hashFnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createLcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function shuffleSeeded<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getDailySeed(
  namespace: string,
  date: Date = new Date(),
): {
  dateKey: string;
  code: string;
  seed: number;
  rng: () => number;
} {
  const dateKey = getUtcDateKey(date);
  const code = getPtBrDailyCode(date);
  const seed = hashFnv1a(`${namespace}:${dateKey}`);
  return { dateKey, code, seed, rng: createMulberry32(seed) };
}

export interface VersionedStoreOptions<T> {
  key: string;
  version: number;
  legacyKeys?: readonly string[];
  defaultState: () => T;
  sanitize: (raw: Record<string, unknown>, version: number) => T;
  storage?: StorageLike;
}

export interface VersionedStore<T> {
  load(): T;
  save(state: T): boolean;
  reset(): T;
  parse(raw: string | null): T;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    /* blocked in sandboxed iframe / private mode */
  }
  return null;
}

export function createVersionedStore<T>(options: VersionedStoreOptions<T>): VersionedStore<T> {
  const { key, version, legacyKeys = [], defaultState, sanitize } = options;

  const resolveStorage = (): StorageLike | null => options.storage ?? getDefaultStorage();
  const serialize = (state: T) => JSON.stringify({ _v: version, data: state });

  const parse = (raw: string | null): T => {
    if (!raw) return defaultState();
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return defaultState();
      }
      const record = parsed as Record<string, unknown>;
      const storedVersion = typeof record._v === 'number' ? record._v : 0;
      const payload =
        record.data && typeof record.data === 'object' && !Array.isArray(record.data)
          ? (record.data as Record<string, unknown>)
          : record;
      return sanitize(payload, storedVersion);
    } catch {
      return defaultState();
    }
  };

  return {
    parse,
    load() {
      try {
        const storage = resolveStorage();
        const primary = storage?.getItem(key) ?? null;
        if (primary !== null) return parse(primary);
        for (const legacyKey of legacyKeys) {
          const legacyRaw = storage?.getItem(legacyKey) ?? null;
          if (legacyRaw !== null) return parse(legacyRaw);
        }
        return defaultState();
      } catch {
        return defaultState();
      }
    },
    save(state: T) {
      try {
        const storage = resolveStorage();
        if (!storage) return false;
        storage.setItem(key, serialize(state));
        return true;
      } catch {
        return false;
      }
    },
    reset() {
      const initial = defaultState();
      try {
        const storage = resolveStorage();
        // Keep a primary record so load() cannot import an old save again.
        if (legacyKeys.length) storage?.setItem(key, serialize(initial));
        else storage?.removeItem(key);
      } catch {
        /* Reset still applies in memory when storage is unavailable. */
      }
      return initial;
    },
  };
}
