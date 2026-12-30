import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { buildCatalog } from './catalog.js';
import { ArcadeDb, getUtcDayKey } from './db.js';

export interface ArcadeServerOptions {
  host?: string;
  port?: number;
  publishedRoot?: string;
  repoRoot?: string;
  dbPath?: string;
  tailscaleUrl?: string | null;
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
};

function safeJoin(rootDir: string, relPath: string): string | null {
  const normalized = path.posix.normalize(`/${relPath}`).replace(/^\/+/, '');
  const full = path.resolve(rootDir, normalized);
  const rootResolved = path.resolve(rootDir);
  if (full !== rootResolved && !full.startsWith(rootResolved + path.sep)) return null;
  return full;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function sendFile(res: http.ServerResponse, filePath: string, cacheControl = 'no-cache') {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': cacheControl,
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  } catch {
    return false;
  }
}

async function readJsonBody(
  req: http.IncomingMessage,
  maxBytes = 64 * 1024,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

export function createArcadeServer(options: ArcadeServerOptions = {}) {
  const host = options.host ?? process.env.GALERA_HUB_HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.GALERA_HUB_PORT ?? 4200);
  const dataHome = path.join(os.homedir(), '.local/share/galera-games');
  const publishedRoot =
    options.publishedRoot ?? process.env.GALERA_PUBLISHED_ROOT ?? path.join(dataHome, 'published');
  const repoRoot =
    options.repoRoot ?? process.env.GALERA_REPO_ROOT ?? path.resolve(import.meta.dirname, '../../..');
  const dbPath = options.dbPath ?? process.env.GALERA_DB_PATH ?? path.join(dataHome, 'arcade.sqlite');
  const tailscaleUrl = options.tailscaleUrl ?? process.env.GALERA_TAILSCALE_URL ?? null;

  const db = new ArcadeDb(dbPath);
  const startedAt = Date.now();

  const server = http.createServer(async (req, res) => {
    try {
      const method = req.method || 'GET';
      const rawUrl = req.url || '/';
      if (rawUrl.toLowerCase().includes('%2e%2e') || /(?:^|\/)\.\.(?:\/|$|\?)/.test(rawUrl)) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      const urlObj = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(urlObj.pathname);
      if (/(?:^|\/)\.\.(?:\/|$)/.test(pathname)) {
        return sendJson(res, 404, { error: 'Not found' });
      }

      // --- API routes ---
      if (pathname === '/api/health' && method === 'GET') {
        const cat = buildCatalog(publishedRoot, repoRoot, db);
        return sendJson(res, 200, {
          ok: true,
          dbOk: db.ping(),
          uptimeSec: Math.round((Date.now() - startedAt) / 1000),
          libraryCount: cat.library.length,
          previewCount: cat.preview.length,
          tailscaleUrl,
        });
      }

      if (pathname === '/api/catalog' && method === 'GET') {
        return sendJson(res, 200, {
          ...buildCatalog(publishedRoot, repoRoot, db),
          tailscaleUrl,
        });
      }

      const scoreMatch = pathname.match(/^\/api\/scores\/([a-z0-9-]+)$/);
      if (scoreMatch) {
        const gameId = scoreMatch[1];
        if (method === 'GET') {
          const mode = urlObj.searchParams.get('mode') === 'daily' ? 'daily' : 'normal';
          const day = urlObj.searchParams.get('day') ?? undefined;
          return sendJson(res, 200, {
            gameId,
            mode,
            day: day ?? getUtcDayKey(),
            scores: db.getTopScores(gameId, { mode, day, limit: 20 }),
            stats: db.getGameStats(gameId),
          });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const playerKey = String(req.headers['x-player-key'] || body.playerKey || 'local-player');
          const row = db.submitScore({
            gameId,
            playerKey,
            nickname: typeof body.nickname === 'string' ? body.nickname : undefined,
            score: Number(body.score),
            mode: body.mode === 'daily' ? 'daily' : 'normal',
            day: typeof body.day === 'string' ? body.day : undefined,
          });
          return sendJson(res, 201, { ok: true, entry: row });
        }
      }

      const dailyMatch = pathname.match(/^\/api\/daily\/([a-z0-9-]+)$/);
      if (dailyMatch && method === 'GET') {
        const gameId = dailyMatch[1];
        const day = urlObj.searchParams.get('day') ?? getUtcDayKey();
        return sendJson(res, 200, {
          gameId,
          day,
          top: db.getTopScores(gameId, { mode: 'daily', day, limit: 10 }),
        });
      }

      // Solarpunk D1 API local compatibility routes (/api/runs, /api/daily, /api/world)
      if (pathname === '/api/runs') {
        const key = String(req.headers['x-player-key'] || '');
        if (!key) return sendJson(res, 200, { runs: [] });
        if (method === 'GET') {
          return sendJson(res, 200, { runs: db.getSolarpunkRuns(key) });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const runs = Array.isArray(body.runs) ? (body.runs as Array<Record<string, unknown>>) : [];
          return sendJson(res, 200, { ok: true, stored: db.saveSolarpunkRuns(key, runs) });
        }
      }

      if (pathname === '/api/daily') {
        const day = urlObj.searchParams.get('day') ?? getUtcDayKey();
        if (method === 'GET') {
          return sendJson(res, 200, {
            day,
            top: db.getTopScores('brasil-solarpunk-2030', { mode: 'daily', day, limit: 10 }),
            yesterdayTop: [],
            caller: null,
          });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const key = String(req.headers['x-player-key'] || body.playerKey || 'local-player');
          const entry = db.submitScore({
            gameId: 'brasil-solarpunk-2030',
            playerKey: key,
            score: Number(body.score ?? 0),
            mode: 'daily',
            day: typeof body.day === 'string' ? body.day : day,
          });
          return sendJson(res, 200, { ok: true, accepted: true, entry });
        }
      }

      if (pathname === '/api/world') {
        return sendJson(res, 200, { ok: true, activePlayers: 1, hotspots: [] });
      }

      // --- QA Artifacts (contact sheets, motion strips, JSON) ---
      if (pathname.startsWith('/qa-artifacts/') && method === 'GET') {
        const rel = pathname.slice('/qa-artifacts/'.length);
        const full = safeJoin(path.join(repoRoot, 'docs/factory-logs'), rel);
        if (full && sendFile(res, full, 'no-cache')) return;
        return sendJson(res, 404, { error: 'Artifact not found' });
      }

      // --- Published Games (/games/<slug>/...) & Preview Shelf (/preview/<slug>/...) ---
      const shelfMatch = pathname.match(/^\/(games|preview)\/([a-z0-9-]+)(\/.*)?$/);
      if (shelfMatch && method === 'GET') {
        const [, shelfDir, slug, tail] = shelfMatch;
        if (!tail) {
          res.writeHead(302, { Location: `/${shelfDir}/${slug}/${urlObj.search}` });
          res.end();
          return;
        }
        const gameRoot = path.join(publishedRoot, shelfDir, slug, 'current');
        const rel = tail === '/' ? 'index.html' : tail.slice(1);
        const full = safeJoin(gameRoot, rel);
        const cache =
          rel.startsWith('build/') || rel.startsWith('assets/') ? 'public, max-age=300' : 'no-cache';
        if (full && sendFile(res, full, cache)) return;
        // Fallback to game index.html for SPA routes without extension
        if (!path.extname(rel) && sendFile(res, path.join(gameRoot, 'index.html'), 'no-cache')) return;
        return sendJson(res, 404, { error: 'Game asset not found' });
      }

      // --- Portal UI & Solarpunk root-asset compatibility bridge ---
      if (method === 'GET') {
        const portalRoot = path.join(publishedRoot, 'portal/current');
        const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
        const portalFile = safeJoin(portalRoot, rel);
        if (
          portalFile &&
          sendFile(res, portalFile, rel.startsWith('assets/') ? 'public, max-age=300' : 'no-cache')
        ) {
          return;
        }

        // Solarpunk references root-relative /build/* and /assets/* without needing Vite config changes
        if (
          pathname.startsWith('/build/') ||
          pathname.startsWith('/assets/') ||
          pathname === '/favicon.svg' ||
          pathname === '/manifest.webmanifest' ||
          pathname === '/install-steamos.sh'
        ) {
          const spRoot = path.join(publishedRoot, 'games/brasil-solarpunk-2030/current');
          const spFile = safeJoin(spRoot, rel);
          if (spFile && sendFile(res, spFile, 'public, max-age=300')) return;
        }
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      sendJson(res, 400, { error: msg });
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
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}
