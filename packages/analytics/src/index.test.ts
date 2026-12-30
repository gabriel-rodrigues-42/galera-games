import { describe, expect, it } from 'vitest';
import { createGameAnalytics, isAnalyticsDisabledByEnv } from './index.js';

describe('@galera/analytics', () => {
  it('opts out automatically on localhost or ?mute=1', () => {
    expect(isAnalyticsDisabledByEnv('?mute=1', 'galera.games')).toBe(true);
    expect(isAnalyticsDisabledByEnv('', 'localhost')).toBe(true);
    expect(isAnalyticsDisabledByEnv('', 'galera.games')).toBe(false);
  });

  it('tracks game_id safely when enabled and no-ops when disabled', () => {
    const sent: Array<{ event: string; props: Record<string, unknown> }> = [];
    const active = createGameAnalytics({
      gameId: 'pilot',
      enabled: true,
      sink: (event, props) => sent.push({ event, props }),
    });
    active.track('run_start', { mode: 'daily' });
    expect(sent).toEqual([{ event: 'run_start', props: { game_id: 'pilot', mode: 'daily' } }]);

    const disabled = createGameAnalytics({
      gameId: 'pilot',
      enabled: false,
      sink: (event, props) => sent.push({ event, props }),
    });
    disabled.track('run_end');
    expect(sent).toHaveLength(1);
  });
});
