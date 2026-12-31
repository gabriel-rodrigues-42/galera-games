import { describe, expect, it, vi } from 'vitest';
import { sharePastelScore, type PastelSharePayload } from './pastelShare';

const SAMPLE_PAYLOAD: PastelSharePayload = {
  score: 2150,
  bestScore: 2400,
  servedCount: 11,
  goldenCount: 8,
  maxCombo: 6,
  grade: 'S',
  mode: 'daily',
  dailyCode: '31DEZ',
};

describe('sharePastelScore fallback paths', () => {
  it('handles user cancellation (AbortError) cleanly', async () => {
    const abortErr = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const outcome = await sharePastelScore(SAMPLE_PAYLOAD, {
      navigatorOverride: {
        share: vi.fn().mockRejectedValue(abortErr),
        canShare: () => false,
      },
    });
    expect(outcome).toEqual({ method: 'cancelled', ok: false });
  });

  it('falls back to text Web Share when files sharing is unsupported', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const outcome = await sharePastelScore(SAMPLE_PAYLOAD, {
      navigatorOverride: {
        share,
        canShare: () => false,
      },
    });
    expect(outcome).toEqual({ method: 'web-share-text', ok: true });
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0][0] as { text?: string };
    expect(arg.text).toContain('Feira de Domingo #31DEZ');
    expect(arg.text).toContain('2150');
  });

  it('falls back to WhatsApp share URL when canvas/PNG is unavailable (node/headless)', async () => {
    const openUrl = vi.fn();
    const outcome = await sharePastelScore(SAMPLE_PAYLOAD, {
      preferWhatsAppFallback: true,
      navigatorOverride: {},
      openUrl,
    });
    expect(outcome.ok).toBe(true);
    expect(outcome.method).toBe('whatsapp');
    if (outcome.method === 'whatsapp') {
      expect(outcome.url).toContain('https://wa.me/?text=');
      expect(decodeURIComponent(outcome.url)).toContain('Nota S');
    }
    expect(openUrl).toHaveBeenCalledTimes(1);
  });
});
