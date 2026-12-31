import { describe, expect, it, vi } from 'vitest';
import {
  applyOrientationResize,
  computeGameSize,
  computeHandFanPositions,
  computeTableLayout,
} from './layoutMath';

describe('truco-turbo layoutMath', () => {
  it('computes distinct virtual resolutions for portrait, landscape, and desktop', () => {
    expect(computeGameSize(390, 660).mode).toBe('portrait');
    expect(computeGameSize(844, 390).mode).toBe('landscape');
    expect(computeGameSize(1440, 900).mode).toBe('desktop');
  });

  it('resizes Phaser scale manager only when dimensions change', () => {
    const scale = { setGameSize: vi.fn(), refresh: vi.fn() };
    const a = computeGameSize(1440, 900);
    const same = applyOrientationResize(scale, a, computeGameSize(1440, 900));
    expect(same).toEqual(a);
    expect(scale.setGameSize).not.toHaveBeenCalled();

    const b = computeGameSize(390, 660);
    const changed = applyOrientationResize(scale, a, b);
    expect(changed).toEqual(b);
    expect(scale.setGameSize).toHaveBeenCalledWith(b.width, b.height);
    expect(scale.refresh).toHaveBeenCalledTimes(1);
  });

  it('fans 7 cards cleanly inside table bounds for all viewports', () => {
    for (const [w, h] of [
      [780, 1320],
      [1280, 592],
      [1440, 900],
    ] as const) {
      const layout = computeTableLayout(w, h);
      const cards = computeHandFanPositions(7, layout);
      expect(cards).toHaveLength(7);
      for (const c of cards) {
        expect(c.x - c.cardW / 2).toBeGreaterThanOrEqual(-12);
        expect(c.x + c.cardW / 2).toBeLessThanOrEqual(w + 12);
      }
    }
  });
});
