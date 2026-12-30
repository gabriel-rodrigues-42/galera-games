import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface GaleraQAHandle {
  state(): { phase: string; score: number; bestScore: number };
  start(mode?: 'normal' | 'daily'): void;
  restart(): void;
  stepInput(input: { dx?: number; dy?: number; action?: string }): void;
  triggerGameOver(): void;
  fps(): number;
  audioState?(): string;
  shareCard?(): Promise<boolean>;
}

declare global {
  interface Window {
    __galeraQA?: GaleraQAHandle;
  }
}

export interface ViewportSpec {
  name: 'desktop' | 'mobile-portrait' | 'mobile-landscape';
  width: number;
  height: number;
  hasTouch: boolean;
}

export const STANDARD_VIEWPORTS: readonly ViewportSpec[] = [
  { name: 'desktop', width: 1440, height: 900, hasTouch: false },
  { name: 'mobile-portrait', width: 390, height: 660, hasTouch: true },
  { name: 'mobile-landscape', width: 844, height: 390, hasTouch: true },
];

export const SWIFTSHADER_ARGS: readonly string[] = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];

export type QAMode = 'smoke' | 'release';

export interface ViewportQAResult {
  name: ViewportSpec['name'];
  overflowPx: number;
  dialogOverflowPx: number;
  canvasVisible: boolean;
  canvasDistinctColors: number;
  realInputResponded: boolean;
  scoreStart: number;
  scorePeak: number;
  fpsSamples: number;
  fpsAvg: number;
  maxFrameMs: number;
  consoleErrors: number;
  pageErrors: number;
  failedRequests: number;
}

export interface QAReport {
  mode: QAMode;
  slug: string;
  candidateSha: string;
  baseSha: string;
  timestamp: string;
  url: string;
  durationSec: number;
  minFps: number;
  passed: boolean;
  failures: string[];
  gameOverVerified: boolean;
  restartVerified: boolean;
  unmutedAudioVerified: boolean;
  audioContextState: string;
  saveReloadVerified: boolean;
  shareCardVerified: boolean;
  viewports: ViewportQAResult[];
  artifacts: {
    contactSheet?: string;
    motionStripDesktop?: string;
    motionStripMobile?: string;
  };
}

export function buildMotionStripFfmpegArgs(
  videoPath: string,
  outPngPath: string,
  durationSec: number,
  cols = 6,
  rows = 3,
): string[] {
  const totalFrames = cols * rows;
  const fps = Math.max(0.15, Number((totalFrames / Math.max(durationSec, 3)).toFixed(3)));
  return [
    '-y',
    '-i',
    videoPath,
    '-vf',
    `fps=${fps},scale=384:-2:flags=lanczos,tile=${cols}x${rows}`,
    '-frames:v',
    '1',
    outPngPath,
  ];
}

export function buildContactSheetFfmpegArgs(imagePaths: string[], outPngPath: string, cols = 3): string[] {
  const rows = Math.max(1, Math.ceil(imagePaths.length / cols));
  const args = ['-y'];
  for (const p of imagePaths) {
    args.push('-i', p);
  }
  const inputs = imagePaths
    .map(
      (_, i) =>
        `[${i}:v]scale=480:300:force_original_aspect_ratio=decrease,pad=480:300:(ow-iw)/2:(oh-ih)/2:color=#0c1821[v${i}]`,
    )
    .join(';');
  const concatInputs = imagePaths.map((_, i) => `[v${i}]`).join('');
  args.push(
    '-filter_complex',
    `${inputs};${concatInputs}concat=n=${imagePaths.length}:v=1:a=0,tile=${cols}x${rows}`,
  );
  args.push('-frames:v', '1', outPngPath);
  return args;
}

export function evaluateReportFailures(report: QAReport): string[] {
  const failures: string[] = [];
  const isRelease = report.mode === 'release';

  if (isRelease && report.durationSec < 45) {
    failures.push(`release mode requires durationSec >= 45, got ${report.durationSec}`);
  }
  if (isRelease && report.minFps < 55) {
    failures.push(`release mode requires minFps >= 55, got ${report.minFps}`);
  }

  for (const vp of report.viewports) {
    if (vp.overflowPx > 0) failures.push(`${vp.name}: horizontal overflow ${vp.overflowPx}px`);
    if (vp.dialogOverflowPx > 2) failures.push(`${vp.name}: modal scroll overflow ${vp.dialogOverflowPx}px`);
    if (!vp.canvasVisible) failures.push(`${vp.name}: canvas hidden or zero-sized`);
    if (vp.canvasDistinctColors < 8) {
      failures.push(`${vp.name}: canvas appears blank/uniform (${vp.canvasDistinctColors} distinct colors)`);
    }
    if (!vp.realInputResponded) {
      failures.push(
        `${vp.name}: game did not respond to real keyboard/touch input before synthetic stepInput`,
      );
    }
    if (vp.scorePeak <= vp.scoreStart) {
      failures.push(`${vp.name}: score did not progress (${vp.scoreStart} -> ${vp.scorePeak})`);
    }
    if (vp.consoleErrors > 0) failures.push(`${vp.name}: ${vp.consoleErrors} console error(s)`);
    if (vp.pageErrors > 0) failures.push(`${vp.name}: ${vp.pageErrors} page error(s)`);
    if (vp.failedRequests > 0) failures.push(`${vp.name}: ${vp.failedRequests} failed 4xx/5xx request(s)`);

    if (vp.name === 'desktop' || vp.name === 'mobile-portrait') {
      if (vp.fpsSamples === 0 || vp.fpsAvg <= 0) {
        failures.push(`${vp.name}: missing FPS measurement samples`);
      } else if (vp.fpsAvg < report.minFps) {
        failures.push(`${vp.name}: average FPS ${vp.fpsAvg} below floor ${report.minFps}`);
      }
      if (isRelease && vp.maxFrameMs > 250) {
        failures.push(`${vp.name}: long-frame freeze detected (${vp.maxFrameMs}ms > 250ms)`);
      }
    }
  }

  if (!report.gameOverVerified) failures.push('game-over transition not verified');
  if (!report.restartVerified) failures.push('clean restart reset not verified');
  if (!report.saveReloadVerified) failures.push('save-reload persistence not verified');
  if (!report.unmutedAudioVerified) {
    failures.push(`unmuted AudioContext unlock not verified (state=${report.audioContextState})`);
  }
  if (!report.shareCardVerified) failures.push('share card PNG generation not verified');

  if (isRelease) {
    for (const [label, filePath] of [
      ['contact-sheet', report.artifacts.contactSheet],
      ['motion-strip-desktop', report.artifacts.motionStripDesktop],
      ['motion-strip-mobile', report.artifacts.motionStripMobile],
    ] as const) {
      if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).size < 1024) {
        failures.push(`release mode missing required artifact: ${label}`);
      }
    }
  }

  return failures;
}

export function runFfmpeg(args: string[]): boolean {
  try {
    execFileSync('ffmpeg', args, { stdio: 'pipe', timeout: 60_000 });
    return true;
  } catch {
    return false;
  }
}

export async function waitForServer(url: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* waiting for server */
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

export function startDevServer(cwd: string, port: number): ChildProcess {
  return spawn('pnpm', ['exec', 'vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd,
    stdio: 'pipe',
    env: { ...process.env, BROWSER: 'none' },
  });
}

export function getGitSha(cwd: string, ref = 'HEAD'): string {
  try {
    return execFileSync('git', ['rev-parse', ref], { cwd, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export interface RunGameQAOptions {
  slug: string;
  gameDir: string;
  outDir: string;
  mode?: QAMode;
  port?: number;
  durationSec?: number;
  minFps?: number;
  recordMotion?: boolean;
}

export async function runGameQA(options: RunGameQAOptions): Promise<QAReport> {
  const mode: QAMode = options.mode ?? 'release';
  const durationSec = options.durationSec ?? (mode === 'release' ? 45 : 6);
  const minFps = options.minFps ?? (mode === 'release' ? 55 : 15);
  const recordMotion = options.recordMotion ?? mode === 'release';
  const port = options.port ?? 4179;
  const { slug, gameDir, outDir } = options;

  fs.mkdirSync(outDir, { recursive: true });
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = startDevServer(gameDir, port);

  const report: QAReport = {
    mode,
    slug,
    candidateSha: getGitSha(gameDir, 'HEAD'),
    baseSha: getGitSha(gameDir, 'origin/main'),
    timestamp: new Date().toISOString(),
    url: baseUrl,
    durationSec,
    minFps,
    passed: false,
    failures: [],
    gameOverVerified: false,
    restartVerified: false,
    unmutedAudioVerified: false,
    audioContextState: 'unknown',
    saveReloadVerified: false,
    shareCardVerified: false,
    viewports: [],
    artifacts: {},
  };

  let browser: import('playwright').Browser | null = null;

  try {
    await waitForServer(baseUrl, 45_000);
    const pw = (await import('playwright')) as typeof import('playwright');
    browser = await pw.chromium.launch({
      headless: true,
      args: [...SWIFTSHADER_ARGS],
    });

    const shots: string[] = [];

    for (const vp of STANDARD_VIEWPORTS) {
      const shouldRecord = recordMotion && vp.name !== 'mobile-landscape';
      const videoDir = path.join(outDir, `video-${vp.name}`);
      if (shouldRecord) fs.mkdirSync(videoDir, { recursive: true });

      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.hasTouch,
        ...(shouldRecord
          ? { recordVideo: { dir: videoDir, size: { width: vp.width, height: vp.height } } }
          : {}),
      });
      const page = await context.newPage();

      // Instrument rAF frame timings for independent real measured FPS & freeze detection
      await page.addInitScript(() => {
        const perf = { frames: 0, last: 0, maxFrameMs: 0, start: 0 };
        (window as unknown as { __galeraPerf: typeof perf }).__galeraPerf = perf;
        const tick = (now: number) => {
          if (perf.start === 0) perf.start = now;
          if (perf.last > 0) {
            const dt = now - perf.last;
            if (dt > perf.maxFrameMs) perf.maxFrameMs = dt;
          }
          perf.last = now;
          perf.frames++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      const failedRequests: string[] = [];

      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('response', (res) => {
        if (res.status() >= 400 && res.url().startsWith(baseUrl)) {
          failedRequests.push(`${res.status()} ${res.url()}`);
        }
      });

      await page.goto(`${baseUrl}/?mute=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);

      const titleShot = path.join(outDir, `01-title-${vp.name}.png`);
      await page.screenshot({ path: titleShot });
      shots.push(titleShot);

      // Start gameplay and drive real inputs on ALL 3 viewports
      const hasQA = await page.evaluate(() => Boolean(window.__galeraQA));
      let scoreStart = 0;
      let scorePeak = 0;
      let realInputResponded = false;
      let fpsSamples = 0;
      let fpsAvg = 0;
      let maxFrameMs = 0;

      if (hasQA) {
        await page.evaluate(() => window.__galeraQA?.start('normal'));
        await page.waitForTimeout(200);
        scoreStart = (await page.evaluate(() => window.__galeraQA?.state().score)) ?? 0;

        // Verify REAL keyboard/touch input produces an observable response BEFORE any synthetic stepInput
        if (vp.hasTouch) {
          await page.touchscreen.tap(Math.round(vp.width * 0.5), Math.round(vp.height * 0.55));
        } else {
          await page.keyboard.press('Space');
          await page.keyboard.press('ArrowRight');
        }
        await page.waitForTimeout(200);
        const afterRealInput = (await page.evaluate(() => window.__galeraQA?.state().score)) ?? 0;
        realInputResponded = afterRealInput > scoreStart;
        if (afterRealInput > scorePeak) scorePeak = afterRealInput;

        // Reset rAF window after gameplay starts
        await page.evaluate(() => {
          const p = (
            window as unknown as {
              __galeraPerf?: { frames: number; last: number; maxFrameMs: number; start: number };
            }
          ).__galeraPerf;
          if (p) {
            p.frames = 0;
            p.last = 0;
            p.maxFrameMs = 0;
            p.start = performance.now();
          }
        });

        const vpDurationSec = vp.name === 'mobile-landscape' ? Math.min(durationSec, 6) : durationSec;
        const steps = Math.max(6, Math.round(vpDurationSec * 2));
        const stepWaitMs = Math.max(120, Math.round((vpDurationSec * 1000) / steps));

        for (let i = 0; i < steps; i++) {
          if (vp.hasTouch) {
            const cx = Math.round(vp.width * (i % 2 === 0 ? 0.72 : 0.28));
            const cy = Math.round(vp.height * 0.55);
            await page.touchscreen.tap(cx, cy);
          } else {
            await page.keyboard.press(i % 2 === 0 ? 'ArrowRight' : 'ArrowLeft');
            await page.keyboard.press('Space');
          }
          await page.evaluate(
            ({ ix, iy }) => window.__galeraQA?.stepInput({ dx: ix, dy: iy, action: 'primary' }),
            { ix: i % 2 === 0 ? 1 : -1, iy: i % 3 === 0 ? -1 : 0 },
          );
          await page.waitForTimeout(stepWaitMs);
          const sc = (await page.evaluate(() => window.__galeraQA?.state().score)) ?? 0;
          if (sc > scorePeak) scorePeak = sc;
        }

        const measured = await page.evaluate(() => {
          const p = (
            window as unknown as { __galeraPerf?: { frames: number; maxFrameMs: number; start: number } }
          ).__galeraPerf;
          const elapsedSec = p ? Math.max(0.1, (performance.now() - p.start) / 1000) : 0;
          const rafFps = p && p.frames > 0 ? p.frames / elapsedSec : 0;
          const qaFps = window.__galeraQA?.fps() ?? 0;
          return {
            fpsSamples: p?.frames ?? 0,
            fpsAvg: Number((rafFps > 0 ? rafFps : qaFps).toFixed(1)),
            maxFrameMs: Number((p?.maxFrameMs ?? 0).toFixed(1)),
          };
        });
        fpsSamples = measured.fpsSamples;
        fpsAvg = measured.fpsAvg;
        maxFrameMs = measured.maxFrameMs;
      }

      const playShot = path.join(outDir, `02-play-${vp.name}.png`);
      await page.screenshot({ path: playShot });
      shots.push(playShot);

      // Measure layout & canvas visibility, then sample composited canvas pixels (works for WebGL & 2D)
      const layout = await page.evaluate(() => {
        const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'));
        const dialogOverflowPx = dialogs.reduce(
          (max, el) => Math.max(max, el.scrollHeight - el.clientHeight),
          0,
        );
        const canvas = document.querySelector('canvas');
        const canvasVisible = Boolean(
          canvas &&
          canvas.getBoundingClientRect().width > 10 &&
          canvas.getBoundingClientRect().height > 10 &&
          canvas.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }),
        );
        return { overflowPx, dialogOverflowPx, canvasVisible };
      });

      let canvasDistinctColors = 0;
      if (layout.canvasVisible) {
        const canvasLoc = page.locator('canvas').first();
        const frame = await canvasLoc.screenshot({
          style:
            'html { background: black !important } body, body *:not(canvas) { visibility: hidden !important } canvas { visibility: visible !important }',
        });
        canvasDistinctColors = await page.evaluate(async (bytes) => {
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const ctx = new OffscreenCanvas(48, 48).getContext('2d');
          if (!ctx) {
            image.close();
            return 0;
          }
          ctx.drawImage(image, 0, 0, 48, 48);
          image.close();
          const pixels = ctx.getImageData(0, 0, 48, 48).data;
          const colors = new Set<number>();
          for (let i = 0; i < pixels.length; i += 4) {
            colors.add((pixels[i] >> 4) * 256 + (pixels[i + 1] >> 4) * 16 + (pixels[i + 2] >> 4));
          }
          return colors.size;
        }, new Uint8Array(frame));
      }

      if (vp.name === 'desktop' && hasQA) {
        await page.evaluate(() => window.__galeraQA?.triggerGameOver());
        await page.waitForTimeout(300);
        const overState = await page.evaluate(() => window.__galeraQA?.state());
        report.gameOverVerified = overState?.phase === 'gameover';
        const overShot = path.join(outDir, `03-gameover-${vp.name}.png`);
        await page.screenshot({ path: overShot });
        shots.push(overShot);

        if (await page.evaluate(() => typeof window.__galeraQA?.shareCard === 'function')) {
          report.shareCardVerified = Boolean(await page.evaluate(() => window.__galeraQA?.shareCard?.()));
        }

        await page.evaluate(() => window.__galeraQA?.restart());
        await page.waitForTimeout(250);
        const resetState = await page.evaluate(() => window.__galeraQA?.state());
        report.restartVerified = resetState?.phase === 'playing' && (resetState?.score ?? -1) === 0;

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(350);
        const postReload = await page.evaluate(() => window.__galeraQA?.state());
        report.saveReloadVerified = (postReload?.bestScore ?? 0) >= scorePeak && scorePeak > 0;
      }

      report.viewports.push({
        name: vp.name,
        overflowPx: layout.overflowPx,
        dialogOverflowPx: layout.dialogOverflowPx,
        canvasVisible: layout.canvasVisible,
        canvasDistinctColors,
        realInputResponded,
        scoreStart,
        scorePeak,
        fpsSamples,
        fpsAvg,
        maxFrameMs,
        consoleErrors: consoleErrors.length,
        pageErrors: pageErrors.length,
        failedRequests: failedRequests.length,
      });

      const videoPath = shouldRecord ? await page.video()?.path() : undefined;
      await context.close();

      if (videoPath && fs.existsSync(videoPath)) {
        const stripOut = path.join(
          outDir,
          `motion-strip-${vp.name === 'desktop' ? 'desktop' : 'mobile'}.png`,
        );
        if (runFfmpeg(buildMotionStripFfmpegArgs(videoPath, stripOut, durationSec))) {
          if (vp.name === 'desktop') report.artifacts.motionStripDesktop = stripOut;
          else report.artifacts.motionStripMobile = stripOut;
        }
      }
    }

    // Actual unmuted AudioContext unlock check (without ?mute=1)
    const audioCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const audioPage = await audioCtx.newPage();
    await audioPage.addInitScript(() => {
      const Orig =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Orig) return;
      const instances: AudioContext[] = [];
      (window as unknown as { __galeraAudioInstances: AudioContext[] }).__galeraAudioInstances = instances;
      const Wrapped = function (this: AudioContext, ...args: ConstructorParameters<typeof AudioContext>) {
        const inst = new Orig(...args);
        instances.push(inst);
        return inst;
      } as unknown as typeof AudioContext;
      Wrapped.prototype = Orig.prototype;
      window.AudioContext = Wrapped;
    });
    const audioErrors: string[] = [];
    audioPage.on('pageerror', (e) => audioErrors.push(e.message));
    await audioPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await audioPage.waitForTimeout(350);
    await audioPage.mouse.click(640, 360);
    await audioPage.evaluate(() => window.__galeraQA?.start('normal'));
    await audioPage.waitForTimeout(300);
    const audioCheck = await audioPage.evaluate(() => {
      const qaState = window.__galeraQA?.audioState?.();
      const insts =
        (window as unknown as { __galeraAudioInstances?: AudioContext[] }).__galeraAudioInstances ?? [];
      const running = insts.some((c) => c.state === 'running');
      const state = qaState ?? (insts[0]?.state || 'none');
      return { unlocked: qaState === 'running' || running, state };
    });
    report.audioContextState = audioCheck.state;
    report.unmutedAudioVerified = audioErrors.length === 0 && audioCheck.unlocked;
    await audioCtx.close();

    if (shots.length > 0) {
      const sheetPath = path.join(outDir, 'contact-sheet.png');
      if (runFfmpeg(buildContactSheetFfmpegArgs(shots.slice(0, 6), sheetPath, 3))) {
        report.artifacts.contactSheet = sheetPath;
      }
    }

    report.failures = evaluateReportFailures(report);
    report.passed = report.failures.length === 0;
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
    fs.writeFileSync(path.join(outDir, 'qa-report.json'), JSON.stringify(report, null, 2));
  }

  return report;
}
