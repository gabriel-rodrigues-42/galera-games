import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createArcadeServer } from './server.js';

describe('@galera/server', () => {
  it('serves health, two-shelf catalog, SQLite scores, and static games safely', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-hub-test-'));
    const pub = path.join(tmp, 'published');
    fs.mkdirSync(path.join(pub, 'portal/current'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'portal/current/index.html'), '<html><body>Portal</body></html>');

    fs.mkdirSync(path.join(pub, 'games/alex/current'), { recursive: true });
    fs.writeFileSync(path.join(pub, 'games/alex/current/index.html'), '<html><body>Alex</body></html>');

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
      const health = await (await fetch(`${base}/api/health`)).json();
      expect(health).toMatchObject({ ok: true, dbOk: true, libraryCount: 1, previewCount: 1 });

      const postScore = await fetch(`${base}/api/scores/alex`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-player-key': 'test-key-123' },
        body: JSON.stringify({ score: 4200, mode: 'daily', nickname: 'Gabriel' }),
      });
      expect(postScore.status).toBe(201);

      const cat = await (await fetch(`${base}/api/catalog`)).json();
      expect(cat.library).toHaveLength(1);
      expect(cat.library[0]).toMatchObject({
        slug: 'alex',
        shelf: 'library',
        dailyBest: 4200,
        topScore: 4200,
      });
      expect(cat.preview).toHaveLength(1);
      expect(cat.preview[0]).toMatchObject({ slug: 'pilot-01', title: 'Piloto Beta', shelf: 'preview' });

      const gameHtml = await (await fetch(`${base}/games/alex/`)).text();
      expect(gameHtml).toContain('Alex');

      const traversal = await fetch(`${base}/games/alex/%2e%2e/%2e%2e/etc/passwd`);
      expect(traversal.status).toBe(404);
      const traversalText = await traversal.text();
      expect(traversalText).not.toContain('root:');
    } finally {
      await srv.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
