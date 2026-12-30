import { AudioEngine, midiToFreq, type AudioEngineOptions } from '@galera/audio';

// Warm Bossa Nova Cmaj9 / D9 pentatonic melodic scale
const BOSSA_CHIME_MIDI = [60, 64, 67, 71, 74, 76, 79, 83, 86, 88, 91, 95];

export class CalcadaoAudio {
  readonly engine: AudioEngine;
  private grooveActive = false;
  private currentTempo = 1;

  constructor(options?: AudioEngineOptions) {
    this.engine = new AudioEngine(options);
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

  async unlockAndStartMusic(): Promise<boolean> {
    const ok = await this.engine.unlock();
    if (ok && !this.grooveActive && !this.engine.isMuted && !this.engine.isMusicOff) {
      this.startGroove(1);
    }
    return ok;
  }

  startGroove(tempoScale = 1): void {
    this.currentTempo = tempoScale;
    this.grooveActive = true;
    this.engine.startGroove('bossa', 0.92 * tempoScale);
  }

  updateStreakTempo(streak: number): void {
    if (!this.grooveActive || this.engine.isMuted || this.engine.isMusicOff) return;
    const desired = streak >= 3 ? 1.1 : streak >= 2 ? 1.04 : 1.0;
    if (Math.abs(desired - this.currentTempo) > 0.03) {
      this.startGroove(desired);
    }
  }

  pauseMusic(): void {
    this.engine.stopGroove();
    this.grooveActive = false;
  }

  setMuted(muted: boolean): void {
    this.engine.setMuted(muted);
    if (muted) {
      this.engine.stopGroove();
      this.grooveActive = false;
    }
  }

  playPickup(): void {
    this.engine.playTone(460, 0.045, 'triangle', 0.14, 580);
  }

  playPlace(cellCount: number, isOnda: boolean): void {
    const base = 190 + Math.min(cellCount, 6) * 20;
    this.engine.playTone(base, 0.075, 'triangle', 0.22, base * 0.72);
    this.engine.playTone(base * 2, 0.05, 'sine', 0.12, base * 1.6);
    if (isOnda) {
      this.engine.playTone(784, 0.12, 'sine', 0.16, 1046.5);
    }
  }

  playInvalid(): void {
    this.engine.playTone(150, 0.08, 'sawtooth', 0.12, 110);
  }

  playLineClear(totalLines: number, streak: number, isOndaPerfeita: boolean, isBoardClear: boolean): void {
    const baseIdx = Math.min(BOSSA_CHIME_MIDI.length - 4, Math.max(0, streak - 1 + (totalLines - 1)));
    const notes = isOndaPerfeita ? 4 : Math.min(3, totalLines + 1);
    for (let i = 0; i < notes; i++) {
      const midi = BOSSA_CHIME_MIDI[Math.min(BOSSA_CHIME_MIDI.length - 1, baseIdx + i)];
      const freq = midiToFreq(midi);
      this.engine.playTone(freq, 0.16 + i * 0.04, 'triangle', 0.22 - i * 0.02, freq * 1.015);
    }
    if (isOndaPerfeita || isBoardClear) {
      this.engine.playVictory();
    }
  }

  playBrisa(): void {
    this.engine.playTone(523.25, 0.14, 'sine', 0.16, 783.99);
    this.engine.playTone(659.25, 0.18, 'triangle', 0.14, 1046.5);
  }

  playTrayRefill(): void {
    this.engine.playTone(330, 0.06, 'sine', 0.1, 440);
  }

  playNewBest(): void {
    this.engine.playVictory();
  }

  playGameOver(): void {
    this.engine.playFail();
  }

  dispose(): void {
    this.grooveActive = false;
    this.engine.dispose();
  }
}
