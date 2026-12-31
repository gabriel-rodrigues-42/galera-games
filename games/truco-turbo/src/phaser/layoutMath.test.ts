import { describe, expect, it, vi } from 'vitest';
import {
  applyOrientationResize,
  computeGameSize,
  computeHandFanPositions,
  computeManilhaPillBounds,
  computeRotatedCardBounds,
  computeTableLayout,
  computeTargetProgressPct,
  formatTargetProgressLabel,
  rectsOverlap,
  resolveShopFocusTarget,
  resolveShopGamepadAction,
  wrapShopFocusIndex,
} from './layoutMath';

const ALL_VIEWPORTS = [
  { name: 'portrait', vw: 390, vh: 660 },
  { name: 'landscape', vw: 844, vh: 390 },
  { name: 'desktop', vw: 1440, vh: 900 },
] as const;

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

  it('keeps all 7 rotated, selected, outlined hand cards >= 8px inside horizontal bounds on ALL 3 viewports', () => {
    for (const { vw, vh } of ALL_VIEWPORTS) {
      const sz = computeGameSize(vw, vh);
      const l = computeTableLayout(sz.width, sz.height);
      const cards = computeHandFanPositions(7, l);
      expect(cards).toHaveLength(7);
      for (const c of cards) {
        const bounds = computeRotatedCardBounds(
          c.x,
          c.y + l.handLiftY,
          c.cardW,
          c.cardH,
          c.angleDeg,
          l.handSelectedScale,
          l.handOutlinePad,
        );
        expect(bounds.minX).toBeGreaterThanOrEqual(8);
        expect(bounds.maxX).toBeLessThanOrEqual(sz.width - 8);
      }
    }
  });

  it('guarantees monotonic Cubic.Out deal trajectory and 1.12x Joker art bounce stay strictly within bounds on ALL 3 viewports', () => {
    for (const { vw, vh, name } of ALL_VIEWPORTS) {
      const sz = computeGameSize(vw, vh);
      const l = computeTableLayout(sz.width, sz.height);
      const cards = computeHandFanPositions(7, l);

      // Non-overshooting Cubic.Out: t -> 1 - (1-t)^3 stays strictly in [0, 1]
      for (const c of cards) {
        for (const t of [0.25, 0.5, 0.75, 1.0]) {
          const eased = 1 - (1 - t) ** 3;
          const x = l.deckX + (c.x - l.deckX) * eased;
          const y = l.deckY + (c.y + l.handLiftY - l.deckY) * eased;
          const bounds = computeRotatedCardBounds(
            x,
            y,
            c.cardW,
            c.cardH,
            c.angleDeg,
            l.handSelectedScale,
            l.handOutlinePad,
          );
          expect(bounds.minX).toBeGreaterThanOrEqual(8);
          expect(bounds.maxX).toBeLessThanOrEqual(sz.width - 8);
        }
      }

      // Joker art pulses to 1.12x while badge stays fixed; verify both stay clear of deck/banner
      const artPulseBottom = l.jokerY + (l.jokerSize * 1.12) / 2;
      const badgeBottom = l.jokerY + l.jokerSize / 2 + 18;
      const clearanceTarget =
        name === 'portrait' ? l.deckY - l.viraH / 2 : l.scoreBannerY - l.scoreBannerH / 2;
      expect(Math.max(artPulseBottom, badgeBottom)).toBeLessThan(clearanceTarget - 4);
    }
  });

  it('guarantees zero vertical overlap between banner, peak-bounced played cards/mat, and peak-lifted hand cards on ALL 3 viewports', () => {
    for (const { vw, vh, name } of ALL_VIEWPORTS) {
      const sz = computeGameSize(vw, vh);
      const l = computeTableLayout(sz.width, sz.height);
      const bannerBottom = l.scoreBannerY + l.scoreBannerH / 2;
      const matTop = l.playZoneY - l.matH / 2;
      const matBottom = l.playZoneY + l.matH / 2;

      const playedBouncedBounds = computeRotatedCardBounds(
        l.centerX,
        l.playZoneY,
        l.playCardW,
        l.playCardH,
        7.5, // peak angle (3.5 + 4 bounce tilt)
        l.playBounceScale,
        0,
      );

      // Positive clearance between scoreBanner bottom and both play mat & peak-bounced played card top
      const minGapBanner = name === 'landscape' ? 6 : 10;
      expect(matTop - bannerBottom).toBeGreaterThanOrEqual(minGapBanner);
      expect(playedBouncedBounds.minY - bannerBottom).toBeGreaterThanOrEqual(minGapBanner);

      // Positive clearance between play mat / peak-bounced played card bottom and peak-lifted hand card top
      const cards = computeHandFanPositions(7, l);
      const minGapHand = name === 'landscape' ? 5 : 10;
      for (const c of cards) {
        const liftedBounds = computeRotatedCardBounds(
          c.x,
          c.y + l.handLiftY,
          c.cardW,
          c.cardH,
          c.angleDeg,
          l.handSelectedScale,
          l.handOutlinePad,
        );
        expect(liftedBounds.minY - matBottom).toBeGreaterThanOrEqual(minGapHand);
        expect(liftedBounds.minY - playedBouncedBounds.maxY).toBeGreaterThanOrEqual(minGapHand);
      }
    }
  });

  it('guarantees zero overlap between MANILHA pill and lifted leftmost hand card on desktop & landscape', () => {
    for (const [vw, vh] of [
      [1440, 900],
      [844, 390],
    ] as const) {
      const sz = computeGameSize(vw, vh);
      const l = computeTableLayout(sz.width, sz.height);
      const manilhaPill = computeManilhaPillBounds(l);
      const cards = computeHandFanPositions(7, l);
      const leftmost = cards[0];
      const liftedLeftmost = computeRotatedCardBounds(
        leftmost.x,
        leftmost.y + l.handLiftY,
        leftmost.cardW,
        leftmost.cardH,
        leftmost.angleDeg,
        l.handSelectedScale,
        l.handOutlinePad,
      );
      expect(rectsOverlap(manilhaPill, liftedLeftmost)).toBe(false);
      expect(liftedLeftmost.minX).toBeGreaterThan(manilhaPill.maxX + 8);
    }
  });

  it('enforces non-overlapping vertical bands on 390x660 portrait', () => {
    const sz = computeGameSize(390, 660);
    const l = computeTableLayout(sz.width, sz.height);
    const jokerBottom = l.jokerY + l.jokerSize / 2 + 18;
    const deckTop = l.deckY - l.viraH / 2;
    const deckPillBottom = computeManilhaPillBounds(l).maxY;
    const scoreBannerTop = l.scoreBannerY - l.scoreBannerH / 2;

    expect(jokerBottom).toBeLessThan(deckTop);
    expect(deckPillBottom).toBeLessThan(scoreBannerTop);
  });

  it('keeps clean clearance on 844x390 landscape for joker pills, boss ribbon, 55% tap, and bottom dock', () => {
    const sz = computeGameSize(844, 390);
    const l = computeTableLayout(sz.width, sz.height);
    const jokerBadgeBottom = l.jokerY + l.jokerSize / 2 + 18;
    const scoreBannerTop = l.scoreBannerY - l.scoreBannerH / 2;
    expect(scoreBannerTop - jokerBadgeBottom).toBeGreaterThanOrEqual(5);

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
    const centerCard = computeHandFanPositions(7, l)[3];
    const liftedCenterBounds = computeRotatedCardBounds(
      centerCard.x,
      centerCard.y + l.handLiftY,
      centerCard.cardW,
      centerCard.cardH,
      centerCard.angleDeg,
      l.handSelectedScale,
      l.handOutlinePad,
    );
    expect(liftedCenterBounds.minY).toBeGreaterThan(sz.height * 0.55 + 4);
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
