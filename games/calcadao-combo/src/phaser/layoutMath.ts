export interface GameSize {
  width: number;
  height: number;
}

export interface AdaptiveTouchLiftParams {
  pointerY: number;
  boardY: number;
  boardSizePx: number;
  trayTopY: number;
  viewportHeight: number;
  isLandscape: boolean;
  maxLiftPx: number;
}

/** Computes internal Phaser game size capped at maxEdge=780 while preserving exact viewport aspect ratio. */
export function computeGameSize(clientWidth: number, clientHeight: number): GameSize {
  const cw = Math.max(320, clientWidth);
  const ch = Math.max(240, clientHeight);
  const maxEdge = Math.max(cw, ch);
  const scale = maxEdge > 780 ? 780 / maxEdge : 1;
  return { width: Math.round(cw * scale), height: Math.round(ch * scale) };
}

/**
 * Applies viewport size changes to Phaser's ScaleManager using `setGameSize` + `refresh`
 * so `Phaser.Scale.FIT` updates its base aspect ratio on portrait <-> landscape rotations.
 */
export function applyOrientationResize(
  scaleManager: { setGameSize: (w: number, h: number) => unknown; refresh: () => unknown },
  prev: GameSize,
  next: GameSize,
): GameSize {
  if (next.width === prev.width && next.height === prev.height) {
    scaleManager.refresh();
    return prev;
  }
  scaleManager.setGameSize(next.width, next.height);
  scaleManager.refresh();
  return next;
}

/**
 * Adaptive touch drag lift: keeps dragged pieces comfortably above the thumb across upper/mid rows,
 * then tapers smoothly down to 0 near the bottom edge so row 7 is always reachable on both portrait
 * (without colliding with the tray) and landscape (without exiting the viewport).
 */
export function computeAdaptiveTouchDragY(params: AdaptiveTouchLiftParams): number {
  const { pointerY, boardY, boardSizePx, trayTopY, viewportHeight, isLandscape, maxLiftPx } = params;
  const fullLift = Math.min(maxLiftPx, Math.round(boardSizePx * 0.22));
  const boardBottom = boardY + boardSizePx;
  const taperStartY = boardY + boardSizePx * 0.52;
  const taperEndY = isLandscape
    ? Math.min(viewportHeight - 6, boardBottom + 4)
    : Math.min(trayTopY - 8, boardBottom + 4);
  if (pointerY <= taperStartY || taperEndY <= taperStartY) {
    return pointerY - fullLift;
  }
  if (pointerY >= taperEndY) {
    return pointerY;
  }
  const t = (pointerY - taperStartY) / (taperEndY - taperStartY);
  const lift = fullLift * (1 - t);
  return pointerY - lift;
}
