export function wrapLines(text: string, maxCharsPerLine: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxCharsPerLine && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  filled: boolean,
  colors: { fill: string; emptyFill: string; stroke: string; emptyStroke: string } = {
    fill: '#ffca44',
    emptyFill: '#1b4760',
    stroke: '#b96238',
    emptyStroke: '#3a718c',
  },
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const x = cx + Math.cos(angle) * rad;
    const y = cy + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? colors.fill : colors.emptyFill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = filled ? colors.stroke : colors.emptyStroke;
  ctx.stroke();
}

export function buildChallengeUrl(
  baseUrl: string,
  params: Record<string, string | number | undefined>,
): string {
  const url = new URL(baseUrl);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export interface ScoreCardConfig {
  gameTitle: string;
  subtitle?: string;
  scoreLabel: string;
  scoreValue: string;
  dailyCode?: string;
  tagline?: string;
  accentColor?: string;
  bgStart?: string;
  bgEnd?: string;
  width?: number;
  height?: number;
}

export function renderScoreCardCanvas(config: ScoreCardConfig): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = config.width ?? 1080;
  const height = config.height ?? 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, config.bgStart ?? '#0f293a');
  grad.addColorStop(1, config.bgEnd ?? '#1a4c3b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  roundRectPath(ctx, 56, 56, width - 112, height - 112, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = config.accentColor ?? '#ffca44';
  ctx.stroke();

  ctx.fillStyle = config.accentColor ?? '#ffca44';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GALERA GAMES', width / 2, 145);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  for (const [idx, line] of wrapLines(config.gameTitle, 20).entries()) {
    ctx.fillText(line, width / 2, 240 + idx * 72);
  }

  if (config.subtitle) {
    ctx.fillStyle = '#d6f5e3';
    ctx.font = '600 32px system-ui, sans-serif';
    ctx.fillText(config.subtitle, width / 2, 390);
  }

  ctx.fillStyle = '#a8d5ba';
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.fillText(config.scoreLabel.toUpperCase(), width / 2, 520);

  ctx.fillStyle = config.accentColor ?? '#ffca44';
  ctx.font = 'bold 124px system-ui, sans-serif';
  ctx.fillText(config.scoreValue, width / 2, 660);

  if (config.dailyCode) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`DESAFIO DIÁRIO #${config.dailyCode}`, width / 2, 770);
  }

  if (config.tagline) {
    ctx.fillStyle = '#e2f1ea';
    ctx.font = '500 28px system-ui, sans-serif';
    for (const [idx, line] of wrapLines(config.tagline, 38).entries()) {
      ctx.fillText(line, width / 2, 860 + idx * 38);
    }
  }

  return canvas;
}

export type ShareOutcome =
  | { method: 'web-share-file'; ok: true }
  | { method: 'web-share-text'; ok: true }
  | { method: 'cancelled'; ok: false }
  | { method: 'download'; ok: true }
  | { method: 'whatsapp'; ok: true; url: string }
  | { method: 'failed'; ok: false; error: string };

export interface ShareCardRequest {
  canvas: { toBlob(cb: (blob: Blob | null) => void, type?: string): void } | null;
  filename: string;
  title: string;
  text: string;
  url?: string;
  preferWhatsAppFallback?: boolean;
  navigatorOverride?: {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data?: ShareData) => boolean;
  };
  openUrl?: (url: string) => void;
  downloadBlob?: (blob: Blob, filename: string) => void;
}

function canvasToPngBlob(
  canvas: { toBlob(cb: (blob: Blob | null) => void, type?: string): void } | null,
): Promise<Blob | null> {
  if (!canvas) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

export async function shareCanvasCard(req: ShareCardRequest): Promise<ShareOutcome> {
  const nav = req.navigatorOverride ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  const blob = await canvasToPngBlob(req.canvas);
  const fullText = req.url && !req.text.includes(req.url) ? `${req.text} ${req.url}` : req.text;

  if (nav?.share) {
    if (blob && typeof File !== 'undefined') {
      const file = new File([blob], req.filename, { type: 'image/png' });
      const payload: ShareData = { title: req.title, text: req.text, url: req.url, files: [file] };
      if (!nav.canShare || nav.canShare(payload)) {
        try {
          await nav.share(payload);
          return { method: 'web-share-file', ok: true };
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') {
            return { method: 'cancelled', ok: false };
          }
        }
      }
    }

    try {
      await nav.share({ title: req.title, text: req.text, url: req.url });
      return { method: 'web-share-text', ok: true };
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return { method: 'cancelled', ok: false };
      }
    }
  }

  if (req.preferWhatsAppFallback || !blob) {
    const waUrl = buildWhatsAppShareUrl(fullText);
    if (req.openUrl) {
      req.openUrl(waUrl);
      return { method: 'whatsapp', ok: true, url: waUrl };
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      return { method: 'whatsapp', ok: true, url: waUrl };
    }
    return { method: 'whatsapp', ok: true, url: waUrl };
  }

  if (req.downloadBlob) {
    req.downloadBlob(blob, req.filename);
    return { method: 'download', ok: true };
  }

  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = req.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return { method: 'download', ok: true };
  }

  return { method: 'failed', ok: false, error: 'No share or download mechanism available' };
}
