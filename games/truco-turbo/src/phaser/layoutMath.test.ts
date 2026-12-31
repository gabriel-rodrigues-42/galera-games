import { describe, expect, it, vi } from 'vitest';
import {
  applyOrientationResize,
  computeGameSize,
  computeHandFanPositions,
  computeTableLayout,
} from './layoutMath';

describe('truco-turbo layoutMath', () => {
  it('computes capped virtual resolutions preserving aspect ratio for all viewports', () => {
    const p = computeGameSize(390, 660);
    const l = computeGameSize(844, 390);
    const d = computeGameSize(1440, 900);
    expect(p.mode).toBe('portrait');
    expect(l.mode).toBe('landscape');
    expect(d.mode).toBe('desktop');
    expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(740);
    expect(Math.max(l.width, l.height)).toBeLessThanOrEqual(840);
    expect(Math.max(d.width, d.height)).toBeLessThanOrEqual(840);
  });

  it('resizes Phaser scale manager on dimension change', () => {
    const scale = { setGameSize: vi.fn(), refresh: vi.fn() };
    const a = computeGameSize(1440, 900);
    const same = applyOrientationResize(scale, a, computeGameSize(1440, 900));
    expect(same).toEqual(a);
    expect(scale.setGameSize).not.toHaveBeenCalled();

    const b = computeGameSize(390, 660);
    const changed = applyOrientationResize(scale, a, b);
    expect(changed).toEqual(b);
    expect(scale.setGameSize).toHaveBeenCalledWith(b.width, b.height);
    expect(scale.refresh).toHaveBeenCalled();
  });

  it('fans 7 cards cleanly inside table bounds for all viewports', () => {
    for (const [vw, vh] of [
      [390, 660],
      [844, 390],
      [1440, 900],
    ] as const) {
      const sz = computeGameSize(vw, vh);
      const layout = computeTableLayout(sz.width, sz.height);
      const cards = computeHandFanPositions(7, layout);
      expect(cards).toHaveLength(7);
      for (const c of cards) {
        expect(c.x - c.cardW / 2).toBeGreaterThanOrEqual(-12);
        expect(c.x + c.cardW / 2).toBeLessThanOrEqual(sz.width + 12);
      }
    }
  });

  it('enforces non-overlapping vertical bands on 390x660 portrait', () => {
    const sz = computeGameSize(390, 660);
    const l = computeTableLayout(sz.width, sz.height);
    const jokerBottom = l.jokerY + l.jokerSize / 2 + 18;
    const deckTop = l.deckY - l.viraH / 2;
    const deckPillBottom = l.deckY + l.viraH / 2 + 21;
    const scoreBannerTop = l.scoreBannerY - 14;
    const scoreBannerBottom = l.scoreBannerY + 14;
    const matTop = l.playZoneY - l.matH / 2;
    const matBottom = l.playZoneY + l.matH / 2;
    const handTop = l.handCenterY - l.handCardH / 2 - 22;

    expect(jokerBottom).toBeLessThan(deckTop);
    expect(deckPillBottom).toBeLessThan(scoreBannerTop);
    expect(scoreBannerBottom).toBeLessThan(matTop);
    expect(matBottom).toBeLessThan(handTop);
  });

  it('keeps clean clearance between fanned hand cards and bottom preview dock on 844x390 landscape', () => {
    const sz = computeGameSize(844, 390);
    const l = computeTableLayout(sz.width, sz.height);
    const handBottom = l.handCenterY + l.handCardH / 2;
    const dockApproxTop = sz.height - 62;
    expect(handBottom).toBeLessThan(dockApproxTop);
  });
});
