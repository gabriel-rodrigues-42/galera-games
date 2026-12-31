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

export interface TableLayoutMetrics {
  mode: 'portrait' | 'landscape' | 'desktop';
  centerX: number;
  scoreBannerY: number;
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
  jokerY: number;
  jokerSize: number;
  jokerGap: number;
}

/**
 * Strictly non-overlapping vertical bands for Portrait (437x740), Landscape (840x388), and Desktop (840x525).
 * Every band (HUD -> Boss Ribbon -> Joker Shelf -> Deck/Vira -> Score Banner -> Play Mat -> Hand Fan -> Dock)
 * has explicit vertical air so labels and badges can never collide.
 */
export function computeTableLayout(width: number, height: number): TableLayoutMetrics {
  const mode: 'portrait' | 'landscape' | 'desktop' =
    height > width ? 'portrait' : height <= 430 ? 'landscape' : 'desktop';

  if (mode === 'portrait') {
    const u = width / 437;
    const playCardH = Math.round(104 * u);
    return {
      mode,
      centerX: width * 0.5,
      jokerY: height * 0.172,
      jokerSize: Math.round(48 * u),
      jokerGap: Math.round(20 * u),
      deckX: width * 0.25,
      deckY: height * 0.3,
      viraX: width * 0.45,
      viraY: height * 0.3,
      viraW: Math.round(52 * u),
      viraH: Math.round(74 * u),
      scoreBannerY: height * 0.405,
      playZoneY: height * 0.522,
      matW: width * 0.86,
      matH: Math.round(playCardH * 1.18),
      playCardW: Math.round(74 * u),
      playCardH,
      handCenterY: height * 0.742,
      handCardW: Math.round(76 * u),
      handCardH: Math.round(106 * u),
      handSpanX: width * 0.78,
    };
  }

  if (mode === 'landscape') {
    const u = height / 388;
    const playCardH = Math.round(74 * u);
    return {
      mode,
      centerX: width * 0.545,
      jokerY: height * 0.186,
      jokerSize: Math.round(36 * u),
      jokerGap: Math.round(24 * u),
      deckX: width * 0.105,
      deckY: height * 0.465,
      viraX: width * 0.21,
      viraY: height * 0.465,
      viraW: Math.round(48 * u),
      viraH: Math.round(68 * u),
      scoreBannerY: height * 0.306,
      playZoneY: height * 0.462,
      matW: width * 0.44,
      matH: Math.round(playCardH * 1.18),
      playCardW: Math.round(53 * u),
      playCardH,
      handCenterY: height * 0.724,
      handCardW: Math.round(53 * u),
      handCardH: Math.round(74 * u),
      handSpanX: width * 0.52,
    };
  }

  // Desktop (~840x525)
  const u = width / 840;
  const playCardH = Math.round(112 * u);
  return {
    mode,
    centerX: width * 0.54,
    jokerY: height * 0.212,
    jokerSize: Math.round(52 * u),
    jokerGap: Math.round(28 * u),
    deckX: width * 0.115,
    deckY: height * 0.515,
    viraX: width * 0.225,
    viraY: height * 0.515,
    viraW: Math.round(62 * u),
    viraH: Math.round(88 * u),
    scoreBannerY: height * 0.352,
    playZoneY: height * 0.515,
    matW: width * 0.44,
    matH: Math.round(playCardH * 1.2),
    playCardW: Math.round(80 * u),
    playCardH,
    handCenterY: height * 0.775,
    handCardW: Math.round(78 * u),
    handCardH: Math.round(108 * u),
    handSpanX: width * 0.6,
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
    const arcLift = (1 - norm * norm) * (layout.mode === 'portrait' ? 10 : 8);
    const y = layout.handCenterY - arcLift;
    const angleDeg = norm * (layout.mode === 'portrait' ? 6.5 : 5);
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
