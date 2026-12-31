import { describe, expect, it, vi } from 'vitest';
import {
  applyOrientationResize,
  computeGameSize,
  computeHandFanPositions,
  computeTableLayout,
  computeTargetProgressPct,
  formatTargetProgressLabel,
  resolveShopFocusTarget,
  resolveShopGamepadAction,
  wrapShopFocusIndex,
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

    // Boss ribbon sits left-aligned (x <= 305px, y <= 70px) strictly left of the 4-joker shelf & above deck
    const totalJokerW = 4 * l.jokerSize + 3 * l.jokerGap;
    const jokerLeftX = l.centerX - totalJokerW / 2 - 3;
    const deckTopY = l.deckY - l.viraH / 2;
    expect(jokerLeftX).toBeGreaterThan(335);
    expect(deckTopY).toBeGreaterThan(130);

    // Center play tap point (55% height) must stay strictly above any lifted center hand card
    const liftedCenterCardTop = l.handCenterY - 8 - 13 - (l.handCardH * 1.07) / 2;
    expect(liftedCenterCardTop).toBeGreaterThan(sz.height * 0.55 + 4);
  });

  it('navigates all shop offers, every individual owned joker slot, reroll, and next blind cleanly', () => {
    expect(resolveShopFocusTarget(0, 3, 2)).toEqual({ kind: 'offer', index: 0 });
    expect(resolveShopFocusTarget(2, 3, 2)).toEqual({ kind: 'offer', index: 2 });
    expect(resolveShopFocusTarget(3, 3, 2)).toEqual({ kind: 'owned', index: 0 });
    expect(resolveShopFocusTarget(4, 3, 2)).toEqual({ kind: 'owned', index: 1 });
    expect(resolveShopFocusTarget(5, 3, 2)).toEqual({ kind: 'reroll' });
    expect(resolveShopFocusTarget(6, 3, 2)).toEqual({ kind: 'next' });
    expect(wrapShopFocusIndex(-1, 3, 2)).toBe(6);
    expect(wrapShopFocusIndex(7, 3, 2)).toBe(0);
  });

  it('keeps simultaneous gamepad A+X mutually exclusive so only one owned joker sells per poll', () => {
    const justPressed = Array.from({ length: 12 }, () => false);
    justPressed[0] = true; // A
    justPressed[2] = true; // X
    // Focused on owned slot 0 (index 3 with 3 offers & 4 owned jokers)
    const action = resolveShopGamepadAction({ justPressed }, 3, 3, 4);
    expect(action).toEqual({ kind: 'sell', index: 0 });
  });

  it('never reports 100% or equal compact values before target completion (17,488 / 17,505)', () => {
    expect(computeTargetProgressPct(17_488, 17_505)).toBe(99);
    expect(computeTargetProgressPct(17_470, 17_505)).toBe(99);
    expect(computeTargetProgressPct(17_505, 17_505)).toBe(100);
    expect(computeTargetProgressPct(18_000, 17_505)).toBe(100);

    expect(formatTargetProgressLabel(17_488, 17_505)).toBe('-17');
    expect(formatTargetProgressLabel(17_470, 17_505)).toBe('-35');
    expect(formatTargetProgressLabel(17_505, 17_505)).toBe('17k/17k');
    expect(formatTargetProgressLabel(4_500, 17_505)).toBe('4,5k/17k');
  });
});
