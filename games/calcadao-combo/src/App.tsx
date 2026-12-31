import { useCallback, useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { GameShell, registerGaleraQA } from '@galera/game-kit';
import { GamepadPoller, HapticsEngine, KeyboardController } from '@galera/input';
import {
  Calendar,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from 'lucide-react';
import { CalcadaoAudio } from './audio/calcadaoAudio';
import { MANIFEST } from './manifest';
import { CalcadaoScene } from './phaser/CalcadaoScene';
import { applyOrientationResize, computeGameSize } from './phaser/layoutMath';
import { renderCalcadaoShareCard, shareCalcadaoScore } from './share/calcadaoShare';
import {
  BRISA_LINES_PER_CHARGE,
  BRISA_MAX_CHARGES,
  CalcadaoSim,
  STREAK_WINDOW_MOVES,
  type GameMode,
  type GamePhase,
  type SimEvent,
} from './sim/calcadaoSim';
import './style.css';

interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  bestScore: number;
  dailyBest: number;
  dailyCode: string;
  streak: number;
  maxStreak: number;
  streakMovesLeft: number;
  totalLinesCleared: number;
  ondaPerfeitaCount: number;
  brisaCharges: number;
  brisaLineProgress: number;
  pendingOndaReward: boolean;
}

function makeSnapshot(sim: CalcadaoSim): HudSnapshot {
  const s = sim.state;
  return {
    phase: s.phase,
    mode: s.mode,
    score: s.score,
    bestScore: s.bestScore,
    dailyBest: s.dailyBest,
    dailyCode: s.dailyCode,
    streak: s.streak,
    maxStreak: s.maxStreak,
    streakMovesLeft: s.streakMovesLeft,
    totalLinesCleared: s.totalLinesCleared,
    ondaPerfeitaCount: s.ondaPerfeitaCount,
    brisaCharges: s.brisaCharges,
    brisaLineProgress: s.brisaLineProgress,
    pendingOndaReward: s.pendingOndaReward,
  };
}

function formatHudScore(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  if (value < 100_000) return Math.floor(value).toLocaleString('pt-BR');
  if (value < 1_000_000) {
    return `${(Math.floor(value / 100) / 10).toFixed(1).replace('.', ',')}k`;
  }
  if (value < 100_000_000) {
    return `${(Math.floor(value / 100_000) / 10).toFixed(1).replace('.', ',')}M`;
  }
  return `${Math.floor(value / 1_000_000)}M`;
}

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<CalcadaoSim | null>(null);
  const audioRef = useRef<CalcadaoAudio | null>(null);
  const hapticsRef = useRef<HapticsEngine | null>(null);
  const sceneRef = useRef<CalcadaoScene | null>(null);
  const fpsRef = useRef<number>(60);
  const elapsedRef = useRef<number>(0);

  const getSim = useCallback(() => {
    if (simRef.current == null) simRef.current = new CalcadaoSim();
    return simRef.current;
  }, []);

  const getAudio = useCallback(() => {
    if (audioRef.current == null) audioRef.current = new CalcadaoAudio();
    return audioRef.current;
  }, []);

  const getHaptics = useCallback(() => {
    if (hapticsRef.current == null) hapticsRef.current = new HapticsEngine();
    return hapticsRef.current;
  }, []);

  const [hud, setHud] = useState<HudSnapshot>(() => makeSnapshot(new CalcadaoSim()));
  const [muted, setMuted] = useState<boolean>(() => new CalcadaoAudio().isMuted);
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
        if (ev.type === 'place') {
          audio.playPlace(ev.cells.length, ev.isOnda);
          haptics.pulse('light');
        } else if (ev.type === 'clear') {
          audio.playLineClear(ev.totalLines, ev.streak, ev.isOndaPerfeita, ev.isBoardClear);
          haptics.pulse(ev.isOndaPerfeita || ev.isBoardClear || ev.totalLines >= 2 ? 'success' : 'medium');
        } else if (ev.type === 'brisa') {
          audio.playBrisa();
          haptics.pulse('medium');
        } else if (ev.type === 'tray-refill') {
          audio.playTrayRefill();
        } else if (ev.type === 'invalid-place') {
          audio.playInvalid();
          haptics.pulse('light');
        } else if (ev.type === 'new-best') {
          audio.playNewBest();
          haptics.pulse('success');
        } else if (ev.type === 'gameover') {
          audio.playGameOver();
          haptics.pulse('error');
        }
      }

      audio.updateStreakTempo(sim.state.streak);
      syncHud();
    },
    [getAudio, getHaptics, getSim, syncHud],
  );

  const startRun = useCallback(
    (mode: GameMode = 'normal') => {
      const sim = getSim();
      const audio = getAudio();
      void audio.unlockAndStartMusic();
      const events = sim.start(mode);
      elapsedRef.current = 0;
      sceneRef.current?.resetTransientState();
      sceneRef.current?.syncVisualsFromState(true);
      handleSimEvents(events, false);
      getHaptics().pulse('light');
      setShareNote('');
      syncHud();
    },
    [getAudio, getHaptics, getSim, handleSimEvents, syncHud],
  );

  const triggerBrisa = useCallback(() => {
    const sim = getSim();
    void getAudio().unlockAndStartMusic();
    sceneRef.current?.cancelDrag();
    const events = sim.useBrisaDoMar();
    if (events.length > 0) {
      handleSimEvents(events, true);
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
    sim.togglePause();
    if (sim.state.phase !== 'playing') {
      sceneRef.current?.cancelDrag();
    }
    sceneRef.current?.syncVisualsFromState(false);
    syncHud();
  }, [getSim, syncHud]);

  const pauseOnHidden = useCallback(() => {
    const sim = getSim();
    getAudio().pauseMusic();
    if (sim.state.phase === 'playing') {
      sim.pause();
      sceneRef.current?.cancelDrag();
      sceneRef.current?.syncVisualsFromState(false);
      syncHud();
    }
  }, [getAudio, getSim, syncHud]);

  const handleShare = useCallback(async () => {
    const sim = getSim();
    const outcome = await shareCalcadaoScore({
      score: sim.state.score,
      bestScore: sim.state.bestScore,
      maxStreak: sim.state.maxStreak,
      totalLinesCleared: sim.state.totalLinesCleared,
      ondaPerfeitaCount: sim.state.ondaPerfeitaCount,
      mode: sim.state.mode,
      dailyCode: sim.state.dailyCode,
      board: sim.state.board,
    });
    if (outcome.ok) {
      setShareNote(
        outcome.method === 'whatsapp'
          ? 'Card pronto no WhatsApp!'
          : outcome.method === 'download'
            ? 'Mosaico salvo em PNG!'
            : 'Mosaico compartilhado!',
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

    const getCurrentGameSize = () =>
      computeGameSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
    let currentGameSize = getCurrentGameSize();

    const scene = new CalcadaoScene(sim, {
      onSimEvents: (evs) => {
        void audio.unlockAndStartMusic();
        handleSimEvents(evs, false);
      },
      onHudSync: syncHud,
      onPickupSound: () => {
        void audio.unlockAndStartMusic();
        audio.playPickup();
      },
      onFpsSample: (fps) => {
        fpsRef.current = fps;
      },
    });
    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: host,
      width: currentGameSize.width,
      height: currentGameSize.height,
      backgroundColor: '#0c2330',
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
      currentGameSize = applyOrientationResize(game.scale, currentGameSize, getCurrentGameSize());
    };
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('orientationchange', handleWindowResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleWindowResize) : null;
    resizeObserver?.observe(host);

    const placeAtCursorOrNearest = () => {
      const slot = sim.state.selectedSlot;
      const piece = sim.state.tray[slot];
      if (!piece) {
        handleSimEvents([{ type: 'invalid-place' }], true);
        return;
      }
      const near = sim.findNearestValidPlacement(slot, sim.state.cursorRow, sim.state.cursorCol, 8);
      if (near) {
        sim.setCursor(near.row, near.col);
        const events = sim.placePiece(slot, near.row, near.col);
        handleSimEvents(events, true);
      } else {
        // Selected tray piece is blocked — emit clear feedback without silently placing another piece
        handleSimEvents([{ type: 'invalid-place' }], true);
      }
    };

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
          if (code === 'Digit1') {
            sim.selectSlot(0);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          } else if (code === 'Digit2') {
            sim.selectSlot(1);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          } else if (code === 'Digit3') {
            sim.selectSlot(2);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          } else if (code === 'KeyQ') {
            sim.cycleSelectedSlot(-1);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          } else if (code === 'KeyE') {
            sim.cycleSelectedSlot(1);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          } else if (code === 'ArrowUp' || code === 'KeyW') {
            sim.moveCursor(-1, 0);
            sceneRef.current?.syncVisualsFromState(false);
          } else if (code === 'ArrowDown' || code === 'KeyS') {
            sim.moveCursor(1, 0);
            sceneRef.current?.syncVisualsFromState(false);
          } else if (code === 'ArrowLeft' || code === 'KeyA') {
            sim.moveCursor(0, -1);
            sceneRef.current?.syncVisualsFromState(false);
          } else if (code === 'ArrowRight' || code === 'KeyD') {
            sim.moveCursor(0, 1);
            sceneRef.current?.syncVisualsFromState(false);
          } else if (code === 'Space' || code === 'Enter') {
            placeAtCursorOrNearest();
          } else if (code === 'KeyB' || code === 'ShiftLeft' || code === 'ShiftRight') {
            triggerBrisa();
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
        elapsedSec: Number(elapsedRef.current.toFixed(2)),
        dailyCode: sim.state.dailyCode,
        streak: sim.state.streak,
        linesCleared: sim.state.totalLinesCleared,
        ondaPerfeitaCount: sim.state.ondaPerfeitaCount,
        brisaCharges: sim.state.brisaCharges,
      }),
      start: (mode = 'normal') => startRun(mode),
      restart: () => startRun(sim.state.mode),
      stepInput: (input) => {
        const prevPhase = sim.state.phase;
        const events = sim.stepInput(input);
        const startedNewRun = prevPhase !== 'playing' && sim.state.phase === 'playing';
        if (startedNewRun) {
          elapsedRef.current = 0;
          sceneRef.current?.resetTransientState();
          sceneRef.current?.syncVisualsFromState(true);
        }
        handleSimEvents(events, !startedNewRun);
      },
      triggerGameOver: () => {
        const events = sim.triggerGameOver();
        handleSimEvents(events, true);
      },
      fps: () => fpsRef.current,
      seed: () => sim.state.seed,
      audioState: () => audio.state,
      shareCard: async () => {
        const card = renderCalcadaoShareCard({
          score: sim.state.score,
          bestScore: sim.state.bestScore,
          maxStreak: sim.state.maxStreak,
          totalLinesCleared: sim.state.totalLinesCleared,
          ondaPerfeitaCount: sim.state.ondaPerfeitaCount,
          mode: sim.state.mode,
          dailyCode: sim.state.dailyCode,
          board: sim.state.board,
        });
        return Boolean(card && card.width > 0 && card.height > 0);
      },
    });

    let rafId = 0;
    let padMoveCooldown = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      const rawDt = (now - lastNow) / 1000;
      const dt = Number.isFinite(rawDt) ? Math.min(0.05, Math.max(0.001, rawDt)) : 0.016;
      lastNow = now;
      if (sim.state.phase === 'playing') {
        elapsedRef.current += dt;
      }
      if (padMoveCooldown > 0) padMoveCooldown -= dt;

      const pad = gamepad.poll();
      if (pad.connected) {
        if (sim.state.phase === 'playing') {
          if (padMoveCooldown <= 0) {
            const dx =
              Math.abs(pad.axes[0]) > 0.4
                ? Math.sign(pad.axes[0])
                : (pad.pressed[10] ? 1 : 0) - (pad.pressed[9] ? 1 : 0);
            const dy =
              Math.abs(pad.axes[1]) > 0.4
                ? Math.sign(pad.axes[1])
                : (pad.pressed[8] ? 1 : 0) - (pad.pressed[7] ? 1 : 0);
            if (dx !== 0 || dy !== 0) {
              sim.moveCursor(dy, dx);
              sceneRef.current?.syncVisualsFromState(false);
              padMoveCooldown = 0.14;
            }
          }
          if (pad.justPressed[4]) {
            sim.cycleSelectedSlot(-1);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          }
          if (pad.justPressed[5]) {
            sim.cycleSelectedSlot(1);
            sceneRef.current?.syncVisualsFromState(false);
            syncHud();
          }
          if (pad.justPressed[0]) {
            void audio.unlockAndStartMusic();
            placeAtCursorOrNearest();
          }
          if (pad.justPressed[2] || pad.justPressed[3]) {
            triggerBrisa();
          }
          if (pad.justPressed[6]) togglePause();
        } else if (sim.state.phase === 'paused') {
          if (pad.justPressed[0] || pad.justPressed[6]) togglePause();
        } else if (pad.justPressed[0] || pad.justPressed[6]) {
          startRun(sim.state.mode);
        }
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('orientationchange', handleWindowResize);
      resizeObserver?.disconnect();
      cancelAnimationFrame(rafId);
      detachKb();
      unregisterQA();
      sceneRef.current = null;
      game.destroy(true);
      audio.dispose();
    };
  }, [getAudio, getSim, handleSimEvents, startRun, syncHud, toggleMute, togglePause, triggerBrisa]);

  return (
    <GameShell manifest={MANIFEST} onVisibilityHidden={pauseOnHidden}>
      <div className="calcadao-stage">
        <div ref={hostRef} className="calcadao-canvas-host" />

        {hud.phase === 'playing' && (
          <div className="calcadao-hud">
            <div className="calcadao-hud-top">
              <div className="calcadao-pill calcadao-score-pill">
                <div className="calcadao-stat">
                  <span className="calcadao-label">
                    {hud.mode === 'daily' ? `Dia #${hud.dailyCode}` : 'Pontos'}
                  </span>
                  <span className="calcadao-value">{formatHudScore(hud.score)}</span>
                </div>
                <div className="calcadao-divider" />
                <div className="calcadao-stat">
                  <span className="calcadao-label">Recorde</span>
                  <span className="calcadao-value calcadao-value-muted">{formatHudScore(hud.bestScore)}</span>
                </div>
              </div>

              <div className="calcadao-pill calcadao-streak-pill">
                <div className="calcadao-streak-row">
                  <Waves size={15} className="calcadao-icon-wave" />
                  <span className="calcadao-streak-text">
                    {hud.streak > 0 ? `Seq. ${hud.streak}×` : `Linhas ${hud.totalLinesCleared}`}
                  </span>
                  {hud.streak > 0 && (
                    <span className="calcadao-pips" aria-label="Jogadas restantes da sequência">
                      {Array.from({ length: STREAK_WINDOW_MOVES }, (_, i) => (
                        <span key={i} className={`calcadao-pip ${i < hud.streakMovesLeft ? 'active' : ''}`} />
                      ))}
                    </span>
                  )}
                </div>
              </div>

              <div className="calcadao-actions">
                <button
                  type="button"
                  className={`calcadao-btn calcadao-brisa-btn ${hud.brisaCharges > 0 ? 'ready' : ''}`}
                  onClick={triggerBrisa}
                  disabled={hud.brisaCharges <= 0}
                  aria-label="Brisa do Mar — renovar peças da bandeja"
                  title={`Brisa do Mar (${hud.brisaCharges}/${BRISA_MAX_CHARGES}) — recarrega a cada ${BRISA_LINES_PER_CHARGE} linhas`}
                >
                  <Wind size={15} />
                  <span className="calcadao-brisa-label">Brisa</span>
                  <span>{hud.brisaCharges}</span>
                </button>
                <button
                  type="button"
                  className="calcadao-icon-btn"
                  onClick={toggleMute}
                  aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                >
                  {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
                <button
                  type="button"
                  className="calcadao-icon-btn"
                  onClick={togglePause}
                  aria-label="Pausar jogo"
                >
                  <Pause size={17} />
                </button>
              </div>
            </div>
            {hud.pendingOndaReward && (
              <div className="calcadao-onda-subrow">
                <span className="calcadao-onda-chip">
                  <Sparkles size={12} /> Pedra Onda na próxima bandeja
                </span>
              </div>
            )}
          </div>
        )}

        {hud.phase === 'title' && (
          <div className="calcadao-overlay">
            <div className="calcadao-card calcadao-title-card" role="dialog" aria-label="Calçadão Combo">
              <div className="calcadao-hero-frame">
                <img
                  src="assets/portal-card.png"
                  alt="Calçadão Combo — Mosaico de Copacabana"
                  className="calcadao-hero-art"
                />
                <div className="calcadao-hero-badge">
                  <Waves size={12} /> COPACABANA · GALERA GAMES
                </div>
              </div>
              <div className="calcadao-title-body">
                <div className="calcadao-title-head">
                  <img src="assets/icon-512.png" alt="" className="calcadao-emblem" />
                  <div className="calcadao-title-copy">
                    <h1 className="calcadao-title">Calçadão Combo</h1>
                    <p className="calcadao-subtitle">
                      Encaixe pedras portuguesas no 8×8 e feche linhas + colunas para disparar a{' '}
                      <strong>Onda Perfeita ×2</strong>!
                    </p>
                  </div>
                </div>

                <div className="calcadao-cta-row">
                  <button
                    type="button"
                    className="calcadao-cta calcadao-cta-primary"
                    onClick={() => startRun('normal')}
                  >
                    <Play size={18} /> Jogar Clássico
                  </button>
                  <button
                    type="button"
                    className="calcadao-cta calcadao-cta-daily"
                    onClick={() => startRun('daily')}
                  >
                    <Calendar size={17} /> Diário #{hud.dailyCode}
                  </button>
                </div>

                <div className="calcadao-meta-row">
                  <span>Recorde: {hud.bestScore.toLocaleString('pt-BR')}</span>
                  <span>·</span>
                  <span>Hoje: {hud.dailyBest.toLocaleString('pt-BR')}</span>
                  <span>·</span>
                  <span>Arraste, toque ou 1–3 + Setas + Espaço</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'paused' && (
          <div className="calcadao-overlay">
            <div className="calcadao-card calcadao-modal-card" role="dialog" aria-label="Jogo Pausado">
              <h2 className="calcadao-modal-title">Pausa no Calçadão</h2>
              <p className="calcadao-modal-stat">
                {hud.score.toLocaleString('pt-BR')} pts · {hud.totalLinesCleared} linhas ·{' '}
                {hud.ondaPerfeitaCount} Ondas Perfeitas
              </p>
              <div className="calcadao-cta-row">
                <button type="button" className="calcadao-cta calcadao-cta-primary" onClick={togglePause}>
                  <Play size={17} /> Continuar
                </button>
                <button
                  type="button"
                  className="calcadao-cta calcadao-cta-secondary"
                  onClick={() => startRun(hud.mode)}
                >
                  <RotateCcw size={16} /> Reiniciar
                </button>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'gameover' && (
          <div className="calcadao-overlay">
            <div className="calcadao-card calcadao-modal-card" role="dialog" aria-label="Fim de Jogo">
              <div className="calcadao-badge">
                {hud.mode === 'daily' ? `CALÇADÃO DO DIA #${hud.dailyCode}` : 'FIM DO MOSAICO'}
              </div>
              <h2 className="calcadao-gameover-score">{hud.score.toLocaleString('pt-BR')}</h2>
              <div className="calcadao-stats-grid">
                <div className="calcadao-stat-box">
                  <span className="calcadao-label">Recorde</span>
                  <strong>{hud.bestScore.toLocaleString('pt-BR')}</strong>
                </div>
                <div className="calcadao-stat-box">
                  <span className="calcadao-label">Linhas</span>
                  <strong>{hud.totalLinesCleared}</strong>
                </div>
                <div className="calcadao-stat-box">
                  <span className="calcadao-label">Seq. Máx</span>
                  <strong>{Math.max(1, hud.maxStreak)}×</strong>
                </div>
                <div className="calcadao-stat-box">
                  <span className="calcadao-label">Ondas ×2</span>
                  <strong>{hud.ondaPerfeitaCount}</strong>
                </div>
              </div>

              <div className="calcadao-cta-row">
                <button
                  type="button"
                  className="calcadao-cta calcadao-cta-primary"
                  onClick={() => startRun(hud.mode)}
                >
                  <RotateCcw size={17} /> Jogar Novamente
                </button>
                <button type="button" className="calcadao-cta calcadao-cta-daily" onClick={handleShare}>
                  <Share2 size={16} /> Compartilhar
                </button>
              </div>
              {shareNote && <p className="calcadao-share-note">{shareNote}</p>}
            </div>
          </div>
        )}
      </div>
    </GameShell>
  );
}
