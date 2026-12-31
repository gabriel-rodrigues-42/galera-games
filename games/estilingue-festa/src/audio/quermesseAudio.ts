import { AudioEngine } from '@galera/audio';
import type { AmmoKind, BlockKind } from '../sim/stages';

export class QuermesseAudio {
  readonly engine: AudioEngine;
  private grooveRunning = false;
  private lastStretchAt = 0;
  private disposed = false;
  private pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(engine = new AudioEngine()) {
    this.engine = engine;
  }

  private scheduleTimer(fn: () => void, delayMs: number): void {
    if (this.disposed) return;
    const id = setTimeout(() => {
      this.pendingTimers.delete(id);
      if (!this.disposed) fn();
    }, delayMs);
    this.pendingTimers.add(id);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get state(): string {
    return this.engine.state;
  }

  get isMuted(): boolean {
    return this.engine.isMuted;
  }

  get isMusicOff(): boolean {
    return this.engine.isMusicOff;
  }

  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    const ok = await this.engine.unlock();
    return !this.disposed && ok;
  }

  setMuted(muted: boolean): void {
    if (this.disposed) return;
    this.engine.setMuted(muted);
  }

  setMusicOff(off: boolean): void {
    if (this.disposed) return;
    this.engine.setMusicOff(off);
  }

  startForroGroove(tempoScale = 1): void {
    if (this.disposed || this.engine.isMuted || this.grooveRunning) return;
    this.grooveRunning = true;
    this.engine.startGroove('baiao', tempoScale);
  }

  stopGroove(): void {
    this.grooveRunning = false;
    this.engine.stopGroove();
  }

  playStretch(powerRatio: number): void {
    if (this.disposed) return;
    const now = performance.now();
    if (now - this.lastStretchAt < 85) return;
    this.lastStretchAt = now;
    const freq = 140 + Math.max(0, Math.min(1, powerRatio)) * 170;
    this.engine.playTone(freq, 0.06, 'triangle', 0.09, freq * 1.12);
  }

  playLaunch(kind: AmmoKind): void {
    if (this.disposed) return;
    if (kind === 'espiga') {
      this.engine.playTone(165, 0.14, 'triangle', 0.28, 340);
      this.engine.playTone(250, 0.09, 'sine', 0.16, 130);
    } else if (kind === 'pipoca') {
      this.engine.playTone(290, 0.1, 'triangle', 0.24, 540);
    } else {
      this.engine.playTone(210, 0.16, 'sawtooth', 0.22, 620);
    }
  }

  playSpecial(kind: AmmoKind): void {
    if (this.disposed) return;
    if (kind === 'espiga') {
      this.engine.playTone(460, 0.18, 'sawtooth', 0.26, 110);
    } else if (kind === 'pipoca') {
      this.engine.playTone(540, 0.07, 'triangle', 0.22, 820);
      this.engine.playTone(680, 0.08, 'triangle', 0.2, 960);
    } else {
      this.playExplosion();
    }
  }

  playImpact(kind: BlockKind, intensity = 0.7): void {
    if (this.disposed) return;
    const vol = 0.12 + Math.max(0, Math.min(1, intensity)) * 0.18;
    if (kind === 'can') {
      const base = 780 + Math.round(intensity * 260);
      this.engine.playTone(base, 0.09, 'square', vol * 0.65, base * 1.18);
      this.engine.playTone(base * 1.48, 0.07, 'triangle', vol * 0.5, base * 1.2);
    } else if (kind === 'lantern') {
      this.engine.playTone(620, 0.11, 'sine', vol, 940);
    } else if (kind === 'barrel') {
      this.playExplosion();
    } else {
      this.engine.playTone(180, 0.09, 'triangle', vol, 95);
    }
  }

  playExplosion(): void {
    if (this.disposed) return;
    this.engine.playTone(135, 0.28, 'sawtooth', 0.32, 38);
    this.engine.playTone(290, 0.16, 'square', 0.16, 75);
  }

  playKnockdown(combo: number): void {
    if (this.disposed) return;
    this.engine.playPickup(combo);
  }

  playPinataPop(): void {
    if (this.disposed) return;
    const freqs = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    freqs.forEach((f, idx) => {
      this.scheduleTimer(() => {
        this.engine.playTone(f, 0.14, 'triangle', 0.22, f * 1.04);
      }, idx * 45);
    });
  }

  playStageClear(comboQuermesse: boolean): void {
    if (this.disposed) return;
    this.engine.playVictory();
    if (comboQuermesse) {
      this.scheduleTimer(() => this.engine.playTone(1174.66, 0.22, 'triangle', 0.24, 1567.98), 260);
    }
  }

  playGameOver(): void {
    if (this.disposed) return;
    this.engine.playFail();
  }

  dispose(): void {
    this.disposed = true;
    for (const id of this.pendingTimers) {
      clearTimeout(id);
    }
    this.pendingTimers.clear();
    this.stopGroove();
    this.engine.dispose();
  }
}
