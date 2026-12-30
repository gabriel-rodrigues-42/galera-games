import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createArcadeServer } from './server.js';

describe('@galera/server', () => {
  it('serves health (GET+HEAD), two-shelf catalog, SQLite scores, error codes, and Referer-aware Solarpunk assets', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-hub-test-'));
    const pub = path.join(tmp, 'published');
    fs.mkdirSync(path.join(pub, 'portal/current'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'portal/current/index.html'), '<html><body>Portal</body></html>');

    fs.mkdirSync(path.join(pub, 'games/alex/current'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'games/alex/current/index.html'), '<html><body>Alex</body></html>');

    fs.mkdirSync(path.join(pub, 'games/brasil-solarpunk-2030/current/build'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'games/brasil-solarpunk-2030/current/index.html'), '<html>SP Lib</html>');
    fs.writeFileSync(path.join(pub, 'games/brasil-solarpunk-2030/current/build/app.js'), '// library');

    fs.mkdirSync(path.join(pub, 'preview/brasil-solarpunk-2030/current/build'), { recursive: true });
    fs.writeFileSync(
      path.join(pub, 'preview/brasil-solarpunk-2030/current/index.html'),
      '<html>SP Prev</html>',
    );
    fs.writeFileSync(path.join(pub, 'preview/brasil-solarpunk-2030/current/build/app.js'), '// preview');

    fs.mkdirSync(path.join(pub, 'preview/pilot-01/current'), { recursive: true });
    fs.writeFileSync(
      path.join(pub, 'preview/pilot-01/current/index.html'),
      '<html><body>Pilot</body></html>',
    );
    fs.writeFileSync(
      path.join(pub, 'preview/pilot-01/current/galera-game.json'),
      JSON.stringify({ slug: 'pilot-01', title: 'Piloto Beta', engine: 'phaser', genre: 'Puzzle' }),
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
      expect(await headHealth.text()).toBe('');

      const health = await (await fetch(`${base}/api/health`)).json();
      expect(health).toMatchObject({ ok: true, dbOk: true, libraryCount: 2, previewCount: 2 });

      const postScore = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'test-key-123' },
        body: JSON.stringify({ score: 4200, mode: 'daily', nickname: 'Gabriel' }),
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

      const cat = await (await fetch(`${base}/api/catalog`)).json();
      expect(cat.library.map((g: { slug: string }) => g.slug)).toContain('alex');
      expect(cat.preview.map((g: { slug: string }) => g.slug)).toContain('pilot-01');

      const libSp = await (await fetch(`${base}/build/app.js`)).text();
      expect(libSp).toBe('// library');

      const prevSp = await (
        await fetch(`${base}/build/app.js`, {
          headers: { Referer: `${base}/preview/brasil-solarpunk-2030/` },
        })
      ).text();
      expect(prevSp).toBe('// preview');

      const traversal = await fetch(`${base}/games/alex/%2e%2e/%2e%2e/etc/passwd`);
      expect(traversal.status).toBe(404);
      expect(await traversal.text()).not.toContain('root:');
    } finally {
      await srv.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
