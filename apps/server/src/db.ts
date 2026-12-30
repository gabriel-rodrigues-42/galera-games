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

const ADJECTIVES = ['Solar', 'Arretado', 'Veloz', 'Raiz', 'Brabo', 'Criativo', 'Firme', 'Sagaz'];
const NOUNS = ['Capivara', 'Tucano', 'Sabiá', 'Onça', 'Boto', 'Arara', 'Lobo-Guará', 'Quati'];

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

export function getUtcDayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export class ArcadeDb {
  private readonly db: DatabaseSync;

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

    const rawScore = Number(input.score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 99_999_999) {
      throw new Error('Invalid score');
    }
    const score = Math.floor(rawScore);
    const mode = input.mode === 'daily' ? 'daily' : 'normal';
    const day = input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : getUtcDayKey();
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
    return {
      totalPlays: Number(all?.cnt ?? 0),
      topScore: Number(all?.maxScore ?? 0),
      dailyBest: Number(daily?.maxScore ?? 0),
    };
  }

  saveSolarpunkRuns(
    playerKey: string,
    runs: Array<{ id?: string; at?: string; [k: string]: unknown }>,
  ): number {
    const playerHash = hashPlayerKey(playerKey);
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO solarpunk_runs (player_hash, run_id, at, data) VALUES (?, ?, ?, ?)',
    );
    let saved = 0;
    for (const r of runs.slice(0, 20)) {
      const id = String(r.id || crypto.randomUUID()).slice(0, 64);
      const at = String(r.at || new Date().toISOString()).slice(0, 40);
      stmt.run(playerHash, id, at, JSON.stringify(r));
      saved++;
    }
    return saved;
  }

  getSolarpunkRuns(playerKey: string): unknown[] {
    const playerHash = hashPlayerKey(playerKey);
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

  close() {
    this.db.close();
  }
}
