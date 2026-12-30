import { describe, expect, it } from 'vitest';
import { buildChallengeUrl, buildWhatsAppShareUrl, shareCanvasCard, wrapLines } from './index.js';

describe('@galera/share', () => {
  it('wraps lines and builds challenge/WhatsApp URLs cleanly', () => {
    expect(wrapLines('Brasil Solarpunk e Alex juntos no portal', 18)).toEqual([
      'Brasil Solarpunk e',
      'Alex juntos no',
      'portal',
    ]);
    expect(buildChallengeUrl('https://galera.games/', { game: 'alex', daily: '30DEZ' })).toBe(
      'https://galera.games/?game=alex&daily=30DEZ',
    );
    expect(buildWhatsAppShareUrl('Bati 999 pts!')).toBe('https://wa.me/?text=Bati%20999%20pts!');
  });

  it('handles user share cancellation cleanly without falling back', async () => {
    const fakeCanvas = {
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
    };
    const abortErr = Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    const res = await shareCanvasCard({
      canvas: fakeCanvas,
      filename: 'card.png',
      title: 'Test',
      text: 'Score 100',
      navigatorOverride: {
        canShare: () => true,
        share: async () => {
          throw abortErr;
        },
      },
    });
    expect(res).toEqual({ method: 'cancelled', ok: false });
  });

  it('falls back to text share when file sharing is unsupported', async () => {
    const fakeCanvas = {
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
    };
    let received: ShareData | null = null;
    const res = await shareCanvasCard({
      canvas: fakeCanvas,
      filename: 'card.png',
      title: 'Test',
      text: 'Score 200',
      navigatorOverride: {
        canShare: () => false,
        share: async (data) => {
          received = data;
        },
      },
    });
    expect(res).toEqual({ method: 'web-share-text', ok: true });
    expect(received).toMatchObject({ title: 'Test', text: 'Score 200' });
  });

  it('falls back to WhatsApp when PNG generation fails or preferWhatsAppFallback is set', async () => {
    let opened = '';
    const brokenCanvas = { toBlob: (cb: (b: Blob | null) => void) => cb(null) };
    const res = await shareCanvasCard({
      canvas: brokenCanvas,
      filename: 'card.png',
      title: 'Test',
      text: 'Score 300',
      url: 'https://galera.games',
      navigatorOverride: {},
      openUrl: (u) => {
        opened = u;
      },
    });
    expect(res.method).toBe('whatsapp');
    expect(res.ok).toBe(true);
    expect(opened).toContain('https://wa.me/?text=');
  });

  it('falls back to download when Web Share is absent and PNG succeeds', async () => {
    let downloadedName = '';
    const fakeCanvas = {
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
    };
    const res = await shareCanvasCard({
      canvas: fakeCanvas,
      filename: 'recorde.png',
      title: 'Test',
      text: 'Score 400',
      navigatorOverride: {},
      downloadBlob: (_b, name) => {
        downloadedName = name;
      },
    });
    expect(res).toEqual({ method: 'download', ok: true });
    expect(downloadedName).toBe('recorde.png');
  });
});
