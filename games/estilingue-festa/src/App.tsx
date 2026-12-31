import { isQueryMuted } from '@galera/audio';
import { GameShell, registerGaleraQA } from '@galera/game-kit';
import { cycleMenuFocus, GamepadPoller, HapticsEngine } from '@galera/input';
import {
  Calendar,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QuermesseAudio } from './audio/quermesseAudio';
import { MANIFEST } from './manifest';
import { renderQuermesseShareCanvas, shareQuermesseResult } from './share/quermesseShare';
import { QuermesseSim, type GameMode, type GamePhase, type SimEvent } from './sim/gameSim';
import { SAVE_KEY } from './sim/save';
import { AMMO_SPECS, type AmmoKind } from './sim/stages';
import { createStageFxState, QuermesseStage, type StageFxState } from './three/QuermesseStage';

interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  bestScore: number;
  dailyBest: number;
  dailyCode: string;
  stageIndex: number;
  stageName: string;
  stageShortName: string;
  windX: number;
  targetsRemaining: number;
  targetsTotal: number;
  projectedStars: number;
  totalStars: number;
  stagesCleared: number;
  pinatasPoppedRun: number;
  pinataPoppedStage: boolean;
  displayAmmo: AmmoKind;
  ammoRemaining: AmmoKind[];
  isLastShot: boolean;
  canSpecial: boolean;
  lastClearStars: number;
  lastClearBonus: number;
  lastClearCombo: boolean;
  runOutcome: 'ongoing' | 'cleared_daily' | 'out_of_ammo';
}

function readSnapshot(sim: QuermesseSim): HudSnapshot {
  const s = sim.state;
  const inFlight = s.projectiles.find((p) => p.active);
  const displayAmmo: AmmoKind = inFlight?.kind ?? s.activeAmmo ?? s.lastLaunchedAmmo;
  const isLastShot = s.ammoRemaining.length === 0;
  return {
    phase: s.phase,
    mode: s.mode,
    score: s.score,
    bestScore: s.bestScore,
    dailyBest: s.dailyBest,
    dailyCode: s.dailyCode,
    stageIndex: s.stage.index,
    stageName: s.stage.name,
    stageShortName: s.stage.shortName,
    windX: s.stage.windX,
    targetsRemaining: s.targetsRemaining,
    targetsTotal: s.targetsTotal,
    projectedStars: sim.projectedStars(),
    totalStars: s.totalStars,
    stagesCleared: s.stagesCleared,
    pinatasPoppedRun: s.pinatasPoppedRun,
    pinataPoppedStage: s.pinata.popped,
    displayAmmo,
    ammoRemaining: [...s.ammoRemaining],
    isLastShot,
    canSpecial: sim.hasActiveSpecialCandidate(),
    lastClearStars: s.lastClear?.stars ?? 0,
    lastClearBonus: (s.lastClear?.shotBonus ?? 0) + (s.lastClear?.pinataBonus ?? 0),
    lastClearCombo: s.lastClear?.comboQuermesse ?? false,
    runOutcome: s.runOutcome,
  };
}

export function App() {
  const sim = useMemo(() => new QuermesseSim(), []);
  const audioRef = useRef<QuermesseAudio | null>(null);
  const mountedRef = useRef(true);
  const haptics = useMemo(() => new HapticsEngine(), []);
  const gamepad = useMemo(() => new GamepadPoller(), []);

  const getAudio = useCallback((): QuermesseAudio => {
    if (!audioRef.current || audioRef.current.isDisposed) {
      audioRef.current = new QuermesseAudio();
    }
    return audioRef.current;
  }, []);

  const fxRef = useRef<StageFxState>(createStageFxState());
  const pendingEventsRef = useRef<SimEvent[]>([]);
  const fpsRef = useRef(60);
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    baseYaw: number;
    basePitch: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    baseYaw: 0,
    basePitch: 0.08,
    moved: false,
  });

  const [hud, setHud] = useState<HudSnapshot>(() => readSnapshot(sim));
  const [muted, setMuted] = useState(() => isQueryMuted());
  const [shareStatus, setShareStatus] = useState<string>('');
  const [bannerText, setBannerText] = useState<string>('');
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hudPhaseRef = useRef<GamePhase>(sim.state.phase);

  const syncHud = useCallback(() => {
    hudPhaseRef.current = sim.state.phase;
    setHud(readSnapshot(sim));
  }, [sim]);

  const clearBanner = useCallback(() => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setBannerText('');
  }, []);

  const flashBanner = useCallback((text: string) => {
    setBannerText(text);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => {
      bannerTimerRef.current = null;
      setBannerText('');
    }, 1800);
  }, []);

  const handleSimEvents = useCallback(
    (events: SimEvent[]) => {
      if (events.length === 0) return;
      const audio = getAudio();
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'launch') {
          audio.playLaunch(ev.kind);
          haptics.pulse('light');
        } else if (ev.type === 'special') {
          audio.playSpecial(ev.kind);
          haptics.pulse('medium');
          flashBanner(`${AMMO_SPECS[ev.kind].specialName.toUpperCase()}!`);
        } else if (ev.type === 'impact') {
          audio.playImpact(ev.kind, ev.intensity);
        } else if (ev.type === 'explosion') {
          audio.playExplosion();
          haptics.pulse('heavy');
        } else if (ev.type === 'knockdown') {
          audio.playKnockdown(sim.state.comboCount);
        } else if (ev.type === 'pinata-pop') {
          audio.playPinataPop();
          haptics.pulse('success');
          flashBanner('PIÑATA! +750');
        } else if (ev.type === 'stage-clear') {
          audio.playStageClear(ev.summary.comboQuermesse);
          haptics.pulse('success');
          flashBanner(
            ev.summary.comboQuermesse
              ? 'COMBO QUERMESSE! +500'
              : `BARRACA LIMPA! ${'★'.repeat(ev.summary.stars)}`,
          );
        } else if (ev.type === 'gameover') {
          if (ev.victory) {
            audio.playStageClear(true);
            haptics.pulse('success');
          } else {
            audio.playGameOver();
            haptics.pulse('error');
          }
        }
      }
      syncHud();
    },
    [flashBanner, getAudio, haptics, sim, syncHud],
  );

  const emitEvents = useCallback(
    (events: SimEvent[]) => {
      if (events.length === 0) return;
      pendingEventsRef.current.push(...events);
      handleSimEvents(events);
    },
    [handleSimEvents],
  );

  const ensureAudioReady = useCallback(() => {
    const audio = getAudio();
    void audio.unlock().then((ok) => {
      if (ok && mountedRef.current && !audio.isDisposed && sim.state.phase === 'playing') {
        audio.startForroGroove(1);
      }
    });
  }, [getAudio, sim]);

  const resetUiRefs = useCallback(() => {
    dragRef.current.pointerId = null;
    dragRef.current.moved = false;
    pendingEventsRef.current.length = 0;
    fxRef.current = createStageFxState();
    clearBanner();
    setShareStatus('');
  }, [clearBanner]);

  const startGame = useCallback(
    (mode: GameMode) => {
      resetUiRefs();
      sim.start(mode);
      syncHud();
      const audio = getAudio();
      void audio.unlock().then((ok) => {
        if (ok && mountedRef.current && !audio.isDisposed) {
          audio.startForroGroove(1);
        }
      });
    },
    [getAudio, resetUiRefs, sim, syncHud],
  );

  const restartGame = useCallback(() => {
    resetUiRefs();
    sim.restart();
    syncHud();
    ensureAudioReady();
  }, [ensureAudioReady, resetUiRefs, sim, syncHud]);

  const toggleMute = useCallback(() => {
    const audio = getAudio();
    const next = !audio.isMuted;
    audio.setMuted(next);
    setMuted(next);
    if (!next) {
      ensureAudioReady();
    } else {
      audio.stopGroove();
    }
  }, [ensureAudioReady, getAudio]);

  const togglePause = useCallback(() => {
    dragRef.current.pointerId = null;
    if (sim.state.phase === 'paused') {
      sim.resume();
    } else {
      sim.pause();
    }
    syncHud();
  }, [sim, syncHud]);

  const handleShare = useCallback(async () => {
    const s = sim.state;
    const outcome = await shareQuermesseResult({
      score: s.score,
      stars: s.totalStars,
      stagesCleared: s.stagesCleared,
      pinatasPopped: s.pinatasPoppedRun,
      mode: s.mode,
      dailyCode: s.dailyCode,
    });
    if (outcome.ok) {
      setShareStatus(outcome.method === 'whatsapp' ? 'Abrindo WhatsApp...' : 'Cartão pronto!');
    } else if (outcome.method === 'cancelled') {
      setShareStatus('Envio cancelado');
    } else {
      setShareStatus('Não foi possível compartilhar');
    }
  }, [sim]);

  // Light periodic HUD sync (also catches any phase drift cleanly)
  useEffect(() => {
    const timer = setInterval(() => {
      if (
        sim.state.phase === 'playing' ||
        sim.state.phase === 'stage_clear' ||
        sim.state.phase !== hudPhaseRef.current
      ) {
        syncHud();
      }
    }, 160);
    return () => clearInterval(timer);
  }, [sim, syncHud]);

  // StrictMode-safe audio lifecycle, durable save hydration, and cross-tab storage synchronization
  useEffect(() => {
    mountedRef.current = true;
    const currentAudio = getAudio();
    setMuted(currentAudio.isMuted);
    void sim.hydrateDurableSave().then(() => {
      if (mountedRef.current) syncHud();
    });

    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === SAVE_KEY) {
        sim.syncFromStorage();
        syncHud();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('storage', onStorage);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, [getAudio, sim, syncHud]);

  // Deterministic window.__galeraQA contract
  useEffect(() => {
    return registerGaleraQA({
      slug: MANIFEST.slug,
      state: () => ({
        phase: sim.state.phase === 'stage_clear' ? 'playing' : sim.state.phase,
        score: sim.state.score,
        bestScore: sim.state.bestScore,
        elapsedSec: Number(sim.state.elapsedSec.toFixed(2)),
        entities: sim.state.blocks.filter((b) => !b.destroyed).length + sim.state.projectiles.length,
        dailyCode: sim.state.dailyCode,
        extra: {
          stage: sim.state.stage.index,
          targetsRemaining: sim.state.targetsRemaining,
          totalStars: sim.state.totalStars,
          pinatasPopped: sim.state.pinatasPoppedRun,
        },
      }),
      start: (mode = 'normal') => {
        startGame(mode);
      },
      restart: () => {
        restartGame();
      },
      stepInput: (input) => {
        emitEvents(sim.stepInput(input));
        syncHud();
      },
      triggerGameOver: () => {
        emitEvents(sim.triggerGameOver());
        syncHud();
      },
      fps: () => Number(fpsRef.current.toFixed(1)),
      seed: () => sim.state.seed,
      audioState: () => getAudio().state,
      shareCard: async () => {
        const canvas = renderQuermesseShareCanvas({
          score: sim.state.score,
          stars: sim.state.totalStars,
          stagesCleared: sim.state.stagesCleared,
          pinatasPopped: sim.state.pinatasPoppedRun,
          mode: sim.state.mode,
          dailyCode: sim.state.dailyCode,
        });
        if (!canvas) return false;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png'),
        );
        return Boolean(blob && blob.size > 1000);
      },
    });
  }, [emitEvents, getAudio, restartGame, sim, startGame, syncHud]);

  // Keyboard & Full Gamepad Parity (Menu navigation + D-pad/Stick Aim + Power + Instant Replay)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        toggleMute();
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (sim.state.phase === 'playing' || sim.state.phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (e.code === 'KeyR' && (sim.state.phase === 'playing' || sim.state.phase === 'gameover')) {
        e.preventDefault();
        restartGame();
        return;
      }

      if (sim.state.phase === 'title') {
        const isButtonFocused = document.activeElement?.tagName === 'BUTTON';
        if (!isButtonFocused && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          startGame('normal');
        }
        return;
      }

      if (sim.state.phase === 'gameover') {
        const isButtonFocused = document.activeElement?.tagName === 'BUTTON';
        if (!isButtonFocused && (e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          restartGame();
        }
        return;
      }

      if (sim.state.phase !== 'playing' && sim.state.phase !== 'stage_clear') return;

      ensureAudioReady();
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        sim.adjustAim(-0.075, 0);
        syncHud();
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        sim.adjustAim(0.075, 0);
        syncHud();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        sim.adjustAim(0, 0.055, 0.04);
        syncHud();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        sim.adjustAim(0, -0.055, -0.04);
        syncHud();
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        emitEvents(sim.fireOrSpecial());
        syncHud();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    const padTimer = setInterval(() => {
      const snap = gamepad.poll();
      if (!snap.connected) return;

      const phase = sim.state.phase;
      // Menu navigation across Title, Pause, and Game Over via cycleMenuFocus
      if (phase === 'title' || phase === 'paused' || phase === 'gameover') {
        if (snap.justPressed[7] || snap.justPressed[9]) {
          cycleMenuFocus(-1);
        } else if (snap.justPressed[8] || snap.justPressed[10]) {
          cycleMenuFocus(1);
        } else if (snap.justPressed[0]) {
          cycleMenuFocus(0);
        } else if (snap.justPressed[6] && phase === 'paused') {
          togglePause();
        } else if (snap.justPressed[3] && phase === 'gameover') {
          restartGame();
        }
        return;
      }

      if (snap.justPressed[6]) {
        togglePause();
        return;
      }

      if (phase === 'stage_clear') {
        if (snap.justPressed[0]) {
          emitEvents(sim.advanceFromStageClear());
          syncHud();
        }
        return;
      }

      if (phase !== 'playing') return;

      // Combine analog stick and D-pad (pressed[7]=Up, 8=Down, 9=Left, 10=Right)
      const moveX = snap.axes[0] || (snap.pressed[10] ? 1 : snap.pressed[9] ? -1 : 0);
      const moveY = snap.axes[1] || (snap.pressed[8] ? 1 : snap.pressed[7] ? -1 : 0);
      if (Math.abs(moveX) > 0.1 || Math.abs(moveY) > 0.1) {
        sim.adjustAim(moveX * 0.045, -moveY * 0.035, -moveY * 0.025);
      }
      if (snap.justPressed[0]) {
        ensureAudioReady();
        emitEvents(sim.fireOrSpecial());
        syncHud();
      } else if (snap.justPressed[3]) {
        restartGame();
      }
    }, 32);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearInterval(padTimer);
    };
  }, [emitEvents, ensureAudioReady, gamepad, restartGame, sim, startGame, syncHud, toggleMute, togglePause]);

  // Direct stage pointer/touch slingshot drag-back, quick-tap & safe OS cancel handler
  const onStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      ensureAudioReady();
      if (sim.state.phase === 'stage_clear') {
        emitEvents(sim.advanceFromStageClear());
        syncHud();
        return;
      }
      if (sim.state.phase !== 'playing') return;

      if (sim.hasActiveSpecialCandidate()) {
        emitEvents(sim.triggerSpecial());
        syncHud();
        return;
      }

      if (!sim.canLaunch()) return;
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        baseYaw: sim.state.aim.yaw,
        basePitch: sim.state.aim.pitch,
        moved: false,
      };
      sim.setAim({}, true);
      syncHud();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore synthetic touch capture errors */
      }
    },
    [emitEvents, ensureAudioReady, sim, syncHud],
  );

  const onStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (d.pointerId !== e.pointerId || sim.state.phase !== 'playing') return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 12) {
        d.moved = true;
      }
      if (!d.moved) return;
      const yaw = d.baseYaw - dx * 0.0036;
      const pitch = Math.max(0.05, Math.min(0.66, d.basePitch + dy * 0.0032));
      const power = Math.max(0.45, Math.min(1, 0.55 + Math.hypot(dx, dy) / 180));
      sim.setAim({ yaw, pitch, power }, true);
      getAudio().playStretch(power);
    },
    [getAudio, sim],
  );

  const onStagePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (d.pointerId !== e.pointerId) return;
      dragRef.current.pointerId = null;
      if (sim.state.phase !== 'playing') return;

      if (sim.canLaunch()) {
        emitEvents(sim.launch());
      } else {
        sim.setAim({}, false);
      }
      syncHud();
    },
    [emitEvents, sim, syncHud],
  );

  const onStagePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragRef.current.pointerId !== e.pointerId) return;
      dragRef.current.pointerId = null;
      dragRef.current.moved = false;
      sim.setAim({}, false);
      syncHud();
    },
    [sim, syncHud],
  );

  const handleVisibilityHidden = useCallback(() => {
    if (sim.state.phase === 'playing') {
      dragRef.current.pointerId = null;
      sim.pause();
      syncHud();
    }
  }, [sim, syncHud]);

  const windDir =
    Math.abs(hud.windX) < 0.08
      ? 'Calmo'
      : hud.windX > 0
        ? `→ ${hud.windX.toFixed(1)}`
        : `← ${Math.abs(hud.windX).toFixed(1)}`;
  const activeSpec = AMMO_SPECS[hud.displayAmmo];

  return (
    <GameShell manifest={MANIFEST} onVisibilityHidden={handleVisibilityHidden}>
      <div
        className="quermesse-root"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerCancel}
      >
        <QuermesseStage
          sim={sim}
          fxRef={fxRef}
          pendingEventsRef={pendingEventsRef}
          onSimEvents={handleSimEvents}
          fpsRef={fpsRef}
        />

        {/* ACTIVE PLAY HUD */}
        {(hud.phase === 'playing' || hud.phase === 'stage_clear') && (
          <>
            <header className="hud-top" onPointerDown={(e) => e.stopPropagation()}>
              <div className="hud-pill hud-score">
                <Trophy size={16} className="icon-gold" />
                <div className="hud-stack">
                  <span className="hud-label">PONTOS</span>
                  <strong className="hud-val">{hud.score.toLocaleString('pt-BR')}</strong>
                </div>
                {hud.mode === 'daily' && <span className="daily-chip">#{hud.dailyCode}</span>}
              </div>

              <div className="hud-pill hud-stage">
                <span className="hud-stage-badge">B{hud.stageIndex}</span>
                <div className="hud-stack">
                  <span className="hud-label hud-stage-full">{hud.stageName}</span>
                  <span className="hud-label hud-stage-short">{hud.stageShortName}</span>
                  <span className="hud-sub">
                    <Target size={12} /> {hud.targetsTotal - hud.targetsRemaining}/{hud.targetsTotal}
                    <span className="sep">·</span>
                    <Wind size={12} /> {windDir}
                    <span className="sep">·</span>
                    <span className="hud-par-stars" aria-label={`${hud.projectedStars} estrelas`}>
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          size={11}
                          className={n <= hud.projectedStars ? 'star-lit' : 'star-dim'}
                          fill={n <= hud.projectedStars ? 'currentColor' : 'none'}
                        />
                      ))}
                    </span>
                  </span>
                </div>
              </div>

              <div className="hud-actions">
                <button
                  type="button"
                  className="hud-icon-btn"
                  onClick={toggleMute}
                  aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                >
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <button type="button" className="hud-icon-btn" onClick={togglePause} aria-label="Pausar">
                  <Pause size={18} />
                </button>
              </div>
            </header>

            {hud.phase === 'stage_clear' && (
              <div className="stage-clear-ribbon" aria-live="polite">
                <div className="ribbon-stars">
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      size={22}
                      className={n <= hud.lastClearStars ? 'star-lit' : 'star-dim'}
                      fill={n <= hud.lastClearStars ? 'currentColor' : 'none'}
                    />
                  ))}
                </div>
                <strong>{hud.lastClearCombo ? 'COMBO QUERMESSE!' : 'BARRACA LIMPA!'}</strong>
                <span>+{hud.lastClearBonus.toLocaleString('pt-BR')} bônus</span>
              </div>
            )}

            {bannerText && hud.phase === 'playing' && (
              <div className="hud-toast" aria-live="polite">
                <Sparkles size={15} />
                <span>{bannerText}</span>
              </div>
            )}

            <footer className="hud-bottom" onPointerDown={(e) => e.stopPropagation()}>
              <div className="ammo-tray">
                <div className="ammo-active" style={{ borderColor: activeSpec.color }}>
                  <span className="ammo-dot" style={{ background: activeSpec.color }} />
                  <div className="ammo-meta">
                    <strong>{activeSpec.name}</strong>
                    <span>
                      {hud.canSpecial
                        ? `TOQUE: ${activeSpec.specialName.toUpperCase()}!`
                        : `Especial: ${activeSpec.specialName}`}
                    </span>
                  </div>
                </div>

                <div className="ammo-queue" aria-label="Munição restante">
                  {hud.ammoRemaining.map((kind, i) => (
                    <span
                      key={`${kind}-${i}`}
                      className="ammo-pip"
                      style={{ background: AMMO_SPECS[kind].color }}
                      title={AMMO_SPECS[kind].name}
                    />
                  ))}
                  {hud.isLastShot && <span className="ammo-empty">Último!</span>}
                </div>
              </div>

              <div className="hud-right-status">
                <span className={`pinata-badge ${hud.pinataPoppedStage ? 'popped' : ''}`}>
                  <Flame size={14} />
                  {hud.pinataPoppedStage ? 'Piñata OK!' : 'Piñata +750'}
                </span>
                <button
                  type="button"
                  className="hud-action-cta"
                  onClick={() => {
                    ensureAudioReady();
                    emitEvents(sim.fireOrSpecial());
                    syncHud();
                  }}
                >
                  {hud.canSpecial ? 'ESPECIAL!' : 'ATIRAR'}
                </button>
              </div>
            </footer>
          </>
        )}

        {/* FRAME 0 LIVE-WORLD TITLE OVERLAY */}
        {hud.phase === 'title' && (
          <div className="overlay-backdrop overlay-title" onPointerDown={(e) => e.stopPropagation()}>
            <div className="title-card" role="dialog" data-menu="true" aria-label="Estilingue na Quermesse">
              <div className="title-badge">GALERA GAMES · QUERMESSE 3D</div>
              <h1 className="title-heading">
                Estilingue na <span>Quermesse</span>
              </h1>
              <p className="title-tagline">
                Puxe e solte para derrubar as torres juninas. Toque no ar para o especial!
              </p>

              <div className="title-records">
                <span>
                  <Trophy size={14} className="icon-gold" /> Recorde: {hud.bestScore.toLocaleString('pt-BR')}
                </span>
                <span>
                  <Calendar size={14} className="icon-teal" /> Hoje #{hud.dailyCode}:{' '}
                  {hud.dailyBest.toLocaleString('pt-BR')}
                </span>
              </div>

              <div className="title-ctas">
                <button type="button" className="btn-primary" onClick={() => startGame('normal')}>
                  <Play size={18} /> JOGAR QUERMESSE
                </button>
                <button type="button" className="btn-daily" onClick={() => startGame('daily')}>
                  <Calendar size={17} /> BARRACA DO DIA #{hud.dailyCode}
                </button>
              </div>

              <div className="title-footer-row">
                <span className="ctrl-hint">Arraste ou Setas + Espaço · Toque no ar = Especial</span>
                <button
                  type="button"
                  className="hud-icon-btn"
                  onClick={toggleMute}
                  aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PAUSE MODAL */}
        {hud.phase === 'paused' && (
          <div className="overlay-backdrop" onPointerDown={(e) => e.stopPropagation()}>
            <div className="modal-card" role="dialog" data-menu="true" aria-label="Jogo Pausado">
              <h2>Pausa na Barraca</h2>
              <p className="modal-sub">
                Barraca {hud.stageIndex} · {hud.stageName}
              </p>
              <div className="modal-actions">
                <button type="button" className="btn-primary" onClick={togglePause}>
                  <Play size={17} /> CONTINUAR
                </button>
                <button type="button" className="btn-secondary" onClick={restartGame}>
                  <RotateCcw size={16} /> REINICIAR
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER / DAILY VICTORY MODAL */}
        {hud.phase === 'gameover' && (
          <div className="overlay-backdrop" onPointerDown={(e) => e.stopPropagation()}>
            <div
              className="modal-card modal-gameover"
              role="dialog"
              data-menu="true"
              aria-label="Fim da Rodada"
            >
              <div className="gameover-badge">
                {hud.runOutcome === 'cleared_daily'
                  ? `BARRACA DO DIA #${hud.dailyCode} COMPLETA!`
                  : 'FIM DAS MUNIÇÕES'}
              </div>
              <h2>{hud.runOutcome === 'cleared_daily' ? 'Arraiá Vencido!' : 'Boa Pontaria!'}</h2>

              <div className="gameover-score">{hud.score.toLocaleString('pt-BR')}</div>

              <div className="gameover-stats">
                <div className="stat-box">
                  <span>Barracas</span>
                  <strong>{hud.stagesCleared}</strong>
                </div>
                <div className="stat-box">
                  <span>Estrelas</span>
                  <strong>
                    <Star size={14} className="icon-gold" /> {hud.totalStars}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>Piñatas</span>
                  <strong>{hud.pinatasPoppedRun}</strong>
                </div>
                <div className="stat-box">
                  <span>{hud.mode === 'daily' ? 'Rec. Dia' : 'Recorde'}</span>
                  <strong>
                    {(hud.mode === 'daily' ? hud.dailyBest : hud.bestScore).toLocaleString('pt-BR')}
                  </strong>
                </div>
              </div>

              {shareStatus && <div className="share-status">{shareStatus}</div>}

              <div className="modal-actions">
                <button type="button" className="btn-primary" onClick={restartGame}>
                  <RotateCcw size={17} /> JOGAR DE NOVO
                </button>
                <button type="button" className="btn-daily" onClick={handleShare}>
                  <Share2 size={16} /> COMPARTILHAR
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </GameShell>
  );
}
