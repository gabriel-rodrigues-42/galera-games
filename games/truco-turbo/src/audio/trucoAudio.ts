import { AudioEngine, midiToFreq, type AudioEngineOptions } from '@galera/audio';

// Vibrant Brazilian Samba-Rock Dorian / Mixolydian ascending scale for sequential chip & mult pops
const SAMBA_POP_MIDI = [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89, 91];

export class TrucoAudio {
  readonly engine: AudioEngine;
  private grooveActive = false;
  private disposed = false;
  private unlockEpoch = 0;
  private currentTempo = 1;

  constructor(options?: AudioEngineOptions) {
    this.engine = new AudioEngine(options);
  }

  get state(): string {
    return this.disposed ? 'closed' : this.engine.state;
  }

  get isMuted(): boolean {
    return this.engine.isMuted;
  }

  get isMusicOff(): boolean {
    return this.engine.isMusicOff;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get isGrooveActive(): boolean {
    return this.grooveActive;
  }

  async unlockAndStartMusic(): Promise<boolean> {
    if (this.disposed) return false;
    const epoch = ++this.unlockEpoch;
    const ok = await this.engine.unlock();
    if (this.disposed || epoch !== this.unlockEpoch) {
      if (this.disposed) {
        this.engine.dispose();
      }
      return false;
    }
    if (ok && !this.grooveActive && !this.engine.isMuted && !this.engine.isMusicOff) {
      this.startGroove(1);
    }
    return ok;
  }

  startGroove(tempoScale = 1): void {
    if (this.disposed) return;
    this.currentTempo = tempoScale;
    this.grooveActive = true;
    this.engine.startGroove('samba', 0.96 * tempoScale);
  }

  updateTensionTempo(trucoCalled: boolean, ante: number): void {
    if (this.disposed || !this.grooveActive || this.engine.isMuted || this.engine.isMusicOff) return;
    const desired = trucoCalled ? 1.14 : ante >= 3 ? 1.07 : ante >= 2 ? 1.03 : 1.0;
    if (Math.abs(desired - this.currentTempo) > 0.025) {
      this.startGroove(desired);
    }
  }

  pauseMusic(): void {
    if (this.disposed) return;
    this.engine.stopGroove();
    this.grooveActive = false;
  }

  setMuted(muted: boolean): void {
    if (this.disposed) return;
    this.engine.setMuted(muted);
    if (muted) {
      this.engine.stopGroove();
      this.grooveActive = false;
    }
  }

  playCardSelect(selected: boolean): void {
    if (this.disposed) return;
    if (selected) {
      this.engine.playTone(520, 0.045, 'triangle', 0.16, 680);
    } else {
      this.engine.playTone(420, 0.04, 'triangle', 0.12, 310);
    }
  }

  playCardSwoosh(): void {
    if (this.disposed) return;
    this.engine.playTone(260, 0.08, 'sine', 0.16, 480);
    this.engine.playTone(390, 0.06, 'triangle', 0.1, 610);
  }

  playScoreStep(stepIndex: number, isMult: boolean): void {
    if (this.disposed) return;
    const idx = Math.min(SAMBA_POP_MIDI.length - 1, Math.max(0, stepIndex));
    const freq = midiToFreq(SAMBA_POP_MIDI[idx]);
    if (isMult) {
      this.engine.playTone(freq, 0.14, 'sawtooth', 0.18, freq * 1.06);
      this.engine.playTone(freq * 1.5, 0.12, 'triangle', 0.15, freq * 1.52);
    } else {
      this.engine.playTone(freq, 0.11, 'triangle', 0.2, freq * 1.03);
    }
  }

  playTrucoSlam(): void {
    if (this.disposed) return;
    this.engine.playTone(115, 0.22, 'sawtooth', 0.34, 44);
    this.engine.playTone(165, 0.18, 'triangle', 0.28, 62);
    this.engine.playTone(440, 0.14, 'square', 0.14, 587.33);
    this.engine.playTone(587.33, 0.22, 'triangle', 0.22, 880);
  }

  playDiscard(): void {
    if (this.disposed) return;
    this.engine.playTone(310, 0.07, 'triangle', 0.15, 190);
  }

  playCoinBuy(): void {
    if (this.disposed) return;
    this.engine.playTone(784, 0.08, 'triangle', 0.2, 1046.5);
    this.engine.playTone(1046.5, 0.14, 'sine', 0.18, 1318.5);
  }

  playInvalid(): void {
    if (this.disposed) return;
    this.engine.playTone(155, 0.09, 'sawtooth', 0.14, 110);
  }

  playBlindClear(): void {
    if (this.disposed || this.engine.isMuted) return;
    this.engine.playVictory();
  }

  playNewBest(): void {
    if (this.disposed || this.engine.isMuted) return;
    this.engine.playVictory();
  }

  playGameOver(): void {
    if (this.disposed || this.engine.isMuted) return;
    this.engine.playFail();
  }

  dispose(): void {
    this.disposed = true;
    this.unlockEpoch += 1;
    this.grooveActive = false;
    this.engine.dispose();
  }
}
