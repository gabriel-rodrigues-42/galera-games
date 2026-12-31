import { useCallback, useEffect, useRef, useState } from 'react';
import { isQueryMuted } from '@galera/audio';
import { GameShell, registerGaleraQA } from '@galera/game-kit';
import { GamepadPoller, HapticsEngine, KeyboardController, cycleMenuFocus } from '@galera/input';
import { getDailySeed } from '@galera/save';
import Phaser from 'phaser';
import {
  Flame,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { PastelAudio } from './audio/pastelAudio';
import { MANIFEST } from './manifest';
import { PastelScene } from './phaser/PastelScene';
import { renderPastelShareCard, sharePastelScore } from './share/pastelShare';
import {
  MAX_DRINKS,
  MAX_HEARTS,
  NORMAL_SHIFT_SEC,
  PastelSim,
  createPastelSaveStore,
  type GameMode,
  type GamePhase,
  type PastelSimEvent,
} from './sim/pastelSim';
import { FILLING_IDS, FILLING_SPECS, getGradeLabel, type FillingId, type ShiftGrade } from './sim/recipes';

interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  bestScore: number;
  dailyBest: number;
  dailyCode: string;
  timeLeftSec: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  maxCombo: number;
  feverMultiplier: number;
  wave: number;
  waveLabel: string;
  servedCount: number;
  goldenCount: number;
  drinksReady: number;
  drinkBrewing: boolean;
  grade: ShiftGrade;
  endReason: 'time' | 'reputation' | null;
  hasReadyFryer: boolean;
  hasBurntFryer: boolean;
}

function createInitialHud(): HudSnapshot {
  const daily = getDailySeed('pastel-express');
  const saved = createPastelSaveStore().load();
  return {
    phase: 'title',
    mode: 'normal',
    score: 0,
    bestScore: saved.bestScore,
    dailyBest: saved.dailyBests[daily.dateKey] ?? 0,
    dailyCode: daily.code,
    timeLeftSec: NORMAL_SHIFT_SEC,
    hearts: MAX_HEARTS,
    maxHearts: MAX_HEARTS,
    combo: 0,
    maxCombo: 0,
    feverMultiplier: 1.0,
    wave: 1,
    waveLabel: 'Manhã Calma',
    servedCount: 0,
    goldenCount: 0,
    drinksReady: 0,
    drinkBrewing: false,
    grade: 'C',
    endReason: null,
    hasReadyFryer: false,
    hasBurntFryer: false,
  };
}

function readHud(sim: PastelSim): HudSnapshot {
  const s = sim.state;
  return {
    phase: s.phase,
    mode: s.mode,
    score: s.score,
    bestScore: s.bestScore,
    dailyBest: s.dailyBest,
    dailyCode: s.dailyCode,
    timeLeftSec: Math.ceil(s.timeLeftSec),
    hearts: s.hearts,
    maxHearts: s.maxHearts,
    combo: s.combo,
    maxCombo: s.maxCombo,
    feverMultiplier: s.feverMultiplier,
    wave: s.wave,
    waveLabel: s.waveLabel,
    servedCount: s.servedCount,
    goldenCount: s.goldenCount,
    drinksReady: s.drinkPress.readyCups,
    drinkBrewing: s.drinkPress.brewing,
    grade: s.grade,
    endReason: s.endReason,
    hasReadyFryer: s.fryers.some((f) => f.state === 'golden' || f.state === 'done'),
    hasBurntFryer: s.fryers.some((f) => f.state === 'burnt'),
  };
}

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<PastelSim | null>(null);
  const sceneRef = useRef<PastelScene | null>(null);
  const audioRef = useRef<PastelAudio | null>(null);
  const hapticsRef = useRef<HapticsEngine | null>(null);

  const getSim = useCallback(() => {
    if (!simRef.current) simRef.current = new PastelSim();
    return simRef.current;
  }, []);

  const getAudio = useCallback(() => {
    if (!audioRef.current) audioRef.current = new PastelAudio();
    return audioRef.current;
  }, []);

  const getHaptics = useCallback(() => {
    if (!hapticsRef.current) hapticsRef.current = new HapticsEngine();
    return hapticsRef.current;
  }, []);

  const [hud, setHud] = useState<HudSnapshot>(() => createInitialHud());
  const [muted, setMuted] = useState<boolean>(() => isQueryMuted());
  const [shareFeedback, setShareFeedback] = useState<string>('');

  const syncHud = useCallback(() => {
    setHud(readHud(getSim()));
  }, [getSim]);

  const processAudioAndHaptics = useCallback(
    (events: PastelSimEvent[]) => {
      const audio = getAudio();
      const haptics = getHaptics();
      for (const ev of events) {
        switch (ev.type) {
          case 'drop-fryer':
            audio.playDropOil();
            haptics.pulse('light');
            break;
          case 'fryer-golden':
            audio.playGoldenChime();
            haptics.pulse('light');
            break;
          case 'fryer-burnt':
            audio.playBurn();
            haptics.pulse('error');
            break;
          case 'drink-start':
            audio.playDrinkPress();
            haptics.pulse('light');
            break;
          case 'drink-ready':
            audio.playDrinkReady();
            break;
          case 'order-complete':
            audio.playServe(ev.golden, ev.combo);
            haptics.pulse(ev.golden ? 'success' : 'medium');
            break;
          case 'customer-angry':
            audio.playAngry();
            haptics.pulse('error');
            break;
          case 'wave-up':
            audio.playWaveUp();
            audio.updateTempo(getSim().state.tempoScale);
            break;
          case 'gameover':
            audio.stopGroove();
            audio.playShiftEnd(ev.grade);
            haptics.pulse(ev.grade === 'S' || ev.grade === 'A' ? 'success' : 'heavy');
            break;
          default:
            break;
        }
      }
    },
    [getAudio, getHaptics, getSim],
  );

  const dispatchAction = useCallback(
    (events: PastelSimEvent[]) => {
      sceneRef.current?.handleSimEvents(events);
      processAudioAndHaptics(events);
      syncHud();
    },
    [processAudioAndHaptics, syncHud],
  );

  const startGame = useCallback(
    (mode: GameMode = 'normal') => {
      const audio = getAudio();
      void audio.unlock().then((ok) => {
        if (ok && getSim().state.phase === 'playing') {
          audio.startPagodeGroove(getSim().state.tempoScale);
        }
      });
      setShareFeedback('');
      const events = getSim().start(mode);
      if (!audio.isMuted && audio.state === 'running') {
        audio.startPagodeGroove(getSim().state.tempoScale);
      }
      getHaptics().pulse('medium');
      dispatchAction(events);
    },
    [dispatchAction, getAudio, getHaptics, getSim],
  );

  const togglePause = useCallback(() => {
    const sim = getSim();
    if (sim.togglePause()) {
      if (sim.state.phase === 'paused') {
        getAudio().stopGroove();
      } else if (!getAudio().isMuted) {
        getAudio().startPagodeGroove(sim.state.tempoScale);
      }
      syncHud();
    }
  }, [getAudio, getSim, syncHud]);

  const toggleMute = useCallback(() => {
    const audio = getAudio();
    const next = !audio.isMuted;
    audio.setMuted(next);
    setMuted(next);
    if (!next) {
      void audio.unlock().then((ok) => {
        if (ok && getSim().state.phase === 'playing') {
          audio.startPagodeGroove(getSim().state.tempoScale);
        }
      });
    }
  }, [getAudio, getSim]);

  const handleDropFilling = useCallback(
    (filling: FillingId) => {
      void getAudio().unlock();
      dispatchAction(getSim().dropFilling(filling));
    },
    [dispatchAction, getAudio, getSim],
  );

  const handleExpressAction = useCallback(() => {
    void getAudio().unlock();
    dispatchAction(getSim().smartExpressAction());
  }, [dispatchAction, getAudio, getSim]);

  const handlePressDrink = useCallback(() => {
    void getAudio().unlock();
    dispatchAction(getSim().pressDrink());
  }, [dispatchAction, getAudio, getSim]);

  const handleShare = useCallback(
    async (preferWhatsApp = false) => {
      const s = getSim().state;
      const outcome = await sharePastelScore(
        {
          score: s.score,
          bestScore: s.bestScore,
          servedCount: s.servedCount,
          goldenCount: s.goldenCount,
          maxCombo: s.maxCombo,
          grade: s.grade,
          mode: s.mode,
          dailyCode: s.dailyCode,
        },
        { preferWhatsAppFallback: preferWhatsApp },
      );
      if (outcome.ok) {
        setShareFeedback(
          outcome.method === 'whatsapp'
            ? 'Abrindo WhatsApp!'
            : outcome.method === 'download'
              ? 'Card salvo em PNG!'
              : 'Card compartilhado!',
        );
      } else if (outcome.method === 'cancelled') {
        setShareFeedback('Envio cancelado.');
      }
    },
    [getSim],
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const sim = getSim();
    const audio = getAudio();

    const scene = new PastelScene(sim, {
      onEvents: processAudioAndHaptics,
      onSyncHud: syncHud,
      onFirstInteraction: () => {
        void audio.unlock();
      },
    });
    sceneRef.current = scene;

    const computeGameSize = () => {
      const cw = Math.max(320, container.clientWidth || window.innerWidth);
      const ch = Math.max(320, container.clientHeight || window.innerHeight);
      const maxEdge = Math.max(cw, ch);
      const scale = maxEdge > 960 ? 960 / maxEdge : 1;
      return { width: Math.round(cw * scale), height: Math.round(ch * scale) };
    };
    const initialSize = computeGameSize();

    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: container,
      width: initialSize.width,
      height: initialSize.height,
      backgroundColor: '#26140c',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [scene],
      render: {
        antialias: true,
      },
    });

    const onResize = () => {
      const next = computeGameSize();
      if (game.scale.width !== next.width || game.scale.height !== next.height) {
        game.scale.resize(next.width, next.height);
      }
    };
    window.addEventListener('resize', onResize);

    const kb = new KeyboardController({
      isPlaying: () => sim.state.phase === 'playing',
      onFirstInteraction: () => {
        void audio.unlock();
      },
      onAction: (code) => {
        if (code === 'Escape' || code === 'KeyP') {
          if (sim.state.phase === 'playing' || sim.state.phase === 'paused') {
            togglePause();
            return;
          }
        }
        if (sim.state.phase !== 'playing') {
          if (code === 'ArrowRight' || code === 'ArrowDown') cycleMenuFocus(1);
          else if (code === 'ArrowLeft' || code === 'ArrowUp') cycleMenuFocus(-1);
          else if (code === 'Enter' || code === 'Space') cycleMenuFocus(0);
          return;
        }

        if (code === 'Digit1' || code === 'Numpad1') dispatchAction(sim.dropFilling('carne'));
        else if (code === 'Digit2' || code === 'Numpad2') dispatchAction(sim.dropFilling('queijo'));
        else if (code === 'Digit3' || code === 'Numpad3') dispatchAction(sim.dropFilling('pizza'));
        else if (code === 'Digit4' || code === 'Numpad4') dispatchAction(sim.dropFilling('palmito'));
        else if (code === 'KeyF') dispatchAction(sim.pullBestFryer());
        else if (code === 'KeyC') dispatchAction(sim.pressDrink());
        else if (code === 'KeyX') dispatchAction(sim.discardAnyBurnt());
        else if (code === 'KeyE') dispatchAction(sim.serveCustomer(sim.state.focusedCustomerSlot));
        else if (code === 'Space' || code === 'Enter') dispatchAction(sim.smartExpressAction());
        else if (code === 'ArrowLeft' || code === 'KeyA') {
          sim.cycleFocus(-1);
          syncHud();
        } else if (code === 'ArrowRight' || code === 'KeyD') {
          sim.cycleFocus(1);
          syncHud();
        }
      },
    });
    const detachKb = kb.attach();

    const gamepad = new GamepadPoller();
    let padRaf = 0;
    const pollPad = () => {
      const snap = gamepad.poll();
      if (snap.connected) {
        const anyJustPressed = snap.justPressed.some(Boolean);
        if (anyJustPressed) {
          void audio.unlock();
        }
        if (snap.justPressed[6] && (sim.state.phase === 'playing' || sim.state.phase === 'paused')) {
          togglePause();
        } else if (sim.state.phase === 'playing') {
          if (snap.justPressed[0]) dispatchAction(sim.smartExpressAction());
          else if (snap.justPressed[1]) dispatchAction(sim.pressDrink());
          else if (snap.justPressed[2]) dispatchAction(sim.pullBestFryer());
          else if (snap.justPressed[3]) dispatchAction(sim.discardAnyBurnt());
          else if (snap.justPressed[5]) dispatchAction(sim.serveCustomer(sim.state.focusedCustomerSlot));
          else if (snap.justPressed[9]) {
            sim.cycleFocus(-1);
            syncHud();
          } else if (snap.justPressed[10]) {
            sim.cycleFocus(1);
            syncHud();
          }
        } else {
          // Menu navigation across title, paused, and gameover overlays
          if (snap.justPressed[7] || snap.justPressed[9]) cycleMenuFocus(-1);
          else if (snap.justPressed[8] || snap.justPressed[10]) cycleMenuFocus(1);
          else if (snap.justPressed[0]) {
            if (!cycleMenuFocus(0)) {
              if (sim.state.phase === 'paused') togglePause();
              else startGame(sim.state.mode);
            }
          } else if (snap.justPressed[1] && sim.state.phase === 'paused') {
            togglePause();
          }
        }
      }
      padRaf = requestAnimationFrame(pollPad);
    };
    padRaf = requestAnimationFrame(pollPad);

    const unregisterQA = registerGaleraQA({
      slug: MANIFEST.slug,
      state: () => ({
        phase: sim.state.phase,
        score: sim.state.score,
        bestScore: sim.state.bestScore,
        elapsedSec: Number(sim.state.elapsedSec.toFixed(2)),
        entities:
          sim.state.customers.filter(Boolean).length +
          sim.state.fryers.filter((f) => f.state !== 'empty').length,
        dailyCode: sim.state.dailyCode,
        extra: {
          wave: sim.state.wave,
          served: sim.state.servedCount,
          golden: sim.state.goldenCount,
          combo: sim.state.combo,
          hearts: sim.state.hearts,
          grade: sim.state.grade,
        },
      }),
      start: (mode = 'normal') => startGame(mode),
      restart: () => startGame(sim.state.mode),
      stepInput: (input) => {
        const evs = sim.stepInput(input);
        dispatchAction(evs);
      },
      triggerGameOver: () => {
        const evs = sim.triggerGameOver();
        dispatchAction(evs);
      },
      fps: () => scene.getMeasuredFps(),
      seed: () => sim.state.seed,
      audioState: () => audio.state,
      shareCard: async () => {
        const canvas = renderPastelShareCard({
          score: sim.state.score,
          bestScore: sim.state.bestScore,
          servedCount: sim.state.servedCount,
          goldenCount: sim.state.goldenCount,
          maxCombo: sim.state.maxCombo,
          grade: sim.state.grade,
          mode: sim.state.mode,
          dailyCode: sim.state.dailyCode,
        });
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) return false;
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        return Boolean(blob && blob.size > 1024);
      },
    });

    const onStorage = () => {
      if (sim.syncFromStorage()) {
        syncHud();
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('storage', onStorage);
      cancelAnimationFrame(padRaf);
      detachKb();
      unregisterQA();
      sceneRef.current = null;
      game.destroy(true);
      if (simRef.current === sim) simRef.current = null;
      sim.dispose();
      if (audioRef.current === audio) audioRef.current = null;
      audio.dispose();
    };
  }, [dispatchAction, getAudio, getSim, processAudioAndHaptics, startGame, syncHud, togglePause]);

  const isFever = hud.feverMultiplier >= 2.0;

  return (
    <GameShell
      manifest={MANIFEST}
      onVisibilityHidden={() => {
        const sim = getSim();
        if (sim.state.phase === 'playing') {
          sim.togglePause();
          getAudio().stopGroove();
          syncHud();
        }
      }}
    >
      <div className={`pe-root ${isFever && hud.phase === 'playing' ? 'is-fever' : ''}`}>
        <div ref={mountRef} className="pe-canvas-host" />

        {/* TOP HUD BAR (Playing & Paused) — 2-tier responsive portrait layout prevents ANY clipping */}
        {(hud.phase === 'playing' || hud.phase === 'paused') && (
          <header className="pe-hud" aria-label="Placar da Barraca">
            <div className="pe-hud-row-main">
              <div className="pe-hud-cluster pe-hud-left">
                <div className={`pe-pill pe-score-pill ${isFever ? 'is-fever-pill' : ''}`}>
                  <Trophy size={15} className="pe-icon-gold" />
                  <span className="pe-val">{hud.score}</span>
                  {hud.combo >= 2 && (
                    <span className="pe-combo-chip pe-combo-inline">
                      <Flame size={12} /> x{hud.feverMultiplier.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="pe-pill pe-wave-pill pe-wave-inline">
                  <span>Onda {hud.wave}</span>
                  <span className="pe-wave-sub">· {hud.waveLabel}</span>
                </div>
              </div>

              <div className="pe-hud-cluster pe-hud-right">
                <div className={`pe-pill pe-timer-pill ${hud.timeLeftSec <= 15 ? 'is-urgent' : ''}`}>
                  <span>{hud.timeLeftSec}s</span>
                </div>
                <div
                  className="pe-pill pe-hearts-pill"
                  aria-label={`Reputação ${hud.hearts} de ${hud.maxHearts}`}
                >
                  {Array.from({ length: hud.maxHearts }, (_, i) => (
                    <Heart
                      key={i}
                      size={14}
                      className={i < hud.hearts ? 'pe-heart-on' : 'pe-heart-off'}
                      fill={i < hud.hearts ? 'currentColor' : 'none'}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="pe-icon-btn"
                  onClick={toggleMute}
                  aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <button
                  type="button"
                  className="pe-icon-btn"
                  onClick={togglePause}
                  aria-label={hud.phase === 'paused' ? 'Retomar turno' : 'Pausar turno'}
                >
                  {hud.phase === 'paused' ? <Play size={16} /> : <Pause size={16} />}
                </button>
              </div>
            </div>

            {/* Compact mobile portrait sub-row for Wave & Febre Combo so top row NEVER clips */}
            <div className="pe-hud-row-sub">
              <div className="pe-pill pe-wave-pill pe-sub-pill">
                <span>
                  Onda {hud.wave} · {hud.waveLabel}
                </span>
              </div>
              {hud.combo >= 2 && (
                <span className={`pe-combo-chip pe-sub-combo ${isFever ? 'is-fever-chip' : ''}`}>
                  <Flame size={12} /> {isFever ? 'FEBRE ' : ''}x{hud.feverMultiplier.toFixed(1)}
                </span>
              )}
            </div>
          </header>
        )}

        {/* FILLING & EXPRESS ACTION DOCK */}
        {hud.phase === 'playing' && (
          <section className="pe-dock" aria-label="Estação de Recheios e Serviço">
            <div className="pe-fillings-grid">
              {FILLING_IDS.map((id) => {
                const spec = FILLING_SPECS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className="pe-filling-btn"
                    style={{ '--pe-accent': spec.color } as React.CSSProperties}
                    onClick={() => handleDropFilling(id)}
                  >
                    <img src={`assets/${spec.assetKey}.png`} alt="" className="pe-filling-img" />
                    <span className="pe-filling-name">{spec.name}</span>
                    <kbd className="pe-kbd">{spec.hotkey}</kbd>
                  </button>
                );
              })}
            </div>

            <div className="pe-actions-col">
              <button
                type="button"
                className={`pe-express-btn ${hud.hasReadyFryer ? 'is-golden' : hud.hasBurntFryer ? 'is-burnt' : ''}`}
                onClick={handleExpressAction}
              >
                <Zap size={16} />
                <span>{hud.hasReadyFryer ? 'Servir!' : hud.hasBurntFryer ? 'Limpar' : 'Express'}</span>
                <kbd className="pe-kbd pe-kbd-dark">Espaço</kbd>
              </button>
              <button type="button" className="pe-caldo-mini-btn" onClick={handlePressDrink}>
                <img src="assets/caldo-cana.png" alt="" className="pe-caldo-mini-img" />
                <span>
                  Caldo ({hud.drinksReady}/{MAX_DRINKS})
                </span>
              </button>
            </div>
          </section>
        )}

        {/* TITLE OVERLAY (Animated live stall visible behind!) */}
        {hud.phase === 'title' && (
          <div className="pe-title-wrap" data-menu>
            <div className="pe-title-card" role="dialog" aria-modal="true" aria-label="Pastel Express!">
              <div className="pe-awning-strip" aria-hidden="true" />
              <div className="pe-title-body">
                <div className="pe-badge-row">
                  <span className="pe-tag-pill">BARRACA DA FEIRA</span>
                  <span className="pe-tag-pill pe-tag-gold">FEIRA #{hud.dailyCode}</span>
                </div>
                <h1 className="pe-title-heading">Pastel Express!</h1>
                <p className="pe-title-sub">
                  Frite no ponto <strong>Dourado</strong>, moa <strong>Caldo de Cana</strong> e domine a fila!
                </p>

                <div className="pe-title-stats">
                  <div>
                    <span className="pe-stat-lbl">RECORDE</span>
                    <strong className="pe-stat-num">{hud.bestScore}</strong>
                  </div>
                  <div>
                    <span className="pe-stat-lbl">DIÁRIO</span>
                    <strong className="pe-stat-num">{hud.dailyBest}</strong>
                  </div>
                </div>

                <div className="pe-cta-row">
                  <button type="button" className="pe-btn pe-btn-primary" onClick={() => startGame('normal')}>
                    <Play size={18} />
                    <span>Abrir Barraca</span>
                  </button>
                  <button type="button" className="pe-btn pe-btn-daily" onClick={() => startGame('daily')}>
                    <Sparkles size={17} />
                    <span>Feira do Dia</span>
                  </button>
                </div>

                <div className="pe-hint-line">
                  <span className="pe-desktop-hint">1–4 Recheio · C Caldo · Espaço Servir</span>
                  <span className="pe-touch-hint">Toque para fritar, moer e servir!</span>
                  <button type="button" className="pe-mute-inline" onClick={toggleMute}>
                    {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                    <span>{muted ? 'Mudo' : 'Som'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAUSE MODAL (Warm striped-awning barraca style) */}
        {hud.phase === 'paused' && (
          <div className="pe-title-wrap" data-menu>
            <div
              className="pe-title-card pe-modal-card"
              role="dialog"
              aria-modal="true"
              aria-label="Turno Pausado"
            >
              <div className="pe-awning-strip" aria-hidden="true" />
              <div className="pe-title-body">
                <span className="pe-tag-pill pe-tag-gold">PAUSA NA BARRACA</span>
                <h2 className="pe-modal-title">Turno Pausado</h2>
                <p className="pe-modal-copy">
                  Pontuação atual: <strong>{hud.score}</strong> · Onda <strong>{hud.wave}</strong>
                </p>
                <div className="pe-cta-row">
                  <button type="button" className="pe-btn pe-btn-primary" onClick={togglePause}>
                    <Play size={16} />
                    <span>Continuar</span>
                  </button>
                  <button
                    type="button"
                    className="pe-btn pe-btn-secondary"
                    onClick={() => startGame(hud.mode)}
                  >
                    <RotateCcw size={16} />
                    <span>Reiniciar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* END OF SHIFT / GAMEOVER MODAL (Warm striped-awning barraca style) */}
        {hud.phase === 'gameover' && (
          <div className="pe-title-wrap" data-menu>
            <div
              className="pe-title-card pe-modal-card"
              role="dialog"
              aria-modal="true"
              aria-label={hud.endReason === 'reputation' ? 'Fila Impaciente!' : 'Fim do Turno!'}
            >
              <div className="pe-awning-strip" aria-hidden="true" />
              <div className="pe-title-body">
                <div className="pe-badge-row">
                  <span className="pe-tag-pill">
                    {hud.mode === 'daily' ? `FEIRA DE DOMINGO #${hud.dailyCode}` : 'RESUMO DO TURNO'}
                  </span>
                </div>
                <h2 className="pe-modal-title">
                  {hud.endReason === 'reputation' ? 'Fila Impaciente!' : 'Fim do Turno!'}
                </h2>

                <div className="pe-grade-banner">
                  <span className={`pe-grade-badge grade-${hud.grade}`}>{hud.grade}</span>
                  <div className="pe-grade-info">
                    <strong>{getGradeLabel(hud.grade)}</strong>
                    <span>Nota da Barraca</span>
                  </div>
                  <div className="pe-grade-score">
                    <strong>{hud.score}</strong>
                    <span>pts</span>
                  </div>
                </div>

                <div className="pe-summary-grid">
                  <div>
                    <span>Pastéis</span>
                    <strong>{hud.servedCount}</strong>
                  </div>
                  <div>
                    <span>Dourados</span>
                    <strong>{hud.goldenCount}</strong>
                  </div>
                  <div>
                    <span>Combo</span>
                    <strong>x{hud.maxCombo}</strong>
                  </div>
                  <div>
                    <span>Recorde</span>
                    <strong>{hud.bestScore}</strong>
                  </div>
                </div>

                <div className="pe-cta-row">
                  <button type="button" className="pe-btn pe-btn-primary" onClick={() => startGame(hud.mode)}>
                    <RotateCcw size={16} />
                    <span>Novo Turno</span>
                  </button>
                  <button
                    type="button"
                    className="pe-btn pe-btn-share"
                    onClick={() => void handleShare(false)}
                  >
                    <Share2 size={16} />
                    <span>Compartilhar</span>
                  </button>
                </div>

                {shareFeedback && <p className="pe-share-note">{shareFeedback}</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    </GameShell>
  );
}
