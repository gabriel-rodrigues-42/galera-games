import { describe, expect, it } from 'vitest';
import {
  clampInt,
  createMemoryStorage,
  createMulberry32,
  createVersionedStore,
  getDailySeed,
  getPtBrDailyCode,
  getUtcDateKey,
  isIsoDateKey,
  shuffleSeeded,
} from './index.js';

describe('@galera/save', () => {
  it('clamps integers safely and rejects NaN/floats', () => {
    expect(clampInt(42, 0, 100)).toBe(42);
    expect(clampInt(-5, 0, 100)).toBe(0);
    expect(clampInt(999, 0, 100)).toBe(100);
    expect(clampInt(3.14, 0, 100, 7)).toBe(7);
    expect(clampInt('50', 0, 100, 1)).toBe(1);
  });

  it('validates real calendar ISO dates and rejects impossible dates', () => {
    expect(isIsoDateKey('2026-12-30')).toBe(true);
    expect(isIsoDateKey('2024-02-29')).toBe(true);
    expect(isIsoDateKey('2026-02-29')).toBe(false);
    expect(isIsoDateKey('2026-02-31')).toBe(false);
    expect(isIsoDateKey('2026-13-01')).toBe(false);
  });

  it('handles UTC rollover deterministically across midnight', () => {
    const before = new Date('2026-12-31T23:59:59Z');
    const after = new Date('2027-01-01T00:00:00Z');
    expect(getUtcDateKey(before)).toBe('2026-12-31');
    expect(getPtBrDailyCode(before)).toBe('31DEZ');
    expect(getUtcDateKey(after)).toBe('2027-01-01');
    expect(getPtBrDailyCode(after)).toBe('01JAN');

    const a = getDailySeed('galera-test', before);
    const b = getDailySeed('galera-test', after);
    expect(a.seed).not.toBe(b.seed);
    expect(shuffleSeeded([1, 2, 3, 4, 5], createMulberry32(a.seed))).toEqual(
      shuffleSeeded([1, 2, 3, 4, 5], createMulberry32(a.seed)),
    );
  });

  it('keeps progress reset after reload without deleting legacy saves', () => {
    const legacy = JSON.stringify({ best: 800 });
    const storage = createMemoryStorage({ old: legacy });
    const open = () =>
      createVersionedStore({
        key: 'current',
        version: 1,
        legacyKeys: ['old'],
        storage,
        defaultState: () => ({ best: 0 }),
        sanitize: (raw) => ({ best: clampInt(raw.best, 0, 999999) }),
      });
    const game = open();
    expect(game.load().best).toBe(800);
    expect(game.save({ best: 1250 })).toBe(true);
    expect(game.reset().best).toBe(0);
    expect(open().load().best).toBe(0);
    expect(storage.getItem('old')).toBe(legacy);
  });

  it('migrates legacy keys, handles corrupted JSON, and survives quota/access errors', () => {
    const storage = createMemoryStorage({
      'galera.legacy.v0': JSON.stringify({ best: 800, muted: true }),
    });
    const store = createVersionedStore<{ best: number; muted: boolean }>({
      key: 'galera.test.v1',
      legacyKeys: ['galera.legacy.v0'],
      version: 2,
      storage,
      defaultState: () => ({ best: 0, muted: false }),
      sanitize: (raw) => ({
        best: clampInt(raw.best, 0, 999999, 0),
        muted: raw.muted === true,
      }),
    });

    expect(store.load()).toEqual({ best: 800, muted: true });
    expect(store.save({ best: 1250, muted: false })).toBe(true);
    expect(store.load()).toEqual({ best: 1250, muted: false });

    storage.setItem('galera.test.v1', '{broken-json');
    expect(store.load()).toEqual({ best: 0, muted: false });

    const throwingStore = createVersionedStore<{ best: number }>({
      key: 'galera.denied',
      version: 1,
      storage: {
        getItem() {
          throw new Error('SecurityError');
        },
        setItem() {
          throw new Error('QuotaExceededError');
        },
        removeItem() {
          throw new Error('SecurityError');
        },
      },
      defaultState: () => ({ best: 0 }),
      sanitize: (raw) => ({ best: clampInt(raw.best, 0, 999, 0) }),
    });
    expect(throwingStore.load()).toEqual({ best: 0 });
    expect(throwingStore.save({ best: 5 })).toBe(false);
  });
});
