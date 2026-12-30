import { execFileSync } from 'node:child_process';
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

const SLUG_RE = /^[a-z0-9-]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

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
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

function safeStr(value: unknown, maxLen = 160): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function safeBool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function safeEngine(value: unknown): 'phaser' | 'three' | undefined {
  return value === 'phaser' || value === 'three' ? value : undefined;
}

export function resolveSafeAssetUrl(raw: unknown, prefix: string, fallback: string): string {
  const s = safeStr(raw, 256);
  if (!s) return fallback;
  if (
    s.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s) ||
    s.includes('..') ||
    s.includes('\\') ||
    /[\r\n\0]/.test(s)
  ) {
    return fallback;
  }
  if (s.startsWith('/')) {
    return s.startsWith(`${prefix}/`) ? s : fallback;
  }
  const normalized = path.posix.normalize(`/${s}`).replace(/^\/+/, '');
  if (!normalized || normalized.startsWith('..')) return fallback;
  return `${prefix}/${normalized}`;
}

export function resolveFactoryStatePath(repoRoot: string): string {
  if (process.env.GALERA_FACTORY_STATE_DIR) {
    return path.join(path.resolve(process.env.GALERA_FACTORY_STATE_DIR), 'state.json');
  }
  try {
    const gitCommonDir = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (gitCommonDir) {
      return path.resolve(repoRoot, gitCommonDir, 'galera-factory', 'state.json');
    }
  } catch {
    /* fallback when repoRoot is not a git worktree */
  }
  return path.join(repoRoot, '.git/galera-factory/state.json');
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
    candidateSha?: unknown;
    viewports?: Array<{ name?: unknown; fpsAvg?: unknown }>;
  } | null>(path.join(cDir, 'qa-report.json'), null);
  const audit = readJsonSafe<{ score?: unknown; robinStatus?: unknown } | null>(
    path.join(cDir, 'blind-audit.json'),
    null,
  );
  const desktopVp = Array.isArray(report?.viewports)
    ? report.viewports.find((v) => v && v.name === 'desktop')
    : undefined;

  const relUrl = (filename: string) =>
    fs.existsSync(path.join(cDir, filename)) ? `/qa-artifacts/${slug}/cycle-${latest}/${filename}` : null;

  const validRobinStatuses = new Set(['approved', 'waiting_for_robin', 'in_qa', 'flagship']);
  const auditStatus =
    typeof audit?.robinStatus === 'string' && validRobinStatuses.has(audit.robinStatus)
      ? (audit.robinStatus as GameQASummary['robinStatus'])
      : null;

  return {
    score: typeof audit?.score === 'number' && Number.isFinite(audit.score) ? audit.score : null,
    cycle: latest,
    robinStatus: auditStatus ?? (isFlagship ? 'flagship' : 'in_qa'),
    candidateSha: safeStr(report?.candidateSha, 64) ?? null,
    contactSheetUrl: relUrl('contact-sheet.png'),
    motionStripDesktopUrl: relUrl('motion-strip-desktop.png'),
    motionStripMobileUrl: relUrl('motion-strip-mobile.png'),
    fpsAvg:
      typeof desktopVp?.fpsAvg === 'number' && Number.isFinite(desktopVp.fpsAvg) ? desktopVp.fpsAvg : null,
  };
}

function scanShelf(publishedRoot: string, repoRoot: string, shelf: ShelfKind, db: ArcadeDb): CatalogGame[] {
  const dir = path.join(publishedRoot, shelf === 'library' ? 'games' : 'preview');
  if (!fs.existsSync(dir)) return [];

  const games: CatalogGame[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
    const slug = ent.name;
    if (!SLUG_RE.test(slug)) continue;
    const currentDir = path.join(dir, slug, 'current');
    if (!fs.existsSync(path.join(currentDir, 'index.html'))) continue;

    const prefix = shelf === 'library' ? `/games/${slug}` : `/preview/${slug}`;
    const metaJson = readJsonSafe<Record<string, unknown> | null>(
      path.join(currentDir, 'galera-game.json'),
      null,
    );
    const flagship = FLAGSHIP_META[slug];
    const stats = db.getGameStats(slug);
    const qa = findLatestQA(repoRoot, slug, Boolean(flagship));

    const accentCandidate = safeStr(metaJson?.accentColor, 16);
    const accentColor =
      accentCandidate && HEX_COLOR_RE.test(accentCandidate)
        ? accentCandidate
        : (flagship?.accentColor ?? '#38bdf8');

    const defaultThumb = flagship
      ? `${prefix}/${flagship.thumbnailUrl.replace(`/games/${slug}/`, '')}`
      : `${prefix}/assets/portal-card.png`;
    const defaultIcon = flagship
      ? `${prefix}/${flagship.iconUrl.replace(`/games/${slug}/`, '')}`
      : `${prefix}/assets/icon-512.png`;

    games.push({
      slug,
      title: safeStr(metaJson?.title, 80) ?? flagship?.title ?? slug.replace(/-/g, ' '),
      tagline: safeStr(metaJson?.tagline, 240) ?? flagship?.tagline ?? 'Jogo original Galera Games',
      engine: safeEngine(metaJson?.engine) ?? flagship?.engine ?? 'phaser',
      genre: safeStr(metaJson?.genre, 60) ?? flagship?.genre ?? 'Arcade',
      version: safeStr(metaJson?.version, 24) ?? flagship?.version ?? '0.1.0',
      shelf,
      playUrl: `${prefix}/`,
      thumbnailUrl: resolveSafeAssetUrl(metaJson?.thumbnailUrl, prefix, defaultThumb),
      iconUrl: resolveSafeAssetUrl(metaJson?.iconUrl, prefix, defaultIcon),
      accentColor,
      supportsDaily: safeBool(metaJson?.supportsDaily) ?? flagship?.supportsDaily ?? true,
      supportsTouch: safeBool(metaJson?.supportsTouch) ?? flagship?.supportsTouch ?? true,
      supportsGamepad: safeBool(metaJson?.supportsGamepad) ?? flagship?.supportsGamepad ?? true,
      featured: safeBool(metaJson?.featured) ?? flagship?.featured ?? false,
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
  const runtimeStatePath = resolveFactoryStatePath(repoRoot);
  const seedPath = path.join(repoRoot, 'docs/factory/backlog.json');
  const raw = readJsonSafe<{
    items?: Array<Record<string, unknown>>;
  }>(fs.existsSync(runtimeStatePath) ? runtimeStatePath : seedPath, { items: [] });

  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter((it) => it && typeof it === 'object')
    .map((it) => ({
      id: safeStr(it.id, 64) ?? 'unknown',
      title: safeStr(it.title, 120) ?? 'Untitled',
      phase: typeof it.phase === 'number' && Number.isFinite(it.phase) ? it.phase : 0,
      kind: safeStr(it.kind, 32) ?? 'game',
      status: safeStr(it.status, 32) ?? 'queued',
      stage: safeStr(it.stage, 32) ?? 'spec',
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
