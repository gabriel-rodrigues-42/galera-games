import {
  buildChallengeUrl,
  drawStar,
  roundRectPath,
  shareCanvasCard,
  type ShareOutcome,
} from '@galera/share';
import { getGradeLabel, gradeToRank, type ShiftGrade } from '../sim/recipes';

export interface PastelSharePayload {
  score: number;
  bestScore: number;
  servedCount: number;
  goldenCount: number;
  maxCombo: number;
  grade: ShiftGrade;
  mode: 'normal' | 'daily';
  dailyCode: string;
}

export function renderPastelShareCard(payload: PastelSharePayload): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm sunlit Brazilian feira gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#3a1a0f');
  grad.addColorStop(0.55, '#682816');
  grad.addColorStop(1, '#26140c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Festive striped market awning along top edge
  const stripeW = 90;
  for (let x = 0; x < width; x += stripeW) {
    ctx.fillStyle = (x / stripeW) % 2 === 0 ? '#d94a2b' : '#fff4dc';
    ctx.fillRect(x, 0, stripeW, 54);
  }

  // Main framed card
  roundRectPath(ctx, 56, 84, width - 112, height - 140, 36);
  ctx.fillStyle = 'rgba(255, 244, 220, 0.08)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#f5b82e';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5b82e';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('GALERA GAMES · BARRACA DA FEIRA', width / 2, 162);

  ctx.fillStyle = '#fff8ea';
  ctx.font = '900 74px system-ui, sans-serif';
  ctx.fillText('PASTEL EXPRESS!', width / 2, 250);

  // Grade medallion
  roundRectPath(ctx, width / 2 - 220, 286, 440, 74, 37);
  ctx.fillStyle = payload.grade === 'S' ? '#f5b82e' : payload.grade === 'A' ? '#3dbe6c' : '#d94a2b';
  ctx.fill();
  ctx.fillStyle = '#1f1109';
  ctx.font = '800 36px system-ui, sans-serif';
  ctx.fillText(`NOTA ${payload.grade} · ${getGradeLabel(payload.grade).toUpperCase()}`, width / 2, 336);

  // Stars row
  const stars = Math.min(3, Math.max(1, gradeToRank(payload.grade) - 1 + (payload.grade === 'S' ? 0 : 0)));
  const filledStars = payload.grade === 'S' ? 3 : payload.grade === 'A' ? 3 : payload.grade === 'B' ? 2 : 1;
  for (let i = 0; i < 3; i++) {
    drawStar(ctx, width / 2 + (i - 1) * 96, 430, 36, i < Math.max(stars, filledStars));
  }

  ctx.fillStyle = '#f7d8a8';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText(
    payload.mode === 'daily' ? `FEIRA DE DOMINGO #${payload.dailyCode}` : 'PONTUAÇÃO DO TURNO',
    width / 2,
    525,
  );

  ctx.fillStyle = '#ffca44';
  ctx.font = '900 132px system-ui, sans-serif';
  ctx.fillText(String(payload.score), width / 2, 660);

  // Stat pills
  const stats = [
    { label: 'PASTÉIS', value: String(payload.servedCount) },
    { label: 'DOURADOS', value: String(payload.goldenCount) },
    { label: 'COMBO MAX', value: `x${payload.maxCombo}` },
  ];
  stats.forEach((st, idx) => {
    const cx = 240 + idx * 300;
    roundRectPath(ctx, cx - 120, 725, 240, 128, 24);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(245, 184, 46, 0.45)';
    ctx.stroke();

    ctx.fillStyle = '#ffd994';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(st.label, cx, 770);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 48px system-ui, sans-serif';
    ctx.fillText(st.value, cx, 830);
  });

  ctx.fillStyle = '#e7d5bc';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText(
    `Recorde da Barraca: ${Math.max(payload.bestScore, payload.score)} · Consegue fritar mais rápido?`,
    width / 2,
    938,
  );

  return canvas;
}

export async function sharePastelScore(
  payload: PastelSharePayload,
  opts?: {
    preferWhatsAppFallback?: boolean;
    navigatorOverride?: {
      share?: (data: ShareData) => Promise<void>;
      canShare?: (data?: ShareData) => boolean;
    };
    openUrl?: (url: string) => void;
    downloadBlob?: (blob: Blob, filename: string) => void;
  },
): Promise<ShareOutcome> {
  const canvas = renderPastelShareCard(payload);
  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://galera.games/pastel-express/';
  const challengeUrl = buildChallengeUrl(baseUrl, {
    mode: payload.mode === 'daily' ? 'daily' : undefined,
    beat: payload.score,
  });

  const modeText = payload.mode === 'daily' ? `Feira de Domingo #${payload.dailyCode}` : 'Pastel Express!';
  const text = `🥟 ${modeText}: Nota ${payload.grade} (${payload.score} pts · ${payload.goldenCount} Frituras Douradas · Combo x${payload.maxCombo})! Vem bater meu turno na barraca:`;

  return shareCanvasCard({
    canvas,
    filename: `pastel-express-${payload.mode === 'daily' ? payload.dailyCode : payload.score}.png`,
    title: 'Pastel Express! — Galera Games',
    text,
    url: challengeUrl,
    preferWhatsAppFallback: opts?.preferWhatsAppFallback,
    navigatorOverride: opts?.navigatorOverride,
    openUrl: opts?.openUrl,
    downloadBlob: opts?.downloadBlob,
  });
}
