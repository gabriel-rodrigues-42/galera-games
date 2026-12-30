import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = process.env.GALERA_HUB_URL || 'http://127.0.0.1:5173';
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
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.hasTouch });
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
    'Portal smoke PASSED (390x660 portrait + 844x390 landscape + 1440x900 desktop, thumbnails, Studio QA drawer, Solarpunk + Alex launch, 0 errors)',
  );
} finally {
  await browser.close();
}
