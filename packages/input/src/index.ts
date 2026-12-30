export type SwipeDirection = 'up' | 'down' | 'left' | 'right' | 'tap';

export interface GamepadSnapshot {
  connected: boolean;
  axes: [number, number, number, number];
  pressed: boolean[];
  justPressed: boolean[];
}

export class GamepadPoller {
  private prev: boolean[] = [];
  private readonly deadzone: number;
  private readonly axisThreshold: number;

  constructor(options: { deadzone?: number; axisThreshold?: number } = {}) {
    this.deadzone = options.deadzone ?? 0.24;
    this.axisThreshold = options.axisThreshold ?? 0.55;
  }

  reset() {
    this.prev = [];
  }

  poll(getGamepads?: () => readonly (Gamepad | null)[]): GamepadSnapshot {
    let pad: Gamepad | null | undefined;
    try {
      const list = getGamepads
        ? getGamepads()
        : typeof navigator !== 'undefined'
          ? navigator.getGamepads?.()
          : [];
      pad = Array.from(list ?? []).find(Boolean);
    } catch {
      /* Embedded browsers may deny navigator.getGamepads() */
    }

    if (!pad) {
      this.prev = [];
      return { connected: false, axes: [0, 0, 0, 0], pressed: [], justPressed: [] };
    }

    const ax = (i: number) => {
      const raw = pad!.axes[i] ?? 0;
      return Math.abs(raw) > this.deadzone ? raw : 0;
    };
    const b = (i: number) => Boolean(pad!.buttons[i]?.pressed);
    const axes: [number, number, number, number] = [ax(0), ax(1), ax(2), ax(3)];
    const pressed = [
      b(0),
      b(1),
      b(2),
      b(3),
      b(4),
      b(5),
      b(9),
      b(12) || axes[1] < -this.axisThreshold,
      b(13) || axes[1] > this.axisThreshold,
      b(14) || axes[0] < -this.axisThreshold,
      b(15) || axes[0] > this.axisThreshold,
    ];
    const justPressed = pressed.map((v, i) => v && !this.prev[i]);
    this.prev = pressed;

    return { connected: true, axes, pressed, justPressed };
  }
}

export interface SwipeOptions {
  thresholdPx?: number;
  chainCooldownMs?: number;
  maxTapDurationMs?: number;
  onSwipe: (dir: SwipeDirection) => void;
}

export class SwipeRecognizer {
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startTime = 0;
  private triggered = false;
  private lastSwipeAt = -Infinity;
  private readonly thresholdPx: number;
  private readonly chainCooldownMs: number;
  private readonly maxTapDurationMs: number;
  private readonly onSwipe: (dir: SwipeDirection) => void;

  constructor(options: SwipeOptions) {
    this.thresholdPx = options.thresholdPx ?? 24;
    this.chainCooldownMs = options.chainCooldownMs ?? 90;
    this.maxTapDurationMs = options.maxTapDurationMs ?? 240;
    this.onSwipe = options.onSwipe;
  }

  onPointerDown(pointerId: number, x: number, y: number, now = Date.now()) {
    if (this.pointerId !== null) return;
    this.pointerId = pointerId;
    this.startX = x;
    this.startY = y;
    this.startTime = now;
    this.triggered = false;
  }

  onPointerMove(pointerId: number, x: number, y: number, now = Date.now()) {
    if (this.pointerId !== pointerId || this.triggered) return;
    const dx = x - this.startX;
    const dy = y - this.startY;
    if (Math.hypot(dx, dy) < this.thresholdPx) return;
    // A swipe during cooldown still consumes the gesture, so release cannot fire a tap.
    this.triggered = true;
    if (now - this.lastSwipeAt < this.chainCooldownMs) return;
    this.lastSwipeAt = now;
    if (Math.abs(dx) >= Math.abs(dy)) {
      this.onSwipe(dx > 0 ? 'right' : 'left');
    } else {
      this.onSwipe(dy > 0 ? 'down' : 'up');
    }
  }

  onPointerUp(pointerId: number, now = Date.now()) {
    if (this.pointerId !== pointerId) return;
    if (!this.triggered && now - this.startTime <= this.maxTapDurationMs) {
      this.onSwipe('tap');
    }
    this.cancel();
  }

  cancel() {
    this.pointerId = null;
    this.triggered = false;
  }
}

export interface KeyboardControllerOptions {
  isPlaying: () => boolean;
  onAction: (code: string) => void;
  onBlur?: () => void;
  onFirstInteraction?: () => void;
  preventDefaultCodes?: readonly string[];
}

export class KeyboardController {
  readonly held = new Set<string>();
  private readonly preventCodes: Set<string>;
  private readonly opts: KeyboardControllerOptions;
  private boundTarget: Window | null = null;

  constructor(opts: KeyboardControllerOptions) {
    this.opts = opts;
    this.preventCodes = new Set(
      opts.preventDefaultCodes ?? ['Space', 'Enter', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'],
    );
  }

  attach(target: Window = window) {
    this.dispose();
    this.boundTarget = target;
    target.addEventListener('keydown', this.handleDown);
    target.addEventListener('keyup', this.handleUp);
    target.addEventListener('blur', this.handleBlur);
    return () => this.dispose();
  }

  dispose() {
    if (!this.boundTarget) return;
    this.boundTarget.removeEventListener('keydown', this.handleDown);
    this.boundTarget.removeEventListener('keyup', this.handleUp);
    this.boundTarget.removeEventListener('blur', this.handleBlur);
    this.boundTarget = null;
    this.held.clear();
  }

  private handleDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.code === 'Tab') return;
    if (
      !this.opts.isPlaying() &&
      typeof document !== 'undefined' &&
      document.activeElement?.tagName === 'BUTTON' &&
      (e.code === 'Enter' || e.code === 'Space')
    ) {
      return;
    }
    if (this.preventCodes.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.opts.onFirstInteraction?.();
    this.held.add(e.code);
    this.opts.onAction(e.code);
  };

  private handleUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  private handleBlur = () => {
    this.held.clear();
    this.opts.onBlur?.();
  };
}

export function cycleMenuFocus(step: number, selector = '[data-menu] button:not(:disabled)'): boolean {
  if (typeof document === 'undefined') return false;
  const btns = Array.from(document.querySelectorAll<HTMLButtonElement>(selector)).filter(
    (b) => b.offsetWidth > 0,
  );
  if (!btns.length) return false;
  const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
  if (step === 0) {
    (btns[idx] ?? btns[0]).click();
  } else {
    btns[idx === -1 ? 0 : (idx + step + btns.length) % btns.length].focus();
  }
  return true;
}

export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'error';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  light: 12,
  medium: 25,
  heavy: 45,
  success: [16, 30, 24],
  error: [35, 30, 45],
};

export class HapticsEngine {
  private enabled = true;
  private lastPulseAt = 0;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  pulse(kind: HapticKind = 'light', now = Date.now()): boolean {
    if (!this.enabled || now - this.lastPulseAt < 35) return false;
    this.lastPulseAt = now;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        return navigator.vibrate(HAPTIC_PATTERNS[kind]);
      }
    } catch {
      /* Ignore unsupported or blocked vibration APIs */
    }
    return false;
  }
}
