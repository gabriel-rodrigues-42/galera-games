import fs from 'node:fs';
import path from 'node:path';
import type { ArcadeDb } from './db.js';

export type ShelfKind = 'library' | 'preview';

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
  shelf: ShelfKind;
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

const FLAGSHIP_META: Record<
  string,
  Omit<CatalogGame, 'shelf' | 'playUrl' | 'totalPlays' | 'topScore' | 'dailyBest' | 'qa'>
> = {
  'brasil-solarpunk-2030': {
    slug: 'brasil-solarpunk-2030',
    title: 'Brasil Solarpunk 2030',
    tagline:
      'Roguelite brasileiro de ação e reforma movido a Gratidão — combata crises climáticas e aprove leis em 4 biomas.',
    engine: 'phaser',
    genre: 'Survivors Roguelite',
    version: '0.9.8',
    thumbnailUrl: '/games/brasil-solarpunk-2030/assets/posters/banner-readme-hero.jpg',
    iconUrl: '/games/brasil-solarpunk-2030/assets/icon-512.png',
    accentColor: '#34d399',
    supportsDaily: true,
    supportsTouch: true,
    supportsGamepad: true,
    featured: true,
  },
  alex: {
    slug: 'alex',
    title: 'Alex e as Meias-Verdades',
    tagline:
      'Diorama 3D tátil + Alex Surfers 3D! Desmascare 6 chefões de meias-verdades e corra em 3 mapas brasileiros.',
    engine: 'three',
    genre: '3D Action + Surfers Runner',
    version: '0.2.0',
    thumbnailUrl: '/games/alex/og-card.png',
    iconUrl: '/games/alex/icon-512.png',
    accentColor: '#fbbf24',
    supportsDaily: true,
    supportsTouch: true,
    supportsGamepad: true,
    featured: true,
  },
};

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function findLatestQA(repoRoot: string, slug: string, isFlagship: boolean): GameQASummary {
  const logsBase = path.join(repoRoot, 'docs/factory-logs', slug);
  if (!fs.existsSync(logsBase)) {
    return {
      score: null,
      cycle: 0,
      robinStatus: isFlagship ? 'flagship' : 'in_qa',
      candidateSha: null,
      contactSheetUrl: null,
      motionStripDesktopUrl: null,
      motionStripMobileUrl: null,
      fpsAvg: null,
    };
  }
  const cycles = fs
    .readdirSync(logsBase, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^cycle-\d+$/.test(d.name))
    .map((d) => Number(d.name.replace('cycle-', '')))
    .sort((a, b) => b - a);
  const latest = cycles[0];
  if (!latest) {
    return {
      score: null,
      cycle: 0,
      robinStatus: isFlagship ? 'flagship' : 'in_qa',
      candidateSha: null,
      contactSheetUrl: null,
      motionStripDesktopUrl: null,
      motionStripMobileUrl: null,
      fpsAvg: null,
    };
  }
  const cDir = path.join(logsBase, `cycle-${latest}`);
  const report = readJsonSafe<{
    candidateSha?: string;
    viewports?: Array<{ name: string; fpsAvg?: number }>;
  } | null>(path.join(cDir, 'qa-report.json'), null);
  const audit = readJsonSafe<{ score?: number; robinStatus?: GameQASummary['robinStatus'] } | null>(
    path.join(cDir, 'blind-audit.json'),
    null,
  );
  const desktopVp = report?.viewports?.find((v) => v.name === 'desktop');

  const relUrl = (filename: string) =>
    fs.existsSync(path.join(cDir, filename)) ? `/qa-artifacts/${slug}/cycle-${latest}/${filename}` : null;

  return {
    score: typeof audit?.score === 'number' ? audit.score : null,
    cycle: latest,
    robinStatus: audit?.robinStatus ?? (isFlagship ? 'flagship' : 'in_qa'),
    candidateSha: report?.candidateSha ?? null,
    contactSheetUrl: relUrl('contact-sheet.png'),
    motionStripDesktopUrl: relUrl('motion-strip-desktop.png'),
    motionStripMobileUrl: relUrl('motion-strip-mobile.png'),
    fpsAvg: typeof desktopVp?.fpsAvg === 'number' ? desktopVp.fpsAvg : null,
  };
}

function scanShelf(publishedRoot: string, repoRoot: string, shelf: ShelfKind, db: ArcadeDb): CatalogGame[] {
  const dir = path.join(publishedRoot, shelf === 'library' ? 'games' : 'preview');
  if (!fs.existsSync(dir)) return [];

  const games: CatalogGame[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
    const slug = ent.name;
    const currentDir = path.join(dir, slug, 'current');
    if (!fs.existsSync(path.join(currentDir, 'index.html'))) continue;

    const prefix = shelf === 'library' ? `/games/${slug}` : `/preview/${slug}`;
    const metaJson = readJsonSafe<Partial<CatalogGame> | null>(
      path.join(currentDir, 'galera-game.json'),
      null,
    );
    const flagship = FLAGSHIP_META[slug];
    const stats = db.getGameStats(slug);
    const qa = findLatestQA(repoRoot, slug, Boolean(flagship));

    const resolveAsset = (relOrAbs: string | undefined, fallback: string) => {
      if (!relOrAbs) return fallback;
      if (relOrAbs.startsWith('/games/') || relOrAbs.startsWith('/preview/') || relOrAbs.startsWith('http')) {
        return relOrAbs;
      }
      return `${prefix}/${relOrAbs.replace(/^\//, '')}`;
    };

    games.push({
      slug,
      title: metaJson?.title ?? flagship?.title ?? slug.replace(/-/g, ' '),
      tagline: metaJson?.tagline ?? flagship?.tagline ?? 'Jogo original Galera Games',
      engine: metaJson?.engine ?? flagship?.engine ?? 'phaser',
      genre: metaJson?.genre ?? flagship?.genre ?? 'Arcade',
      version: metaJson?.version ?? flagship?.version ?? '0.1.0',
      shelf,
      playUrl: `${prefix}/`,
      thumbnailUrl: resolveAsset(
        metaJson?.thumbnailUrl ??
          (flagship ? flagship.thumbnailUrl.replace(`/games/${slug}/`, '') : undefined),
        `${prefix}/assets/portal-card.png`,
      ),
      iconUrl: resolveAsset(
        metaJson?.iconUrl ?? (flagship ? flagship.iconUrl.replace(`/games/${slug}/`, '') : undefined),
        `${prefix}/assets/icon-512.png`,
      ),
      accentColor: metaJson?.accentColor ?? flagship?.accentColor ?? '#38bdf8',
      supportsDaily: metaJson?.supportsDaily ?? flagship?.supportsDaily ?? true,
      supportsTouch: metaJson?.supportsTouch ?? flagship?.supportsTouch ?? true,
      supportsGamepad: metaJson?.supportsGamepad ?? flagship?.supportsGamepad ?? true,
      featured: metaJson?.featured ?? flagship?.featured ?? false,
      totalPlays: stats.totalPlays,
      topScore: stats.topScore,
      dailyBest: stats.dailyBest,
      qa: {
        ...qa,
        robinStatus: shelf === 'library' ? (flagship ? 'flagship' : 'approved') : qa.robinStatus,
      },
    });
  }

  return games.sort((a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title));
}

export function readFactorySummary(repoRoot: string): FactoryBacklogSummary {
  const runtimeStatePath = path.join(repoRoot, '.git/galera-factory/state.json');
  const seedPath = path.join(repoRoot, 'docs/factory/backlog.json');
  const raw = readJsonSafe<{
    items?: Array<{
      id: string;
      title: string;
      phase?: number;
      kind?: string;
      status?: string;
      stage?: string;
    }>;
  }>(fs.existsSync(runtimeStatePath) ? runtimeStatePath : seedPath, { items: [] });

  const items = (raw.items ?? []).map((it) => ({
    id: it.id,
    title: it.title,
    phase: it.phase ?? 0,
    kind: it.kind ?? 'game',
    status: it.status ?? 'queued',
    stage: it.stage ?? 'spec',
  }));

  const count = (status: string) => items.filter((i) => i.status === status).length;
  const active = items.find((i) => i.status === 'in_progress' || i.status === 'waiting_for_robin') ?? null;

  return {
    total: items.length,
    shipped: count('shipped'),
    inProgress: count('in_progress'),
    waitingForRobin: count('waiting_for_robin'),
    queued: count('queued'),
    quarantined: count('quarantined'),
    activeItem: active
      ? { id: active.id, title: active.title, stage: active.stage, status: active.status }
      : null,
    items,
  };
}

export function buildCatalog(publishedRoot: string, repoRoot: string, db: ArcadeDb) {
  return {
    generatedAt: new Date().toISOString(),
    library: scanShelf(publishedRoot, repoRoot, 'library', db),
    preview: scanShelf(publishedRoot, repoRoot, 'preview', db),
    factory: readFactorySummary(repoRoot),
  };
}
