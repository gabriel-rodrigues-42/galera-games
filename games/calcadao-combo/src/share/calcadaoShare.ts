import { buildChallengeUrl, roundRectPath, shareCanvasCard, type ShareOutcome } from '@galera/share';
import { BOARD_SIZE } from '../sim/calcadaoSim';
import { getPaletteSpec, type TilePalette } from '../sim/pieces';

export interface CalcadaoShareData {
  score: number;
  bestScore: number;
  maxStreak: number;
  totalLinesCleared: number;
  ondaPerfeitaCount: number;
  mode: 'normal' | 'daily';
  dailyCode: string;
  board: (TilePalette | null)[][];
}

export function renderCalcadaoShareCard(data: CalcadaoShareData): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Sunlit Rio turquoise ocean & warm limestone gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0a4f66');
  bg.addColorStop(0.45, '#12738a');
  bg.addColorStop(1, '#10212d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Iconic Copacabana black-and-white wave ribbon at top
  ctx.fillStyle = '#f5ecd7';
  ctx.fillRect(0, 0, width, 118);
  ctx.fillStyle = '#1b222c';
  ctx.beginPath();
  ctx.moveTo(0, 56);
  for (let x = 0; x <= width; x += 24) {
    const y = 58 + Math.sin((x / width) * Math.PI * 6) * 24;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, 118);
  ctx.lineTo(0, 118);
  ctx.closePath();
  ctx.fill();

  // Main mosaic slate frame
  roundRectPath(ctx, 64, 154, width - 128, height - 216, 38);
  ctx.fillStyle = '#13202c';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#f4b41a';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5eead4';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText('GALERA GAMES · COPACABANA MOSAIC', width / 2, 224);

  ctx.fillStyle = '#f5ecd7';
  ctx.font = '900 72px system-ui, sans-serif';
  ctx.fillText('CALÇADÃO COMBO', width / 2, 310);

  ctx.fillStyle = '#fde68a';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(
    data.mode === 'daily' ? `CALÇADÃO DO DIA #${data.dailyCode}` : 'MODO CLÁSSICO DO CALÇADÃO',
    width / 2,
    362,
  );

  // Score hero box + mini 8x8 mosaic snapshot side by side
  roundRectPath(ctx, 116, 408, 430, 360, 28);
  ctx.fillStyle = 'rgba(245, 236, 215, 0.08)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(244, 180, 26, 0.55)';
  ctx.stroke();

  ctx.fillStyle = '#bae6fd';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('PONTUAÇÃO FINAL', 331, 466);

  ctx.fillStyle = '#f4b41a';
  ctx.font = '900 94px system-ui, sans-serif';
  ctx.fillText(data.score.toLocaleString('pt-BR'), 331, 574);

  ctx.fillStyle = '#f5ecd7';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(`Recorde: ${data.bestScore.toLocaleString('pt-BR')}`, 331, 646);

  ctx.fillStyle = '#67e8f9';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText(`Seq. Máx: ${Math.max(1, data.maxStreak)}×  ·  Ondas: ${data.ondaPerfeitaCount}`, 331, 704);

  // Mini 8x8 board mosaic preview
  const gridBox = 360;
  const gridX = 594;
  const gridY = 408;
  roundRectPath(ctx, gridX, gridY, gridBox, gridBox, 26);
  ctx.fillStyle = '#0d1620';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
  ctx.stroke();

  const pad = 20;
  const gap = 5;
  const cellPx = (gridBox - pad * 2 - gap * (BOARD_SIZE - 1)) / BOARD_SIZE;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const x = gridX + pad + c * (cellPx + gap);
      const y = gridY + pad + r * (cellPx + gap);
      const pal = data.board[r]?.[c] ?? null;
      roundRectPath(ctx, x, y, cellPx, cellPx, 6);
      ctx.fillStyle = pal ? getPaletteSpec(pal).hex : '#1f2c3a';
      ctx.fill();
      if (pal) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = getPaletteSpec(pal).glowHex;
        ctx.stroke();
      }
    }
  }

  // Footer stat strip
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(
    `Linhas Fechadas: ${data.totalLinesCleared}   ·   Ondas Perfeitas: ${data.ondaPerfeitaCount}`,
    width / 2,
    856,
  );

  ctx.fillStyle = '#fde68a';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText('Monte seu mosaico e supere este recorde no Galera Games!', width / 2, 924);

  return canvas;
}

export function buildCalcadaoShareText(data: CalcadaoShareData): string {
  const tag = data.mode === 'daily' ? `Calçadão do Dia #${data.dailyCode}` : 'Calçadão Combo';
  return `🌊 ${tag} — Fiz ${data.score.toLocaleString('pt-BR')} pts (${data.totalLinesCleared} linhas, ${data.ondaPerfeitaCount} Ondas Perfeitas, Seq. ${Math.max(1, data.maxStreak)}×) no Calçadão Combo! Consegue bater?`;
}

export async function shareCalcadaoScore(
  data: CalcadaoShareData,
  overrides?: {
    canvas?: { toBlob(cb: (blob: Blob | null) => void, type?: string): void } | null;
    navigatorOverride?: {
      share?: (payload: ShareData) => Promise<void>;
      canShare?: (payload?: ShareData) => boolean;
    };
    openUrl?: (url: string) => void;
    downloadBlob?: (blob: Blob, filename: string) => void;
    preferWhatsAppFallback?: boolean;
  },
): Promise<ShareOutcome> {
  const canvas =
    overrides && 'canvas' in overrides ? (overrides.canvas ?? null) : renderCalcadaoShareCard(data);
  const baseUrl =
    typeof window !== 'undefined' && /^https?:\/\//.test(window.location?.origin ?? '')
      ? window.location.origin + window.location.pathname
      : 'https://galera.games/games/calcadao-combo/';
  const url = buildChallengeUrl(baseUrl, {
    mode: data.mode,
    daily: data.mode === 'daily' ? data.dailyCode : undefined,
  });

  return shareCanvasCard({
    canvas,
    filename: `calcadao-combo-${data.dailyCode.toLowerCase()}.png`,
    title: 'Calçadão Combo — Galera Games',
    text: buildCalcadaoShareText(data),
    url,
    preferWhatsAppFallback: overrides?.preferWhatsAppFallback ?? true,
    navigatorOverride: overrides?.navigatorOverride,
    openUrl: overrides?.openUrl,
    downloadBlob: overrides?.downloadBlob,
  });
}
