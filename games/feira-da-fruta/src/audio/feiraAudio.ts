import { AudioEngine, midiToFreq, type AudioEngineOptions } from '@galera/audio';

// Pentatonic C-major samba-choro marimba scale across 2 octaves
const MARIMBA_SCALE_MIDI = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91];

export class FeiraAudio {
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

  startGroove(tempoScale = 1) {
    this.currentTempo = tempoScale;
    this.grooveActive = true;
    this.engine.startGroove('samba', 0.94 * tempoScale);
  }

  updateFeverTempo(feverHeat: number) {
    if (!this.grooveActive || this.engine.isMuted || this.engine.isMusicOff) return;
    const desired = feverHeat > 0.5 ? 1.12 : 1.0;
    if (Math.abs(desired - this.currentTempo) > 0.05) {
      this.startGroove(desired);
    }
  }

  setMuted(muted: boolean) {
    this.engine.setMuted(muted);
    if (muted) {
      this.engine.stopGroove();
      this.grooveActive = false;
    }
  }

  playDrop(tier: number) {
    const base = 240 - Math.min(tier, 5) * 18;
    this.engine.playTone(base, 0.09, 'triangle', 0.2, base * 0.65);
  }

  playBounce(speed: number) {
    const gain = Math.min(0.14, Math.max(0.04, speed / 2600));
    this.engine.playTone(155, 0.06, 'sine', gain, 95);
  }

  playMerge(newTier: number, combo: number) {
    const idx = Math.min(MARIMBA_SCALE_MIDI.length - 1, newTier + Math.min(combo - 1, 4));
    const root = midiToFreq(MARIMBA_SCALE_MIDI[idx]);
    this.engine.playTone(root, 0.14, 'triangle', 0.26, root * 1.03);
    this.engine.playTone(root * 1.5, 0.12, 'sine', 0.16, root * 1.52);
    if (combo >= 2) {
      this.engine.playTone(root * 2, 0.16, 'triangle', 0.14, root * 2.04);
    }
  }

  playShake() {
    this.engine.playTone(135, 0.16, 'sawtooth', 0.22, 82);
    this.engine.playTone(220, 0.12, 'square', 0.12, 110);
  }

  playNewBestFruit() {
    this.engine.playVictory();
  }

  playSuperSafra() {
    this.engine.playVictory();
    this.engine.playTone(1046.5, 0.35, 'triangle', 0.28, 1318.5);
  }

  playDangerTick() {
    this.engine.playTone(440, 0.07, 'square', 0.1, 392);
  }

  playGameOver() {
    this.engine.playFail();
  }

  dispose() {
    this.grooveActive = false;
    this.engine.dispose();
  }
}
