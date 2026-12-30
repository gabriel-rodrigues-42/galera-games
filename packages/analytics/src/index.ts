export interface AnalyticsOptions {
  gameId: string;
  enabled?: boolean;
  sink?: (event: string, props: Record<string, unknown>) => void;
}

export interface GameAnalytics {
  readonly enabled: boolean;
  track(event: string, props?: Record<string, unknown>): void;
}

export function isAnalyticsDisabledByEnv(search?: string, hostname?: string): boolean {
  try {
    const q = search ?? (typeof window !== 'undefined' ? window.location.search : '');
    const params = new URLSearchParams(q);
    if (params.get('mute') === '1' || params.get('qa') === '1') return true;
    const host = hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
    if (host === 'localhost' || host === '127.0.0.1') return true;
  } catch {
    return true;
  }
  return false;
}

export function createGameAnalytics(options: AnalyticsOptions): GameAnalytics {
  const enabled = options.enabled ?? !isAnalyticsDisabledByEnv();
  return {
    enabled,
    track(event: string, props: Record<string, unknown> = {}) {
      if (!enabled) return;
      try {
        options.sink?.(event, { game_id: options.gameId, ...props });
      } catch {
        /* Never disrupt gameplay on telemetry failure */
      }
    },
  };
}
