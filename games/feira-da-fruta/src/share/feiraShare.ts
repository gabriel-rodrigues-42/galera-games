import { buildChallengeUrl, roundRectPath, shareCanvasCard, type ShareOutcome } from '@galera/share';
import { FRUIT_SPECS, getFruitSpec } from '../sim/fruits';

export interface FeiraShareData {
  score: number;
  bestScore: number;
  highestTier: number;
  maxCombo: number;
  mode: 'normal' | 'daily';
  dailyCode: string;
}

export function renderFeiraShareCard(data: FeiraShareData): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const topFruit = getFruitSpec(data.highestTier);

  // Warm Brazilian street-market background
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#fff4d6');
  bg.addColorStop(0.55, '#fde2a8');
  bg.addColorStop(1, '#f5ba68');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Striped red-and-cream barraca awning at top
  const stripeW = width / 9;
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d93829' : '#fff8e7';
    ctx.fillRect(i * stripeW, 0, stripeW + 1, 132);
    ctx.beginPath();
    ctx.arc(i * stripeW + stripeW / 2, 132, stripeW / 2, 0, Math.PI);
    ctx.fill();
  }

  // Main wooden crate card frame
  roundRectPath(ctx, 68, 178, width - 136, height - 246, 40);
  ctx.fillStyle = '#3b1f10';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#c9833b';
  ctx.stroke();

  roundRectPath(ctx, 90, 200, width - 180, height - 290, 28);
  ctx.fillStyle = '#241209';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 32px system-ui, sans-serif';
  ctx.fillText('GALERA GAMES · FEIRA LIVRE', width / 2, 265);

  ctx.fillStyle = '#fff8e7';
  ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('FEIRA DA FRUTA!', width / 2, 355);

  ctx.fillStyle = '#fde68a';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(
    data.mode === 'daily' ? `FEIRA DO DIA #${data.dailyCode}` : 'MODO CLÁSSICO DA FEIRA',
    width / 2,
    412,
  );

  // Big score pill
  roundRectPath(ctx, 190, 456, width - 380, 195, 28);
  ctx.fillStyle = 'rgba(255, 248, 231, 0.08)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = topFruit.juiceHex;
  ctx.stroke();

  ctx.fillStyle = '#fed7aa';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText('PONTUAÇÃO FINAL', width / 2, 506);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 112px system-ui, sans-serif';
  ctx.fillText(data.score.toLocaleString('pt-BR'), width / 2, 618);

  // Highest fruit badge & stats
  ctx.fillStyle = '#fff8e7';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(`Maior Fruta: ${topFruit.name}`, width / 2, 720);

  ctx.fillStyle = '#d6f5e3';
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.fillText(
    `Recorde: ${data.bestScore.toLocaleString('pt-BR')}   ·   Combo Máx: ${Math.max(1, data.maxCombo)}x`,
    width / 2,
    774,
  );

  // Fruit evolution ladder dots showing unlocked tiers
  const dotSpan = 680;
  const startX = (width - dotSpan) / 2;
  const stepX = dotSpan / (FRUIT_SPECS.length - 1);
  for (let i = 0; i < FRUIT_SPECS.length; i++) {
    const spec = FRUIT_SPECS[i];
    const cx = startX + i * stepX;
    const cy = 858;
    const reached = i <= data.highestTier;
    ctx.beginPath();
    ctx.arc(cx, cy, reached ? 20 : 12, 0, Math.PI * 2);
    ctx.fillStyle = reached ? spec.juiceHex : 'rgba(255,255,255,0.16)';
    ctx.fill();
    if (reached) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fff8e7';
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#fed7aa';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText('Qual fruta você consegue alcançar? Jogue no Galera Games!', width / 2, 938);

  return canvas;
}

export function buildFeiraShareText(data: FeiraShareData): string {
  const fruit = getFruitSpec(data.highestTier).name;
  const tag = data.mode === 'daily' ? `Feira do Dia #${data.dailyCode}` : 'Feira da Fruta!';
  return `🍉 ${tag} — Fiz ${data.score.toLocaleString('pt-BR')} pts e cheguei até ${fruit} (Combo ${Math.max(1, data.maxCombo)}x) no Feira da Fruta! Consegue bater?`;
}

export async function shareFeiraScore(
  data: FeiraShareData,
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
  const canvas = overrides && 'canvas' in overrides ? (overrides.canvas ?? null) : renderFeiraShareCard(data);
  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
      ? window.location.origin + window.location.pathname
      : 'https://galera.games/games/feira-da-fruta/';
  const url = buildChallengeUrl(baseUrl, {
    mode: data.mode,
    daily: data.mode === 'daily' ? data.dailyCode : undefined,
  });

  return shareCanvasCard({
    canvas,
    filename: `feira-da-fruta-${data.dailyCode.toLowerCase()}.png`,
    title: 'Feira da Fruta! — Galera Games',
    text: buildFeiraShareText(data),
    url,
    preferWhatsAppFallback: overrides?.preferWhatsAppFallback ?? true,
    navigatorOverride: overrides?.navigatorOverride,
    openUrl: overrides?.openUrl,
    downloadBlob: overrides?.downloadBlob,
  });
}
