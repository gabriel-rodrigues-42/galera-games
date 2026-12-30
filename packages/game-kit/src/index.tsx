import React, { useEffect } from 'react';
import { ErrorBoundary } from '@galera/ui';

export type GameEngineKind = 'phaser' | 'three';

export interface GameManifest {
  slug: string;
  title: string;
  tagline: string;
  engine: GameEngineKind;
  genre: string;
  version: string;
  portalCardPath: string;
  iconPath: string;
  supportsDaily: boolean;
  supportsTouch: boolean;
  supportsGamepad: boolean;
}

export function validateGameManifest(manifest: Partial<GameManifest>): string[] {
  const errors: string[] = [];
  if (!manifest.slug || !/^[a-z0-9-]+$/.test(manifest.slug)) {
    errors.push('slug must be lowercase kebab-case');
  }
  if (!manifest.title || manifest.title.trim().length < 2) {
    errors.push('title is required');
  }
  if (manifest.engine !== 'phaser' && manifest.engine !== 'three') {
    errors.push('engine must be "phaser" or "three"');
  }
  if (!manifest.portalCardPath) errors.push('portalCardPath is required');
  if (!manifest.iconPath) errors.push('iconPath is required');
  return errors;
}

export interface GaleraQAState {
  phase: 'title' | 'playing' | 'paused' | 'gameover' | 'victory';
  score: number;
  bestScore: number;
  elapsedSec: number;
  entities?: number;
  dailyCode?: string;
  extra?: Record<string, unknown>;
}

export interface GaleraQAContract {
  readonly slug: string;
  state(): GaleraQAState;
  start(mode?: 'normal' | 'daily'): void;
  restart(): void;
  stepInput(input: { dx?: number; dy?: number; action?: string; pointerX?: number; pointerY?: number }): void;
  triggerGameOver(): void;
  fps(): number;
  seed(): number;
  audioState?(): string;
  shareCard?(): Promise<boolean>;
}

declare global {
  interface Window {
    __galeraQA?: GaleraQAContract;
  }
}

export function registerGaleraQA(contract: GaleraQAContract): () => void {
  if (typeof window !== 'undefined') {
    window.__galeraQA = contract;
  }
  return () => {
    if (typeof window !== 'undefined' && window.__galeraQA === contract) {
      delete window.__galeraQA;
    }
  };
}

export function unregisterGaleraQA(slug?: string): void {
  if (typeof window === 'undefined' || !window.__galeraQA) return;
  if (!slug || window.__galeraQA.slug === slug) {
    delete window.__galeraQA;
  }
}

export interface GameShellProps {
  manifest: GameManifest;
  onVisibilityHidden?: () => void;
  children: React.ReactNode;
}

export function GameShell({ manifest, onVisibilityHidden, children }: GameShellProps) {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => {
      if (document.hidden) onVisibilityHidden?.();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [onVisibilityHidden]);

  return (
    <ErrorBoundary gameTitle={manifest.title}>
      <main
        data-galera-game={manifest.slug}
        data-galera-engine={manifest.engine}
        style={{
          position: 'relative',
          width: '100%',
          height: '100dvh',
          overflow: 'hidden',
          touchAction: 'none',
        }}
      >
        {children}
      </main>
    </ErrorBoundary>
  );
}
