import { describe, expect, it } from 'vitest';
import { filterGames, formatRobinBadge, type CatalogGame } from './catalog';

const SAMPLE: CatalogGame[] = [
  {
    slug: 'brasil-solarpunk-2030',
    title: 'Brasil Solarpunk 2030',
    tagline: 'Survivors roguelite',
    engine: 'phaser',
    genre: 'Survivors Roguelite',
    version: '0.9.8',
    shelf: 'library',
    playUrl: '/games/brasil-solarpunk-2030/',
    thumbnailUrl: '/games/brasil-solarpunk-2030/assets/posters/banner-readme-hero.jpg',
    iconUrl: '/games/brasil-solarpunk-2030/assets/icon-512.png',
    accentColor: '#34d399',
    supportsDaily: true,
    supportsTouch: true,
    supportsGamepad: true,
    featured: true,
    totalPlays: 0,
    topScore: 0,
    dailyBest: 0,
    qa: {
      score: null,
      cycle: 0,
      robinStatus: 'flagship',
      candidateSha: null,
      contactSheetUrl: null,
      motionStripDesktopUrl: null,
      motionStripMobileUrl: null,
      fpsAvg: null,
    },
  },
  {
    slug: 'alex',
    title: 'Alex e as Meias-Verdades',
    tagline: 'Diorama 3D e Surfers',
    engine: 'three',
    genre: '3D Action',
    version: '0.2.0',
    shelf: 'library',
    playUrl: '/games/alex/',
    thumbnailUrl: '/games/alex/og-card.png',
    iconUrl: '/games/alex/icon-512.png',
    accentColor: '#fbbf24',
    supportsDaily: true,
    supportsTouch: true,
    supportsGamepad: true,
    featured: true,
    totalPlays: 0,
    topScore: 0,
    dailyBest: 0,
    qa: {
      score: 94,
      cycle: 2,
      robinStatus: 'approved',
      candidateSha: null,
      contactSheetUrl: null,
      motionStripDesktopUrl: null,
      motionStripMobileUrl: null,
      fpsAvg: 60,
    },
  },
];

describe('@galera/portal catalog helpers', () => {
  it('filters by query and engine cleanly', () => {
    expect(filterGames(SAMPLE, '', 'all')).toHaveLength(2);
    expect(filterGames(SAMPLE, 'surfers', 'all').map((g) => g.slug)).toEqual(['alex']);
    expect(filterGames(SAMPLE, '', 'phaser').map((g) => g.slug)).toEqual(['brasil-solarpunk-2030']);
  });

  it('formats Robin status labels', () => {
    expect(formatRobinBadge('approved')).toBe('Robin Aprovado');
    expect(formatRobinBadge('waiting_for_robin')).toBe('Aguardando Robin');
  });
});
