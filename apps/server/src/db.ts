import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface ScoreRow {
  id: number;
  gameId: string;
  day: string;
  nickname: string;
  score: number;
  mode: string;
  createdAt: string;
}

export interface SubmitScoreInput {
  gameId: string;
  playerKey: string;
  nickname?: string;
  score: number;
  mode?: 'normal' | 'daily';
  day?: string;
}

export interface SolarpunkDailyRow {
  rank: number;
  nickname: string;
  score: number;
  pct: number;
  timeSec: number;
  completed: boolean;
  isSelf?: boolean;
}

export interface SolarpunkDailySubmitInput {
  playerKey: string;
  day?: string;
  map?: string;
  score: number;
  timeSec?: number;
  pct?: number;
  problems?: number;
  defeated?: number;
  laws?: number;
  completed?: boolean;
  nicknameSeed?: number;
}

export interface SolarpunkDailySubmitResult {
  ok: boolean;
  duplicate: boolean;
  day: string;
  nickname: string;
  score: number;
  rank: number;
  total: number;
}

export interface SolarpunkWorldPresenceInput {
  playerKey: string;
  map: string;
  nicknameSeed?: number;
  tier?: number;
  gearRarity?: string;
  cosmetic?: string;
  emoteId?: number;
  x?: number;
  y?: number;
  nodesDelta?: number;
  cleared?: boolean;
}

export const SOLARPUNK_VALID_MAPS = new Set([
  'goiania',
  'river',
  'fire',
  'congress',
  'caatinga',
  'pantanal',
  'atlantica',
  'araucaria',
]);

const SOLARPUNK_VALID_RARITIES = new Set(['common', 'rare', 'epic', 'solar']);
const SOLARPUNK_VALID_COSMETICS = new Set([
  'default',
  'ipe_cape',
  'cerrado_visor',
  'solar_aura',
  'mandato_dourado',
]);
export const MAX_SOLARPUNK_RUNS_PER_PLAYER = 2000;

export class SolarpunkRunsFullError extends Error {
  constructor() {
    super('Run history storage full');
  }
}

const WORLD_PRESENCE_WINDOW_MS = 24 * 60 * 60 * 1000;

const ADJECTIVES = ['Solar', 'Arretado', 'Veloz', 'Raiz', 'Brabo', 'Criativo', 'Firme', 'Sagaz'];
const NOUNS = ['Capivara', 'Tucano', 'Sabiá', 'Onça', 'Boto', 'Arara', 'Lobo-Guará', 'Quati'];

const SP_NOUNS = [
  'Ipê',
  'Capivara',
  'Tucano',
  'Arara',
  'Boto',
  'Onça',
  'Sabiá',
  'Araucária',
  'Buriti',
  'Açaí',
  'Caju',
  'Jatobá',
  'Pequi',
  'Guaraná',
  'Bem-te-vi',
  'Tamanduá',
  'Tatu',
  'Lobo-Guará',
  'Quati',
  'Bromélia',
  'Vitória-Régia',
  'Mangaba',
  'Paineira',
  'Jacarandá',
];
const SP_TAGS = [
  'Solar',
  'Verde',
  'Brisa',
  'Luz',
  'Sol',
  'Zen',
  'Eco',
  'Raio',
  'Flor',
  'Rio',
  'Céu',
  'Forte',
  'Ágil',
  'Livre',
  'Brilho',
  'Vento',
];

function fnv1a32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function generateSolarpunkNickname(playerKey: string, seed = 0): string {
  const cleanSeed =
    typeof seed === 'number' && Number.isFinite(seed) ? Math.max(0, Math.min(999_999, Math.floor(seed))) : 0;
  const h1 = fnv1a32(`nick-noun:${playerKey}:${cleanSeed}`);
  const h2 = fnv1a32(`nick-tag:${playerKey}:${cleanSeed}`);
  const h3 = fnv1a32(`nick-num:${playerKey}:${cleanSeed}`);
  return `${SP_NOUNS[h1 % SP_NOUNS.length]} ${SP_TAGS[h2 % SP_TAGS.length]} #${(h3 % 99) + 1}`;
}

export function hashPlayerKey(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

export function deriveNickname(playerHash: string, provided?: string): string {
  const clean = String(provided ?? '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 22);
  if (clean.length >= 2) return clean;
  const n = Number.parseInt(playerHash.slice(0, 8), 16);
  const adj = ADJECTIVES[n % ADJECTIVES.length];
  const noun = NOUNS[(n >>> 4) % NOUNS.length];
  return `${noun} ${adj} #${String(n % 100).padStart(2, '0')}`;
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getUtcDayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getSaoPauloDayKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d && /^\d{4}$/.test(y) && /^\d{2}$/.test(m) && /^\d{2}$/.test(d)) {
      return `${y}-${m}-${d}`;
    }
  } catch {
    /* fallback to fixed UTC-3 */
  }
  return getUtcDayKey(new Date(date.getTime() - 3 * 3600_000));
}

export function getPreviousIsoDayKey(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return getUtcDayKey(dt);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function isFiniteIntInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && Math.round(val) >= min && Math.round(val) <= max;
}

export function maxPlausibleDailyScore(
  timeSec: number,
  problems: number,
  laws: number,
  defeated: number,
): number {
  return Math.max(6_000, Math.round(timeSec * 850 + problems * 1800 + laws * 2000 + defeated * 60 + 25_000));
}

function cleanNum(v: unknown, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0;
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

export function cleanSolarpunkRun(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = cleanStr(r.id, 40);
  const at = cleanStr(r.at, 30);
  if (!/^[a-z0-9-]{6,40}$/.test(id) || Number.isNaN(Date.parse(at))) return null;
  const arsenal = Array.isArray(r.arsenal)
    ? r.arsenal.slice(0, 8).map((entry) => {
        const a = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
        return {
          id: cleanStr(a.id, 32),
          pct: cleanNum(a.pct, 100),
          level: cleanNum(a.level, 20),
          evolved: a.evolved === true,
        };
      })
    : [];
  return {
    id,
    at: new Date(at).toISOString(),
    map: cleanStr(r.map, 24).replace(/[^a-z0-9_-]/g, '') || 'goiania',
    victory: r.victory === true,
    overtime: r.overtime === true,
    causePt: cleanStr(r.causePt, 80),
    causeEn: cleanStr(r.causeEn, 80),
    timeSec: cleanNum(r.timeSec, 24 * 3600),
    score: cleanNum(r.score, 1e9),
    pct: cleanNum(r.pct, 100),
    laws: cleanNum(r.laws, 100),
    problems: cleanNum(r.problems, 1e5),
    defeated: cleanNum(r.defeated, 1e7),
    gratitude: cleanNum(r.gratitude, 1e7),
    arsenal,
  };
}

export class ArcadeDb {
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id TEXT NOT NULL,
        day TEXT NOT NULL,
        player_hash TEXT NOT NULL,
        nickname TEXT NOT NULL,
        score INTEGER NOT NULL,
        mode TEXT NOT NULL DEFAULT 'normal',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_scores_game_score ON scores (game_id, score DESC);
      CREATE INDEX IF NOT EXISTS idx_scores_game_day ON scores (game_id, day, score DESC);

      CREATE TABLE IF NOT EXISTS solarpunk_runs (
        player_hash TEXT NOT NULL,
        run_id TEXT NOT NULL,
        at TEXT NOT NULL,
        data TEXT NOT NULL,
        PRIMARY KEY (player_hash, run_id)
      );

      CREATE TABLE IF NOT EXISTS solarpunk_daily (
        day TEXT NOT NULL,
        player_hash TEXT NOT NULL,
        nickname TEXT NOT NULL,
        score INTEGER NOT NULL,
        time_sec INTEGER NOT NULL,
        pct INTEGER NOT NULL,
        problems INTEGER NOT NULL,
        defeated INTEGER NOT NULL,
        laws INTEGER NOT NULL,
        completed INTEGER NOT NULL,
        map TEXT NOT NULL,
        received_at INTEGER NOT NULL,
        PRIMARY KEY (day, player_hash)
      );
      CREATE INDEX IF NOT EXISTS idx_sp_daily_rank ON solarpunk_daily (day, score DESC, received_at ASC);

      CREATE TABLE IF NOT EXISTS solarpunk_world_presence (
        map TEXT NOT NULL,
        player_hash TEXT NOT NULL,
        nickname TEXT NOT NULL,
        tier INTEGER NOT NULL,
        gear_rarity TEXT NOT NULL,
        cosmetic TEXT NOT NULL,
        emote_id INTEGER NOT NULL,
        x INTEGER NOT NULL,
        y INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (map, player_hash)
      );
      CREATE INDEX IF NOT EXISTS idx_sp_world_recent ON solarpunk_world_presence (map, updated_at DESC);

      CREATE TABLE IF NOT EXISTS solarpunk_world_stats (
        map TEXT PRIMARY KEY,
        expeditions_cleared INTEGER NOT NULL DEFAULT 0,
        nodes_gathered INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  ping(): boolean {
    const row = this.db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
    return row?.ok === 1;
  }

  submitScore(input: SubmitScoreInput): ScoreRow {
    const gameId = String(input.gameId || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .slice(0, 64);
    if (!gameId) throw new Error('Invalid gameId');

    if (typeof input.score !== 'number' || !Number.isFinite(input.score)) {
      throw new Error('Score must be a finite number');
    }
    if (input.score < 0 || input.score > 99_999_999) {
      throw new Error('Invalid score range');
    }
    const score = Math.floor(input.score);
    const mode = input.mode === 'daily' ? 'daily' : 'normal';
    let day = getUtcDayKey();
    if (input.day !== undefined) {
      if (!isValidIsoDate(input.day)) {
        throw new Error('Invalid calendar date');
      }
      day = input.day;
    }

    const playerHash = hashPlayerKey(String(input.playerKey || 'anonymous'));
    const nickname = deriveNickname(playerHash, input.nickname);
    const createdAt = new Date().toISOString();

    const stmt = this.db.prepare(
      'INSERT INTO scores (game_id, day, player_hash, nickname, score, mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const res = stmt.run(gameId, day, playerHash, nickname, score, mode, createdAt);
    return {
      id: Number(res.lastInsertRowid),
      gameId,
      day,
      nickname,
      score,
      mode,
      createdAt,
    };
  }

  getTopScores(
    gameId: string,
    options: { mode?: 'normal' | 'daily'; day?: string; limit?: number } = {},
  ): ScoreRow[] {
    const limit = Math.max(1, Math.min(50, options.limit ?? 10));
    if (options.mode === 'daily') {
      const day = options.day ?? getUtcDayKey();
      return this.db
        .prepare(
          `SELECT id, game_id AS gameId, day, nickname, score, mode, created_at AS createdAt
           FROM scores
           WHERE game_id = ? AND mode = 'daily' AND day = ?
           ORDER BY score DESC, id ASC
           LIMIT ?`,
        )
        .all(gameId, day, limit) as unknown as ScoreRow[];
    }
    return this.db
      .prepare(
        `SELECT id, game_id AS gameId, day, nickname, score, mode, created_at AS createdAt
         FROM scores
         WHERE game_id = ?
         ORDER BY score DESC, id ASC
         LIMIT ?`,
      )
      .all(gameId, limit) as unknown as ScoreRow[];
  }

  getGameStats(gameId: string): { totalPlays: number; topScore: number; dailyBest: number } {
    const day = getUtcDayKey();
    const all = this.db
      .prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(score), 0) AS maxScore FROM scores WHERE game_id = ?')
      .get(gameId) as { cnt: number; maxScore: number };
    const daily = this.db
      .prepare(
        "SELECT COALESCE(MAX(score), 0) AS maxScore FROM scores WHERE game_id = ? AND mode = 'daily' AND day = ?",
      )
      .get(gameId, day) as { maxScore: number };

    if (gameId === 'brasil-solarpunk-2030') {
      const spDay = getSaoPauloDayKey();
      const spAll = this.db
        .prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(score), 0) AS maxScore FROM solarpunk_daily')
        .get() as { cnt: number; maxScore: number };
      const spDaily = this.db
        .prepare('SELECT COALESCE(MAX(score), 0) AS maxScore FROM solarpunk_daily WHERE day = ?')
        .get(spDay) as { maxScore: number };
      return {
        totalPlays: Number(all?.cnt ?? 0) + Number(spAll?.cnt ?? 0),
        topScore: Math.max(Number(all?.maxScore ?? 0), Number(spAll?.maxScore ?? 0)),
        dailyBest: Math.max(Number(daily?.maxScore ?? 0), Number(spDaily?.maxScore ?? 0)),
      };
    }

    return {
      totalPlays: Number(all?.cnt ?? 0),
      topScore: Number(all?.maxScore ?? 0),
      dailyBest: Number(daily?.maxScore ?? 0),
    };
  }

  saveSolarpunkRuns(playerKey: string, runs: unknown[]): number {
    const cleanKey = playerKey.trim().toLowerCase();
    const playerHash = hashPlayerKey(cleanKey);
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS n FROM solarpunk_runs WHERE player_hash = ?')
      .get(playerHash) as { n?: number } | undefined;
    if (Number(countRow?.n ?? 0) >= MAX_SOLARPUNK_RUNS_PER_PLAYER) {
      throw new SolarpunkRunsFullError();
    }

    const cleaned = runs
      .slice(0, 20)
      .map((raw) => cleanSolarpunkRun(raw))
      .filter((r): r is NonNullable<typeof r> => r !== null);
    if (cleaned.length === 0) return 0;

    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO solarpunk_runs (player_hash, run_id, at, data) VALUES (?, ?, ?, ?)',
    );
    for (const r of cleaned) {
      stmt.run(playerHash, r.id, r.at, JSON.stringify(r));
    }
    return cleaned.length;
  }

  getSolarpunkRuns(playerKey: string): unknown[] {
    const playerHash = hashPlayerKey(playerKey.trim().toLowerCase());
    const rows = this.db
      .prepare('SELECT data FROM solarpunk_runs WHERE player_hash = ? ORDER BY at DESC LIMIT 300')
      .all(playerHash) as Array<{ data: string }>;
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.data);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  private computeSolarpunkDailyRank(day: string, score: number, receivedAt: number) {
    const rankRow = this.db
      .prepare(
        'SELECT COUNT(*) + 1 AS rank FROM solarpunk_daily WHERE day = ? AND (score > ? OR (score = ? AND received_at < ?))',
      )
      .get(day, score, score, receivedAt) as { rank?: number } | undefined;
    const totalRow = this.db
      .prepare('SELECT COUNT(*) AS total FROM solarpunk_daily WHERE day = ?')
      .get(day) as { total?: number } | undefined;
    return {
      rank: Number(rankRow?.rank ?? 1),
      total: Number(totalRow?.total ?? 1),
    };
  }

  private fetchSolarpunkDailyTop(day: string, limit: number, callerHash: string | null): SolarpunkDailyRow[] {
    const rows = this.db
      .prepare(
        `SELECT player_hash, nickname, score, time_sec, pct, completed, received_at
         FROM solarpunk_daily
         WHERE day = ?
         ORDER BY score DESC, received_at ASC
         LIMIT ?`,
      )
      .all(day, limit) as Array<{
      player_hash: string;
      nickname: string;
      score: number;
      time_sec: number;
      pct: number;
      completed: number;
      received_at: number;
    }>;

    return rows.map((r, i) => ({
      rank: i + 1,
      nickname: r.nickname,
      score: r.score,
      pct: r.pct,
      timeSec: r.time_sec,
      completed: r.completed === 1,
      isSelf: callerHash !== null && r.player_hash === callerHash,
    }));
  }

  getSolarpunkDailyLeaderboard(options: {
    day: string;
    limit?: number;
    playerKey?: string | null;
    includeYesterday?: boolean;
  }) {
    const limit = Math.max(1, Math.min(20, Math.floor(options.limit ?? 10)));
    const callerHash = options.playerKey ? hashPlayerKey(options.playerKey.toLowerCase()) : null;
    const top = this.fetchSolarpunkDailyTop(options.day, limit, callerHash);
    const totalRow = this.db
      .prepare('SELECT COUNT(*) AS total FROM solarpunk_daily WHERE day = ?')
      .get(options.day) as { total?: number } | undefined;

    let self: Omit<SolarpunkDailyRow, 'isSelf'> | null = null;
    if (callerHash) {
      const selfRow = this.db
        .prepare(
          `SELECT nickname, score, time_sec, pct, completed, received_at
           FROM solarpunk_daily
           WHERE day = ? AND player_hash = ?`,
        )
        .get(options.day, callerHash) as
        | {
            nickname: string;
            score: number;
            time_sec: number;
            pct: number;
            completed: number;
            received_at: number;
          }
        | undefined;
      if (selfRow) {
        const { rank } = this.computeSolarpunkDailyRank(options.day, selfRow.score, selfRow.received_at);
        self = {
          rank,
          nickname: selfRow.nickname,
          score: selfRow.score,
          pct: selfRow.pct,
          timeSec: selfRow.time_sec,
          completed: selfRow.completed === 1,
        };
      }
    }

    const result: {
      day: string;
      top: SolarpunkDailyRow[];
      total: number;
      self: Omit<SolarpunkDailyRow, 'isSelf'> | null;
      yesterday?: { day: string; top: SolarpunkDailyRow[] };
    } = {
      day: options.day,
      top,
      total: Number(totalRow?.total ?? 0),
      self,
    };

    if (options.includeYesterday) {
      const yDay = getPreviousIsoDayKey(options.day);
      result.yesterday = {
        day: yDay,
        top: this.fetchSolarpunkDailyTop(yDay, 3, callerHash),
      };
    }

    return result;
  }

  submitSolarpunkDaily(input: SolarpunkDailySubmitInput): SolarpunkDailySubmitResult {
    const cleanKey = input.playerKey.trim().toLowerCase();
    if (!cleanKey) throw new Error('Missing player key');

    const today = getSaoPauloDayKey();
    const yesterday = getPreviousIsoDayKey(today);
    const day = input.day ?? today;
    if (!isValidIsoDate(day) || (day !== today && day !== yesterday)) {
      throw new Error('Invalid day: must be today or yesterday in America/Sao_Paulo');
    }

    if (!isFiniteIntInRange(input.score, 0, 250_000)) {
      throw new Error('Score out of range');
    }
    if (!isFiniteIntInRange(input.timeSec, 1, 315)) {
      throw new Error('Invalid timeSec');
    }
    const pctVal = input.pct ?? 0;
    if (!isFiniteIntInRange(pctVal, 0, 100)) {
      throw new Error('Invalid pct');
    }
    const problemsVal = input.problems ?? 0;
    if (!isFiniteIntInRange(problemsVal, 0, 80)) {
      throw new Error('Invalid problems');
    }
    const defeatedVal = input.defeated ?? 0;
    if (!isFiniteIntInRange(defeatedVal, 0, 4000)) {
      throw new Error('Invalid defeated');
    }
    const lawsVal = input.laws ?? 0;
    if (!isFiniteIntInRange(lawsVal, 0, 32)) {
      throw new Error('Invalid laws');
    }
    if (typeof input.completed !== 'boolean') {
      throw new Error('Invalid completed');
    }

    const map = typeof input.map === 'string' && input.map ? input.map : 'goiania';
    if (!SOLARPUNK_VALID_MAPS.has(map)) {
      throw new Error('Invalid map');
    }

    const score = Math.round(input.score);
    const timeSec = Math.round(input.timeSec);
    const pct = Math.round(pctVal);
    const problems = Math.round(problemsVal);
    const defeated = Math.round(defeatedVal);
    const laws = Math.round(lawsVal);
    const completed = input.completed;

    if (completed && timeSec < 290) {
      throw new Error('Invalid completion time');
    }
    if (score > maxPlausibleDailyScore(timeSec, problems, laws, defeated)) {
      throw new Error('Implausible score');
    }

    const playerHash = hashPlayerKey(cleanKey);

    const existing = this.db
      .prepare('SELECT nickname, score, received_at FROM solarpunk_daily WHERE day = ? AND player_hash = ?')
      .get(day, playerHash) as { nickname: string; score: number; received_at: number } | undefined;

    if (existing) {
      const { rank, total } = this.computeSolarpunkDailyRank(day, existing.score, existing.received_at);
      return {
        ok: false,
        duplicate: true,
        day,
        nickname: existing.nickname,
        score: existing.score,
        rank,
        total,
      };
    }

    const nickname = generateSolarpunkNickname(cleanKey, input.nicknameSeed ?? 0);
    const now = Date.now();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO solarpunk_daily
         (day, player_hash, nickname, score, time_sec, pct, problems, defeated, laws, completed, map, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        day,
        playerHash,
        nickname,
        score,
        timeSec,
        pct,
        problems,
        defeated,
        laws,
        completed ? 1 : 0,
        map,
        now,
      );

    const stored = this.db
      .prepare('SELECT nickname, score, received_at FROM solarpunk_daily WHERE day = ? AND player_hash = ?')
      .get(day, playerHash) as { nickname: string; score: number; received_at: number };

    const { rank, total } = this.computeSolarpunkDailyRank(day, stored.score, stored.received_at);
    const duplicate = stored.received_at !== now;
    return {
      ok: !duplicate,
      duplicate,
      day,
      nickname: stored.nickname,
      score: stored.score,
      rank,
      total,
    };
  }

  getSolarpunkWorldState(map: string) {
    if (!SOLARPUNK_VALID_MAPS.has(map)) {
      throw new Error('Invalid map');
    }
    const since = Date.now() - WORLD_PRESENCE_WINDOW_MS;
    const statsRow = this.db
      .prepare('SELECT expeditions_cleared, nodes_gathered FROM solarpunk_world_stats WHERE map = ?')
      .get(map) as { expeditions_cleared: number; nodes_gathered: number } | undefined;
    const ghostsRows = this.db
      .prepare(
        `SELECT nickname, tier, gear_rarity, cosmetic, emote_id, x, y
         FROM solarpunk_world_presence
         WHERE map = ? AND updated_at >= ?
         ORDER BY updated_at DESC
         LIMIT 6`,
      )
      .all(map, since) as Array<{
      nickname: string;
      tier: number;
      gear_rarity: string;
      cosmetic: string;
      emote_id: number;
      x: number;
      y: number;
    }>;
    const activeRow = this.db
      .prepare('SELECT COUNT(*) AS n FROM solarpunk_world_presence WHERE map = ? AND updated_at >= ?')
      .get(map, since) as { n?: number } | undefined;

    const totalCleared = Number(statsRow?.expeditions_cleared ?? 0);
    const totalNodes = Number(statsRow?.nodes_gathered ?? 0);
    const activeBuilders = Math.max(1, Number(activeRow?.n ?? 0));
    const restorationPct = Math.min(
      100,
      Math.max(12, Math.round(18 + Math.log10(1 + totalCleared * 4 + totalNodes) * 26)),
    );

    return {
      mapId: map,
      totalCleared,
      totalNodes,
      restorationPct,
      activeBuilders,
      ghosts: ghostsRows.map((r) => ({
        nickname: r.nickname,
        tier: clampInt(r.tier, 1, 6, 1),
        gearRarity: SOLARPUNK_VALID_RARITIES.has(r.gear_rarity) ? r.gear_rarity : 'common',
        cosmetic: SOLARPUNK_VALID_COSMETICS.has(r.cosmetic) ? r.cosmetic : 'default',
        emoteId: clampInt(r.emote_id, 0, 12, 0),
        x: clampInt(r.x, 90, 2190, 1140),
        y: clampInt(r.y, 140, 5880, 5660),
      })),
    };
  }

  upsertSolarpunkWorldPresence(input: SolarpunkWorldPresenceInput): { ok: true; nickname: string } {
    const cleanKey = input.playerKey.trim().toLowerCase();
    if (!cleanKey) throw new Error('Missing player key');
    if (!SOLARPUNK_VALID_MAPS.has(input.map)) throw new Error('Invalid map');

    const playerHash = hashPlayerKey(cleanKey);
    const now = Date.now();
    const nickname = generateSolarpunkNickname(cleanKey, input.nicknameSeed ?? 0);
    const tier = clampInt(input.tier, 1, 6, 1);
    const gearRarity =
      typeof input.gearRarity === 'string' && SOLARPUNK_VALID_RARITIES.has(input.gearRarity)
        ? input.gearRarity
        : 'common';
    const cosmetic =
      typeof input.cosmetic === 'string' && SOLARPUNK_VALID_COSMETICS.has(input.cosmetic)
        ? input.cosmetic
        : 'default';
    const emoteId = clampInt(input.emoteId, 0, 12, 0);
    const x = clampInt(input.x, 80, 2200, 1140);
    const y = clampInt(input.y, 120, 5900, 5660);
    const nodesDelta = clampInt(input.nodesDelta, 0, 12, 0);
    const cleared = input.cleared === true;

    this.db
      .prepare(
        `INSERT INTO solarpunk_world_presence
         (map, player_hash, nickname, tier, gear_rarity, cosmetic, emote_id, x, y, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(map, player_hash) DO UPDATE SET
           nickname = excluded.nickname,
           tier = excluded.tier,
           gear_rarity = excluded.gear_rarity,
           cosmetic = excluded.cosmetic,
           emote_id = excluded.emote_id,
           x = excluded.x,
           y = excluded.y,
           updated_at = excluded.updated_at`,
      )
      .run(input.map, playerHash, nickname, tier, gearRarity, cosmetic, emoteId, x, y, now);

    if (cleared || nodesDelta > 0) {
      this.db
        .prepare(
          `INSERT INTO solarpunk_world_stats (map, expeditions_cleared, nodes_gathered, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(map) DO UPDATE SET
             expeditions_cleared = expeditions_cleared + excluded.expeditions_cleared,
             nodes_gathered = nodes_gathered + excluded.nodes_gathered,
             updated_at = excluded.updated_at`,
        )
        .run(input.map, cleared ? 1 : 0, nodesDelta, now);
    }

    return { ok: true, nickname };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
