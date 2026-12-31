import type { GameManifest } from '@galera/game-kit';

export const MANIFEST: GameManifest = {
  slug: 'truco-turbo',
  title: 'Truco Turbo',
  tagline: 'Forme mãos de Truco no boteco, drafte Cartas de Boteco explosivas e grite TRUCO! na Mesa do Dia.',
  engine: 'phaser',
  genre: 'Roguelike Card-Synergy Scorer',
  version: '0.1.0',
  portalCardPath: 'assets/portal-card.png',
  iconPath: 'assets/icon-512.png',
  supportsDaily: true,
  supportsTouch: true,
  supportsGamepad: true,
};
