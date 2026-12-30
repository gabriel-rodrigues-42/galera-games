import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { strict as assert } from 'node:assert';

const url = process.env.ALEX_TEST_URL || pathToFileURL(resolve('dist/Alex-e-as-Meias-Verdades.html')).href;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const errors = [];
try {
  // Match realistic iPhone Safari/Chrome inner viewport height (with top + bottom browser bars)
  const p = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(20000);
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const tap = async (sel) => p.locator(sel).first().tap();
  const checkFrame = async ({ fullViewport = false } = {}) => {
    const canvas = p.locator('canvas');
    await canvas.waitFor();
    // WebGL can discard its buffer after compositing. Sample the displayed pixels,
    // hiding the UI and backdrop so they can't make an empty scene look healthy.
    await p.waitForFunction((full) => {
      const el = document.querySelector('canvas');
      if (!el?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      if (!full) return true;
      const rect = el.getBoundingClientRect();
      return (
        rect.width === innerWidth &&
        rect.height === innerHeight &&
        el.width >= innerWidth &&
        el.height >= innerHeight
      );
    }, fullViewport);
    // Count distinct colors at 4 bits per channel to ignore minor rendering noise.
    let painted = false;
    for (let attempt = 0; attempt < 5 && !painted; attempt++) {
      // Capture the viewport crop directly. Element screenshots scroll and wait
      // for stable animation frames, which can stall after a SwiftShader resize.
      const clip = await canvas.boundingBox();
      assert.ok(clip && clip.width > 0 && clip.height > 0, 'Expected a visible canvas');
      const frame = await p.screenshot({
        clip,
        timeout: 60000,
        style:
          'html { background: black !important } body, body *:not(canvas) { visibility: hidden !important } canvas { visibility: visible !important }',
      });
      painted = await p.evaluate(async (bytes) => {
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const ctx = new OffscreenCanvas(48, 48).getContext('2d');
        ctx.drawImage(image, 0, 0, 48, 48);
        image.close();
        const pixels = ctx.getImageData(0, 0, 48, 48).data;
        const colors = new Set();
        for (let i = 0; i < pixels.length; i += 4) {
          colors.add((pixels[i] >> 4) * 256 + (pixels[i + 1] >> 4) * 16 + (pixels[i + 2] >> 4));
        }
        return colors.size >= 12;
      }, new Uint8Array(frame));
    }
    assert.ok(painted, 'Expected a rendered scene, got a blank or nearly uniform canvas');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  };
  const checkNoDialogScroll = async (name) => {
    await p.locator('[role=dialog]').waitFor();
    const overflow = await p.evaluate(() => {
      const el = document.querySelector('[role=dialog]');
      if (!el) return null;
      return { scroll: el.scrollHeight, client: el.clientHeight, diff: el.scrollHeight - el.clientHeight };
    });
    assert.ok(overflow, `missing dialog for ${name}`);
    assert.ok(
      overflow.diff <= 2,
      `dialog "${name}" requires scrolling on 390x660 (${overflow.scroll} > ${overflow.client})`,
    );
  };
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await checkFrame();
  // Check Lavanderia button -> Wardrobe (Combate + Surfers tabs) & Máquina de Aventuras (Investigação + Surfers) zero-scroll at 390x660
  await p.getByText('Lavanderia', { exact: true }).tap();
  await tap('[aria-label=Guarda-roupa]');
  await checkNoDialogScroll('wardrobe-combat');
  await p.getByRole('tab', { name: 'Alex Surfers' }).tap();
  await checkNoDialogScroll('wardrobe-surfers');
  await tap('[aria-label=Fechar]');
  await tap('.interact');
  await checkNoDialogScroll('cases-investigation');
  assert.equal(await p.locator('button.case:disabled').count(), 5);
  // Switch to Alex Surfers tab in Máquina de aventuras, launch Map 1, test actions & pause, return to Lavanderia
  await p.getByRole('tab', { name: /Alex Surfers/ }).tap();
  await checkNoDialogScroll('cases-surfers');
  assert.equal(await p.locator('.surfersMapBtn').count(), 3);
  await tap('.surfersMapBtn');
  await p.locator('.surfersThrowBtn').waitFor();
  // Exercise Chromium's touch pipeline, including hit testing and the HUD touch listeners.
  const touch = await p.context().newCDPSession(p);
  const swipe = async (x, y, direction) => {
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    // The cue lasts only 240ms. Observe it before input so a slow GPU cannot hide it between polls.
    const cue = await p.evaluateHandle((dir) => {
      const observed = { seen: false };
      const hud = document.querySelector('.surfersHud');
      const observer = new MutationObserver(() => {
        if (hud.querySelector('.gestureCue.' + dir)) {
          observed.seen = true;
          observer.disconnect();
        }
      });
      observer.observe(hud, { childList: true });
      return observed;
    }, direction);
    await send('touchStart', [{ x: 200, y: 360 }]);
    await send('touchMove', [{ x, y }]);
    await send('touchEnd', []);
    await p.waitForFunction((result) => result.seen, cue, { timeout: 5000 });
    await cue.dispose();
  };
  await swipe(130, 360, 'left');
  await swipe(200, 280, 'up');
  await touch.detach();
  const checkThrow = async (action) => {
    const ammo = Number(await p.locator('.ammoBadge').textContent());
    assert.ok(ammo > 0, 'Expected starting ammunition');
    await action();
    await p.waitForFunction(
      (expected) => document.querySelector('.ammoBadge')?.textContent === String(expected),
      ammo - 1,
      { timeout: 3000 },
    );
  };
  await checkThrow(() => p.touchscreen.tap(200, 360));
  // The HUD shakes during play. Tap the current center without waiting for
  // animation stability, then verify the actual game response.
  const tapRunnerButton = async (label) => {
    const box = await p.getByRole('button', { name: label, exact: true }).boundingBox();
    assert.ok(box, 'Missing runner control ' + label);
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  await checkThrow(() => tapRunnerButton('Arremessar'));
  await tapRunnerButton('Pausar');
  await checkNoDialogScroll('surfers-pause');
  // Capture the rendered track while paused. A software GPU can take longer
  // than the opening runway to finish a screenshot.
  await checkFrame();
  await p.getByText('Lavanderia', { exact: true }).tap();
  await p.locator('.interact').waitFor();
  await tap('.interact');
  await p.getByRole('tab', { name: /Investigação/ }).tap();
  await checkNoDialogScroll('cases-back-to-investigation');
  await tap('button.case');
  await checkNoDialogScroll('intro');
  await tap('.dialogue .primary');
  await p.locator('.stick').waitFor();

  // Multi-touch test: hold movement stick (pointer 1) while pressing Wise + Jump + Attack simultaneously
  await p.evaluate(() => {
    const stick = document.querySelector('.stick');
    const wise = document.querySelector('[aria-label=Wise]');
    const jump = document.querySelector('[aria-label=Salto]');
    const attack = document.querySelector('[aria-label=Atacar]');
    const sr = stick.getBoundingClientRect();
    stick.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        pointerId: 11,
        pointerType: 'touch',
        clientX: sr.left + sr.width * 0.8,
        clientY: sr.top + sr.height * 0.5,
      }),
    );
    wise.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        pointerId: 12,
        pointerType: 'touch',
      }),
    );
    wise.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 12, pointerType: 'touch' }),
    );
    jump.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        pointerId: 13,
        pointerType: 'touch',
      }),
    );
    jump.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 13, pointerType: 'touch' }),
    );
    attack.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        pointerId: 14,
        pointerType: 'touch',
      }),
    );
    attack.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 14, pointerType: 'touch' }),
    );
    stick.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch' }),
    );
  });
  await p.locator('[aria-label=Wise][aria-pressed=true]').waitFor();
  await p.locator('[aria-label=Salto].cool').waitFor();
  await tap('[aria-label=Pausar]');
  await checkNoDialogScroll('pause');
  await tap('.assist');
  await p.locator('.assist[aria-pressed=true]').waitFor();
  await tap('.scrim .primary');
  await p.locator('.hud').waitFor();
  await p.reload();
  await p.getByText('Reabrir caso', { exact: true }).waitFor();

  // Use only the public save format. This also catches schema changes that
  // would break saves from an earlier deployment on this same origin.
  await p.evaluate(() => {
    const key = 'galera.alex.season1.v1';
    const s = JSON.parse(localStorage.getItem(key));
    if (s.persona !== 1 || !s.assist) throw Error('preferences lost');
    s.checkpoints[0] = { clues: 3, boss: false, wrong: -1, yarn: 8, charge: 40 };
    localStorage.setItem(key, JSON.stringify(s));
  });
  await p.reload();
  await tap('.logo .primary');
  await p.locator('[role=dialog] ol li').first().waitFor();
  await checkNoDialogScroll('deduce');
  assert.equal(await p.locator('ol li').count(), 3);
  await p.getByText(/Cobra aditivos/).tap();
  await p.locator('.boss').waitFor();
  await p.reload();
  await p.setViewportSize({ width: 844, height: 390 });
  await tap('.logo .primary');
  await p.getByText(/Confronto com Doutor Tapume/).waitFor();
  await tap('.scrim .primary');
  await p.locator('.boss').waitFor();
  await checkFrame();
  await p.keyboard.press('Escape');
  await p.getByText('Pausa', { exact: true }).waitFor();
  await p.getByText('Lavanderia', { exact: true }).tap();
  await p.locator('.interact').waitFor();
  await checkFrame();
  await p.setViewportSize({ width: 1440, height: 900 });
  await checkFrame({ fullViewport: true });
  assert.deepEqual(errors, []);
  console.log(
    'Passed: rendered frames at three viewport sizes, title, laundry, Surfers touch swipes and throws, multi-touch controls, zero-scroll dialogs (390x660), assistance, save reload, deduction, boss checkpoint, keyboard pause and return.',
  );
} finally {
  await browser.close();
  if (errors.length) console.error(errors);
}
