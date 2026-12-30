#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');

function usage() {
  console.error('Usage: pnpm new:game <slug> --engine=<phaser|three> [--title="Game Title"]');
  process.exit(1);
}

const args = process.argv.slice(2);
const slug = args.find((a) => !a.startsWith('--'));
const engineArg = args.find((a) => a.startsWith('--engine='))?.split('=')[1];
const titleArg = args.find((a) => a.startsWith('--title='))?.split('=').slice(1).join('=');

if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error('Error: slug must be lowercase kebab-case (e.g. "suika-frutas").');
  usage();
}
if (engineArg !== 'phaser' && engineArg !== 'three') {
  console.error('Error: --engine must be "phaser" or "three".');
  usage();
}

const title =
  titleArg ||
  slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

const targetDir = path.join(ROOT, 'games', slug);
if (fs.existsSync(targetDir)) {
  console.error(`Error: target directory already exists: ${targetDir}`);
  process.exit(1);
}

function writeFile(relPath, content) {
  const full = path.join(targetDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

const engineDeps =
  engineArg === 'phaser'
    ? { phaser: '^3.88.2' }
    : {
        '@dimforge/rapier3d-compat': '0.17.3',
        '@react-three/fiber': '^9.2.0',
        three: '0.175.0',
      };

const engineDevDeps = engineArg === 'three' ? { '@types/three': '0.175.0' } : {};

writeFile(
  'package.json',
  JSON.stringify(
    {
      name: `@galera/${slug}`,
      version: '0.1.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'vite --host',
        typecheck: 'tsc --noEmit',
        lint: 'eslint .',
        'lint:fix': 'eslint . --fix',
        format: 'prettier --write .',
        'format:check': 'prettier --check .',
        test: 'vitest run',
        build: 'tsc --noEmit && vite build',
        preview: 'vite preview --host',
        smoke: 'node scripts/smoke.mjs',
      },
      dependencies: {
        '@galera/analytics': 'workspace:*',
        '@galera/audio': 'workspace:*',
        '@galera/game-kit': 'workspace:*',
        '@galera/input': 'workspace:*',
        '@galera/save': 'workspace:*',
        '@galera/share': 'workspace:*',
        '@galera/ui': 'workspace:*',
        'lucide-react': '^0.475.0',
        react: '^19.1.0',
        'react-dom': '^19.1.0',
        ...engineDeps,
      },
      devDependencies: {
        '@galera/config': 'workspace:*',
        '@galera/qa': 'workspace:*',
        '@types/react': '^19.1.0',
        '@types/react-dom': '^19.1.0',
        '@vitejs/plugin-react': '^4.4.0',
        typescript: '~5.9.3',
        vite: '^6.4.0',
        vitest: '^5.1.2',
        ...engineDevDeps,
      },
    },
    null,
    2,
  ) + '\n',
);

writeFile(
  'tsconfig.json',
  JSON.stringify(
    {
      extends: '@galera/config/tsconfig.react.json',
      include: ['src', 'scripts'],
    },
    null,
    2,
  ) + '\n',
);

writeFile(
  'eslint.config.js',
  `import { createEslintConfig } from '@galera/config/eslint';\n\nexport default createEslintConfig({ react: true });\n`,
);

writeFile(
  '.prettierrc.json',
  JSON.stringify(
    {
      semi: true,
      singleQuote: true,
      trailingComma: 'all',
      printWidth: 110,
      tabWidth: 2,
    },
    null,
    2,
  ) + '\n',
);

writeFile('.prettierignore', 'dist/\nnode_modules/\nplaytest-out/\nindex.html\n');

writeFile(
  'vite.config.ts',
  `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: true },
});
`,
);

writeFile(
  'vitest.config.ts',
  `import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node' },
});
`,
);

writeFile(
  'index.html',
  `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${title} — Galera Games</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
);

writeFile(
  'src/manifest.ts',
  `import type { GameManifest } from '@galera/game-kit';

export const MANIFEST: GameManifest = {
  slug: '${slug}',
  title: '${title}',
  tagline: 'Jogo oficial Galera Games',
  engine: '${engineArg}',
  genre: 'arcade',
  version: '0.1.0',
  portalCardPath: '/assets/portal-card.png',
  iconPath: '/assets/icon-512.png',
  supportsDaily: true,
  supportsTouch: true,
  supportsGamepad: true,
};
`,
);

writeFile(
  'src/sim/gameSim.ts',
  `import { clampInt, createMulberry32, createVersionedStore, getDailySeed } from '@galera/save';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface GameSaveData {
  bestScore: number;
  dailyDate: string;
  dailyBest: number;
}

export interface SimState {
  phase: GamePhase;
  mode: 'normal' | 'daily';
  seed: number;
  dailyCode: string;
  score: number;
  bestScore: number;
  elapsedSec: number;
  playerX: number;
  playerY: number;
  targetX: number;
  targetY: number;
}

export const saveStore = createVersionedStore<GameSaveData>({
  key: 'galera.${slug}.v1',
  version: 1,
  defaultState: () => ({ bestScore: 0, dailyDate: '', dailyBest: 0 }),
  sanitize: (raw) => ({
    bestScore: clampInt(raw.bestScore, 0, 9_999_999, 0),
    dailyDate: typeof raw.dailyDate === 'string' ? raw.dailyDate : '',
    dailyBest: clampInt(raw.dailyBest, 0, 9_999_999, 0),
  }),
});

export class GameSim {
  state: SimState;
  private rng: () => number;

  constructor(initialBest = saveStore.load().bestScore) {
    const daily = getDailySeed('galera-${slug}');
    this.rng = createMulberry32(daily.seed);
    this.state = {
      phase: 'title',
      mode: 'normal',
      seed: daily.seed,
      dailyCode: daily.code,
      score: 0,
      bestScore: initialBest,
      elapsedSec: 0,
      playerX: 0,
      playerY: 0,
      targetX: 0.4,
      targetY: 0.2,
    };
  }

  start(mode: 'normal' | 'daily' = 'normal') {
    const daily = getDailySeed('galera-${slug}');
    const seed = mode === 'daily' ? daily.seed : (Date.now() ^ daily.seed) >>> 0;
    this.rng = createMulberry32(seed);
    this.state = {
      ...this.state,
      phase: 'playing',
      mode,
      seed,
      dailyCode: daily.code,
      score: 0,
      elapsedSec: 0,
      playerX: 0,
      playerY: 0,
      targetX: (this.rng() - 0.5) * 1.4,
      targetY: (this.rng() - 0.5) * 1.0,
    };
  }

  step(dtRaw: number, input: { dx?: number; dy?: number; action?: string } = {}) {
    if (this.state.phase !== 'playing') return;
    const dt = Math.min(Math.max(dtRaw, 0), 0.05);
    this.state.elapsedSec += dt;
    const dx = Math.max(-1, Math.min(1, input.dx ?? 0));
    const dy = Math.max(-1, Math.min(1, input.dy ?? 0));
    this.state.playerX = Math.max(-1, Math.min(1, this.state.playerX + dx * dt * 1.6));
    this.state.playerY = Math.max(-1, Math.min(1, this.state.playerY + dy * dt * 1.6));

    if (input.action === 'primary' || Math.hypot(this.state.playerX - this.state.targetX, this.state.playerY - this.state.targetY) < 0.28) {
      this.state.score += 10;
      this.state.targetX = (this.rng() - 0.5) * 1.4;
      this.state.targetY = (this.rng() - 0.5) * 1.0;
      if (this.state.score > this.state.bestScore) {
        this.state.bestScore = this.state.score;
        const daily = getDailySeed('galera-${slug}');
        saveStore.save({
          bestScore: this.state.bestScore,
          dailyDate: daily.dateKey,
          dailyBest: this.state.mode === 'daily' ? this.state.score : saveStore.load().dailyBest,
        });
      }
    }
  }

  triggerGameOver() {
    this.state.phase = 'gameover';
  }
}
`,
);

writeFile(
  'src/sim/gameSim.test.ts',
  `import { describe, expect, it } from 'vitest';
import { GameSim } from './gameSim';

describe('${slug} headless simulation', () => {
  it('starts, progresses score deterministically, triggers gameover, and restarts cleanly', () => {
    const sim = new GameSim(0);
    expect(sim.state.phase).toBe('title');

    sim.start('daily');
    expect(sim.state.phase).toBe('playing');
    sim.step(0.016, { dx: 1, action: 'primary' });
    expect(sim.state.score).toBe(10);
    expect(sim.state.bestScore).toBe(10);

    sim.triggerGameOver();
    expect(sim.state.phase).toBe('gameover');

    sim.start('normal');
    expect(sim.state.phase).toBe('playing');
    expect(sim.state.score).toBe(0);
    expect(sim.state.bestScore).toBe(10);
  });
});
`,
);

writeFile(
  'src/App.tsx',
  `import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from '@galera/audio';
import { GameShell, registerGaleraQA } from '@galera/game-kit';
import { HapticsEngine, KeyboardController } from '@galera/input';
import { renderScoreCardCanvas } from '@galera/share';
import { ModalViewport } from '@galera/ui';
import { MANIFEST } from './manifest';
import { GameSim, saveStore, type GamePhase } from './sim/gameSim';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<GameSim | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const hapticsRef = useRef<HapticsEngine | null>(null);
  const fpsRef = useRef<number>(60);
  const [phase, setPhase] = useState<GamePhase>('title');
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(() => saveStore.load().bestScore);

  const getSim = useCallback(() => {
    if (!simRef.current) simRef.current = new GameSim();
    return simRef.current;
  }, []);

  const getAudio = useCallback(() => {
    if (!audioRef.current) audioRef.current = new AudioEngine();
    return audioRef.current;
  }, []);

  const getHaptics = useCallback(() => {
    if (!hapticsRef.current) hapticsRef.current = new HapticsEngine();
    return hapticsRef.current;
  }, []);

  const syncUi = useCallback(() => {
    const sim = getSim();
    setPhase(sim.state.phase);
    setScore(sim.state.score);
    setBestScore(sim.state.bestScore);
  }, [getSim]);

  const startGame = useCallback(
    (mode: 'normal' | 'daily' = 'normal') => {
      void getAudio().unlock();
      getSim().start(mode);
      getHaptics().pulse('light');
      syncUi();
    },
    [getAudio, getHaptics, getSim, syncUi],
  );

  useEffect(() => {
    const audio = getAudio();
    const sim = getSim();
    let lastRenderedScore = sim.state.score;

    const kb = new KeyboardController({
      isPlaying: () => sim.state.phase === 'playing',
      onFirstInteraction: () => {
        void audio.unlock();
      },
      onAction: (code) => {
        if (code === 'Space' && sim.state.phase === 'playing') {
          sim.step(0.016, { action: 'primary' });
          audio.playPickup(Math.floor(sim.state.score / 10));
          lastRenderedScore = sim.state.score;
          syncUi();
        }
      },
    });
    const detachKb = kb.attach();

    const unregisterQA = registerGaleraQA({
      slug: MANIFEST.slug,
      state: () => ({
        phase: sim.state.phase,
        score: sim.state.score,
        bestScore: sim.state.bestScore,
        elapsedSec: sim.state.elapsedSec,
        dailyCode: sim.state.dailyCode,
      }),
      start: (mode = 'normal') => startGame(mode),
      restart: () => startGame(sim.state.mode),
      stepInput: (input) => {
        sim.step(0.05, input);
        if (input.action === 'primary') audio.playPickup(1);
        lastRenderedScore = sim.state.score;
        syncUi();
      },
      triggerGameOver: () => {
        sim.triggerGameOver();
        audio.playFail();
        syncUi();
      },
      fps: () => fpsRef.current,
      seed: () => sim.state.seed,
      audioState: () => audio.state,
      shareCard: async () => {
        const card = renderScoreCardCanvas({
          gameTitle: MANIFEST.title,
          scoreLabel: 'Pontuação',
          scoreValue: String(sim.state.score),
          dailyCode: sim.state.dailyCode,
        });
        return Boolean(card && card.width > 0 && card.height > 0);
      },
    });

    let rafId = 0;
    let last = performance.now();
    const render = (now: number) => {
      const dt = Math.max(0.001, (now - last) / 1000);
      last = now;
      fpsRef.current = Math.round(fpsRef.current * 0.85 + Math.min(120, 1 / dt) * 0.15);

      const dx =
        (kb.held.has('ArrowRight') || kb.held.has('KeyD') ? 1 : 0) -
        (kb.held.has('ArrowLeft') || kb.held.has('KeyA') ? 1 : 0);
      const dy =
        (kb.held.has('ArrowDown') || kb.held.has('KeyS') ? 1 : 0) -
        (kb.held.has('ArrowUp') || kb.held.has('KeyW') ? 1 : 0);
      if (sim.state.phase === 'playing') {
        sim.step(dt, { dx, dy });
        if (sim.state.score !== lastRenderedScore) {
          lastRenderedScore = sim.state.score;
          setScore(sim.state.score);
          setBestScore(sim.state.bestScore);
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, '#0e2a38');
          grad.addColorStop(1, '#1a5240');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          // Animated backdrop (replace with bespoke Nano Banana art & engine renderer)
          const t = now * 0.002;
          ctx.fillStyle = '#ffca44';
          ctx.beginPath();
          ctx.arc(
            w * (0.5 + sim.state.targetX * 0.35),
            h * (0.5 + sim.state.targetY * 0.35),
            18 + Math.sin(t * 3) * 3,
            0,
            Math.PI * 2,
          );
          ctx.fill();

          ctx.fillStyle = '#4be3a6';
          ctx.beginPath();
          ctx.arc(w * (0.5 + sim.state.playerX * 0.35), h * (0.5 + sim.state.playerY * 0.35), 24, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      detachKb();
      unregisterQA();
      audio.dispose();
    };
  }, [getAudio, getSim, startGame, syncUi]);

  return (
    <GameShell manifest={MANIFEST}>
      <canvas
        ref={canvasRef}
        onPointerDown={() => {
          const audio = getAudio();
          const sim = getSim();
          void audio.unlock();
          if (sim.state.phase === 'playing') {
            sim.step(0.016, { action: 'primary' });
            audio.playPickup(1);
            syncUi();
          }
        }}
        style={{ display: 'block', width: '100%', height: '100%' }}
      />

      {phase === 'playing' && (
        <div
          className="galera-safe-frame"
          style={{
            position: 'fixed',
            top: 12,
            left: 12,
            right: 12,
            display: 'flex',
            justifyContent: 'space-between',
            pointerEvents: 'none',
            color: '#fff',
            fontFamily: 'system-ui, sans-serif',
            fontWeight: 700,
          }}
        >
          <span>Pontos: {score}</span>
          <span>Recorde: {bestScore}</span>
        </div>
      )}

      {phase === 'title' && (
        <ModalViewport title={MANIFEST.title}>
          <p style={{ margin: '0 0 14px', fontSize: 14, opacity: 0.9 }}>{MANIFEST.tagline}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => startGame('normal')}
              style={{
                padding: '10px 18px',
                borderRadius: 10,
                border: 'none',
                background: '#ffca44',
                color: '#10212b',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Jogar
            </button>
            <button
              type="button"
              onClick={() => startGame('daily')}
              style={{
                padding: '10px 18px',
                borderRadius: 10,
                border: '1px solid #ffca44',
                background: 'transparent',
                color: '#ffca44',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Desafio Diário
            </button>
          </div>
        </ModalViewport>
      )}

      {phase === 'gameover' && (
        <ModalViewport title="Fim de Jogo">
          <p style={{ margin: '0 0 14px', fontSize: 15 }}>
            Pontuação: <strong>{score}</strong> · Recorde: <strong>{bestScore}</strong>
          </p>
          <button
            type="button"
            onClick={() => startGame(getSim().state.mode)}
            style={{
              padding: '10px 18px',
              borderRadius: 10,
              border: 'none',
              background: '#4be3a6',
              color: '#0d221c',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Jogar novamente
          </button>
        </ModalViewport>
      )}
    </GameShell>
  );
}
`,
);

writeFile(
  'src/main.tsx',
  `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@galera/ui/safe-area.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`,
);

writeFile(
  'scripts/smoke.mjs',
  `import path from 'node:path';
import { runGameQA } from '@galera/qa';

const gameDir = path.resolve(import.meta.dirname, '..');
const mode = process.env.GALERA_QA_MODE === 'release' ? 'release' : 'smoke';
const outDir = process.env.GALERA_QA_OUT || path.join(gameDir, 'playtest-out');

const report = await runGameQA({
  slug: '${slug}',
  gameDir,
  outDir,
  mode,
  port: Number(process.env.GALERA_QA_PORT || 4189),
});

if (!report.passed) {
  console.error('QA FAILED:', report.failures);
  process.exit(1);
}
console.log('QA PASSED:', { mode: report.mode, viewports: report.viewports.length, artifacts: report.artifacts });
`,
);

console.log(`Scaffolded @galera/${slug} (${engineArg}) at games/${slug}`);
console.log('Next steps: pnpm install && pnpm --filter @galera/' + slug + ' run test && pnpm --filter @galera/' + slug + ' run smoke');
