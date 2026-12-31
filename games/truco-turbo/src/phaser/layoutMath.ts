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
    const playCardH = Math.round(84 * u);
    return {
      mode,
      centerX: width * 0.545,
      jokerY: height * 0.195,
      jokerSize: Math.round(38 * u),
      jokerGap: Math.round(24 * u),
      deckX: width * 0.105,
      deckY: height * 0.495,
      viraX: width * 0.21,
      viraY: height * 0.495,
      viraW: Math.round(52 * u),
      viraH: Math.round(74 * u),
      scoreBannerY: height * 0.322,
      playZoneY: height * 0.495,
      matW: width * 0.44,
      matH: Math.round(playCardH * 1.18),
      playCardW: Math.round(60 * u),
      playCardH,
      handCenterY: height * 0.76,
      handCardW: Math.round(60 * u),
      handCardH: Math.round(84 * u),
      handSpanX: width * 0.54,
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
