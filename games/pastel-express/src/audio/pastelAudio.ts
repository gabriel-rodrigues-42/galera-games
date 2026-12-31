import { AudioEngine } from '@galera/audio';

export class PastelAudio {
  readonly engine: AudioEngine;
  private currentTempo = 1.0;
  private grooveRunning = false;

  constructor(engine = new AudioEngine()) {
    this.engine = engine;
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
    return this.engine.unlock();
  }

  setMuted(muted: boolean) {
    this.engine.setMuted(muted);
  }

  setMusicOff(off: boolean) {
    this.engine.setMusicOff(off);
  }

  startPagodeGroove(tempoScale = 1.0) {
    this.currentTempo = tempoScale;
    this.grooveRunning = true;
    this.engine.startGroove('samba', tempoScale);
  }

  updateTempo(tempoScale: number) {
    if (!this.grooveRunning) return;
    if (Math.abs(tempoScale - this.currentTempo) >= 0.05) {
      this.currentTempo = tempoScale;
      this.engine.startGroove('samba', tempoScale);
    }
  }

  stopGroove() {
    this.grooveRunning = false;
    this.engine.stopGroove();
  }

  playDropOil() {
    // Crisp bubbling sizzle into hot copper oil
    this.engine.playTone(220, 0.09, 'sawtooth', 0.14, 480);
    this.engine.playTone(680, 0.08, 'triangle', 0.12, 340);
  }

  playGoldenChime() {
    // Bright bell ding signaling Fritura Dourada sweet spot
    this.engine.playTone(880, 0.12, 'sine', 0.22, 1318.5);
    this.engine.playTone(1318.5, 0.14, 'triangle', 0.16, 1760);
  }

  playServe(golden: boolean, combo: number) {
    this.engine.playPickup(combo);
    if (golden) {
      const pitch = 659.25 * 2 ** (Math.min(combo, 10) / 12);
      this.engine.playTone(pitch, 0.15, 'triangle', 0.25, pitch * 1.5);
    }
  }

  playDrinkPress() {
    this.engine.playTone(310, 0.11, 'sine', 0.16, 520);
  }

  playDrinkReady() {
    this.engine.playTone(620, 0.09, 'sine', 0.18, 930);
  }

  playBurn() {
    this.engine.playHit();
    this.engine.playTone(145, 0.22, 'sawtooth', 0.18, 65);
  }

  playAngry() {
    this.engine.playFail();
  }

  playWaveUp() {
    this.engine.playTone(440, 0.1, 'triangle', 0.2, 659.25);
    this.engine.playTone(659.25, 0.16, 'triangle', 0.22, 880);
  }

  playShiftEnd(grade: string) {
    if (grade === 'S' || grade === 'A') {
      this.engine.playVictory();
    } else {
      this.engine.playTone(392, 0.16, 'triangle', 0.2, 523.25);
    }
  }

  dispose() {
    this.stopGroove();
    this.engine.dispose();
  }
}
