export interface GameCanvasSize {
  width: number;
  height: number;
  mode: 'portrait' | 'landscape' | 'desktop';
}

export function computeGameSize(viewportW: number, viewportH: number): GameCanvasSize {
  const w = Math.max(320, Math.round(viewportW));
  const h = Math.max(300, Math.round(viewportH));
  if (w < 680 && h > w) {
    // Portrait mobile (e.g. 390x660) — crisp 2x virtual coordinates matching aspect
    return { width: 780, height: 1320, mode: 'portrait' };
  }
  if (h <= 480 && w > h) {
    // Mobile landscape (e.g. 844x390)
    return { width: 1280, height: 592, mode: 'landscape' };
  }
  // Desktop (1440x900)
  return { width: 1440, height: 900, mode: 'desktop' };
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
    height > width ? 'portrait' : height <= 640 ? 'landscape' : 'desktop';

  if (mode === 'portrait') {
    return {
      mode,
      centerX: width * 0.5,
      playZoneY: height * 0.45,
      playCardW: 150,
      playCardH: 212,
      deckX: width * 0.16,
      deckY: height * 0.305,
      viraX: width * 0.31,
      viraY: height * 0.305,
      viraW: 102,
      viraH: 144,
      handCenterY: height * 0.72,
      handCardW: 144,
      handCardH: 202,
      handSpanX: width * 0.76,
      jokerY: height * 0.175,
      jokerSize: 96,
    };
  }

  if (mode === 'landscape') {
    return {
      mode,
      centerX: width * 0.52,
      playZoneY: height * 0.42,
      playCardW: 106,
      playCardH: 150,
      deckX: width * 0.11,
      deckY: height * 0.45,
      viraX: width * 0.21,
      viraY: height * 0.45,
      viraW: 86,
      viraH: 122,
      handCenterY: height * 0.77,
      handCardW: 102,
      handCardH: 144,
      handSpanX: width * 0.58,
      jokerY: height * 0.205,
      jokerSize: 64,
    };
  }

  // Desktop 1440x900
  return {
    mode,
    centerX: width * 0.52,
    playZoneY: height * 0.44,
    playCardW: 142,
    playCardH: 200,
    deckX: width * 0.125,
    deckY: height * 0.44,
    viraX: width * 0.23,
    viraY: height * 0.44,
    viraW: 112,
    viraH: 158,
    handCenterY: height * 0.76,
    handCardW: 138,
    handCardH: 194,
    handSpanX: width * 0.62,
    jokerY: height * 0.19,
    jokerSize: 88,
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
    const arcLift = (1 - norm * norm) * (layout.mode === 'portrait' ? 20 : 14);
    const y = layout.handCenterY - arcLift;
    const angleDeg = norm * (layout.mode === 'portrait' ? 8 : 6);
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
