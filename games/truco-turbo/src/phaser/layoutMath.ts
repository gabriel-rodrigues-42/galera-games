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
  playZoneY: number;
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
}

export function computeTableLayout(width: number, height: number): TableLayoutMetrics {
  const mode: 'portrait' | 'landscape' | 'desktop' =
    height > width ? 'portrait' : height <= 430 ? 'landscape' : 'desktop';

  if (mode === 'portrait') {
    const u = width / 437;
    return {
      mode,
      centerX: width * 0.5,
      playZoneY: height * 0.5,
      playCardW: Math.round(86 * u),
      playCardH: Math.round(120 * u),
      deckX: width * 0.2,
      deckY: height * 0.315,
      viraX: width * 0.39,
      viraY: height * 0.315,
      viraW: Math.round(62 * u),
      viraH: Math.round(88 * u),
      handCenterY: height * 0.745,
      handCardW: Math.round(82 * u),
      handCardH: Math.round(115 * u),
      handSpanX: width * 0.77,
      jokerY: height * 0.17,
      jokerSize: Math.round(56 * u),
    };
  }

  if (mode === 'landscape') {
    const u = height / 388;
    return {
      mode,
      centerX: width * 0.54,
      playZoneY: height * 0.44,
      playCardW: Math.round(68 * u),
      playCardH: Math.round(96 * u),
      deckX: width * 0.11,
      deckY: height * 0.46,
      viraX: width * 0.22,
      viraY: height * 0.46,
      viraW: Math.round(56 * u),
      viraH: Math.round(80 * u),
      handCenterY: height * 0.75,
      handCardW: Math.round(66 * u),
      handCardH: Math.round(92 * u),
      handSpanX: width * 0.56,
      jokerY: height * 0.205,
      jokerSize: Math.round(42 * u),
    };
  }

  // Desktop (~840x525)
  const u = width / 840;
  return {
    mode,
    centerX: width * 0.53,
    playZoneY: height * 0.45,
    playCardW: Math.round(86 * u),
    playCardH: Math.round(122 * u),
    deckX: width * 0.13,
    deckY: height * 0.45,
    viraX: width * 0.24,
    viraY: height * 0.45,
    viraW: Math.round(68 * u),
    viraH: Math.round(96 * u),
    handCenterY: height * 0.755,
    handCardW: Math.round(82 * u),
    handCardH: Math.round(115 * u),
    handSpanX: width * 0.62,
    jokerY: height * 0.195,
    jokerSize: Math.round(54 * u),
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
    const arcLift = (1 - norm * norm) * (layout.mode === 'portrait' ? 12 : 9);
    const y = layout.handCenterY - arcLift;
    const angleDeg = norm * (layout.mode === 'portrait' ? 7 : 5.5);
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
