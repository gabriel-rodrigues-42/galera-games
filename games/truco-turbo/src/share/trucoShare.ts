import { buildChallengeUrl, roundRectPath, shareCanvasCard, type ShareOutcome } from '@galera/share';
import { getJokerDef, type OwnedJoker } from '../sim/jokers';

export interface TrucoShareData {
  score: number;
  bestScore: number;
  bestHandScore: number;
  blindsCleared: number;
  trucoWins: number;
  mode: 'normal' | 'daily';
  dailyCode: string;
  jokers: readonly OwnedJoker[];
}

export function formatJokerSummaryLines(jokers: readonly OwnedJoker[]): string[] {
  if (jokers.length === 0) return ['Raiz Pura (Sem Coringas)'];
  const names = jokers.map((j) => getJokerDef(j.id).name);
  if (names.length <= 2) return [names.join('  ·  ')];
  return [names.slice(0, 2).join('  ·  '), names.slice(2).join('  ·  ')];
}

export function renderTrucoShareCard(data: TrucoShareData): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Carved jacaranda wood frame + sunlit emerald baize
  ctx.fillStyle = '#3b1d0d';
  ctx.fillRect(0, 0, width, height);

  const felt = ctx.createRadialGradient(width / 2, height * 0.42, 80, width / 2, height / 2, 620);
  felt.addColorStop(0, '#1a754e');
  felt.addColorStop(0.65, '#114d33');
  felt.addColorStop(1, '#08281b');
  roundRectPath(ctx, 44, 44, width - 88, height - 88, 42);
  ctx.fillStyle = felt;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#f5b82e';
  ctx.stroke();

  // Inner brass hairline
  roundRectPath(ctx, 68, 68, width - 136, height - 136, 30);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(245, 184, 46, 0.45)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText('GALERA GAMES · MESA DE BOTECO', width / 2, 146);

  ctx.fillStyle = '#fbf3e0';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText('TRUCO TURBO', width / 2, 242);

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(
    data.mode === 'daily' ? `MESA DO DIA #${data.dailyCode}` : 'MESA CLÁSSICA DE TRUCO',
    width / 2,
    298,
  );

  // Hero Score Panel
  roundRectPath(ctx, 118, 342, width - 236, 260, 28);
  ctx.fillStyle = 'rgba(10, 32, 22, 0.72)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(245, 184, 46, 0.65)';
  ctx.stroke();

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('PONTUAÇÃO TOTAL DA MESA', width / 2, 400);

  ctx.fillStyle = '#f5b82e';
  ctx.font = '900 108px system-ui, sans-serif';
  ctx.fillText(data.score.toLocaleString('pt-BR'), width / 2, 514);

  ctx.fillStyle = '#fbf3e0';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(`Recorde: ${data.bestScore.toLocaleString('pt-BR')}`, width / 2, 572);

  // 3 stat pills
  const stats = [
    { label: 'MAIOR MÃO', value: data.bestHandScore.toLocaleString('pt-BR') },
    { label: 'MESAS', value: String(data.blindsCleared) },
    { label: 'TRUCOS', value: String(data.trucoWins) },
  ];
  const pillW = 258;
  const gap = 35;
  const startX = (width - (pillW * 3 + gap * 2)) / 2;
  stats.forEach((st, idx) => {
    const x = startX + idx * (pillW + gap);
    roundRectPath(ctx, x, 636, pillW, 134, 22);
    ctx.fillStyle = 'rgba(251, 243, 224, 0.1)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(251, 243, 224, 0.25)';
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.font = '700 21px system-ui, sans-serif';
    ctx.fillText(st.label, x + pillW / 2, 680);

    ctx.fillStyle = '#fbf3e0';
    ctx.font = '900 48px system-ui, sans-serif';
    ctx.fillText(st.value, x + pillW / 2, 742);
  });

  // Active Cartas de Boteco line(s) — cleanly wrapped into up to 2 bounded lines inside the brass frame
  ctx.fillStyle = '#a7f3d0';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('CARTAS DE BOTECO NA MESA', width / 2, 820);

  const jokerLines = formatJokerSummaryLines(data.jokers);
  ctx.fillStyle = '#fbf3e0';
  ctx.font = '700 25px system-ui, sans-serif';
  const maxTextWidth = width - 196;
  jokerLines.forEach((line, idx) => {
    const y = jokerLines.length === 1 ? 868 : 856 + idx * 34;
    ctx.fillText(line, width / 2, y, maxTextWidth);
  });

  ctx.fillStyle = '#f5b82e';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText('Grite TRUCO! e supere essa mesa no Galera Games!', width / 2, 956, maxTextWidth);

  return canvas;
}

export function buildTrucoShareText(data: TrucoShareData): string {
  const tag = data.mode === 'daily' ? `Mesa do Dia #${data.dailyCode}` : 'Truco Turbo';
  return `🃏 ${tag} — Fiz ${data.score.toLocaleString('pt-BR')} pts (Maior Mão: ${data.bestHandScore.toLocaleString('pt-BR')}, ${data.blindsCleared} mesas, ${data.trucoWins} Trucos!) no Truco Turbo! Consegue bater?`;
}

export async function shareTrucoScore(
  data: TrucoShareData,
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
  const canvas = overrides && 'canvas' in overrides ? (overrides.canvas ?? null) : renderTrucoShareCard(data);
  const baseUrl =
    typeof window !== 'undefined' && /^https?:\/\//.test(window.location?.origin ?? '')
      ? window.location.origin + window.location.pathname
      : 'https://galera.games/games/truco-turbo/';
  const url = buildChallengeUrl(baseUrl, {
    mode: data.mode,
    daily: data.mode === 'daily' ? data.dailyCode : undefined,
  });

  return shareCanvasCard({
    canvas,
    filename: `truco-turbo-${data.dailyCode.toLowerCase()}.png`,
    title: 'Truco Turbo — Galera Games',
    text: buildTrucoShareText(data),
    url,
    preferWhatsAppFallback: overrides?.preferWhatsAppFallback ?? true,
    navigatorOverride: overrides?.navigatorOverride,
    openUrl: overrides?.openUrl,
    downloadBlob: overrides?.downloadBlob,
  });
}
