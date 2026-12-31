export interface GameCanvasSize {
  width: number;
  height: number;
  mode: 'portrait' | 'landscape' | 'desktop';
}

/**
 * Computes internal Phaser canvas resolution capped cleanly (maxEdge <= 840)
 * while preserving exact viewport aspect ratio for locked 60 FPS under Canvas2D / SwiftShader.
 */
export function computeGameSize(viewportW: number, viewportH: number): GameCanvasSize {
  const cw = Math.max(320, Math.round(viewportW));
  const ch = Math.max(240, Math.round(viewportH));
  const mode: 'portrait' | 'landscape' | 'desktop' =
    cw < 680 && ch > cw ? 'portrait' : ch <= 480 && cw > ch ? 'landscape' : 'desktop';
  const maxEdge = Math.max(cw, ch);
  const cap = mode === 'portrait' ? 740 : 840;
  const scale = maxEdge > cap ? cap / maxEdge : 1;
  return {
    width: Math.round(cw * scale),
    height: Math.round(ch * scale),
    mode,
  };
}

export interface ScaleResizeLike {
  setGameSize(width: number, height: number): unknown;
  refresh(): unknown;
}

export function applyOrientationResize(
  scale: ScaleResizeLike,
  current: GameCanvasSize,
  next: GameCanvasSize,
): GameCanvasSize {
  if (current.width !== next.width || current.height !== next.height) {
    scale.setGameSize(next.width, next.height);
    scale.refresh();
    return next;
  }
  scale.refresh();
  return current;
}

export interface HandCardLayout {
  x: number;
  y: number;
  angleDeg: number;
  cardW: number;
  cardH: number;
}

export interface RectBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface TableLayoutMetrics {
  mode: 'portrait' | 'landscape' | 'desktop';
  centerX: number;
  scoreBannerY: number;
  scoreBannerH: number;
  playZoneY: number;
  matW: number;
  matH: number;
  playCardW: number;
  playCardH: number;
  deckX: number;
  deckY: number;
  viraX: number;
  viraY: number;
  viraW: number;
  viraH: number;
  handCenterY: number;
  handCardW: number;
  handCardH: number;
  handSpanX: number;
  handLiftY: number;
  handSelectedScale: number;
  handOutlinePad: number;
  playBounceScale: number;
  jokerY: number;
  jokerSize: number;
  jokerGap: number;
}

/**
 * Exact rotated axis-aligned bounding box for a card centered at (x, y) with optional
 * scale and selection outline padding. Shared between scene tuning and geometry tests.
 */
export function computeRotatedCardBounds(
  x: number,
  y: number,
  cardW: number,
  cardH: number,
  angleDeg: number,
  scale = 1,
  outlinePad = 0,
): RectBounds {
  const hw = (cardW * scale) / 2 + outlinePad;
  const hh = (cardH * scale) / 2 + outlinePad;
  const rad = (Math.abs(angleDeg) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfExtentX = hw * cos + hh * sin;
  const halfExtentY = hw * sin + hh * cos;
  return {
    minX: x - halfExtentX,
    maxX: x + halfExtentX,
    minY: y - halfExtentY,
    maxY: y + halfExtentY,
  };
}

export function rectsOverlap(a: RectBounds, b: RectBounds): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

export function computeManilhaPillBounds(layout: TableLayoutMetrics): RectBounds {
  const halfW = 37;
  const top = layout.viraY + layout.viraH * 0.5 + 4;
  return {
    minX: layout.viraX - halfW,
    maxX: layout.viraX + halfW,
    minY: top,
    maxY: top + 17,
  };
}

/**
 * Strictly non-overlapping vertical & horizontal bands for Portrait (437x740),
 * Landscape (840x388), and Desktop (840x525). Guarantees:
 * - All 7 fanned hand cards (rotated, selected, outlined) stay >= 8px inside [8, width - 8]
 * - Positive clearance between scoreBanner, peak-bounced played cards/play mat, and peak-lifted hand cards
 * - Zero overlap between desktop/landscape MANILHA pill and lifted leftmost hand card
 */
export function computeTableLayout(width: number, height: number): TableLayoutMetrics {
  const mode: 'portrait' | 'landscape' | 'desktop' =
    height > width ? 'portrait' : height <= 430 ? 'landscape' : 'desktop';

  if (mode === 'portrait') {
    const u = width / 437;
    const playCardH = Math.round(96 * u);
    return {
      mode,
      centerX: width * 0.5,
      jokerY: height * 0.172,
      jokerSize: Math.round(48 * u),
      jokerGap: Math.round(22 * u),
      deckX: width * 0.25,
      deckY: height * 0.296,
      viraX: width * 0.45,
      viraY: height * 0.296,
      viraW: Math.round(50 * u),
      viraH: Math.round(72 * u),
      scoreBannerY: height * 0.402,
      scoreBannerH: 28,
      playZoneY: height * 0.518,
      matW: width * 0.86,
      matH: Math.round(playCardH * 1.18),
      playCardW: Math.round(68 * u),
      playCardH,
      handCenterY: height * 0.752,
      handCardW: Math.round(70 * u),
      handCardH: Math.round(98 * u),
      handSpanX: width * 0.72,
      handLiftY: -16,
      handSelectedScale: 1.06,
      handOutlinePad: 5,
      playBounceScale: 1.12,
    };
  }

  if (mode === 'landscape') {
    const u = height / 388;
    const playCardH = Math.round(64 * u);
    return {
      mode,
      centerX: width * 0.558,
      jokerY: height * 0.175,
      jokerSize: Math.round(34 * u),
      jokerGap: Math.round(28 * u),
      deckX: width * 0.095,
      deckY: height * 0.46,
      viraX: width * 0.195,
      viraY: height * 0.46,
      viraW: Math.round(46 * u),
      viraH: Math.round(66 * u),
      scoreBannerY: height * 0.312,
      scoreBannerH: 22,
      playZoneY: height * 0.462,
      matW: width * 0.42,
      matH: Math.round(playCardH * 1.22),
      playCardW: Math.round(46 * u),
      playCardH,
      handCenterY: height * 0.728,
      handCardW: Math.round(50 * u),
      handCardH: Math.round(70 * u),
      handSpanX: width * 0.47,
      handLiftY: -10,
      handSelectedScale: 1.05,
      handOutlinePad: 4,
      playBounceScale: 1.12,
    };
  }

  // Desktop (~840x525)
  const u = width / 840;
  const playCardH = Math.round(95 * u);
  return {
    mode,
    centerX: width * 0.56,
    jokerY: height * 0.195,
    jokerSize: Math.round(48 * u),
    jokerGap: Math.round(32 * u),
    deckX: width * 0.095,
    deckY: height * 0.45,
    viraX: width * 0.195,
    viraY: height * 0.45,
    viraW: Math.round(54 * u),
    viraH: Math.round(76 * u),
    scoreBannerY: height * 0.312,
    scoreBannerH: 26,
    playZoneY: height * 0.486,
    matW: width * 0.42,
    matH: Math.round(playCardH * 1.2),
    playCardW: Math.round(68 * u),
    playCardH,
    handCenterY: height * 0.785,
    handCardW: Math.round(68 * u),
    handCardH: Math.round(95 * u),
    handSpanX: width * 0.495,
    handLiftY: -14,
    handSelectedScale: 1.06,
    handOutlinePad: 5,
    playBounceScale: 1.12,
  };
}

export function computeHandFanPositions(count: number, layout: TableLayoutMetrics): HandCardLayout[] {
  if (count <= 0) return [];
  const res: HandCardLayout[] = [];
  const mid = (count - 1) / 2;
  const maxStep = layout.handCardW * 0.88;
  const step = count > 1 ? Math.min(maxStep, layout.handSpanX / (count - 1)) : 0;

  for (let i = 0; i < count; i++) {
    const offset = i - mid;
    const norm = mid > 0 ? offset / mid : 0;
    const x = layout.centerX + offset * step;
    const arcLift =
      (1 - norm * norm) * (layout.mode === 'portrait' ? 8 : layout.mode === 'landscape' ? 5 : 7);
    const y = layout.handCenterY - arcLift;
    const angleDeg = norm * (layout.mode === 'portrait' ? 5.5 : layout.mode === 'landscape' ? 4.5 : 5);
    res.push({
      x,
      y,
      angleDeg,
      cardW: layout.handCardW,
      cardH: layout.handCardH,
    });
  }
  return res;
}

export type ShopFocusTarget =
  { kind: 'offer'; index: number } | { kind: 'owned'; index: number } | { kind: 'reroll' } | { kind: 'next' };

export function getShopFocusCount(offerCount: number, ownedCount: number): number {
  return offerCount + ownedCount + 2;
}

export function wrapShopFocusIndex(index: number, offerCount: number, ownedCount: number): number {
  const total = Math.max(1, getShopFocusCount(offerCount, ownedCount));
  return ((index % total) + total) % total;
}

export function resolveShopFocusTarget(
  index: number,
  offerCount: number,
  ownedCount: number,
): ShopFocusTarget {
  const safe = wrapShopFocusIndex(index, offerCount, ownedCount);
  if (safe < offerCount) return { kind: 'offer', index: safe };
  if (safe < offerCount + ownedCount) return { kind: 'owned', index: safe - offerCount };
  if (safe === offerCount + ownedCount) return { kind: 'reroll' };
  return { kind: 'next' };
}

export type ShopGamepadAction =
  | { kind: 'buy'; index: number }
  | { kind: 'sell'; index: number }
  | { kind: 'focus'; index: number }
  | { kind: 'reroll' }
  | { kind: 'next' }
  | { kind: 'pause' }
  | null;

export interface ShopPadButtonsLike {
  /** A=0, B=1, X=2, Y=3, Start=6 */
  justPressed: readonly boolean[];
}

/**
 * Resolves at most ONE mutually exclusive shop action per gamepad poll so simultaneous
 * button presses (e.g. A + X while focused on an owned joker) can never sell twice.
 */
export function resolveShopGamepadAction(
  pad: ShopPadButtonsLike,
  focusIndex: number,
  offerCount: number,
  ownedCount: number,
): ShopGamepadAction {
  const target = resolveShopFocusTarget(focusIndex, offerCount, ownedCount);
  if (pad.justPressed[0]) {
    if (target.kind === 'offer') return { kind: 'buy', index: target.index };
    if (target.kind === 'owned') return { kind: 'sell', index: target.index };
    if (target.kind === 'reroll') return { kind: 'reroll' };
    return { kind: 'next' };
  }
  if (pad.justPressed[2]) {
    if (target.kind === 'owned') return { kind: 'sell', index: target.index };
    if (ownedCount > 0) return { kind: 'focus', index: offerCount };
    return null;
  }
  if (pad.justPressed[3]) return { kind: 'reroll' };
  if (pad.justPressed[1]) return { kind: 'next' };
  if (pad.justPressed[6]) return { kind: 'pause' };
  return null;
}

/**
 * Computes blind progress bar percentage strictly reserving 100% for actual completion
 * (`roundScore >= targetScore`) so near-miss scores like 17,488 / 17,505 never show 100%.
 */
export function computeTargetProgressPct(roundScore: number, targetScore: number): number {
  if (!Number.isFinite(targetScore) || targetScore <= 0) return 100;
  if (!Number.isFinite(roundScore) || roundScore <= 0) return 0;
  if (roundScore >= targetScore) return 100;
  return Math.min(99, Math.floor((roundScore / targetScore) * 100));
}

/** Ultra-compact formatter (<= 5 chars) for mobile HUD pills */
export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 1_000) return String(Math.floor(n));
  if (n < 10_000) return `${(Math.floor(n / 100) / 10).toFixed(1).replace('.', ',')}k`;
  if (n < 1_000_000) return `${Math.floor(n / 1_000)}k`;
  if (n < 10_000_000) return `${(Math.floor(n / 100_000) / 10).toFixed(1).replace('.', ',')}M`;
  return `${Math.floor(n / 1_000_000)}M`;
}

/**
 * Formats `roundScore/targetScore` compactly without ever disguising an unmet target as equal.
 * Whenever `roundScore < targetScore` and compact strings collide (e.g. 17,488 vs 17,505 both "17k"),
 * displays the exact remaining deficit (e.g. "-17") so the player always sees what is left to clear.
 */
export function formatTargetProgressLabel(roundScore: number, targetScore: number): string {
  const safeScore = Math.max(0, Math.floor(Number.isFinite(roundScore) ? roundScore : 0));
  const safeTarget = Math.max(1, Math.floor(Number.isFinite(targetScore) ? targetScore : 1));
  const left = formatCompactNumber(safeScore);
  const right = formatCompactNumber(safeTarget);
  if (safeScore < safeTarget && left === right) {
    const deficit = safeTarget - safeScore;
    return `-${formatCompactNumber(deficit)}`;
  }
  return `${left}/${right}`;
}
