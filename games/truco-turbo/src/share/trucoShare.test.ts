import { describe, expect, it, vi } from 'vitest';
import { buildTrucoShareText, shareTrucoScore, type TrucoShareData } from './trucoShare';

const SAMPLE: TrucoShareData = {
  score: 1450,
  bestScore: 2100,
  bestHandScore: 680,
  blindsCleared: 4,
  trucoWins: 2,
  mode: 'daily',
  dailyCode: '31DEZ',
  jokers: [{ id: 'zap', bonusMult: 0 }],
};

describe('trucoShare fallback & cancel handling', () => {
  it('builds a readable pt-BR challenge summary', () => {
    const text = buildTrucoShareText(SAMPLE);
    expect(text).toContain('Mesa do Dia #31DEZ');
    expect(text).toContain('Truco Turbo');
  });

  it('handles user cancellation cleanly without falling back to WhatsApp', async () => {
    const openUrl = vi.fn();
    const res = await shareTrucoScore(SAMPLE, {
      canvas: {
        toBlob: (cb) => cb(new Blob(['png'], { type: 'image/png' })),
      },
      navigatorOverride: {
        canShare: () => true,
        share: async () => {
          const err = new Error('cancelled');
          err.name = 'AbortError';
          throw err;
        },
      },
      openUrl,
    });
    expect(res.ok).toBe(false);
    expect(res.method).toBe('cancelled');
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('falls back to WhatsApp when PNG generation fails or Web Share is unsupported', async () => {
    const openUrl = vi.fn();
    const res = await shareTrucoScore(SAMPLE, {
      canvas: null,
      navigatorOverride: {},
      openUrl,
    });
    expect(res.ok).toBe(true);
    expect(res.method).toBe('whatsapp');
    expect(openUrl).toHaveBeenCalledTimes(1);
    expect(openUrl.mock.calls[0]?.[0]).toContain('https://wa.me/');
  });
});
