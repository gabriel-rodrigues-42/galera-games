import { describe, expect, it } from 'vitest';
import { createFakeAudioContext } from '@galera/audio';
import { TrucoAudio } from './trucoAudio';

describe('TrucoAudio disposal safety', () => {
  it('invalidates pending async unlock when disposed before unlock resolves', async () => {
    let createdCount = 0;
    const holder: { resolve: (() => void) | null } = { resolve: null };

    const audio = new TrucoAudio({
      muted: false,
      contextFactory: () => {
        createdCount += 1;
        const fake = createFakeAudioContext();
        fake.resume = () =>
          new Promise<void>((resolve) => {
            holder.resolve = () => {
              fake.state = 'running';
              resolve();
            };
          });
        return fake;
      },
    });

    const pending = audio.unlockAndStartMusic();
    // Dispose synchronously while unlock promise is still pending
    audio.dispose();
    expect(audio.isDisposed).toBe(true);
    expect(audio.state).toBe('closed');

    // Now finish the pending resume and verify no second context or groove is started
    holder.resolve?.();
    const ok = await pending;
    expect(ok).toBe(false);
    expect(createdCount).toBe(1);
    expect(audio.isGrooveActive).toBe(false);
    expect(audio.state).toBe('closed');

    // Post-dispose calls must remain strict no-ops
    audio.startGroove(1.1);
    audio.playTrucoSlam();
    expect(createdCount).toBe(1);
    expect(audio.isGrooveActive).toBe(false);
  });
});
