import { describe, expect, it } from 'vitest';
import {
  buildContactSheetFfmpegArgs,
  buildMotionStripFfmpegArgs,
  evaluateReportFailures,
  STANDARD_VIEWPORTS,
  type QAReport,
} from './index.js';

function makeBaseReport(overrides: Partial<QAReport> = {}): QAReport {
  return {
    mode: 'release',
    slug: 'demo',
    candidateSha: 'a'.repeat(40),
    baseSha: 'b'.repeat(40),
    timestamp: new Date().toISOString(),
    url: 'http://127.0.0.1:4179',
    durationSec: 45,
    minFps: 55,
    passed: false,
    failures: [],
    gameOverVerified: true,
    restartVerified: true,
    unmutedAudioVerified: true,
    audioContextState: 'running',
    saveReloadVerified: true,
    shareCardVerified: true,
    viewports: [
      {
        name: 'desktop',
        overflowPx: 0,
        dialogOverflowPx: 0,
        canvasVisible: true,
        canvasDistinctColors: 32,
        realInputResponded: true,
        scoreStart: 0,
        scorePeak: 50,
        fpsSamples: 2500,
        fpsAvg: 60,
        maxFrameMs: 32,
        consoleErrors: 0,
        pageErrors: 0,
        failedRequests: 0,
      },
      {
        name: 'mobile-portrait',
        overflowPx: 0,
        dialogOverflowPx: 0,
        canvasVisible: true,
        canvasDistinctColors: 28,
        realInputResponded: true,
        scoreStart: 0,
        scorePeak: 40,
        fpsSamples: 2400,
        fpsAvg: 58,
        maxFrameMs: 40,
        consoleErrors: 0,
        pageErrors: 0,
        failedRequests: 0,
      },
      {
        name: 'mobile-landscape',
        overflowPx: 0,
        dialogOverflowPx: 0,
        canvasVisible: true,
        canvasDistinctColors: 25,
        realInputResponded: true,
        scoreStart: 0,
        scorePeak: 25,
        fpsSamples: 300,
        fpsAvg: 57,
        maxFrameMs: 35,
        consoleErrors: 0,
        pageErrors: 0,
        failedRequests: 0,
      },
    ],
    artifacts: {},
    ...overrides,
  };
}

describe('@galera/qa', () => {
  it('defines desktop, portrait, and landscape viewports', () => {
    expect(STANDARD_VIEWPORTS.map((v) => v.name)).toEqual(['desktop', 'mobile-portrait', 'mobile-landscape']);
  });

  it('builds deterministic ffmpeg motion strip and contact sheet arguments', () => {
    const strip = buildMotionStripFfmpegArgs('/tmp/in.webm', '/tmp/strip.png', 45, 6, 3);
    expect(strip).toContain('/tmp/in.webm');
    expect(strip.join(' ')).toContain('tile=6x3');

    const sheet = buildContactSheetFfmpegArgs(
      ['/tmp/a.png', '/tmp/b.png', '/tmp/c.png'],
      '/tmp/sheet.png',
      3,
    );
    expect(sheet.join(' ')).toContain('concat=n=3:v=1:a=0,tile=3x1');
  });

  it('rejects dead mobile score, zero FPS, blank canvas, missing audio unlock, and missing release artifacts', () => {
    const bad = makeBaseReport({
      durationSec: 8,
      minFps: 20,
      unmutedAudioVerified: false,
      audioContextState: 'suspended',
      viewports: [
        {
          name: 'desktop',
          overflowPx: 0,
          dialogOverflowPx: 0,
          canvasVisible: true,
          canvasDistinctColors: 1,
          realInputResponded: false,
          scoreStart: 0,
          scorePeak: 100,
          fpsSamples: 0,
          fpsAvg: 0,
          maxFrameMs: 400,
          consoleErrors: 0,
          pageErrors: 0,
          failedRequests: 0,
        },
        {
          name: 'mobile-portrait',
          overflowPx: 2,
          dialogOverflowPx: 0,
          canvasVisible: false,
          canvasDistinctColors: 0,
          realInputResponded: false,
          scoreStart: 0,
          scorePeak: 0,
          fpsSamples: 0,
          fpsAvg: 0,
          maxFrameMs: 100,
          consoleErrors: 0,
          pageErrors: 0,
          failedRequests: 0,
        },
      ],
    });
    const failures = evaluateReportFailures(bad);
    expect(failures.some((f) => f.includes('durationSec >= 45'))).toBe(true);
    expect(failures.some((f) => f.includes('minFps >= 55'))).toBe(true);
    expect(failures.some((f) => f.includes('missing FPS measurement samples'))).toBe(true);
    expect(failures.some((f) => f.includes('mobile-portrait: score did not progress'))).toBe(true);
    expect(failures.some((f) => f.includes('canvas appears blank'))).toBe(true);
    expect(failures.some((f) => f.includes('did not respond to real keyboard/touch input'))).toBe(true);
    expect(failures.some((f) => f.includes('unmuted AudioContext unlock'))).toBe(true);
    expect(failures.some((f) => f.includes('missing required artifact: contact-sheet'))).toBe(true);
  });
});
