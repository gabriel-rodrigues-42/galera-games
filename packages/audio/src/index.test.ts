import { describe, expect, it } from 'vitest';
import { AudioEngine, createFakeAudioContext, isQueryMuted, midiToFreq } from './index.js';

describe('@galera/audio', () => {
  it('detects ?mute=1 query flag and converts MIDI to Hz accurately', () => {
    expect(isQueryMuted('?mute=1')).toBe(true);
    expect(isQueryMuted('?foo=bar')).toBe(false);
    expect(Math.round(midiToFreq(69))).toBe(440);
  });

  it('unlocks AudioContext, plays SFX, and respects mute state', async () => {
    const fake = createFakeAudioContext();
    const audio = new AudioEngine({ contextFactory: () => fake, muted: false });

    expect(await audio.unlock()).toBe(true);
    expect(fake.state).toBe('running');
    expect(fake.resumedCount).toBe(1);

    audio.playPickup(2);
    audio.playHit();
    expect(fake.oscillatorsStarted).toBe(2);

    audio.setMuted(true);
    audio.playPickup(3);
    expect(fake.oscillatorsStarted).toBe(2);

    audio.dispose();
    expect(fake.state).toBe('closed');
  });
});
