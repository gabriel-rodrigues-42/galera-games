import { describe, expect, it } from 'vitest';
import { validateGameManifest } from './index.js';

describe('@galera/game-kit', () => {
  it('validates blessed engine manifests cleanly', () => {
    expect(
      validateGameManifest({
        slug: 'piloto-sol',
        title: 'Piloto Sol',
        tagline: 'Teste rápido',
        engine: 'phaser',
        genre: 'arcade',
        version: '0.1.0',
        portalCardPath: '/assets/portal-card.png',
        iconPath: '/assets/icon-512.png',
        supportsDaily: true,
        supportsTouch: true,
        supportsGamepad: true,
      }),
    ).toEqual([]);

    expect(
      validateGameManifest({
        slug: 'BAD_SLUG',
        title: '',
        engine: 'canvas' as 'phaser',
      }).length,
    ).toBeGreaterThanOrEqual(3);
  });
});
