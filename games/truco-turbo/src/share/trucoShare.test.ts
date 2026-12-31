import { describe, expect, it, vi } from 'vitest';
import {
  buildTrucoShareText,
  formatJokerSummaryLines,
  shareTrucoScore,
  type TrucoShareData,
} from './trucoShare';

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

  it('wraps 4 long joker names onto 2 balanced lines so share card text never overflows', () => {
    const lines = formatJokerSummaryLines([
      { id: 'caramelo', bonusMult: 4 },
      { id: 'chinelo', bonusMult: 0 },
      { id: 'pao', bonusMult: 0 },
      { id: 'cavaquinho', bonusMult: 0 },
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Cachorro Caramelo');
    expect(lines[1]).toContain('Cavaquinho Veloz');
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(45);
  });
});
