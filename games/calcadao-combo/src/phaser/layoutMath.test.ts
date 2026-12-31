import { describe, expect, it, vi } from 'vitest';
import { applyOrientationResize, computeAdaptiveTouchDragY, computeGameSize } from './layoutMath';

describe('Calcadao layout & orientation math', () => {
  it('updates Phaser FIT base aspect ratio cleanly on bidirectional portrait <-> landscape rotation', () => {
    const setGameSize = vi.fn();
    const refresh = vi.fn();
    const scaleManager = { setGameSize, refresh };

    const portrait = computeGameSize(390, 660);
    expect(portrait).toEqual({ width: 390, height: 660 });

    // Portrait -> Landscape (844x390)
    const landscape = computeGameSize(844, 390);
    expect(landscape).toEqual({ width: 780, height: 360 });
    expect(Math.abs(landscape.width / landscape.height - 844 / 390)).toBeLessThan(0.01);

    let current = applyOrientationResize(scaleManager, portrait, landscape);
    expect(current).toEqual({ width: 780, height: 360 });
    expect(setGameSize).toHaveBeenCalledWith(780, 360);
    expect(refresh).toHaveBeenCalledTimes(1);

    // Landscape -> Portrait (390x660)
    const backPortrait = computeGameSize(390, 660);
    current = applyOrientationResize(scaleManager, current, backPortrait);
    expect(current).toEqual({ width: 390, height: 660 });
    expect(setGameSize).toHaveBeenLastCalledWith(390, 660);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('reaches every board row 0..7 monotonically by touch drag on both 390x660 portrait and 844x390 landscape', () => {
    // 1. Portrait (390x660): boardY=92, boardSize=358, trayTopY=476 (tray cancel starts at 472)
    const portraitRows = new Set<number>();
    const pBoardY = 92;
    const pBoardSize = 358;
    const pInner = 9;
    const pGap = 3;
    const pCell = (pBoardSize - pInner * 2 - pGap * 7) / 8;
    let prevY = -Infinity;
    for (let py = 140; py <= 466; py += 2) {
      const dragY = computeAdaptiveTouchDragY({
        pointerY: py,
        boardY: pBoardY,
        boardSizePx: pBoardSize,
        trayTopY: 476,
        viewportHeight: 660,
        isLandscape: false,
        maxLiftPx: 72,
      });
      expect(dragY).toBeGreaterThanOrEqual(prevY);
      prevY = dragY;
      const row = Math.round((dragY - (pBoardY + pInner + pCell / 2)) / (pCell + pGap));
      if (row >= 0 && row <= 7) portraitRows.add(row);
    }
    expect([...portraitRows].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

    // 2. Landscape (780x360 internal for 844x390): boardY=52, boardSize=296
    const landscapeRows = new Set<number>();
    const lBoardY = 52;
    const lBoardSize = 296;
    const lInner = 8;
    const lGap = 2;
    const lCell = (lBoardSize - lInner * 2 - lGap * 7) / 8;
    let prevLY = -Infinity;
    for (let py = 100; py <= 354; py += 2) {
      const dragY = computeAdaptiveTouchDragY({
        pointerY: py,
        boardY: lBoardY,
        boardSizePx: lBoardSize,
        trayTopY: lBoardY,
        viewportHeight: 360,
        isLandscape: true,
        maxLiftPx: 72,
      });
      expect(dragY).toBeGreaterThanOrEqual(prevLY);
      prevLY = dragY;
      const row = Math.round((dragY - (lBoardY + lInner + lCell / 2)) / (lCell + lGap));
      if (row >= 0 && row <= 7) landscapeRows.add(row);
    }
    expect([...landscapeRows].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});
