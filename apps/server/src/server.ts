import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { buildCatalog } from './catalog.js';
import {
  ArcadeDb,
  SOLARPUNK_VALID_MAPS,
  SolarpunkRunsFullError,
  getSaoPauloDayKey,
  getUtcDayKey,
  isValidIsoDate,
} from './db.js';

export interface ArcadeServerOptions {
  host?: string;
  port?: number;
  publishedRoot?: string;
  repoRoot?: string;
  dbPath?: string;
  tailscaleUrl?: string | null;
}

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
  '.sh': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
};

const SAFE_QA_ARTIFACT_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.json', '.txt', '.log']);

function safeJoin(rootDir: string, relPath: string): string | null {
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(rootDir);
  } catch {
    return null;
  }
  const normalized = path.posix.normalize(`/${relPath}`).replace(/^\/+/, '');
  const candidate = path.resolve(rootReal, normalized);
  if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) return null;

  let targetReal: string;
  try {
    targetReal = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  if (targetReal !== rootReal && !targetReal.startsWith(rootReal + path.sep)) return null;
  return targetReal;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown, headOnly = false) {
  if (res.headersSent || res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(headOnly ? undefined : payload);
}

function sendFile(res: http.ServerResponse, filePath: string, cacheControl = 'no-cache', headOnly = false) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });
    if (headOnly) {
      res.end();
      return true;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        sendJson(res, 404, { error: 'Not found' });
      } else if (!res.writableEnded) {
        res.destroy();
      }
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
    return true;
  } catch {
    return false;
  }
}

function assertJsonContentType(req: http.IncomingMessage) {
  const ct = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (ct !== 'application/json') {
    throw new HttpError(415, 'Content-Type must be application/json');
  }
}

async function readJsonBody(
  req: http.IncomingMessage,
  maxBytes = 64 * 1024,
): Promise<Record<string, unknown>> {
  assertJsonContentType(req);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new HttpError(413, 'Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'JSON object body required');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Malformed JSON body');
  }
}

function parseOptionalDayParam(urlObj: URL): string | undefined {
  const raw = urlObj.searchParams.get('day');
  if (raw === null) return undefined;
  if (!isValidIsoDate(raw)) {
    throw new HttpError(400, 'Invalid calendar date');
  }
  return raw;
}

export function createArcadeServer(options: ArcadeServerOptions = {}) {
  const host = options.host ?? process.env.GALERA_HUB_HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.GALERA_HUB_PORT ?? 5173);
  const dataHome = path.join(os.homedir(), '.local/share/galera-games');
  const publishedRoot =
    options.publishedRoot ?? process.env.GALERA_PUBLISHED_ROOT ?? path.join(dataHome, 'published');
  const repoRoot =
    options.repoRoot ?? process.env.GALERA_REPO_ROOT ?? path.resolve(import.meta.dirname, '../../..');
  const dbPath = options.dbPath ?? process.env.GALERA_DB_PATH ?? path.join(dataHome, 'arcade.sqlite');
  const tailscaleUrl = options.tailscaleUrl ?? process.env.GALERA_TAILSCALE_URL ?? null;

  const db = new ArcadeDb(dbPath);
  const startedAt = Date.now();
  let stopped = false;

  const server = http.createServer(async (req, res) => {
    try {
      const method = req.method || 'GET';
      const isRead = method === 'GET' || method === 'HEAD';
      const headOnly = method === 'HEAD';
      const rawUrl = req.url || '/';
      if (rawUrl.toLowerCase().includes('%2e%2e') || /(?:^|\/)\.\.(?:\/|$|\?)/.test(rawUrl)) {
        return sendJson(res, 404, { error: 'Not found' }, headOnly);
      }
      const urlObj = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
      let pathname: string;
      try {
        pathname = decodeURIComponent(urlObj.pathname);
      } catch {
        return sendJson(res, 400, { error: 'Malformed URL' }, headOnly);
      }
      if (/(?:^|\/)\.\.(?:\/|$)/.test(pathname)) {
        return sendJson(res, 404, { error: 'Not found' }, headOnly);
      }

      // --- API routes ---
      if (pathname === '/api/health' && isRead) {
        const cat = buildCatalog(publishedRoot, repoRoot, db);
        return sendJson(
          res,
          200,
          {
            ok: true,
            dbOk: db.ping(),
            uptimeSec: Math.round((Date.now() - startedAt) / 1000),
            libraryCount: cat.library.length,
            previewCount: cat.preview.length,
            tailscaleUrl,
          },
          headOnly,
        );
      }

      if (pathname === '/api/catalog' && isRead) {
        return sendJson(
          res,
          200,
          {
            ...buildCatalog(publishedRoot, repoRoot, db),
            tailscaleUrl,
          },
          headOnly,
        );
      }

      const scoreMatch = pathname.match(/^\/api\/scores\/([a-z0-9-]+)$/);
      if (scoreMatch) {
        const gameId = scoreMatch[1];
        if (isRead) {
          const mode = urlObj.searchParams.get('mode') === 'daily' ? 'daily' : 'normal';
          const day = parseOptionalDayParam(urlObj);
          return sendJson(
            res,
            200,
            {
              gameId,
              mode,
              day: day ?? getUtcDayKey(),
              scores: db.getTopScores(gameId, { mode, day, limit: 20 }),
              stats: db.getGameStats(gameId),
            },
            headOnly,
          );
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          if (typeof body.score !== 'number' || !Number.isFinite(body.score)) {
            throw new HttpError(400, 'score must be a finite number');
          }
          if (body.day !== undefined && !isValidIsoDate(body.day)) {
            throw new HttpError(400, 'Invalid calendar date');
          }
          const playerKey = String(req.headers['x-player-key'] || body.playerKey || 'local-player');
          try {
            const row = db.submitScore({
              gameId,
              playerKey,
              nickname: typeof body.nickname === 'string' ? body.nickname : undefined,
              score: body.score,
              mode: body.mode === 'daily' ? 'daily' : 'normal',
              day: typeof body.day === 'string' ? body.day : undefined,
            });
            return sendJson(res, 201, { ok: true, entry: row });
          } catch (err) {
            throw new HttpError(400, err instanceof Error ? err.message : 'Invalid score payload');
          }
        }
      }

      const dailyMatch = pathname.match(/^\/api\/daily\/([a-z0-9-]+)$/);
      if (dailyMatch && isRead) {
        const gameId = dailyMatch[1];
        const day = parseOptionalDayParam(urlObj) ?? getUtcDayKey();
        return sendJson(
          res,
          200,
          {
            gameId,
            day,
            top: db.getTopScores(gameId, { mode: 'daily', day, limit: 10 }),
          },
          headOnly,
        );
      }

      // --- Brasil Solarpunk 2030 local API compatibility routes ---
      if (pathname === '/api/runs') {
        const key = String(req.headers['x-player-key'] || '').trim();
        if (!key) {
          throw new HttpError(400, 'Missing x-player-key header');
        }
        if (isRead) {
          return sendJson(res, 200, { runs: db.getSolarpunkRuns(key) }, headOnly);
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          if (!Array.isArray(body.runs) || body.runs.length === 0) {
            throw new HttpError(400, 'Non-empty runs array required');
          }
          let stored: number;
          try {
            stored = db.saveSolarpunkRuns(key, body.runs);
          } catch (err) {
            if (err instanceof SolarpunkRunsFullError) {
              throw new HttpError(507, err.message);
            }
            throw err;
          }
          if (stored === 0) {
            throw new HttpError(400, 'No valid runs');
          }
          return sendJson(res, 200, { ok: true, stored });
        }
      }

      if (pathname === '/api/daily') {
        if (isRead) {
          const day = parseOptionalDayParam(urlObj) ?? getSaoPauloDayKey();
          const limitRaw = urlObj.searchParams.get('limit');
          const limitNum = limitRaw !== null ? Number(limitRaw) : 10;
          const limit = Number.isFinite(limitNum) ? Math.max(1, Math.min(20, Math.floor(limitNum))) : 10;
          const rawKey = String(req.headers['x-player-key'] || '').trim();
          const includeYesterday = urlObj.searchParams.get('includeYesterday') === '1';
          const payload = db.getSolarpunkDailyLeaderboard({
            day,
            limit,
            playerKey: rawKey || null,
            includeYesterday,
          });
          return sendJson(res, 200, payload, headOnly);
        }
        if (method === 'POST') {
          const body = await readJsonBody(req, 16 * 1024);
          const key = String(
            req.headers['x-player-key'] || (typeof body.playerKey === 'string' ? body.playerKey : ''),
          ).trim();
          if (!key) {
            throw new HttpError(400, 'Missing x-player-key');
          }
          if (typeof body.score !== 'number' || !Number.isFinite(body.score)) {
            throw new HttpError(400, 'score must be a finite number');
          }
          if (body.day !== undefined && !isValidIsoDate(body.day)) {
            throw new HttpError(400, 'Invalid calendar date');
          }
          let result;
          try {
            result = db.submitSolarpunkDaily({
              playerKey: key,
              day: typeof body.day === 'string' ? body.day : undefined,
              map: typeof body.map === 'string' ? body.map : undefined,
              score: body.score,
              timeSec: typeof body.timeSec === 'number' ? body.timeSec : undefined,
              pct: typeof body.pct === 'number' ? body.pct : undefined,
              problems: typeof body.problems === 'number' ? body.problems : undefined,
              defeated: typeof body.defeated === 'number' ? body.defeated : undefined,
              laws: typeof body.laws === 'number' ? body.laws : undefined,
              completed: typeof body.completed === 'boolean' ? body.completed : undefined,
              nicknameSeed: typeof body.nicknameSeed === 'number' ? body.nicknameSeed : undefined,
            });
          } catch (err) {
            throw new HttpError(400, err instanceof Error ? err.message : 'Invalid daily score');
          }

          if (result.duplicate) {
            return sendJson(res, 409, {
              ok: false,
              error: 'already submitted',
              duplicate: true,
              day: result.day,
              nickname: result.nickname,
              score: result.score,
              rank: result.rank,
              total: result.total,
            });
          }
          return sendJson(res, 201, {
            ok: true,
            day: result.day,
            nickname: result.nickname,
            score: result.score,
            rank: result.rank,
            total: result.total,
          });
        }
      }

      if (pathname === '/api/world/state' && isRead) {
        const map = urlObj.searchParams.get('map') ?? 'goiania';
        if (!SOLARPUNK_VALID_MAPS.has(map)) {
          throw new HttpError(400, 'Invalid map');
        }
        return sendJson(res, 200, db.getSolarpunkWorldState(map), headOnly);
      }

      if (pathname === '/api/world/presence' && method === 'POST') {
        const key = String(req.headers['x-player-key'] || '').trim();
        if (!key) throw new HttpError(400, 'Missing x-player-key');
        const body = await readJsonBody(req, 8 * 1024);
        const map = typeof body.map === 'string' ? body.map : '';
        if (!SOLARPUNK_VALID_MAPS.has(map)) {
          throw new HttpError(400, 'Invalid map');
        }
        const result = db.upsertSolarpunkWorldPresence({
          playerKey: key,
          map,
          nicknameSeed: typeof body.nicknameSeed === 'number' ? body.nicknameSeed : undefined,
          tier: typeof body.tier === 'number' ? body.tier : undefined,
          gearRarity: typeof body.gearRarity === 'string' ? body.gearRarity : undefined,
          cosmetic: typeof body.cosmetic === 'string' ? body.cosmetic : undefined,
          emoteId: typeof body.emoteId === 'number' ? body.emoteId : undefined,
          x: typeof body.x === 'number' ? body.x : undefined,
          y: typeof body.y === 'number' ? body.y : undefined,
          nodesDelta: typeof body.nodesDelta === 'number' ? body.nodesDelta : undefined,
          cleared: body.cleared === true,
        });
        return sendJson(res, 200, result);
      }

      // --- QA Artifacts (contact sheets, motion strips, JSON/logs only; no HTML/SVG/JS) ---
      if (pathname.startsWith('/qa-artifacts/') && isRead) {
        const rel = pathname.slice('/qa-artifacts/'.length);
        const full = safeJoin(path.join(repoRoot, 'docs/factory-logs'), rel);
        if (
          full &&
          SAFE_QA_ARTIFACT_EXTS.has(path.extname(full).toLowerCase()) &&
          sendFile(res, full, 'no-cache', headOnly)
        ) {
          return;
        }
        return sendJson(res, 404, { error: 'Artifact not found' }, headOnly);
      }

      // --- Published Games (/games/<slug>/...) & Preview Shelf (/preview/<slug>/...) ---
      const shelfMatch = pathname.match(/^\/(games|preview)\/([a-z0-9-]+)(\/.*)?$/);
      if (shelfMatch && isRead) {
        const [, shelfDir, slug, tail] = shelfMatch;
        if (!tail) {
          res.writeHead(302, {
            Location: `/${shelfDir}/${slug}/${urlObj.search}`,
            'X-Content-Type-Options': 'nosniff',
          });
          res.end();
          return;
        }
        const gameRoot = path.join(publishedRoot, shelfDir, slug, 'current');
        const rel = tail === '/' ? 'index.html' : tail.slice(1);
        const full = safeJoin(gameRoot, rel);
        const cache =
          rel.startsWith('build/') || rel.startsWith('assets/') ? 'public, max-age=300' : 'no-cache';
        if (full && sendFile(res, full, cache, headOnly)) return;
        if (!path.extname(rel)) {
          const fallbackIndex = safeJoin(gameRoot, 'index.html');
          if (fallbackIndex && sendFile(res, fallbackIndex, 'no-cache', headOnly)) return;
        }
        return sendJson(res, 404, { error: 'Game asset not found' }, headOnly);
      }

      // --- Portal UI & Solarpunk root-asset compatibility bridge ---
      if (isRead) {
        const portalRoot = path.join(publishedRoot, 'portal/current');
        const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
        const portalFile = safeJoin(portalRoot, rel);
        if (
          portalFile &&
          sendFile(res, portalFile, rel.startsWith('assets/') ? 'public, max-age=300' : 'no-cache', headOnly)
        ) {
          return;
        }

        // Solarpunk references root-relative /build/* and /assets/*; honor Referer if preview shelf is active
        if (
          pathname.startsWith('/build/') ||
          pathname.startsWith('/assets/') ||
          pathname === '/favicon.svg' ||
          pathname === '/manifest.webmanifest' ||
          pathname === '/install-steamos.sh'
        ) {
          const referer = String(req.headers.referer || '');
          const isPreviewReferer = referer.includes('/preview/brasil-solarpunk-2030');
          const spRoot = path.join(
            publishedRoot,
            isPreviewReferer
              ? 'preview/brasil-solarpunk-2030/current'
              : 'games/brasil-solarpunk-2030/current',
          );
          const spFile = safeJoin(spRoot, rel);
          if (spFile && sendFile(res, spFile, 'public, max-age=300', headOnly)) return;
        }
      }

      sendJson(res, 404, { error: 'Not found' }, headOnly);
    } catch (err) {
      if (res.headersSent || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
      }
      if (err instanceof HttpError) {
        return sendJson(res, err.status, { error: err.message });
      }
      sendJson(res, 500, { error: 'Internal server error' });
    }
  });

  let actualUrl = `http://${host}:${port}`;

  return {
    get url() {
      return actualUrl;
    },
    async start() {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          const addr = server.address();
          if (addr && typeof addr === 'object') {
            actualUrl = `http://${addr.address === '0.0.0.0' ? '127.0.0.1' : addr.address}:${addr.port}`;
          }
          resolve();
        });
      });
      return actualUrl;
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      server.closeIdleConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}
