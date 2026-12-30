export interface GameQASummary {
  score: number | null;
  cycle: number;
  robinStatus: 'approved' | 'waiting_for_robin' | 'in_qa' | 'flagship';
  candidateSha: string | null;
  contactSheetUrl: string | null;
  motionStripDesktopUrl: string | null;
  motionStripMobileUrl: string | null;
  fpsAvg: number | null;
}

export interface CatalogGame {
  slug: string;
  title: string;
  tagline: string;
  engine: 'phaser' | 'three';
  genre: string;
  version: string;
  shelf: 'library' | 'preview';
  playUrl: string;
  thumbnailUrl: string;
  iconUrl: string;
  accentColor: string;
  supportsDaily: boolean;
  supportsTouch: boolean;
  supportsGamepad: boolean;
  featured: boolean;
  totalPlays: number;
  topScore: number;
  dailyBest: number;
  qa: GameQASummary;
}

export interface FactoryBacklogSummary {
  total: number;
  shipped: number;
  inProgress: number;
  waitingForRobin: number;
  queued: number;
  quarantined: number;
  activeItem: { id: string; title: string; stage: string; status: string } | null;
  items: Array<{ id: string; title: string; phase: number; kind: string; status: string; stage: string }>;
}

export interface CatalogResponse {
  generatedAt: string;
  tailscaleUrl: string | null;
  library: CatalogGame[];
  preview: CatalogGame[];
  factory: FactoryBacklogSummary;
}

export function filterGames(
  games: readonly CatalogGame[],
  query: string,
  engineFilter: 'all' | 'phaser' | 'three',
): CatalogGame[] {
  const q = query.trim().toLowerCase();
  return games.filter((g) => {
    if (engineFilter !== 'all' && g.engine !== engineFilter) return false;
    if (!q) return true;
    return (
      g.title.toLowerCase().includes(q) ||
      g.genre.toLowerCase().includes(q) ||
      g.tagline.toLowerCase().includes(q) ||
      g.slug.toLowerCase().includes(q)
    );
  });
}

export function formatRobinBadge(status: GameQASummary['robinStatus']): string {
  switch (status) {
    case 'flagship':
      return 'Flagship';
    case 'approved':
      return 'Robin Aprovado';
    case 'waiting_for_robin':
      return 'Aguardando Robin';
    default:
      return 'Em QA';
  }
}
