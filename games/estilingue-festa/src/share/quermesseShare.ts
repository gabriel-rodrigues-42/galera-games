import {
  buildChallengeUrl,
  drawStar,
  roundRectPath,
  shareCanvasCard,
  type ShareOutcome,
} from '@galera/share';

export interface QuermesseShareInput {
  score: number;
  stars: number;
  stagesCleared: number;
  pinatasPopped: number;
  mode: 'normal' | 'daily';
  dailyCode: string;
  baseUrl?: string;
}

export function renderQuermesseShareCanvas(data: QuermesseShareInput): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Twilight Festa Junina sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#131636');
  grad.addColorStop(0.62, '#281d46');
  grad.addColorStop(1, '#7c341e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Decorative top bandeirinhas
  const flagColors = ['#e8453c', '#ffb830', '#18b8a4', '#f2649d', '#ffb830'];
  const flagCount = 12;
  const stepX = width / flagCount;
  for (let i = 0; i < flagCount; i++) {
    const x0 = i * stepX;
    const sag = Math.sin((i / (flagCount - 1)) * Math.PI) * 34;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, 24 + sag);
    ctx.lineTo(x0 + stepX - 4, 24 + sag);
    ctx.lineTo(x0 + stepX * 0.5, 92 + sag);
    ctx.closePath();
    ctx.fillStyle = flagColors[i % flagColors.length];
    ctx.fill();
  }

  // Wooden booth card frame
  roundRectPath(ctx, 64, 130, width - 128, height - 194, 38);
  ctx.fillStyle = 'rgba(22, 18, 42, 0.86)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffb830';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb830';
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.fillText('GALERA GAMES · QUERMESSE 3D', width / 2, 208);

  ctx.fillStyle = '#fff7e6';
  ctx.font = '900 66px system-ui, sans-serif';
  ctx.fillText('ESTILINGUE NA', width / 2, 294);
  ctx.fillStyle = '#ffb830';
  ctx.fillText('QUERMESSE', width / 2, 366);

  if (data.mode === 'daily') {
    roundRectPath(ctx, width / 2 - 220, 396, 440, 56, 28);
    ctx.fillStyle = 'rgba(24, 184, 164, 0.25)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#18b8a4';
    ctx.stroke();
    ctx.fillStyle = '#8ef5e6';
    ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText(`BARRACA DO DIA #${data.dailyCode}`, width / 2, 434);
  }

  // Stars row
  const shownStars = Math.min(
    3,
    Math.max(0, data.stars > 0 ? Math.min(3, Math.ceil(data.stars / Math.max(1, data.stagesCleared))) : 0),
  );
  for (let i = 0; i < 3; i++) {
    drawStar(ctx, width / 2 + (i - 1) * 104, 520, 42, i < shownStars, {
      fill: '#ffb830',
      emptyFill: '#2b2444',
      stroke: '#e8453c',
      emptyStroke: '#594b7a',
    });
  }

  // Big score readout
  ctx.fillStyle = '#f8d9a0';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText('PONTUAÇÃO FINAL', width / 2, 622);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 116px system-ui, sans-serif';
  ctx.fillText(data.score.toLocaleString('pt-BR'), width / 2, 742);

  // Metrics strip
  ctx.fillStyle = '#ffe2b3';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(
    `Barracas: ${data.stagesCleared}   ·   ★ ${data.stars}   ·   Piñatas: ${data.pinatasPopped}`,
    width / 2,
    834,
  );

  ctx.fillStyle = '#9cd9cf';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText('Bate esse recorde no estilingue da festa!', width / 2, 922);

  return canvas;
}

export function buildQuermesseShareText(data: QuermesseShareInput): string {
  const modeTag = data.mode === 'daily' ? `Barraca do Dia #${data.dailyCode}` : 'Quermesse Livre';
  return `🎯 Estilingue na Quermesse (${modeTag}) — ${data.score.toLocaleString('pt-BR')} pts | ${data.stagesCleared} barracas | ★ ${data.stars} | 🎉 ${data.pinatasPopped} piñatas! Consegue derrubar mais?`;
}

export async function shareQuermesseResult(
  data: QuermesseShareInput,
  overrides?: {
    canvas?: { toBlob(cb: (blob: Blob | null) => void, type?: string): void } | null;
    navigatorOverride?: {
      share?: (d: ShareData) => Promise<void>;
      canShare?: (d?: ShareData) => boolean;
    };
    openUrl?: (url: string) => void;
    downloadBlob?: (blob: Blob, filename: string) => void;
    preferWhatsAppFallback?: boolean;
  },
): Promise<ShareOutcome> {
  const canvas = overrides?.canvas !== undefined ? overrides.canvas : renderQuermesseShareCanvas(data);
  const url = buildChallengeUrl(
    data.baseUrl ??
      (typeof window !== 'undefined' ? window.location.href : 'https://galera.games/estilingue-festa'),
    {
      mode: data.mode,
      daily: data.mode === 'daily' ? data.dailyCode : undefined,
      score: data.score,
    },
  );
  return shareCanvasCard({
    canvas,
    filename: `estilingue-quermesse-${data.mode === 'daily' ? data.dailyCode.toLowerCase() : 'run'}.png`,
    title: 'Estilingue na Quermesse — Galera Games',
    text: buildQuermesseShareText(data),
    url,
    preferWhatsAppFallback: overrides?.preferWhatsAppFallback,
    navigatorOverride: overrides?.navigatorOverride,
    openUrl: overrides?.openUrl,
    downloadBlob: overrides?.downloadBlob,
  });
}
