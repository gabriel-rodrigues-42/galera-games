export type GrooveId = 'bossa' | 'samba' | 'baiao' | 'funk';

export interface GroovePattern {
  id: GrooveId;
  bpm: number;
  bassMidi: readonly (number | null)[];
  leadMidi: readonly (number | null)[];
  kickSteps: readonly number[];
  snareSteps: readonly number[];
}

export const BR_GROOVES: Record<GrooveId, GroovePattern> = {
  bossa: {
    id: 'bossa',
    bpm: 118,
    bassMidi: [45, null, null, 45, 52, null, 50, null, 43, null, null, 43, 50, null, 48, null],
    leadMidi: [69, null, 72, null, 76, null, 74, null, 67, null, 71, null, 74, null, 72, null],
    kickSteps: [0, 3, 4, 8, 11, 12],
    snareSteps: [0, 3, 6, 10, 12],
  },
  samba: {
    id: 'samba',
    bpm: 132,
    bassMidi: [48, null, 55, 48, null, 55, 48, 52, 50, null, 57, 50, null, 55, 53, 50],
    leadMidi: [72, 76, null, 79, 76, null, 74, 72, 74, 77, null, 81, 79, null, 76, 74],
    kickSteps: [0, 3, 4, 7, 8, 11, 12, 15],
    snareSteps: [2, 6, 9, 14],
  },
  baiao: {
    id: 'baiao',
    bpm: 124,
    bassMidi: [50, null, null, 57, null, null, 50, null, 50, null, null, 57, null, 55, 53, null],
    leadMidi: [74, null, 77, 79, null, 81, 77, null, 74, 77, 81, null, 79, 77, 74, null],
    kickSteps: [0, 3, 6, 8, 11, 14],
    snareSteps: [4, 12],
  },
  funk: {
    id: 'funk',
    bpm: 130,
    bassMidi: [40, null, null, 40, null, null, 43, null, 45, null, null, 45, null, 43, 42, null],
    leadMidi: [64, null, 67, null, 71, 72, null, 71, 69, null, 67, null, 64, null, 62, null],
    kickSteps: [0, 3, 6, 10, 12],
    snareSteps: [4, 14],
  },
};

export interface AudioNodeLike {
  connect(dest: AudioNodeLike): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: {
    value: number;
    setValueAtTime(v: number, t: number): void;
    exponentialRampToValueAtTime(v: number, t: number): void;
  };
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: {
    value: number;
    setValueAtTime(v: number, t: number): void;
    exponentialRampToValueAtTime(v: number, t: number): void;
  };
  start(t?: number): void;
  stop(t?: number): void;
}

export interface AudioContextLike {
  currentTime: number;
  state: 'suspended' | 'running' | 'closed';
  destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  resume(): Promise<void>;
  close?(): Promise<void>;
}

export function createFakeAudioContext(): AudioContextLike & {
  oscillatorsStarted: number;
  resumedCount: number;
} {
  let oscillatorsStarted = 0;
  let resumedCount = 0;
  const ctx: AudioContextLike & { oscillatorsStarted: number; resumedCount: number } = {
    currentTime: 0,
    state: 'suspended',
    destination: { connect() {} },
    get oscillatorsStarted() {
      return oscillatorsStarted;
    },
    get resumedCount() {
      return resumedCount;
    },
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: {
          value: 440,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        start() {
          oscillatorsStarted++;
        },
        stop() {},
      };
    },
    async resume() {
      resumedCount++;
      ctx.state = 'running';
    },
    async close() {
      ctx.state = 'closed';
    },
  };
  return ctx;
}

export function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function isQueryMuted(search?: string): boolean {
  try {
    const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
    const params = new URLSearchParams(query);
    return params.get('mute') === '1' || params.get('mute') === 'true';
  } catch {
    return false;
  }
}

export interface AudioEngineOptions {
  contextFactory?: () => AudioContextLike | null;
  muted?: boolean;
  musicOff?: boolean;
}

export class AudioEngine {
  private ctx: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private musicGain: GainNodeLike | null = null;
  private sfxGain: GainNodeLike | null = null;
  private muted: boolean;
  private musicOff: boolean;
  private grooveTimer: ReturnType<typeof setInterval> | null = null;
  private activeGroove: GroovePattern | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private readonly contextFactory: () => AudioContextLike | null;

  constructor(options: AudioEngineOptions = {}) {
    this.muted = options.muted ?? isQueryMuted();
    this.musicOff = options.musicOff ?? false;
    this.contextFactory =
      options.contextFactory ??
      (() => {
        if (typeof window === 'undefined') return null;
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        return new Ctor() as unknown as AudioContextLike;
      });
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx) return this.ctx;
    try {
      const created = this.contextFactory();
      if (!created) return null;
      this.ctx = created;
      this.masterGain = created.createGain();
      this.musicGain = created.createGain();
      this.sfxGain = created.createGain();
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(created.destination);
      this.applyGains();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private applyGains() {
    if (!this.masterGain || !this.musicGain || !this.sfxGain) return;
    this.masterGain.gain.value = this.muted ? 0 : 0.85;
    this.musicGain.gain.value = this.musicOff ? 0 : 0.35;
    this.sfxGain.gain.value = 0.75;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isMusicOff(): boolean {
    return this.musicOff;
  }

  get state(): string {
    return this.ctx?.state ?? 'uninitialized';
  }

  async unlock(): Promise<boolean> {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyGains();
  }

  setMusicOff(off: boolean) {
    this.musicOff = off;
    this.applyGains();
  }

  playTone(
    freq: number,
    durationSec = 0.12,
    type: OscillatorType = 'triangle',
    gainLevel = 0.25,
    endFreq?: number,
    bus: 'sfx' | 'music' = 'sfx',
    startTime?: number,
  ) {
    if (this.muted || (bus === 'music' && this.musicOff)) return;
    const ctx = this.ensureContext();
    const target = bus === 'music' ? this.musicGain : this.sfxGain;
    if (!ctx || !target) return;

    const t0 = startTime ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq && endFreq > 20) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + durationSec);
    }
    env.gain.setValueAtTime(Math.max(0.0001, gainLevel), t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);
    osc.connect(env);
    env.connect(target);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.01);
  }

  playPickup(combo = 0) {
    const base = 523.25 * 2 ** (Math.min(combo, 12) / 12);
    this.playTone(base, 0.11, 'triangle', 0.24, base * 1.35);
  }

  playHit() {
    this.playTone(170, 0.14, 'sawtooth', 0.28, 52);
  }

  playFail() {
    this.playTone(280, 0.28, 'sawtooth', 0.25, 95);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const ctx = this.ensureContext();
    const now = ctx?.currentTime ?? 0;
    notes.forEach((n, i) => this.playTone(n, 0.16, 'triangle', 0.22, n * 1.02, 'sfx', now + i * 0.08));
  }

  startGroove(id: GrooveId, tempoScale = 1) {
    this.stopGroove();
    const pattern = BR_GROOVES[id];
    this.activeGroove = pattern;
    this.stepIndex = 0;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const stepDur = 60 / (pattern.bpm * Math.max(0.5, Math.min(2, tempoScale))) / 4;
    this.nextStepTime = ctx.currentTime + 0.03;

    const schedule = () => {
      if (!this.ctx || !this.activeGroove) return;
      const horizon = this.ctx.currentTime + 0.1;
      while (this.nextStepTime < horizon) {
        this.scheduleStep(this.activeGroove, this.stepIndex, this.nextStepTime, stepDur);
        this.stepIndex = (this.stepIndex + 1) % 16;
        this.nextStepTime += stepDur;
      }
    };

    schedule();
    this.grooveTimer = setInterval(schedule, 25);
  }

  private scheduleStep(pattern: GroovePattern, step: number, time: number, stepDur: number) {
    if (this.muted || this.musicOff) return;
    const bass = pattern.bassMidi[step];
    if (bass != null) {
      this.playTone(midiToFreq(bass), stepDur * 1.4, 'triangle', 0.22, undefined, 'music', time);
    }
    const lead = pattern.leadMidi[step];
    if (lead != null) {
      this.playTone(midiToFreq(lead), stepDur * 1.1, 'sine', 0.14, undefined, 'music', time);
    }
    if (pattern.kickSteps.includes(step)) {
      this.playTone(125, 0.08, 'sine', 0.26, 42, 'music', time);
    }
    if (pattern.snareSteps.includes(step)) {
      this.playTone(320, 0.05, 'square', 0.08, 120, 'music', time);
    }
  }

  stopGroove() {
    if (this.grooveTimer) {
      clearInterval(this.grooveTimer);
      this.grooveTimer = null;
    }
    this.activeGroove = null;
  }

  dispose() {
    this.stopGroove();
    if (this.ctx?.close) {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
  }
}
