import { describe, expect, it } from 'vitest';
import { GamepadPoller, HapticsEngine, SwipeRecognizer, type SwipeDirection } from './index.js';

describe('@galera/input', () => {
  it('detects rising edges, applies deadzones, and recovers safely from gamepad errors/disconnects', () => {
    const poller = new GamepadPoller({ deadzone: 0.25, axisThreshold: 0.55 });
    const fakePad = (aPressed: boolean, xAxis = 0) =>
      ({
        axes: [xAxis, 0, 0, 0],
        buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0 && aPressed })),
      }) as unknown as Gamepad;

    const first = poller.poll(() => [fakePad(true, 0.1)]);
    expect(first.connected).toBe(true);
    expect(first.axes[0]).toBe(0);
    expect(first.justPressed[0]).toBe(true);

    const held = poller.poll(() => [fakePad(true, 0.8)]);
    expect(held.justPressed[0]).toBe(false);
    expect(held.pressed[0]).toBe(true);
    expect(held.axes[0]).toBe(0.8);

    const disconnected = poller.poll(() => []);
    expect(disconnected.connected).toBe(false);

    const throwing = poller.poll(() => {
      throw new Error('Blocked');
    });
    expect(throwing.connected).toBe(false);
  });

  it('recognizes swipes, taps, cooldowns, and pointer cancellation', () => {
    const events: SwipeDirection[] = [];
    const swipe = new SwipeRecognizer({
      thresholdPx: 20,
      chainCooldownMs: 80,
      onSwipe: (dir) => events.push(dir),
    });

    swipe.onPointerDown(1, 100, 100, 1000);
    swipe.onPointerMove(1, 140, 105, 1020);
    swipe.onPointerUp(1, 1040);
    expect(events).toEqual(['right']);

    swipe.onPointerDown(2, 100, 100, 1200);
    swipe.cancel();
    swipe.onPointerUp(2, 1210);
    expect(events).toEqual(['right']);

    swipe.onPointerDown(3, 100, 100, 1300);
    swipe.onPointerUp(3, 1360);
    expect(events).toEqual(['right', 'tap']);
  });

  it('accepts a first swipe at startup and never turns a suppressed swipe into a tap', () => {
    const events: SwipeDirection[] = [];
    const swipe = new SwipeRecognizer({
      chainCooldownMs: 90,
      onSwipe: (dir) => events.push(dir),
    });
    for (const start of [0, 40, 100]) {
      swipe.onPointerDown(1, 0, 0, start);
      swipe.onPointerMove(1, 50, 0, start + 10);
      swipe.onPointerUp(1, start + 20);
    }
    expect(events).toEqual(['right', 'right']);

    swipe.onPointerDown(1, 0, 0, 130);
    swipe.onPointerMove(1, 2, 1, 140);
    swipe.onPointerUp(1, 150);
    expect(events).toEqual(['right', 'right', 'tap']);
  });

  it('never throws when navigator.vibrate is absent', () => {
    const haptics = new HapticsEngine();
    expect(() => haptics.pulse('medium', 1000)).not.toThrow();
  });
});
