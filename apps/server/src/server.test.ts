import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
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

    // QA artifacts: allow .png/.json, block .html/.svg
    fs.mkdirSync(path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1/qa-report.json'), '{"ok":true}');
    fs.writeFileSync(
      path.join(tmp, 'docs/factory-logs/pilot-01/cycle-1/xss.html'),
      '<script>alert(1)</script>',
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

      // Solarpunk /api/world/state & /api/world/presence
      const worldPresence = await fetch(`${base}/api/world/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': '0123456789abcdef0123456789abcdef' },
        body: JSON.stringify({
          map: 'goiania',
          tier: 3,
          gearRarity: 'rare',
          cosmetic: 'cerrado',
          emoteId: 2,
          x: 500,
          y: 900,
          nodesDelta: 3,
          cleared: true,
        }),
      });
      expect(worldPresence.status).toBe(200);
      expect((await worldPresence.json()).ok).toBe(true);

      const worldState = await (await fetch(`${base}/api/world/state?map=goiania`)).json();
      expect(worldState).toMatchObject({
        mapId: 'goiania',
        totalCleared: 1,
        totalNodes: 3,
        activeBuilders: 1,
      });
      expect(worldState.ghosts).toHaveLength(1);
      expect(worldState.ghosts[0]).toMatchObject({ tier: 3, gearRarity: 'rare', cosmetic: 'cerrado' });

      // Solarpunk /api/daily first-wins & exact schema
      const dailyPost1 = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: '2026-03-15',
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
      expect(dailyBody1).toMatchObject({ ok: true, score: 54000, rank: 1, total: 1 });
      expect(typeof dailyBody1.nickname).toBe('string');

      // Duplicate daily submission returns 409 first-wins
      const dailyPost2 = await fetch(`${base}/api/daily`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        body: JSON.stringify({
          day: '2026-03-15',
          map: 'goiania',
          score: 99000,
          timeSec: 300,
          pct: 100,
          completed: true,
        }),
      });
      expect(dailyPost2.status).toBe(409);
      const dailyBody2 = await dailyPost2.json();
      expect(dailyBody2).toMatchObject({ duplicate: true, score: 54000, rank: 1, total: 1 });

      const dailyGet = await (
        await fetch(`${base}/api/daily?day=2026-03-15&includeYesterday=1`, {
          headers: { 'x-player-key': 'abcdef0123456789abcdef0123456789' },
        })
      ).json();
      expect(dailyGet).toMatchObject({
        day: '2026-03-15',
        total: 1,
        self: { rank: 1, score: 54000, pct: 100, timeSec: 300, completed: true },
        yesterday: { day: '2026-03-14', top: [] },
      });
      expect(dailyGet.top[0]).toMatchObject({
        rank: 1,
        score: 54000,
        pct: 100,
        timeSec: 300,
        completed: true,
        isSelf: true,
      });

      // Solarpunk /api/runs missing header -> 400; non-object entries safely skipped
      const runsNoKey = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runs: [{ id: 'r1' }] }),
      });
      expect(runsNoKey.status).toBe(400);

      const runsMixed = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'player-run-key' },
        body: JSON.stringify({ runs: [null, 'bad', { id: 'r1', at: '2026-03-15T12:00:00Z', score: 10 }] }),
      });
      expect(runsMixed.status).toBe(200);
      expect(await runsMixed.json()).toMatchObject({ ok: true, stored: 1 });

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

      // QA artifacts allowlist: .json ok, .html blocked
      const qaJson = await fetch(`${base}/qa-artifacts/pilot-01/cycle-1/qa-report.json`);
      expect(qaJson.status).toBe(200);
      const qaHtml = await fetch(`${base}/qa-artifacts/pilot-01/cycle-1/xss.html`);
      expect(qaHtml.status).toBe(404);

      // Duplicate stop() is idempotent
      await srv.stop();
      await srv.stop();
    } finally {
      await srv.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
