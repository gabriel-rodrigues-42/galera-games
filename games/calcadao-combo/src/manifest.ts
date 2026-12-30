import type { GameManifest } from '@galera/game-kit';

export const MANIFEST: GameManifest = {
  slug: 'calcadao-combo',
  title: 'Calçadão Combo',
  tagline:
    'Encaixe pedras portuguesas no mosaico de Copacabana! Feche linhas, dispare a Onda Perfeita e bata o Calçadão do Dia.',
  engine: 'phaser',
  genre: 'Grid Block-Placement Puzzle',
  version: '0.1.0',
  portalCardPath: 'assets/portal-card.png',
  iconPath: 'assets/icon-512.png',
  supportsDaily: true,
  supportsTouch: true,
  supportsGamepad: true,
};
