import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

// 200x112 valid solid SVG/image? No — generate a real 200x120 PNG via minimal uncompressed PNG or copy existing asset
function findOrCopyCover(destPath, candidateSources) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  for (const src of candidateSources) {
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, destPath);
      return;
    }
  }
  throw new Error(`No cover image found for fixture ${destPath}`);
}

async function startEphemeralServer() {
  const { createArcadeServer } = await import('../../server/dist/server.js');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-portal-smoke-'));
  const pubRoot = path.join(tmpRoot, 'published');
  const portalDist = path.join(REPO_ROOT, 'apps/portal/dist');
  assert.equal(
    fs.existsSync(path.join(portalDist, 'index.html')),
    true,
    'apps/portal/dist/index.html missing — run build before smoke',
  );

  fs.mkdirSync(path.join(pubRoot, 'portal'), { recursive: true });
  fs.symlinkSync(portalDist, path.join(pubRoot, 'portal/current'));

  // Populate Solarpunk & Alex fixtures (use built dist if present, otherwise lightweight playable fixtures with real repo cover art)
  const spDist = path.join(REPO_ROOT, 'games/brasil-solarpunk-2030/dist');
  const spCurrent = path.join(pubRoot, 'games/brasil-solarpunk-2030/current');
  if (fs.existsSync(path.join(spDist, 'index.html'))) {
    fs.mkdirSync(path.dirname(spCurrent), { recursive: true });
    fs.symlinkSync(spDist, spCurrent);
  } else {
    fs.mkdirSync(spCurrent, { recursive: true });
    fs.writeFileSync(
      path.join(spCurrent, 'index.html'),
      '<!doctype html><html><body style="background:#0c2e24;color:#fff"><h1>Solarpunk Fixture</h1></body></html>',
    );
    findOrCopyCover(path.join(spCurrent, 'assets/posters/banner-readme-hero.jpg'), [
      path.join(REPO_ROOT, 'games/brasil-solarpunk-2030/public/assets/posters/banner-readme-hero.jpg'),
      path.join(REPO_ROOT, 'games/alex/public/og-card.png'),
    ]);
    findOrCopyCover(path.join(spCurrent, 'assets/icon-512.png'), [
      path.join(REPO_ROOT, 'games/brasil-solarpunk-2030/public/assets/icon-512.png'),
      path.join(REPO_ROOT, 'games/alex/public/icon-512.png'),
    ]);
  }

  const alexDist = path.join(REPO_ROOT, 'games/alex/dist');
  const alexCurrent = path.join(pubRoot, 'games/alex/current');
  if (fs.existsSync(path.join(alexDist, 'index.html'))) {
    fs.mkdirSync(path.dirname(alexCurrent), { recursive: true });
    fs.symlinkSync(alexDist, alexCurrent);
  } else {
    fs.mkdirSync(alexCurrent, { recursive: true });
    fs.writeFileSync(
      path.join(alexCurrent, 'index.html'),
      '<!doctype html><html><body style="background:#1c1917;color:#fff"><h1>Alex Fixture</h1></body></html>',
    );
    findOrCopyCover(path.join(alexCurrent, 'og-card.png'), [
      path.join(REPO_ROOT, 'games/alex/public/og-card.png'),
    ]);
    findOrCopyCover(path.join(alexCurrent, 'icon-512.png'), [
      path.join(REPO_ROOT, 'games/alex/public/icon-512.png'),
    ]);
  }

  const srv = createArcadeServer({
    host: '127.0.0.1',
    port: 0,
    publishedRoot: pubRoot,
    repoRoot: REPO_ROOT,
    dbPath: ':memory:',
  });
  const url = await srv.start();
  return {
    url,
    async cleanup() {
      await srv.stop();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    },
  };
}

let ephemeral = null;
const url = process.env.GALERA_HUB_URL || (ephemeral = await startEphemeralServer()).url;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const errors = [];
try {
  for (const vp of [
    { name: 'mobile-portrait', width: 390, height: 660, hasTouch: true },
    { name: 'mobile-landscape', width: 844, height: 390, hasTouch: true },
    { name: 'desktop', width: 1440, height: 900, hasTouch: false },
  ]) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.hasTouch,
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${vp.name} pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`${vp.name} console.error: ${m.text()}`);
    });
    page.on('response', (r) => {
      if (r.status() >= 400 && r.url().startsWith(url)) {
        errors.push(`${vp.name} HTTP ${r.status()} ${r.url()}`);
      }
    });

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('[data-game-card="brasil-solarpunk-2030"]').waitFor({ timeout: 10000 });
    await page.locator('[data-game-card="alex"]').waitFor({ timeout: 10000 });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.equal(overflow <= 0, true, `${vp.name}: horizontal overflow ${overflow}px`);

    const imgsOk = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('.thumb-img'));
      return imgs.length >= 2 && imgs.every((img) => img.complete && img.naturalWidth > 100);
    });
    assert.equal(imgsOk, true, `${vp.name}: game cover thumbnails failed to load`);

    await page.getByRole('button', { name: /Studio QA/i }).click();
    await page.getByRole('dialog', { name: /Painel Studio QA/i }).waitFor();
    await page.getByRole('button', { name: /Fechar painel QA/i }).click();

    if (vp.name === 'desktop') {
      await page.getByRole('button', { name: /Jogar Alex e as Meias-Verdades/i }).click();
      await page.locator('iframe.player-frame').waitFor();
      await page.waitForTimeout(1200);
      await page.getByRole('button', { name: /Biblioteca/i }).click();

      await page.getByRole('button', { name: /Jogar Brasil Solarpunk 2030/i }).click();
      await page.locator('iframe.player-frame').waitFor();
      await page.waitForTimeout(1200);
      await page.getByRole('button', { name: /Biblioteca/i }).click();
    }

    await context.close();
  }

  assert.equal(errors.length, 0, `Portal smoke errors:\n${errors.join('\n')}`);
  console.log(
    `Portal smoke PASSED (${ephemeral ? 'ephemeral-ci-server' : url}, 390x660 portrait + 844x390 landscape + 1440x900 desktop, thumbnails, Studio QA drawer, Solarpunk + Alex launch, 0 errors)`,
  );
} finally {
  await browser.close();
  if (ephemeral) await ephemeral.cleanup();
}
