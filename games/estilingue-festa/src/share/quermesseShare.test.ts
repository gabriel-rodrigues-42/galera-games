import { describe, expect, it } from 'vitest';
import { buildQuermesseShareText, shareQuermesseResult } from './quermesseShare';

const SAMPLE = {
  score: 4850,
  stars: 9,
  stagesCleared: 3,
  pinatasPopped: 2,
  mode: 'daily' as const,
  dailyCode: '24JUN',
  baseUrl: 'https://galera.games/games/estilingue-festa/',
};

function makeFakeCanvas(ok = true) {
  return {
    toBlob(cb: (blob: Blob | null) => void) {
      cb(ok ? new Blob(['png-bytes'], { type: 'image/png' }) : null);
    },
  };
}

describe('quermesseShare', () => {
  it('formats pt-BR share copy with daily tag and metrics', () => {
    const text = buildQuermesseShareText(SAMPLE);
    expect(text).toContain('Barraca do Dia #24JUN');
    expect(text).toContain('3 barracas');
    expect(text).toContain('2 piñatas');
  });

  it('handles user cancellation (AbortError) cleanly', async () => {
    const abortErr = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const res = await shareQuermesseResult(SAMPLE, {
      canvas: makeFakeCanvas(true),
      navigatorOverride: {
        canShare: () => true,
        share: async () => {
          throw abortErr;
        },
      },
    });
    expect(res).toEqual({ method: 'cancelled', ok: false });
  });

  it('falls back to Web Share text when file sharing is unsupported', async () => {
    let calledText = false;
    const res = await shareQuermesseResult(SAMPLE, {
      canvas: makeFakeCanvas(true),
      navigatorOverride: {
        canShare: () => false,
        share: async () => {
          calledText = true;
        },
      },
    });
    expect(calledText).toBe(true);
    expect(res).toEqual({ method: 'web-share-text', ok: true });
  });

  it('falls back to WhatsApp share URL when PNG generation fails', async () => {
    let opened = '';
    const res = await shareQuermesseResult(SAMPLE, {
      canvas: makeFakeCanvas(false),
      navigatorOverride: {},
      openUrl: (u) => {
        opened = u;
      },
    });
    expect(res.ok).toBe(true);
    expect(res.method).toBe('whatsapp');
    expect(opened).toContain('https://wa.me/?text=');
  });
});
