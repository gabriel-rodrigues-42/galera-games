import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ArcadeDb,
  MAX_SOLARPUNK_RUNS_PER_PLAYER,
  SolarpunkRunsFullError,
  getPreviousIsoDayKey,
  getSaoPauloDayKey,
} from './db.js';
import { createArcadeServer } from './server.js';

describe('@galera/server', () => {
  it('serves health (GET+HEAD), two-shelf catalog, SQLite scores, Solarpunk API, and security defenses', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-hub-test-'));
    const pub = path.join(tmp, 'published');
    const outsideSecret = path.join(tmp, 'secret.txt');
    fs.writeFileSync(outsideSecret, 'TOP_SECRET_OUTSIDE_ROOT');

    fs.mkdirSync(path.join(pub, 'portal/current'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'portal/current/index.html'), '<html><body>Portal</body></html>');

    fs.mkdirSync(path.join(pub, 'games/alex/current'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'games/alex/current/index.html'), '<html><body>Alex</body></html>');
    // Symlink inside game dir pointing outside published root
    fs.symlinkSync(outsideSecret, path.join(pub, 'games/alex/current/escape.txt'));

    fs.mkdirSync(path.join(pub, 'games/brasil-solarpunk-2030/current/build'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'games/brasil-solarpunk-2030/current/index.html'), '<html>SP Lib</html>');
    fs.writeFileSync(path.join(pub, 'games/brasil-solarpunk-2030/current/build/app.js'), '// library');

    fs.mkdirSync(path.join(pub, 'preview/brasil-solarpunk-2030/current/build'), { recursive: true });
    fs.writeFileSync(
      path.join(pub, 'preview/brasil-solarpunk-2030/current/index.html'),
      '<html>SP Prev</html>',
    );
    fs.writeFileSync(path.join(pub, 'preview/brasil-solarpunk-2030/current/build/app.js'), '// preview');

    // Malformed & hostile galera-game.json fields must not crash /api/catalog or inject external URLs
    fs.mkdirSync(path.join(pub, 'preview/pilot-01/current'), { recursive: true });
    fs.writeFileSync(
      path.join(pub, 'preview/pilot-01/current/index.html'),
      '<html><body>Pilot</body></html>',
    );
    fs.writeFileSync(
      path.join(pub, 'preview/pilot-01/current/galera-game.json'),
      JSON.stringify({
        slug: 'pilot-01',
        title: 12345,
        tagline: { bad: true },
        thumbnailUrl: 'https://evil.example/x.png',
        iconUrl: 'javascript:alert(1)',
        engine: 'phaser',
        genre: 'Puzzle',
      }),
    );

    // QA artifacts: allow .png/.json, block .html/.svg including symlinked disguised.png -> xss.html
    fs.mkdirSync(path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1/qa-report.json'), '{"ok":true}');
    fs.writeFileSync(
      path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1/xss.html'),
      '<script>alert(1)</script>',
    );
    fs.symlinkSync(
      path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1/xss.html'),
      path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1/disguised.png'),
    );

    const srv = createArcadeServer({
      host: '127.0.0.1',
      port: 0,
      publishedRoot: pub,
      repoRoot: tmp,
      dbPath: ':memory:',
    });
    const base = await srv.start();

    try {
      const headHealth = await fetch(`${base}/api/health`, { method: 'HEAD' });
      expect(headHealth.status).toBe(200);
      expect(headHealth.headers.get('x-content-type-options')).toBe('nosniff');
      expect(await headHealth.text()).toBe('');

      const health = await (await fetch(`${base}/api/health`)).json();
      expect(health).toMatchObject({ ok: true, dbOk: true, libraryCount: 2, previewCount: 2 });

      // CSRF protection: text/plain POST rejected with 415
      const csrfAttempt = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ score: 999 }),
      });
      expect(csrfAttempt.status).toBe(415);

      // Non-numeric score coercion rejected
      for (const badScore of [null, '', false, '123', NaN]) {
        const res = await fetch(`${base}/api/scores/alex`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ score: badScore }),
        });
        expect(res.status).toBe(400);
      }

      // Impossible calendar dates rejected on POST and GET
      const badPostDate = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: 100, mode: 'daily', day: '2026-02-31' }),
      });
      expect(badPostDate.status).toBe(400);

      const badGetDate = await fetch(`${base}/api/daily?day=2026-02-31`);
      expect(badGetDate.status).toBe(400);

      const badScoresGetDate = await fetch(`${base}/api/scores/alex?mode=daily&day=2026-99-99`);
      expect(badScoresGetDate.status).toBe(400);

      // Valid score submission
      const postScore = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'test-key-123' },
        body: JSON.stringify({ score: 4200, mode: 'daily', nickname: 'Gabriel', day: '2026-02-28' }),
      });
      expect(postScore.status).toBe(201);

      const badJson = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-json',
      });
      expect(badJson.status).toBe(400);

      const hugePayload = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: 1, pad: 'x'.repeat(70_000) }),
      });
      expect(hugePayload.status).toBe(413);

      // Solarpunk /api/world/state & /api/world/presence (real rarities + unlockable cosmetics)
      const worldPresence = await fetch(`${base}/api/world/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': '0123456789abcdef0123456789abcdef' },
        body: JSON.stringify({
          map: 'goiania',
          tier: 3,
          gearRarity: 'solar',
          cosmetic: 'ipe_cape',
          emoteId: 2,
          x: 500,
          y: 900,
          nodesDelta: 3,
          cleared: true,
        }),
      });
      expect(worldPresence.status).toBe(200);
      expect((await worldPresence.json()).ok).toBe(true);

      // Bogus rarity/cosmetic fall back to common/default
      const bogusPresence = await fetch(`${base}/api/world/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'fedcba9876543210fedcba9876543210' },
        body: JSON.stringify({
          map: 'goiania',
          gearRarity: 'legendary',
          cosmetic: 'cerrado',
        }),
      });
      expect(bogusPresence.status).toBe(200);

      const worldState = await (await fetch(`${base}/api/world/state?map=goiania`)).json();
      expect(worldState).toMatchObject({
        mapId: 'goiania',
        totalCleared: 1,
        totalNodes: 3,
        activeBuilders: 2,
      });
      expect(worldState.ghosts).toHaveLength(2);
      expect(worldState.ghosts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ tier: 3, gearRarity: 'solar', cosmetic: 'ipe_cape' }),
          expect.objectContaining({ gearRarity: 'common', cosmetic: 'default' }),
        ]),
      );

      // Solarpunk /api/daily: America/Sao_Paulo today/yesterday, bounds, anti-cheat, first-wins
      const spToday = getSaoPauloDayKey();
      const spYesterday = getPreviousIsoDayKey(spToday);

      const staleDayPost = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: '2025-01-01',
          map: 'goiania',
          score: 5000,
          timeSec: 300,
          pct: 100,
          completed: true,
        }),
      });
      expect(staleDayPost.status).toBe(400);

      const badCompletion = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: spToday,
          map: 'goiania',
          score: 5000,
          timeSec: 120,
          pct: 100,
          completed: true,
        }),
      });
      expect(badCompletion.status).toBe(400);

      const implausibleScore = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: spToday,
          map: 'goiania',
          score: 200_000,
          timeSec: 10,
          pct: 5,
          problems: 0,
          defeated: 5,
          laws: 0,
          completed: false,
        }),
      });
      expect(implausibleScore.status).toBe(400);

      const dailyPost1 = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: spToday,
          map: 'goiania',
          score: 54000,
          timeSec: 300,
          pct: 100,
          problems: 12,
          defeated: 420,
          laws: 6,
          completed: true,
          nicknameSeed: 3,
        }),
      });
      expect(dailyPost1.status).toBe(201);
      const dailyBody1 = await dailyPost1.json();
      expect(dailyBody1).toMatchObject({ ok: true, day: spToday, score: 54000, rank: 1, total: 1 });
      expect(typeof dailyBody1.nickname).toBe('string');

      // Duplicate daily submission returns 409 first-wins
      const dailyPost2 = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: spToday,
          map: 'goiania',
          score: 99000,
          timeSec: 300,
          pct: 100,
          problems: 20,
          defeated: 500,
          laws: 10,
          completed: true,
        }),
      });
      expect(dailyPost2.status).toBe(409);
      const dailyBody2 = await dailyPost2.json();
      expect(dailyBody2).toMatchObject({ duplicate: true, score: 54000, rank: 1, total: 1 });

      const dailyGet = await (
        await fetch(`${base}/api/daily?includeYesterday=1`, {
          headers: { 'x-player-key': 'ABCDEF0123456789ABCDEF0123456789' },
        })
      ).json();
      expect(dailyGet).toMatchObject({
        day: spToday,
        total: 1,
        self: { rank: 1, score: 54000, pct: 100, timeSec: 300, completed: true },
        yesterday: { day: spYesterday, top: [] },
      });
      expect(dailyGet.top[0]).toMatchObject({
        rank: 1,
        score: 54000,
        pct: 100,
        timeSec: 300,
        completed: true,
        isSelf: true,
      });

      // Solarpunk /api/runs: missing header -> 400; empty/all-invalid -> 400; case-normalized key; INSERT OR IGNORE + field whitelist
      const runsNoKey = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runs: [{ id: 'run-0001', at: '2026-03-15T12:00:00Z' }] }),
      });
      expect(runsNoKey.status).toBe(400);

      const runsAllInvalid = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'Player-Run-Key' },
        body: JSON.stringify({ runs: [null, 'bad', { id: 'x', at: 'not-a-date' }] }),
      });
      expect(runsAllInvalid.status).toBe(400);

      const runsMixed = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'Player-Run-Key' },
        body: JSON.stringify({
          runs: [
            null,
            'bad',
            {
              id: 'run-000001',
              at: '2026-03-15T12:00:00Z',
              map: 'goiania',
              score: 1000,
              evilExtraField: 'must-strip',
            },
          ],
        }),
      });
      expect(runsMixed.status).toBe(200);
      expect(await runsMixed.json()).toMatchObject({ ok: true, stored: 1 });

      // Duplicate run ID must NOT overwrite existing run (INSERT OR IGNORE)
      const runsDup = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'player-run-key' },
        body: JSON.stringify({
          runs: [{ id: 'run-000001', at: '2026-03-15T12:00:00Z', map: 'goiania', score: 99999 }],
        }),
      });
      expect(runsDup.status).toBe(200);

      const runsGet = await (
        await fetch(`${base}/api/runs`, {
          headers: { 'x-player-key': 'PLAYER-RUN-KEY' },
        })
      ).json();
      expect(runsGet.runs).toHaveLength(1);
      expect(runsGet.runs[0]).toMatchObject({ id: 'run-000001', score: 1000 });
      expect(runsGet.runs[0].evilExtraField).toBeUndefined();

      // Catalog hardening: malformed galera-game.json falls back cleanly & blocks external URLs
      const cat = await (await fetch(`${base}/api/catalog`)).json();
      const pilot = cat.preview.find((g: { slug: string }) => g.slug === 'pilot-01');
      expect(pilot).toBeDefined();
      expect(pilot.title).toBe('pilot 01');
      expect(pilot.thumbnailUrl).toBe('/preview/pilot-01/assets/portal-card.png');
      expect(pilot.iconUrl).toBe('/preview/pilot-01/assets/icon-512.png');

      // Referer-aware Solarpunk root assets
      const libSp = await (await fetch(`${base}/build/app.js`)).text();
      expect(libSp).toBe('// library');
      const prevSp = await (
        await fetch(`${base}/build/app.js`, {
          headers: { Referer: `${base}/preview/brasil-solarpunk-2030/` },
        })
      ).text();
      expect(prevSp).toBe('// preview');

      // Symlink escape blocked
      const symlinkEscape = await fetch(`${base}/games/alex/escape.txt`);
      expect(symlinkEscape.status).toBe(404);

      // Path traversal blocked
      const traversal = await fetch(`${base}/games/alex/%2e%2e/%2e%2e/etc/passwd`);
      expect(traversal.status).toBe(404);
      expect(await traversal.text()).not.toContain('root:');

      // QA artifacts allowlist: .json ok, .html blocked, symlinked disguised.png -> xss.html blocked
      const qaJson = await fetch(`${base}/qa-artifacts/pilot-01/cycle-1/qa-report.json`);
      expect(qaJson.status).toBe(200);
      const qaHtml = await fetch(`${base}/qa-artifacts/pilot-01/cycle-1/xss.html`);
      expect(qaHtml.status).toBe(404);
      const qaDisguisedSymlink = await fetch(`${base}/qa-artifacts/pilot-01/cycle-1/disguised.png`);
      expect(qaDisguisedSymlink.status).toBe(404);

      // Duplicate stop() is idempotent
      await srv.stop();
      await srv.stop();
    } finally {
      await srv.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('enforces the 2000-row per-player cap on Solarpunk runs (507)', () => {
    const db = new ArcadeDb(':memory:');
    try {
      const totalBatches = MAX_SOLARPUNK_RUNS_PER_PLAYER / 20;
      for (let b = 0; b < totalBatches; b++) {
        const batch = Array.from({ length: 20 }, (_, i) => ({
          id: `run-${String(b * 20 + i).padStart(6, '0')}`,
          at: '2026-03-15T12:00:00Z',
          map: 'goiania',
          score: 100,
        }));
        expect(db.saveSolarpunkRuns('CapTestKey', batch)).toBe(20);
      }
      expect(() =>
        db.saveSolarpunkRuns('captestkey', [{ id: 'run-overflow', at: '2026-03-15T12:00:00Z' }]),
      ).toThrow(SolarpunkRunsFullError);
    } finally {
      db.close();
    }
  });
});
