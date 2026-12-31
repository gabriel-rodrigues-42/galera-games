import { useCallback, useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { isQueryMuted } from '@galera/audio';
import { GameShell, registerGaleraQA } from '@galera/game-kit';
import { GamepadPoller, HapticsEngine, KeyboardController } from '@galera/input';
import {
  ArrowRight,
  Calendar,
  Coins,
  Flame,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TrucoAudio } from './audio/trucoAudio';
import { MANIFEST } from './manifest';
import {
  applyOrientationResize,
  computeGameSize,
  resolveShopFocusTarget,
  resolveShopGamepadAction,
  wrapShopFocusIndex,
} from './phaser/layoutMath';
import { TrucoScene } from './phaser/TrucoScene';
import { renderTrucoShareCard, shareTrucoScore } from './share/trucoShare';
import { getJokerDef, type OwnedJoker } from './sim/jokers';
import {
  MAX_JOKERS,
  REROLL_COST,
  SHOP_OFFER_COUNT,
  TrucoSim,
  type BlindSpec,
  type GameMode,
  type GamePhase,
  type ShopOffer,
  type TrucoSimEvent,
} from './sim/trucoSim';
import './style.css';

interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  bestScore: number;
  dailyBest: number;
  dailyCode: string;
  bestHandScore: number;
  blindsCleared: number;
  trucoWins: number;
  coins: number;
  blind: BlindSpec;
  roundScore: number;
  handsLeft: number;
  discardsLeft: number;
  trucoCalled: boolean;
  manilhaRank: string;
  selectedCount: number;
  previewName: string;
  previewChips: number;
  previewMult: number;
  previewTotal: number;
  previewHasHidden: boolean;
  jokers: OwnedJoker[];
  shopOffers: ShopOffer[];
  rerollCost: number;
  resolving: boolean;
}

function makeSnapshot(sim: TrucoSim, resolving = false): HudSnapshot {
  const s = sim.state;
  const preview = sim.previewSelectedHand();
  return {
    phase: resolving ? 'playing' : s.phase,
    mode: s.mode,
    score: s.score,
    bestScore: s.bestScore,
    dailyBest: s.dailyBest,
    dailyCode: s.dailyCode,
    bestHandScore: s.bestHandScore,
    blindsCleared: s.blindsCleared,
    trucoWins: s.trucoWins,
    coins: s.coins,
    blind: s.blind,
    roundScore: s.roundScore,
    handsLeft: s.handsLeft,
    discardsLeft: s.discardsLeft,
    trucoCalled: s.trucoCalled,
    manilhaRank: s.manilhaRank,
    selectedCount: s.selectedIds.length,
    previewName: preview ? preview.handInfo.name : 'Toque 1–3 cartas',
    previewChips: preview ? preview.finalChips : 0,
    previewMult: preview ? preview.finalMult : 0,
    previewTotal: preview ? preview.totalScore : 0,
    previewHasHidden: preview ? preview.hasHiddenCard : false,
    jokers: [...s.jokers],
    shopOffers: [...s.shopOffers],
    rerollCost: REROLL_COST + s.rerollCount,
    resolving,
  };
}

function fmt(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 100_000) return Math.floor(n).toLocaleString('pt-BR');
  if (n < 1_000_000) return `${(Math.floor(n / 100) / 10).toFixed(1).replace('.', ',')}k`;
  return `${(Math.floor(n / 100_000) / 10).toFixed(1).replace('.', ',')}M`;
}

/** Ultra-compact formatter (<= 5 chars) so mobile 390px HUD pills never overflow or collide on Saideira blinds */
function fmtCompact(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 1_000) return String(Math.floor(n));
  if (n < 10_000) return `${(Math.floor(n / 100) / 10).toFixed(1).replace('.', ',')}k`;
  if (n < 1_000_000) return `${Math.floor(n / 1_000)}k`;
  if (n < 10_000_000) return `${(Math.floor(n / 100_000) / 10).toFixed(1).replace('.', ',')}M`;
  return `${Math.floor(n / 1_000_000)}M`;
}

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<TrucoSim | null>(null);
  const audioRef = useRef<TrucoAudio | null>(null);
  const hapticsRef = useRef<HapticsEngine | null>(null);
  const sceneRef = useRef<TrucoScene | null>(null);
  const fpsRef = useRef<number>(60);
  const elapsedRef = useRef<number>(0);
  const resolvingRef = useRef<boolean>(false);

  const getSim = useCallback(() => {
    if (simRef.current == null) simRef.current = new TrucoSim();
    return simRef.current;
  }, []);

  const getAudio = useCallback(() => {
    if (audioRef.current == null) audioRef.current = new TrucoAudio();
    return audioRef.current;
  }, []);

  const getHaptics = useCallback(() => {
    if (hapticsRef.current == null) hapticsRef.current = new HapticsEngine();
    return hapticsRef.current;
  }, []);

  const [hud, setHud] = useState<HudSnapshot>(() => makeSnapshot(new TrucoSim()));
  const [muted, setMuted] = useState<boolean>(() => isQueryMuted());
  const [shareNote, setShareNote] = useState<string>('');
  const [menuFocus, setMenuFocus] = useState<number>(0);
  const [shopFocus, setShopFocus] = useState<number>(0);
  const menuFocusRef = useRef<number>(0);
  const shopFocusRef = useRef<number>(0);

  const updateMenuFocus = useCallback((idx: number) => {
    const clamped = ((idx % 2) + 2) % 2;
    menuFocusRef.current = clamped;
    setMenuFocus(clamped);
  }, []);

  const updateShopFocus = useCallback(
    (idx: number) => {
      const sim = getSim();
      const offerCount = sim.state.shopOffers.length || SHOP_OFFER_COUNT;
      const ownedCount = sim.state.jokers.length;
      const wrapped = wrapShopFocusIndex(idx, offerCount, ownedCount);
      shopFocusRef.current = wrapped;
      setShopFocus(wrapped);
    },
    [getSim],
  );

  const syncHud = useCallback(() => {
    setHud(makeSnapshot(getSim(), resolvingRef.current));
  }, [getSim]);

  const flushResolution = useCallback(() => {
    if (!resolvingRef.current) return;
    resolvingRef.current = false;
    sceneRef.current?.flushResolution();
    syncHud();
  }, [syncHud]);

  const handleSimEvents = useCallback(
    (events: TrucoSimEvent[], forwardVisual = true, holdForResolution = false) => {
      const audio = getAudio();
      const haptics = getHaptics();
      const sim = getSim();

      let held = false;
      if (forwardVisual) {
        held = Boolean(sceneRef.current?.emitVisualEvents(events, holdForResolution));
      }
      resolvingRef.current = held;

      for (const ev of events) {
        if (ev.type === 'hand-played') {
          audio.playCardSwoosh();
          haptics.pulse(ev.breakdown.totalScore >= 250 ? 'success' : 'medium');
        } else if (ev.type === 'discard') {
          audio.playDiscard();
          haptics.pulse('light');
        } else if (ev.type === 'truco-called') {
          audio.playTrucoSlam();
          haptics.pulse('heavy');
        } else if (ev.type === 'blind-cleared') {
          audio.playBlindClear();
          haptics.pulse('success');
          updateShopFocus(0);
        } else if (ev.type === 'joker-bought' || ev.type === 'joker-sold' || ev.type === 'shop-reroll') {
          audio.playCoinBuy();
          haptics.pulse('light');
          updateShopFocus(shopFocusRef.current);
        } else if (ev.type === 'invalid-action') {
          audio.playInvalid();
          haptics.pulse('light');
        } else if (ev.type === 'new-best') {
          audio.playNewBest();
          haptics.pulse('success');
        } else if (ev.type === 'gameover') {
          audio.playGameOver();
          haptics.pulse('error');
          updateMenuFocus(0);
        }
      }

      audio.updateTensionTempo(sim.state.trucoCalled, sim.state.blind.ante);
      syncHud();
    },
    [getAudio, getHaptics, getSim, syncHud, updateMenuFocus, updateShopFocus],
  );

  const startRun = useCallback(
    (mode: GameMode = 'normal') => {
      const sim = getSim();
      const audio = getAudio();
      resolvingRef.current = false;
      void audio.unlockAndStartMusic();
      const events = sim.start(mode);
      elapsedRef.current = 0;
      sceneRef.current?.resetTransientState();
      sceneRef.current?.syncVisualsFromState(true);
      handleSimEvents(events, true, false);
      getHaptics().pulse('light');
      setShareNote('');
      updateMenuFocus(0);
      syncHud();
    },
    [getAudio, getHaptics, getSim, handleSimEvents, syncHud, updateMenuFocus],
  );

  const playHandAction = useCallback(() => {
    if (resolvingRef.current) return;
    void getAudio().unlockAndStartMusic();
    const events = getSim().playSelectedHand();
    handleSimEvents(events, true, true);
  }, [getAudio, getSim, handleSimEvents]);

  const discardAction = useCallback(() => {
    if (resolvingRef.current) return;
    void getAudio().unlockAndStartMusic();
    const events = getSim().discardSelected();
    handleSimEvents(events, true, false);
  }, [getAudio, getSim, handleSimEvents]);

  const callTrucoAction = useCallback(() => {
    if (resolvingRef.current) return;
    void getAudio().unlockAndStartMusic();
    const events = getSim().callTruco();
    handleSimEvents(events, true, false);
  }, [getAudio, getSim, handleSimEvents]);

  const buyOfferAction = useCallback(
    (idx: number) => {
      if (resolvingRef.current) return;
      void getAudio().unlockAndStartMusic();
      const events = getSim().buyShopOffer(idx);
      handleSimEvents(events, true, false);
    },
    [getAudio, getSim, handleSimEvents],
  );

  const sellJokerAction = useCallback(
    (idx: number) => {
      if (resolvingRef.current) return;
      void getAudio().unlockAndStartMusic();
      const events = getSim().sellJoker(idx);
      handleSimEvents(events, true, false);
    },
    [getAudio, getSim, handleSimEvents],
  );

  const rerollAction = useCallback(() => {
    if (resolvingRef.current) return;
    void getAudio().unlockAndStartMusic();
    const events = getSim().rerollShop();
    handleSimEvents(events, true, false);
  }, [getAudio, getSim, handleSimEvents]);

  const nextBlindAction = useCallback(() => {
    if (resolvingRef.current) return;
    void getAudio().unlockAndStartMusic();
    const events = getSim().proceedToNextBlind();
    handleSimEvents(events, true, false);
  }, [getAudio, getSim, handleSimEvents]);

  const toggleMute = useCallback(() => {
    const audio = getAudio();
    const next = !audio.isMuted;
    audio.setMuted(next);
    if (!next) void audio.unlockAndStartMusic();
    setMuted(next);
  }, [getAudio]);

  const togglePause = useCallback(() => {
    flushResolution();
    const sim = getSim();
    sim.togglePause();
    updateMenuFocus(0);
    sceneRef.current?.syncVisualsFromState(false);
    syncHud();
  }, [flushResolution, getSim, syncHud, updateMenuFocus]);

  const pauseOnHidden = useCallback(() => {
    flushResolution();
    const sim = getSim();
    getAudio().pauseMusic();
    if (sim.state.phase === 'playing' || sim.state.phase === 'shop') {
      sim.pause();
      sceneRef.current?.syncVisualsFromState(false);
      syncHud();
    }
  }, [flushResolution, getAudio, getSim, syncHud]);

  const handleShare = useCallback(async () => {
    const s = getSim().state;
    const outcome = await shareTrucoScore({
      score: s.score,
      bestScore: s.bestScore,
      bestHandScore: s.bestHandScore,
      blindsCleared: s.blindsCleared,
      trucoWins: s.trucoWins,
      mode: s.mode,
      dailyCode: s.dailyCode,
      jokers: s.jokers,
    });
    if (outcome.ok) {
      setShareNote(
        outcome.method === 'whatsapp'
          ? 'Card pronto no WhatsApp!'
          : outcome.method === 'download'
            ? 'Cartão da Mesa salvo em PNG!'
            : 'Mesa compartilhada!',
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

    const scene = new TrucoScene(sim, {
      onCardToggle: (cardId) => {
        if (resolvingRef.current) return;
        void audio.unlockAndStartMusic();
        const wasSelected = sim.state.selectedIds.includes(cardId);
        if (sim.toggleCardById(cardId)) {
          audio.playCardSelect(!wasSelected);
          getHaptics().pulse('light');
          sceneRef.current?.syncVisualsFromState(false);
          syncHud();
        }
      },
      onCenterPlayTap: () => {
        playHandAction();
      },
      onScoreStepAudio: (stepIndex, isMult) => {
        audio.playScoreStep(stepIndex, isMult);
      },
      onFpsSample: (fps) => {
        fpsRef.current = fps;
      },
      onResolutionComplete: () => {
        resolvingRef.current = false;
        syncHud();
      },
    });
    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: host,
      width: currentGameSize.width,
      height: currentGameSize.height,
      backgroundColor: '#0b3322',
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
        if (resolvingRef.current) return;

        if (sim.state.phase === 'playing') {
          if (code >= 'Digit1' && code <= 'Digit7') {
            const idx = Number(code.slice(5)) - 1;
            const card = sim.state.hand[idx];
            if (card) {
              const wasSel = sim.state.selectedIds.includes(card.id);
              sim.toggleCardByIndex(idx);
              audio.playCardSelect(!wasSel);
              sceneRef.current?.syncVisualsFromState(false);
              syncHud();
            }
          } else if (code === 'ArrowLeft' || code === 'KeyA') {
            sim.moveFocus(-1);
            sceneRef.current?.syncVisualsFromState(false);
          } else if (code === 'ArrowRight') {
            sim.moveFocus(1);
            sceneRef.current?.syncVisualsFromState(false);
          } else if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyS') {
            const card = sim.state.hand[sim.state.focusedIndex];
            if (card) {
              const wasSel = sim.state.selectedIds.includes(card.id);
              sim.toggleCardByIndex(sim.state.focusedIndex);
              audio.playCardSelect(!wasSel);
              sceneRef.current?.syncVisualsFromState(false);
              syncHud();
            }
          } else if (code === 'Space' || code === 'Enter') {
            playHandAction();
          } else if (code === 'KeyD') {
            discardAction();
          } else if (code === 'KeyT') {
            callTrucoAction();
          } else if (code === 'KeyR') {
            startRun(sim.state.mode);
          }
        } else if (sim.state.phase === 'shop') {
          if (code === 'Digit1') buyOfferAction(0);
          else if (code === 'Digit2') buyOfferAction(1);
          else if (code === 'Digit3') buyOfferAction(2);
          else if (code === 'KeyR') rerollAction();
          else if (code === 'Space' || code === 'Enter') nextBlindAction();
        } else if (
          (code === 'Space' || code === 'Enter') &&
          (sim.state.phase === 'title' || sim.state.phase === 'gameover')
        ) {
          startRun(sim.state.mode);
        } else if (code === 'KeyR' && (sim.state.phase === 'paused' || sim.state.phase === 'gameover')) {
          startRun(sim.state.mode);
        }
      },
    });
    const detachKb = kb.attach();
    const gamepad = new GamepadPoller();

    const unregisterQA = registerGaleraQA({
      slug: MANIFEST.slug,
      state: () => ({
        phase: sim.state.phase === 'shop' ? 'playing' : sim.state.phase,
        subPhase: sim.state.phase,
        score: sim.state.score,
        bestScore: sim.state.bestScore,
        elapsedSec: Number(elapsedRef.current.toFixed(2)),
        dailyCode: sim.state.dailyCode,
        blindIndex: sim.state.blind.index,
        blindsCleared: sim.state.blindsCleared,
        trucoCalled: sim.state.trucoCalled,
        jokerCount: sim.state.jokers.length,
        coins: sim.state.coins,
      }),
      start: (mode = 'normal') => startRun(mode),
      restart: () => startRun(sim.state.mode),
      stepInput: (input) => {
        flushResolution();
        const prevPhase = sim.state.phase;
        const events = sim.stepInput(input);
        const startedNewRun =
          (prevPhase === 'title' || prevPhase === 'gameover') && sim.state.phase === 'playing';
        if (startedNewRun) {
          elapsedRef.current = 0;
          sceneRef.current?.resetTransientState();
          sceneRef.current?.syncVisualsFromState(true);
        }
        handleSimEvents(events, true, false);
      },
      triggerGameOver: () => {
        flushResolution();
        const events = sim.triggerGameOver();
        handleSimEvents(events, true, false);
      },
      fps: () => fpsRef.current,
      seed: () => sim.state.seed,
      audioState: () => audio.state,
      shareCard: async () => {
        const s = sim.state;
        const card = renderTrucoShareCard({
          score: s.score,
          bestScore: s.bestScore,
          bestHandScore: s.bestHandScore,
          blindsCleared: s.blindsCleared,
          trucoWins: s.trucoWins,
          mode: s.mode,
          dailyCode: s.dailyCode,
          jokers: s.jokers,
        });
        return Boolean(card && card.width > 0 && card.height > 0);
      },
    });

    let rafId = 0;
    let padCooldown = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      const rawDt = (now - lastNow) / 1000;
      const dt = Number.isFinite(rawDt) ? Math.min(0.05, Math.max(0.001, rawDt)) : 0.016;
      lastNow = now;
      if (sim.state.phase === 'playing' || sim.state.phase === 'shop') {
        elapsedRef.current += dt;
      }
      if (padCooldown > 0) padCooldown -= dt;

      const pad = gamepad.poll();
      if (pad.connected && !resolvingRef.current) {
        const navDx =
          Math.abs(pad.axes[0]) > 0.45
            ? Math.sign(pad.axes[0])
            : (pad.pressed[10] ? 1 : 0) - (pad.pressed[9] ? 1 : 0);

        if (sim.state.phase === 'playing') {
          if (padCooldown <= 0 && navDx !== 0) {
            sim.moveFocus(navDx);
            sceneRef.current?.syncVisualsFromState(false);
            padCooldown = 0.16;
          }
          if (pad.justPressed[4]) {
            sim.moveFocus(-1);
            sceneRef.current?.syncVisualsFromState(false);
          }
          if (pad.justPressed[5]) {
            sim.moveFocus(1);
            sceneRef.current?.syncVisualsFromState(false);
          }
          if (pad.justPressed[3]) {
            void audio.unlockAndStartMusic();
            const card = sim.state.hand[sim.state.focusedIndex];
            if (card) {
              const wasSel = sim.state.selectedIds.includes(card.id);
              sim.toggleCardByIndex(sim.state.focusedIndex);
              audio.playCardSelect(!wasSel);
              getHaptics().pulse('light');
              sceneRef.current?.syncVisualsFromState(false);
              syncHud();
            }
          }
          if (pad.justPressed[0]) playHandAction();
          if (pad.justPressed[2]) discardAction();
          if (pad.justPressed[1]) callTrucoAction();
          if (pad.justPressed[6]) togglePause();
        } else if (sim.state.phase === 'shop') {
          const offerCount = sim.state.shopOffers.length || SHOP_OFFER_COUNT;
          const ownedCount = sim.state.jokers.length;
          if (padCooldown <= 0 && navDx !== 0) {
            updateShopFocus(shopFocusRef.current + navDx);
            padCooldown = 0.18;
          }
          if (pad.justPressed[4]) updateShopFocus(shopFocusRef.current - 1);
          if (pad.justPressed[5]) updateShopFocus(shopFocusRef.current + 1);
          const shopAction = resolveShopGamepadAction(pad, shopFocusRef.current, offerCount, ownedCount);
          if (shopAction) {
            if (shopAction.kind === 'buy') buyOfferAction(shopAction.index);
            else if (shopAction.kind === 'sell') sellJokerAction(shopAction.index);
            else if (shopAction.kind === 'focus') updateShopFocus(shopAction.index);
            else if (shopAction.kind === 'reroll') rerollAction();
            else if (shopAction.kind === 'next') nextBlindAction();
            else if (shopAction.kind === 'pause') togglePause();
          }
        } else if (sim.state.phase === 'paused') {
          if (padCooldown <= 0 && navDx !== 0) {
            updateMenuFocus(menuFocusRef.current + navDx);
            padCooldown = 0.2;
          }
          if (pad.justPressed[0]) {
            if (menuFocusRef.current === 0) togglePause();
            else startRun(sim.state.mode);
          }
          if (pad.justPressed[6]) togglePause();
        } else if (sim.state.phase === 'title') {
          if (padCooldown <= 0 && navDx !== 0) {
            updateMenuFocus(menuFocusRef.current + navDx);
            padCooldown = 0.2;
          }
          if (pad.justPressed[0] || pad.justPressed[6]) {
            startRun(menuFocusRef.current === 1 ? 'daily' : 'normal');
          }
        } else if (sim.state.phase === 'gameover') {
          if (padCooldown <= 0 && navDx !== 0) {
            updateMenuFocus(menuFocusRef.current + navDx);
            padCooldown = 0.2;
          }
          if (pad.justPressed[0] || pad.justPressed[6]) {
            if (menuFocusRef.current === 1) void handleShare();
            else startRun(sim.state.mode);
          }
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
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    };
  }, [
    buyOfferAction,
    callTrucoAction,
    discardAction,
    flushResolution,
    getAudio,
    getHaptics,
    getSim,
    handleShare,
    handleSimEvents,
    nextBlindAction,
    playHandAction,
    rerollAction,
    sellJokerAction,
    startRun,
    syncHud,
    toggleMute,
    togglePause,
    updateMenuFocus,
    updateShopFocus,
  ]);

  const progressPct = Math.min(100, Math.round((hud.roundScore / Math.max(1, hud.blind.targetScore)) * 100));
  const previewWinsBlind =
    hud.selectedCount > 0 &&
    !hud.previewHasHidden &&
    hud.roundScore + hud.previewTotal >= hud.blind.targetScore;
  const shopTarget = resolveShopFocusTarget(
    shopFocus,
    hud.shopOffers.length || SHOP_OFFER_COUNT,
    hud.jokers.length,
  );

  return (
    <GameShell manifest={MANIFEST} onVisibilityHidden={pauseOnHidden}>
      <div className="truco-stage">
        <div ref={hostRef} className="truco-canvas-host" />

        {hud.phase === 'playing' && (
          <>
            <div className="truco-hud-top-wrap">
              <div className="truco-hud-top">
                <div className={`truco-pill truco-target-pill ${hud.trucoCalled ? 'truco-active' : ''}`}>
                  <div className="truco-target-head">
                    <span className="truco-blind-name">
                      {hud.trucoCalled ? '🔥 ' : ''}
                      {hud.blind.shortName}
                    </span>
                    <span className="truco-target-nums">
                      {fmtCompact(hud.roundScore)}/{fmtCompact(hud.blind.targetScore)}
                    </span>
                  </div>
                  <div className="truco-progress-track">
                    <div className="truco-progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>

                <div className="truco-pill truco-stats-pill">
                  <div className="truco-stat">
                    <span className="truco-lbl">{hud.mode === 'daily' ? `#${hud.dailyCode}` : 'Pontos'}</span>
                    <strong className="truco-val">{fmtCompact(hud.score)}</strong>
                  </div>
                  <div className="truco-div" />
                  <div className="truco-stat">
                    <span className="truco-lbl">Mãos</span>
                    <strong className="truco-val truco-val-em">{hud.handsLeft}</strong>
                  </div>
                  <div className="truco-div" />
                  <div className="truco-stat">
                    <span className="truco-lbl">Desc.</span>
                    <strong className="truco-val truco-val-amber">{hud.discardsLeft}</strong>
                  </div>
                </div>

                <div className="truco-actions-top">
                  <div className="truco-pill truco-coin-pill" title="Fichas do Boteco">
                    <Coins size={14} className="truco-coin-icon" />
                    <span>{hud.coins}</span>
                  </div>
                  <button
                    type="button"
                    className="truco-icon-btn"
                    onClick={toggleMute}
                    aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                  >
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <button
                    type="button"
                    className="truco-icon-btn"
                    onClick={togglePause}
                    aria-label="Pausar mesa"
                  >
                    <Pause size={15} />
                  </button>
                </div>
              </div>

              {hud.blind.bossLabel && (
                <div className="truco-boss-ribbon" role="status">
                  👑 {hud.blind.bossLabel}
                </div>
              )}
            </div>

            <div className="truco-dock-bottom">
              <div className={`truco-preview-pill ${previewWinsBlind ? 'winning' : ''}`}>
                <span className="truco-preview-hand">{hud.previewName}</span>
                {hud.selectedCount > 0 && (
                  <span className="truco-preview-math">
                    <span className="truco-chip-num">{hud.previewHasHidden ? '?' : hud.previewChips}</span>
                    <span className="truco-x">×</span>
                    <span className="truco-mult-num">{hud.previewHasHidden ? '?' : hud.previewMult}</span>
                    <span className="truco-eq">
                      = {hud.previewHasHidden ? '???' : fmt(hud.previewTotal)}
                      {previewWinsBlind ? ' ★' : ''}
                    </span>
                  </span>
                )}
              </div>

              <div className="truco-controls-row">
                <button
                  type="button"
                  className="truco-btn truco-btn-discard"
                  onClick={discardAction}
                  disabled={hud.resolving || hud.discardsLeft <= 0 || hud.selectedCount === 0}
                >
                  <Trash2 size={15} />
                  <span>Descartar ({hud.discardsLeft})</span>
                </button>

                <button
                  type="button"
                  className="truco-btn truco-btn-play"
                  onClick={playHandAction}
                  disabled={hud.resolving || hud.handsLeft <= 0}
                >
                  <Play size={16} />
                  <span>Jogar Mão</span>
                </button>

                <button
                  type="button"
                  className={`truco-btn truco-btn-truco ${hud.trucoCalled ? 'called' : ''}`}
                  onClick={callTrucoAction}
                  disabled={hud.resolving || hud.trucoCalled}
                  title="Sobe a meta em 1.5× para ganhar 2.5× Fichas e 1.5× pontuação acumulada!"
                >
                  <Flame size={16} />
                  <span>{hud.trucoCalled ? 'TRUCADO!' : 'TRUCO!'}</span>
                </button>
              </div>
            </div>
          </>
        )}

        {hud.phase === 'shop' && (
          <div className="truco-overlay">
            <div className="truco-card truco-shop-card" role="dialog" aria-label="Balcão do Boteco">
              <div className="truco-shop-head">
                <div>
                  <div className="truco-badge">BALCÃO DO BOTECO · MESA VENCIDA!</div>
                  <h2 className="truco-shop-title">Drafte Cartas de Boteco</h2>
                </div>
                <div className="truco-shop-wallet">
                  <Coins size={16} className="truco-coin-icon" />
                  <strong>{hud.coins}</strong>
                  <span className="truco-slot-count">
                    Coringas {hud.jokers.length}/{MAX_JOKERS}
                  </span>
                </div>
              </div>

              <div className="truco-shop-grid">
                {hud.shopOffers.map((offer, idx) => {
                  const def = getJokerDef(offer.jokerId);
                  const owned = hud.jokers.some((j) => j.id === offer.jokerId);
                  const canBuy =
                    !offer.sold && !owned && hud.jokers.length < MAX_JOKERS && hud.coins >= offer.cost;
                  const isFocused = shopTarget.kind === 'offer' && shopTarget.index === idx;
                  return (
                    <div
                      key={offer.offerId}
                      className={`truco-offer ${offer.sold ? 'sold' : ''} ${isFocused ? 'pad-focused' : ''}`}
                    >
                      <img src={`assets/${def.assetKey}.png`} alt={def.name} className="truco-offer-art" />
                      <div className="truco-offer-info">
                        <strong className="truco-offer-name">{def.name}</strong>
                        <span className="truco-offer-rule">{def.shortRule}</span>
                      </div>
                      <button
                        type="button"
                        className="truco-offer-btn"
                        disabled={!canBuy}
                        onClick={() => buyOfferAction(idx)}
                      >
                        {offer.sold ? 'Na Mesa' : owned ? 'Já tem' : `${offer.cost} Fichas`}
                      </button>
                    </div>
                  );
                })}
              </div>

              {hud.jokers.length > 0 && (
                <div className="truco-owned-strip">
                  <span className="truco-owned-lbl">Na mesa (toque ou A/X p/ vender):</span>
                  <div className="truco-owned-chips">
                    {hud.jokers.map((j, idx) => {
                      const def = getJokerDef(j.id);
                      const isFocused = shopTarget.kind === 'owned' && shopTarget.index === idx;
                      return (
                        <button
                          key={j.id}
                          type="button"
                          className={`truco-owned-chip ${isFocused ? 'pad-focused' : ''}`}
                          onClick={() => sellJokerAction(idx)}
                          title={`Vender ${def.name} por +${def.sellValue} Fichas`}
                        >
                          <img src={`assets/${def.assetKey}.png`} alt="" />
                          <span>{def.name.split(' ')[0]}</span>
                          <em>+{def.sellValue}</em>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="truco-cta-row">
                <button
                  type="button"
                  className={`truco-cta truco-cta-secondary ${shopTarget.kind === 'reroll' ? 'pad-focused' : ''}`}
                  disabled={hud.coins < hud.rerollCost}
                  onClick={rerollAction}
                >
                  <RefreshCw size={15} /> Trocar ({hud.rerollCost})
                </button>
                <button
                  type="button"
                  className={`truco-cta truco-cta-primary ${shopTarget.kind === 'next' ? 'pad-focused' : ''}`}
                  onClick={nextBlindAction}
                >
                  Próxima Mesa <ArrowRight size={17} />
                </button>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'title' && (
          <div className="truco-overlay">
            <div className="truco-card truco-title-card" role="dialog" aria-label="Truco Turbo">
              <div className="truco-hero-frame">
                <img
                  src="assets/portal-card.png"
                  alt="Truco Turbo — Mesa de Boteco"
                  className="truco-hero-art"
                />
                <div className="truco-hero-badge">
                  <Sparkles size={12} /> MESA DE BOTECO · GALERA GAMES
                </div>
              </div>
              <div className="truco-title-body">
                <div className="truco-title-head">
                  <img src="assets/icon-512.png" alt="" className="truco-emblem" />
                  <div className="truco-title-copy">
                    <h1 className="truco-title">Truco Turbo</h1>
                    <p className="truco-subtitle">
                      Monte mãos de <strong>1–3 cartas</strong> com Manilhas, drafte{' '}
                      <strong>Cartas de Boteco</strong> e grite <strong>TRUCO!</strong> para multiplicar a
                      mesa.
                    </p>
                  </div>
                </div>

                <div className="truco-cta-row">
                  <button
                    type="button"
                    className={`truco-cta truco-cta-primary ${menuFocus === 0 ? 'pad-focused' : ''}`}
                    onClick={() => startRun('normal')}
                  >
                    <Play size={18} /> Jogar Mesa
                  </button>
                  <button
                    type="button"
                    className={`truco-cta truco-cta-daily ${menuFocus === 1 ? 'pad-focused' : ''}`}
                    onClick={() => startRun('daily')}
                  >
                    <Calendar size={17} /> Mesa do Dia #{hud.dailyCode}
                  </button>
                </div>

                <div className="truco-meta-row">
                  <span>Recorde: {fmt(hud.bestScore)}</span>
                  <span>·</span>
                  <span>Hoje: {fmt(hud.dailyBest)}</span>
                  <span>·</span>
                  <span>Toque ou 1–7 · Espaço · D · T</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'paused' && (
          <div className="truco-overlay">
            <div className="truco-card truco-modal-card" role="dialog" aria-label="Mesa Pausada">
              <h2 className="truco-modal-title">Pausa no Boteco</h2>
              <p className="truco-modal-stat">
                {fmt(hud.score)} pts · {hud.blindsCleared} mesas vencidas · {hud.jokers.length} Coringas
              </p>
              <div className="truco-cta-row">
                <button
                  type="button"
                  className={`truco-cta truco-cta-primary ${menuFocus === 0 ? 'pad-focused' : ''}`}
                  onClick={togglePause}
                >
                  <Play size={17} /> Continuar
                </button>
                <button
                  type="button"
                  className={`truco-cta truco-cta-secondary ${menuFocus === 1 ? 'pad-focused' : ''}`}
                  onClick={() => startRun(hud.mode)}
                >
                  <RotateCcw size={16} /> Nova Mesa
                </button>
              </div>
            </div>
          </div>
        )}

        {hud.phase === 'gameover' && (
          <div className="truco-overlay">
            <div className="truco-card truco-modal-card" role="dialog" aria-label="Fim da Mesa">
              <div className="truco-badge">
                {hud.mode === 'daily' ? `MESA DO DIA #${hud.dailyCode}` : 'FIM DA MESA'}
              </div>
              <h2 className="truco-gameover-score">{fmt(hud.score)}</h2>
              <div className="truco-stats-grid">
                <div className="truco-stat-box">
                  <span className="truco-lbl">Recorde</span>
                  <strong>{fmt(hud.bestScore)}</strong>
                </div>
                <div className="truco-stat-box">
                  <span className="truco-lbl">Maior Mão</span>
                  <strong>{fmt(hud.bestHandScore)}</strong>
                </div>
                <div className="truco-stat-box">
                  <span className="truco-lbl">Mesas</span>
                  <strong>{hud.blindsCleared}</strong>
                </div>
                <div className="truco-stat-box">
                  <span className="truco-lbl">Trucos</span>
                  <strong>{hud.trucoWins}</strong>
                </div>
              </div>

              <div className="truco-cta-row">
                <button
                  type="button"
                  className={`truco-cta truco-cta-primary ${menuFocus === 0 ? 'pad-focused' : ''}`}
                  onClick={() => startRun(hud.mode)}
                >
                  <RotateCcw size={17} /> Jogar Novamente
                </button>
                <button
                  type="button"
                  className={`truco-cta truco-cta-daily ${menuFocus === 1 ? 'pad-focused' : ''}`}
                  onClick={handleShare}
                >
                  <Share2 size={16} /> Compartilhar
                </button>
              </div>
              {shareNote && <p className="truco-share-note">{shareNote}</p>}
            </div>
          </div>
        )}
      </div>
    </GameShell>
  );
}
