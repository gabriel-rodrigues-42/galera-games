import type { GameManifest } from '@galera/game-kit';

export const MANIFEST: GameManifest = {
  slug: 'estilingue-festa',
  title: 'Estilingue na Quermesse',
  tagline: 'Derrube as torres da barraca junina e estoure a piñata!',
  engine: 'three',
  genre: '3D Physics Slingshot Topple',
  version: '0.1.0',
  portalCardPath: './assets/portal-card.png',
  iconPath: './assets/icon-512.png',
  supportsDaily: true,
  supportsTouch: true,
  supportsGamepad: true,
};
