import { describe, expect, it } from 'vitest';
import { computeBeaconLabelScale } from './shared';

describe('computeBeaconLabelScale', () => {
  it('boosts laundry station labels to legible size on 844x390 mobile landscape', () => {
    const res = computeBeaconLabelScale({
      worldWidth: 2.9,
      worldHeight: 0.56,
      cameraZoom: 26,
      viewportWidth: 844,
      viewportHeight: 390,
    });
    expect(res.renderedPxH).toBeCloseTo(30, 3);
    expect(res.renderedPxW).toBeLessThanOrEqual(844 * 0.28 + 0.01);
    // Aspect ratio preserved (no horizontal squashing)
    expect(res.scaleX / res.scaleY).toBeCloseTo(2.9 / 0.56, 4);
  });

  it('keeps portrait 390x660 labels legible without overflowing narrow viewport width', () => {
    const res = computeBeaconLabelScale({
      worldWidth: 3.1,
      worldHeight: 0.56,
      cameraZoom: 23.68,
      viewportWidth: 390,
      viewportHeight: 660,
    });
    expect(res.renderedPxH).toBeGreaterThanOrEqual(22);
    expect(res.renderedPxW).toBeLessThanOrEqual(390 * 0.36 + 0.01);
    expect(res.scaleX / res.scaleY).toBeCloseTo(3.1 / 0.56, 4);
  });

  it('preserves 1440x900 desktop sizing unchanged with zero inflation', () => {
    const res = computeBeaconLabelScale({
      worldWidth: 2.8,
      worldHeight: 0.56,
      cameraZoom: 60,
      viewportWidth: 1440,
      viewportHeight: 900,
    });
    expect(res.scaleX).toBeCloseTo(2.8, 5);
    expect(res.scaleY).toBeCloseTo(0.56, 5);
    expect(res.renderedPxH).toBeCloseTo(33.6, 4);
  });

  it('scales cleanly with scaleMul and guards non-finite inputs', () => {
    const near = computeBeaconLabelScale({
      worldWidth: 2.0,
      worldHeight: 0.56,
      cameraZoom: 26,
      viewportWidth: 844,
      viewportHeight: 390,
      scaleMul: 0.86,
    });
    expect(near.renderedPxH).toBeCloseTo(30 * 0.86, 4);

    const safe = computeBeaconLabelScale({
      worldWidth: Number.NaN,
      worldHeight: 0,
      cameraZoom: 0,
      viewportWidth: 0,
      viewportHeight: 0,
    });
    expect(Number.isFinite(safe.scaleX)).toBe(true);
    expect(Number.isFinite(safe.scaleY)).toBe(true);
    expect(safe.scaleX).toBeGreaterThan(0);
    expect(safe.scaleY).toBeGreaterThan(0);

    const scratch = { scaleX: 0, scaleY: 0, renderedPxW: 0, renderedPxH: 0 };
    const reused = computeBeaconLabelScale(
      {
        worldWidth: 2.4,
        worldHeight: 0.56,
        cameraZoom: 26,
        viewportWidth: 844,
        viewportHeight: 390,
      },
      scratch,
    );
    expect(reused).toBe(scratch);
    expect(scratch.renderedPxH).toBeCloseTo(30, 4);
  });
});
