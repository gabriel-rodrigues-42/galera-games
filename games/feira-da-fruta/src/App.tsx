import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { GameShell, registerGaleraQA } from '@galera/game-kit';
import { GamepadPoller, HapticsEngine, KeyboardController } from '@galera/input';
import {
  Calendar,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FeiraAudio } from './audio/feiraAudio';
import { MANIFEST } from './manifest';
import { FeiraScene } from './phaser/FeiraScene';
import { renderFeiraShareCard, shareFeiraScore } from './share/feiraShare';
import { COMBO_WINDOW_SEC, FeiraSim, type GameMode, type GamePhase, type SimEvent } from './sim/feiraSim';
import { FRUIT_SPECS, getFruitSpec } from './sim/fruits';
import './style.css';

interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  bestScore: number;
  dailyBest: number;
  dailyCode: string;
  nextTier: number;
  highestTierThisRun: number;
  comboCount: number;
  comboRatio: number;
  feverMultiplier: number;
  maxCombo: number;
  shakesLeft: number;
  shakeChargeRatio: number;
}

function makeSnapshot(sim: FeiraSim): HudSnapshot {
  const s = sim.state;
  return {
    phase: s.phase,
    mode: s.mode,
    score: s.score,
    bestScore: s.bestScore,
    dailyBest: s.dailyBest,
    dailyCode: s.dailyCode,
    nextTier: s.nextTier,
    highestTierThisRun: s.highestTierThisRun,
    comboCount: s.comboCount,
    comboRatio: Math.max(0, Math.min(1, s.comboTimer / COMBO_WINDOW_SEC)),
    feverMultiplier: s.feverMultiplier,
    maxCombo: s.maxCombo,
    shakesLeft: s.shakesLeft,
    shakeChargeRatio: s.shakesLeft >= 2 ? 1 : Math.max(0, Math.min(1, s.shakeCharge / 12)),
  };
}

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<FeiraSim | null>(null);
  const audioRef = useRef<FeiraAudio | null>(null);
  const hapticsRef = useRef<HapticsEngine | null>(null);
  const sceneRef = useRef<FeiraScene | null>(null);
  const fpsRef = useRef<number>(60);

  const getSim = useCallback(() => {
    if (simRef.current == null) simRef.current = new FeiraSim();
    return simRef.current;
  }, []);

  const getAudio = useCallback(() => {
    if (audioRef.current == null) audioRef.current = new FeiraAudio();
    return audioRef.current;
  }, []);

  const getHaptics = useCallback(() => {
    if (hapticsRef.current == null) hapticsRef.current = new HapticsEngine();
    return hapticsRef.current;
  }, []);

  const [hud, setHud] = useState<HudSnapshot>(() => makeSnapshot(new FeiraSim()));
  const [muted, setMuted] = useState<boolean>(() => new FeiraAudio().isMuted);
  const [shareNote, setShareNote] = useState<string>('');

  const syncHud = useCallback(() => {
    setHud(makeSnapshot(getSim()));
  }, [getSim]);

  const handleSimEvents = useCallback(
    (events: SimEvent[], forwardVisual = true) => {
      const audio = getAudio();
      const haptics = getHaptics();
      const sim = getSim();

      if (forwardVisual) {
        sceneRef.current?.emitVisualEvents(events);
      }

      for (const ev of events) {
        if (ev.type === 'drop') {
          audio.playDrop(ev.tier);
          haptics.pulse('light');
        } else if (ev.type === 'bounce') {
          audio.playBounce(ev.speed);
        } else if (ev.type === 'merge') {
          audio.playMerge(ev.tier, ev.combo);
          haptics.pulse(ev.combo >= 2 || ev.tier >= 6 ? 'medium' : 'light');
        } else if (ev.type === 'super-safra') {
          audio.playSuperSafra();
          haptics.pulse('success');
        } else if (ev.type === 'new-best-fruit') {
          audio.playNewBestFruit();
          haptics.pulse('success');
        } else if (ev.type === 'shake') {
          audio.playShake();
          haptics.pulse('heavy');
        } else if (ev.type === 'danger-tick') {
          audio.playDangerTick();
        } else if (ev.type === 'gameover') {
          audio.playGameOver();
          haptics.pulse('error');
        }
      }
      audio.updateFeverTempo(sim.state.feverHeat);
      syncHud();
    },
    [getAudio, getHaptics, getSim, syncHud],
  );

  const startRun = useCallback(
    (mode: GameMode = 'normal') => {
      const sim = getSim();
      const audio = getAudio();
      void audio.unlockAndStartMusic();
      sim.start(mode);
      getHaptics().pulse('light');
      setShareNote('');
      syncHud();
    },
    [getAudio, getHaptics, getSim, syncHud],
  );

  const triggerShake = useCallback(() => {
    const sim = getSim();
    void getAudio().unlockAndStartMusic();
    if (sim.triggerShake()) {
      handleSimEvents(sim.drainEvents(), true);
    }
  }, [getAudio, getSim, handleSimEvents]);

  const toggleMute = useCallback(() => {
    const audio = getAudio();
    const next = !audio.isMuted;
    audio.setMuted(next);
    if (!next) {
      void audio.unlockAndStartMusic();
    }
    setMuted(next);
  }, [getAudio]);

  const togglePause = useCallback(() => {
    const sim = getSim();
    if (sim.state.phase === 'playing') {
      sim.setPaused(true);
      syncHud();
    } else if (sim.state.phase === 'paused') {
      sim.setPaused(false);
      syncHud();
    }
  }, [getSim, syncHud]);

  const pauseOnHidden = useCallback(() => {
    const sim = getSim();
    if (sim.state.phase === 'playing') {
      sim.setPaused(true);
      syncHud();
    }
  }, [getSim, syncHud]);

  const handleShare = useCallback(async () => {
    const sim = getSim();
    const outcome = await shareFeiraScore({
      score: sim.state.score,
      bestScore: sim.state.bestScore,
      highestTier: sim.state.highestTierThisRun,
      maxCombo: sim.state.maxCombo,
      mode: sim.state.mode,
      dailyCode: sim.state.dailyCode,
    });
    if (outcome.ok) {
      setShareNote(
        outcome.method === 'whatsapp'
          ? 'Card pronto no WhatsApp!'
          : outcome.method === 'download'
            ? 'Card salvo em PNG!'
            : 'Card compartilhado!',
      );
    } else if (outcome.method === 'cancelled') {
      setShareNote('Compartilhamento cancelado.');
    }
  }, [getSim]);

  useEffect(() => {
    const host = hostRef.current;
    const sim = getSim();
    const audio = getAudio();
    if (!host) return;

    const computeGameSize = () => {
      const cw = Math.max(320, host.clientWidth || window.innerWidth);
      const ch = Math.max(240, host.clientHeight || window.innerHeight);
      const rawDpr =
        typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
          ? window.devicePixelRatio
          : 1;
      const dpr = Math.max(1, Math.min(2.5, rawDpr));
      const maxEdge = dpr > 1.05 ? 2160 : 960;
      const targetW = cw * dpr;
      const targetH = ch * dpr;
      const edge = Math.max(targetW, targetH);
      const scale = edge > maxEdge ? maxEdge / edge : 1;
      return { width: Math.round(targetW * scale), height: Math.round(targetH * scale) };
    };
    const initialSize = computeGameSize();

    const scene = new FeiraScene();
    sceneRef.current = scene;
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: host,
      width: initialSize.width,
      height: initialSize.height,
      backgroundColor: '#2a160c',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      render: {
        antialias: true,
        roundPixels: false,
      },
      scene: [scene],
    });

    const handleWindowResize = () => {
      const next = computeGameSize();
      game.scale.resize(next.width, next.height);
    };
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('orientationchange', handleWindowResize);

    game.scene.start('feira-play', {
      sim,
      onSimEvents: (evs: SimEvent[]) => handleSimEvents(evs, false),
      onPointerAim: (crateX: number) => {
        sim.setAimX(crateX);
      },
      onPointerDrop: (crateX: number) => {
        void audio.unlockAndStartMusic();
        if (sim.drop(crateX)) {
          handleSimEvents(sim.drainEvents(), true);
        }
      },
      onFpsSample: (fps: number) => {
        fpsRef.current = fps;
      },
    });

    const kb = new KeyboardController({
      isPlaying: () => sim.state.phase === 'playing',
      onFirstInteraction: () => {
        void audio.unlockAndStartMusic();
      },
      onAction: (code) => {
        if (code === 'KeyM') {
          toggleMute();
          return;
        }
        if (code === 'KeyP' || code === 'Escape') {
          togglePause();
          return;
        }
        if (sim.state.phase === 'playing') {
          if (code === 'Space' || code === 'Enter' || code === 'ArrowDown' || code === 'KeyS') {
            if (code === 'KeyS') {
              if (sim.triggerShake()) handleSimEvents(sim.drainEvents(), true);
            } else if (sim.drop()) {
              handleSimEvents(sim.drainEvents(), true);
            }
          } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
            if (sim.triggerShake()) handleSimEvents(sim.drainEvents(), true);
          } else if (code === 'KeyR') {
            startRun(sim.state.mode);
          }
        } else if (code === 'KeyR' && (sim.state.phase === 'paused' || sim.state.phase === 'gameover')) {
          startRun(sim.state.mode);
        } else if (
          (code === 'Space' || code === 'Enter') &&
          (sim.state.phase === 'title' || sim.state.phase === 'gameover')
        ) {
          startRun(sim.state.mode);
        }
      },
    });
    const detachKb = kb.attach();
    const gamepad = new GamepadPoller();

    const unregisterQA = registerGaleraQA({
      slug: MANIFEST.slug,
      state: () => ({
        phase: sim.state.phase,
        score: sim.state.score,
        bestScore: sim.state.bestScore,
        elapsedSec: sim.state.elapsedSec,
        dailyCode: sim.state.dailyCode,
        merges: sim.state.mergesThisRun,
        highestTier: sim.state.highestTierThisRun,
        shakesLeft: sim.state.shakesLeft,
      }),
      start: (mode = 'normal') => startRun(mode),
      restart: () => startRun(sim.state.mode),
      stepInput: (input) => {
        sim.step(0.05, input);
        handleSimEvents(sim.drainEvents(), true);
        syncHud();
      },
      triggerGameOver: () => {
        sim.triggerGameOver();
        handleSimEvents(sim.drainEvents(), true);
      },
      fps: () => fpsRef.current,
      seed: () => sim.state.seed,
      audioState: () => audio.state,
      shareCard: async () => {
        const card = renderFeiraShareCard({
          score: sim.state.score,
          bestScore: sim.state.bestScore,
          highestTier: sim.state.highestTierThisRun,
          maxCombo: sim.state.maxCombo,
          mode: sim.state.mode,
          dailyCode: sim.state.dailyCode,
        });
        return Boolean(card && card.width > 0 && card.height > 0);
      },
    });

    let rafId = 0;
    let lastNow = performance.now();
    let uiSyncAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      let dx =
        (kb.held.has('ArrowRight') || kb.held.has('KeyD') ? 1 : 0) -
        (kb.held.has('ArrowLeft') || kb.held.has('KeyA') ? 1 : 0);

      const pad = gamepad.poll();
      if (pad.connected) {
        if (Math.abs(pad.axes[0]) > 0.25) dx = pad.axes[0];
        else if (pad.pressed[9]) dx = -1;
        else if (pad.pressed[10]) dx = 1;
        if (sim.state.phase === 'playing') {
          if (pad.justPressed[0]) {
            void audio.unlockAndStartMusic();
            if (sim.drop()) handleSimEvents(sim.drainEvents(), true);
          }
          if (pad.justPressed[2] || pad.justPressed[3]) {
            if (sim.triggerShake()) handleSimEvents(sim.drainEvents(), true);
          }
          if (pad.justPressed[6]) togglePause();
        } else if (sim.state.phase === 'paused') {
          if (pad.justPressed[0] || pad.justPressed[6]) togglePause();
        } else if (pad.justPressed[0] || pad.justPressed[6]) {
          startRun(sim.state.mode);
        }
      }

      sim.step(dt, { dx });
      const evs = sim.drainEvents();
      if (evs.length > 0) {
        handleSimEvents(evs, true);
      }

      if (sim.state.phase === 'playing') {
        uiSyncAccum += dt;
        if (uiSyncAccum >= 0.12) {
          uiSyncAccum = 0;
          syncHud();
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('orientationchange', handleWindowResize);
      cancelAnimationFrame(rafId);
      detachKb();
      unregisterQA();
      sceneRef.current = null;
      game.destroy(true);
      audio.dispose();
    };
  }, [getAudio, getSim, handleSimEvents, startRun, syncHud, toggleMute, togglePause]);

  const nextSpec = getFruitSpec(hud.nextTier);
  const topRunSpec = getFruitSpec(hud.highestTierThisRun);

  return (
    <GameShell manifest={MANIFEST} onVisibilityHidden={pauseOnHidden}>
      <div className="feira-stage" style={{ backgroundImage: "url('./assets/bg-feira.png')" }}>
        <div ref={hostRef} className="feira-canvas-host" />

        {hud.phase === 'playing' && (
          <div className="feira-hud">
            <div className="feira-hud-top">
              <div className="feira-score-group">
                <div className="feira-pill feira-score-pill">
                  <div className="feira-stat">
                    <span className="feira-stat-label">
                      {hud.mode === 'daily' ? `Dia #${hud.dailyCode}` : 'Pontos'}
                    </span>
                    <span className="feira-stat-value">{hud.score.toLocaleString('pt-BR')}</span>
                  </div>
                  <div className="feira-stat">
                    <span className="feira-stat-label">Recorde</span>
                    <span className="feira-stat-value">{hud.bestScore.toLocaleString('pt-BR')}</span>
                  </div>
                </div>

                {hud.comboCount >= 2 && (
                  <div className="feira-fever-chip">
                    <div className="feira-fever-row">
                      <Sparkles size={13} />
                      <span>
                        FEIRA QUENTE · {hud.comboCount}x ({hud.feverMultiplier}×)
                      </span>
                    </div>
                    <div className="feira-fever-track" aria-hidden="true">
                      <div
                        className="feira-fever-fill"
                        style={{ width: `${Math.round(hud.comboRatio * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="feira-right-controls">
                <div className="feira-pill feira-next-pill" title={`Próxima: ${nextSpec.name}`}>
                  <div className="feira-stat">
                    <span className="feira-stat-label">Próxima</span>
                    <span className="feira-next-name">{nextSpec.name}</span>
                  </div>
                  <img
                    className="feira-next-thumb"
                    src={nextSpec.assetPath}
                    alt={nextSpec.name}
                    width={30}
                    height={30}
                  />
                </div>

                <div className="feira-action-row">
                  <button
                    type="button"
                    className="feira-icon-btn feira-shake-btn"
                    onClick={triggerShake}
                    disabled={hud.shakesLeft <= 0}
                    title="Sacudir Caixote (Tecla S) — recarrega a cada 12 combinações"
                    aria-label="Sacudir Caixote"
                  >
                    <span className="feira-shake-inner">
                      <Sparkles size={14} />
                      <span>Sacudir ({hud.shakesLeft})</span>
                    </span>
                    <span className="feira-shake-charge-track" aria-hidden="true">
                      <span
                        className="feira-shake-charge-fill"
                        style={{ width: `${Math.round(hud.shakeChargeRatio * 100)}%` }}
                      />
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`feira-icon-btn${muted ? ' is-muted' : ' is-sound-on'}`}
                    onClick={toggleMute}
                    aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                  >
                    {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <button type="button" className="feira-icon-btn" onClick={togglePause} aria-label="Pausar">
                    <Pause size={16} />
                  </button>
                </div>
              </div>
            </div>

            <div className="feira-ladder" aria-label="Evolução das frutas">
              {FRUIT_SPECS.map((spec, idx) => {
                const reached = spec.tier <= hud.highestTierThisRun;
                const isMax = spec.tier === hud.highestTierThisRun;
                return (
                  <Fragment key={spec.id}>
                    <img
                      src={spec.assetPath}
                      alt={spec.name}
                      title={spec.name}
                      className={`feira-ladder-item${reached ? ' is-reached' : ''}${isMax ? ' is-current-max' : ''}`}
                    />
                    {idx < FRUIT_SPECS.length - 1 && (
                      <ChevronRight className="feira-ladder-sep" size={11} aria-hidden="true" />
                    )}
                  </Fragment>
                );
              })}
            </div>
          </div>
        )}

        {hud.phase === 'title' && (
          <div className="feira-modal-backdrop" role="dialog" aria-modal="true" aria-label="Feira da Fruta">
            <div className="feira-modal-card">
              <div className="feira-awning-bar" />
              <div className="feira-modal-body">
                <span className="feira-kicker">Galera Games · Feira Livre</span>
                <h1 className="feira-title">Feira da Fruta!</h1>
                <p className="feira-subtitle">
                  Combine frutas brasileiras no caixote, acione combos Feira Quente e chegue à Jaca Gigante!
                </p>

                <div className="feira-fruit-showcase" aria-hidden="true">
                  {[0, 2, 5, 6, 9, 10].map((tier) => (
                    <img key={tier} src={FRUIT_SPECS[tier].assetPath} alt="" />
                  ))}
                </div>

                <div className="feira-btn-stack" data-menu>
                  <button
                    type="button"
                    className="feira-btn feira-btn-primary"
                    onClick={() => startRun('normal')}
                  >
                    <Play size={18} />
                    <span>Jogar Agora</span>
                  </button>
                  <button
                    type="button"
                    className="feira-btn feira-btn-daily"
                    onClick={() => startRun('daily')}
                  >
                    <Calendar size={17} />
                    <span>Feira do Dia #{hud.dailyCode}</span>
                  </button>
                </div>

                {hud.bestScore > 0 && (
                  <p style={{ margin: '10px 0 0', fontSize: 12, color: '#fed7aa', fontWeight: 700 }}>
                    Recorde: {hud.bestScore.toLocaleString('pt-BR')} pts
                    {hud.dailyBest > 0 ? ` · Hoje: ${hud.dailyBest.toLocaleString('pt-BR')}` : ''}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'paused' && (
          <div className="feira-modal-backdrop" role="dialog" aria-modal="true" aria-label="Pausa">
            <div className="feira-modal-card">
              <div className="feira-awning-bar" />
              <div className="feira-modal-body">
                <span className="feira-kicker">Pausa na Barraca</span>
                <h2 className="feira-title" style={{ fontSize: 28 }}>
                  Jogo Pausado
                </h2>
                <p className="feira-subtitle">
                  Pontuação atual: {hud.score.toLocaleString('pt-BR')} pts · Maior fruta: {topRunSpec.name}
                </p>
                <div className="feira-btn-stack" data-menu>
                  <button type="button" className="feira-btn feira-btn-primary" onClick={togglePause}>
                    <Play size={17} />
                    <span>Continuar</span>
                  </button>
                  <button
                    type="button"
                    className="feira-btn feira-btn-ghost"
                    onClick={() => startRun(hud.mode)}
                  >
                    <RotateCcw size={16} />
                    <span>Reiniciar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'gameover' && (
          <div className="feira-modal-backdrop" role="dialog" aria-modal="true" aria-label="Fim da Feira">
            <div className="feira-modal-card">
              <div className="feira-awning-bar" />
              <div className="feira-modal-body">
                <span className="feira-kicker">
                  {hud.mode === 'daily' ? `Feira do Dia #${hud.dailyCode}` : 'Caixote Cheio!'}
                </span>
                <h2 className="feira-title" style={{ fontSize: 28 }}>
                  Fim da Feira!
                </h2>

                <div className="feira-gameover-grid">
                  <div className="feira-gameover-box">
                    <span className="feira-stat-label">Pontos</span>
                    <div className="feira-stat-value" style={{ fontSize: 18 }}>
                      {hud.score.toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div className="feira-gameover-box">
                    <span className="feira-stat-label">Recorde</span>
                    <div className="feira-stat-value" style={{ fontSize: 18 }}>
                      {hud.bestScore.toLocaleString('pt-BR')}
                    </div>
                  </div>
                  <div className="feira-gameover-box">
                    <span className="feira-stat-label">Maior Fruta</span>
                    <div className="feira-gameover-fruit">
                      <img src={topRunSpec.assetPath} alt={topRunSpec.name} width={22} height={22} />
                      <span>{topRunSpec.name}</span>
                    </div>
                  </div>
                </div>

                <div className="feira-btn-stack" data-menu>
                  <button
                    type="button"
                    className="feira-btn feira-btn-primary"
                    onClick={() => startRun(hud.mode)}
                  >
                    <RotateCcw size={17} />
                    <span>Jogar de Novo</span>
                  </button>
                  <div className="feira-btn-row">
                    <button type="button" className="feira-btn feira-btn-daily" onClick={handleShare}>
                      <Share2 size={16} />
                      <span>Compartilhar Card</span>
                    </button>
                    <button
                      type="button"
                      className="feira-btn feira-btn-ghost"
                      onClick={() => startRun(hud.mode === 'daily' ? 'normal' : 'daily')}
                    >
                      <Calendar size={16} />
                      <span>{hud.mode === 'daily' ? 'Clássico' : 'Diário'}</span>
                    </button>
                  </div>
                </div>

                {shareNote && <div className="feira-share-feedback">{shareNote}</div>}
              </div>
            </div>
          </div>
        )}
      </div>
    </GameShell>
  );
}
