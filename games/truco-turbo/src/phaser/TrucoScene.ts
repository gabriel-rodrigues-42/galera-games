import Phaser from 'phaser';
import { isManilha, isZap, SUIT_META, type TrucoCard, type TrucoRank } from '../sim/cards';
import { getJokerDef, JOKER_DEFS, type OwnedJoker } from '../sim/jokers';
import type { TrucoSim, TrucoSimEvent } from '../sim/trucoSim';
import { computeHandFanPositions, computeTableLayout, type TableLayoutMetrics } from './layoutMath';

export interface TrucoSceneCallbacks {
  onCardToggle: (cardId: string) => void;
  onCenterPlayTap: () => void;
  onScoreStepAudio: (stepIndex: number, isMult: boolean) => void;
  onFpsSample: (fps: number) => void;
}

interface FloatingParticle {
  gfx: Phaser.GameObjects.Arc;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface DemoCardVisual {
  container: Phaser.GameObjects.Container;
  baseX: number;
  baseY: number;
  baseAngle: number;
  phase: number;
}

export class TrucoScene extends Phaser.Scene {
  private readonly sim: TrucoSim;
  private readonly callbacks: TrucoSceneCallbacks;

  private bgImage: Phaser.GameObjects.Image | null = null;
  private tableVignette: Phaser.GameObjects.Graphics | null = null;
  private centerPlayZone: Phaser.GameObjects.Zone | null = null;
  private playMatGraphics: Phaser.GameObjects.Graphics | null = null;

  private demoGroup: Phaser.GameObjects.Container | null = null;
  private demoCards: DemoCardVisual[] = [];

  private deckContainer: Phaser.GameObjects.Container | null = null;
  private deckCountText: Phaser.GameObjects.Text | null = null;
  private viraContainer: Phaser.GameObjects.Container | null = null;
  private manilhaPillText: Phaser.GameObjects.Text | null = null;

  private jokerSlotContainers: Phaser.GameObjects.Container[] = [];
  private handContainer: Phaser.GameObjects.Container | null = null;
  private playedContainer: Phaser.GameObjects.Container | null = null;
  private fxContainer: Phaser.GameObjects.Container | null = null;

  private scoreBannerContainer: Phaser.GameObjects.Container | null = null;
  private scoreBannerTitle: Phaser.GameObjects.Text | null = null;
  private scoreBannerMath: Phaser.GameObjects.Text | null = null;
  private scoreBannerTotal: Phaser.GameObjects.Text | null = null;

  private layout: TableLayoutMetrics;
  private particlePool: FloatingParticle[] = [];
  private ambientMotes: Array<{ dot: Phaser.GameObjects.Arc; speed: number; phase: number }> = [];
  private activeTimers: Phaser.Time.TimerEvent[] = [];
  private trucoFlashAlpha = 0;
  private trucoFlashRect: Phaser.GameObjects.Rectangle | null = null;
  private assetsReady = false;
  private elapsedTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;

  constructor(sim: TrucoSim, callbacks: TrucoSceneCallbacks) {
    super('truco-table');
    this.sim = sim;
    this.callbacks = callbacks;
    this.layout = computeTableLayout(1440, 900);
  }

  preload(): void {
    this.load.image('bg-table', 'assets/bg-table.png');
    this.load.image('card-back', 'assets/card-back.png');
    this.load.image('card-face', 'assets/card-face.png');
    for (const def of JOKER_DEFS) {
      this.load.image(def.assetKey, `assets/${def.assetKey}.png`);
    }
  }

  create(): void {
    this.assetsReady = true;
    this.layout = computeTableLayout(this.scale.width, this.scale.height);

    // 1. Sunlit emerald baize & jacaranda table backdrop
    this.bgImage = this.add.image(this.scale.width / 2, this.scale.height / 2, 'bg-table');
    this.fitBackground();

    // Subtle brass play-mat outline & ambient motes
    this.tableVignette = this.add.graphics();
    this.playMatGraphics = this.add.graphics();
    this.buildAmbientMotes();

    // Center tap zone so tapping the central play mat plays the active Truco hand
    this.centerPlayZone = this.add
      .zone(this.layout.centerX, this.layout.playZoneY, 360, 220)
      .setInteractive({ useHandCursor: true });
    this.centerPlayZone.on('pointerdown', () => {
      if (this.sim.state.phase === 'playing') {
        this.callbacks.onCenterPlayTap();
      }
    });

    // Layers in clear depth order
    this.demoGroup = this.add.container(0, 0);
    this.deckContainer = this.add.container(0, 0);
    this.viraContainer = this.add.container(0, 0);
    this.playedContainer = this.add.container(0, 0);
    this.handContainer = this.add.container(0, 0);
    this.fxContainer = this.add.container(0, 0);
    this.buildScoreBanner();

    this.trucoFlashRect = this.add
      .rectangle(
        this.scale.width / 2,
        this.scale.height / 2,
        this.scale.width,
        this.scale.height,
        0xf5b82e,
        0,
      )
      .setDepth(50);

    // Pre-allocate particle pool (zero per-frame allocations)
    for (let i = 0; i < 48; i++) {
      const gfx = this.add.circle(-100, -100, 6, 0xf5b82e, 0).setDepth(45);
      this.particlePool.push({ gfx, vx: 0, vy: 0, life: 0, maxLife: 1 });
    }

    this.buildTitleDemoCards();
    this.drawTableMat();
    this.syncVisualsFromState(true);

    this.scale.on('resize', this.handleResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.handleResize, this);
      this.clearTimers();
    });
  }

  private handleResize(): void {
    if (!this.assetsReady || !this.bgImage) return;
    this.layout = computeTableLayout(this.scale.width, this.scale.height);
    this.fitBackground();
    this.drawTableMat();
    if (this.trucoFlashRect) {
      this.trucoFlashRect.setPosition(this.scale.width / 2, this.scale.height / 2);
      this.trucoFlashRect.setSize(this.scale.width, this.scale.height);
    }
    this.rebuildTitleDemoPositions();
    this.syncVisualsFromState(false);
  }

  private fitBackground(): void {
    if (!this.bgImage) return;
    const w = this.scale.width;
    const h = this.scale.height;
    this.bgImage.setPosition(w / 2, h / 2);
    const scaleX = w / this.bgImage.width;
    const scaleY = h / this.bgImage.height;
    const scale = Math.max(scaleX, scaleY);
    this.bgImage.setScale(scale);
  }

  private drawTableMat(): void {
    if (!this.playMatGraphics || !this.tableVignette) return;
    const w = this.scale.width;
    const h = this.scale.height;
    const l = this.layout;

    this.tableVignette.clear();
    this.tableVignette.fillStyle(0x061911, 0.22);
    this.tableVignette.fillRect(0, 0, w, h);

    this.playMatGraphics.clear();
    const matW = l.mode === 'portrait' ? w * 0.82 : l.mode === 'landscape' ? w * 0.46 : w * 0.44;
    const matH = l.mode === 'portrait' ? l.playCardH * 1.18 : l.playCardH * 1.16;
    const matX = l.centerX - matW / 2;
    const matY = l.playZoneY - matH / 2;

    this.playMatGraphics.fillStyle(0x0a2e1e, 0.45);
    this.playMatGraphics.fillRoundedRect(matX, matY, matW, matH, 24);
    this.playMatGraphics.lineStyle(2.5, 0xf5b82e, this.sim.state.trucoCalled ? 0.88 : 0.36);
    this.playMatGraphics.strokeRoundedRect(matX, matY, matW, matH, 24);

    // Inner filigree line
    this.playMatGraphics.lineStyle(1, 0xfbf3e0, 0.14);
    this.playMatGraphics.strokeRoundedRect(matX + 8, matY + 8, matW - 16, matH - 16, 18);

    if (this.centerPlayZone) {
      this.centerPlayZone.setPosition(l.centerX, l.playZoneY);
      this.centerPlayZone.setSize(matW, matH);
    }

    if (this.scoreBannerContainer) {
      const bannerY = l.mode === 'portrait' ? l.playZoneY - matH * 0.5 - 32 : l.playZoneY - matH * 0.5 - 26;
      this.scoreBannerContainer.setPosition(l.centerX, bannerY);
    }
  }

  private buildAmbientMotes(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    for (let i = 0; i < 14; i++) {
      const dot = this.add.circle(
        (i * 137) % Math.max(200, w),
        (i * 89) % Math.max(200, h),
        2 + (i % 3),
        0xfde68a,
        0.16,
      );
      this.ambientMotes.push({
        dot,
        speed: 8 + (i % 5) * 4,
        phase: i * 0.75,
      });
    }
  }

  private buildScoreBanner(): void {
    this.scoreBannerContainer = this.add
      .container(this.layout.centerX, this.layout.playZoneY - 125)
      .setDepth(35);
    const pillBg = this.add.graphics();
    pillBg.fillStyle(0x140c07, 0.88);
    pillBg.fillRoundedRect(-210, -28, 420, 56, 16);
    pillBg.lineStyle(2, 0xf5b82e, 0.85);
    pillBg.strokeRoundedRect(-210, -28, 420, 56, 16);

    this.scoreBannerTitle = this.add
      .text(-190, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: '800',
        color: '#fde68a',
      })
      .setOrigin(0, 0.5);

    this.scoreBannerMath = this.add
      .text(28, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '20px',
        fontStyle: '900',
        color: '#6ee7b7',
      })
      .setOrigin(0.5, 0.5);

    this.scoreBannerTotal = this.add
      .text(192, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '22px',
        fontStyle: '900',
        color: '#f5b82e',
      })
      .setOrigin(1, 0.5);

    this.scoreBannerContainer.add([
      pillBg,
      this.scoreBannerTitle,
      this.scoreBannerMath,
      this.scoreBannerTotal,
    ]);
    this.scoreBannerContainer.setAlpha(0);
  }

  private buildTitleDemoCards(): void {
    if (!this.demoGroup) return;
    this.demoGroup.removeAll(true);
    this.demoCards = [];

    const sampleCards: TrucoCard[] = [
      { id: 'demo-1', rank: '4', suit: 'paus' },
      { id: 'demo-2', rank: '7', suit: 'copas' },
      { id: 'demo-3', rank: 'A', suit: 'espadas' },
      { id: 'demo-4', rank: '3', suit: 'ouros' },
      { id: 'demo-5', rank: 'K', suit: 'paus' },
    ];

    sampleCards.forEach((card, i) => {
      const visual = this.createCardContainer(card, '4', 132, 184, false, false, false);
      this.demoGroup?.add(visual);
      this.demoCards.push({
        container: visual,
        baseX: 0,
        baseY: 0,
        baseAngle: (i - 2) * 11,
        phase: i * 1.1,
      });
    });

    this.rebuildTitleDemoPositions();
  }

  private rebuildTitleDemoPositions(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const spread = Math.min(w * 0.72, 620);
    this.demoCards.forEach((dc, i) => {
      const norm = (i - 2) / 2;
      dc.baseX = w * 0.5 + norm * (spread * 0.5);
      dc.baseY = h * 0.8 + Math.abs(norm) * 28;
      dc.container.setPosition(dc.baseX, dc.baseY);
      dc.container.setAngle(dc.baseAngle);
    });
  }

  private createCardContainer(
    card: TrucoCard,
    manilhaRank: TrucoRank,
    cardW: number,
    cardH: number,
    selected: boolean,
    focused: boolean,
    interactive: boolean,
  ): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const manilha = !card.faceDown && isManilha(card, manilhaRank);
    const zap = !card.faceDown && isZap(card, manilhaRank);

    // Tactile drop shadow
    const shadow = this.add.rectangle(4, 7, cardW, cardH, 0x05110b, 0.42);
    container.add(shadow);

    // Selection or focus glow ring behind card
    if (selected || focused || manilha) {
      const glow = this.add.graphics();
      const color = selected ? 0xf5b82e : zap ? 0xfacc15 : manilha ? 0xfde68a : 0x5eead4;
      const lineW = selected ? 5 : focused ? 4 : 3;
      glow.lineStyle(lineW, color, selected ? 0.98 : 0.8);
      glow.strokeRoundedRect(-cardW / 2 - 4, -cardH / 2 - 4, cardW + 8, cardH + 8, 14);
      container.add(glow);
    }

    const imgKey = card.faceDown ? 'card-back' : 'card-face';
    const cardImg = this.add.image(0, 0, imgKey);
    cardImg.setDisplaySize(cardW, cardH);
    container.add(cardImg);

    if (!card.faceDown) {
      const suit = SUIT_META[card.suit];
      const rankSize = Math.max(18, Math.round(cardW * 0.23));
      const suitCornerSize = Math.max(15, Math.round(cardW * 0.19));
      const centerSuitSize = Math.max(34, Math.round(cardW * 0.44));

      // Top-left rank & suit
      const tlRank = this.add
        .text(-cardW * 0.36, -cardH * 0.39, card.rank, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: `${rankSize}px`,
          fontStyle: '900',
          color: suit.color,
        })
        .setOrigin(0.5, 0.5);

      const tlSuit = this.add
        .text(-cardW * 0.36, -cardH * 0.21, suit.symbol, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: `${suitCornerSize}px`,
          fontStyle: '700',
          color: suit.color,
        })
        .setOrigin(0.5, 0.5);

      // Center ornate emblem
      const centerSuit = this.add
        .text(0, manilha ? -4 : 4, suit.symbol, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: `${centerSuitSize}px`,
          fontStyle: '900',
          color: zap ? '#114d33' : suit.color,
          stroke: manilha ? '#f5b82e' : '#fbf3e0',
          strokeThickness: manilha ? 5 : 2,
        })
        .setOrigin(0.5, 0.5);

      // Bottom-right mirrored rank
      const brRank = this.add
        .text(cardW * 0.35, cardH * 0.37, card.rank, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: `${Math.round(rankSize * 0.85)}px`,
          fontStyle: '900',
          color: suit.color,
        })
        .setOrigin(0.5, 0.5);

      container.add([tlRank, tlSuit, centerSuit, brRank]);

      if (manilha) {
        const badgeBg = this.add.graphics();
        badgeBg.fillStyle(zap ? 0xd93829 : 0xf5b82e, 0.96);
        badgeBg.fillRoundedRect(-cardW * 0.36, cardH * 0.14, cardW * 0.72, Math.max(20, cardH * 0.13), 8);
        const badgeText = this.add
          .text(0, cardH * 0.14 + Math.max(10, cardH * 0.065), zap ? '⚡ ZAP' : '★ MANILHA', {
            fontFamily: 'system-ui, sans-serif',
            fontSize: `${Math.max(10, Math.round(cardW * 0.105))}px`,
            fontStyle: '900',
            color: zap ? '#fffbeb' : '#1a120b',
          })
          .setOrigin(0.5, 0.5);
        container.add([badgeBg, badgeText]);
      }
    }

    if (interactive) {
      container.setSize(cardW, cardH);
      container.setInteractive({ useHandCursor: true });
      container.on('pointerdown', () => {
        if (this.sim.state.phase === 'playing') {
          this.callbacks.onCardToggle(card.id);
        }
      });
    }

    return container;
  }

  private renderDeckAndVira(): void {
    if (!this.deckContainer || !this.viraContainer) return;
    this.deckContainer.removeAll(true);
    this.viraContainer.removeAll(true);

    const l = this.layout;
    const isPlaying = this.sim.state.phase === 'playing' || this.sim.state.phase === 'paused';
    this.deckContainer.setVisible(isPlaying);
    this.viraContainer.setVisible(isPlaying);
    if (!isPlaying) return;

    // Stacked deck cards
    for (let i = 2; i >= 0; i--) {
      const back = this.add.image(l.deckX - i * 3, l.deckY - i * 3, 'card-back');
      back.setDisplaySize(l.viraW, l.viraH);
      this.deckContainer.add(back);
    }

    const countBg = this.add.graphics();
    countBg.fillStyle(0x1a120b, 0.9);
    countBg.fillRoundedRect(l.deckX - 36, l.deckY + l.viraH * 0.5 + 8, 72, 26, 10);
    countBg.lineStyle(1.5, 0xf5b82e, 0.7);
    countBg.strokeRoundedRect(l.deckX - 36, l.deckY + l.viraH * 0.5 + 8, 72, 26, 10);
    this.deckCountText = this.add
      .text(l.deckX, l.deckY + l.viraH * 0.5 + 21, `${this.sim.state.drawPile.length} cartas`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: '800',
        color: '#fbf3e0',
      })
      .setOrigin(0.5, 0.5);
    this.deckContainer.add([countBg, this.deckCountText]);

    // Vira card face-up + glowing Manilha badge
    const viraCard = this.createCardContainer(
      this.sim.state.vira,
      this.sim.state.manilhaRank,
      l.viraW,
      l.viraH,
      false,
      false,
      false,
    );
    viraCard.setPosition(l.viraX, l.viraY);
    viraCard.setAngle(6);
    this.viraContainer.add(viraCard);

    const viraLabelBg = this.add.graphics();
    viraLabelBg.fillStyle(0x1a120b, 0.92);
    viraLabelBg.fillRoundedRect(l.viraX - 54, l.viraY + l.viraH * 0.5 + 8, 108, 28, 10);
    viraLabelBg.lineStyle(2, 0xf5b82e, 0.95);
    viraLabelBg.strokeRoundedRect(l.viraX - 54, l.viraY + l.viraH * 0.5 + 8, 108, 28, 10);
    this.manilhaPillText = this.add
      .text(l.viraX, l.viraY + l.viraH * 0.5 + 22, `MANILHA: ${this.sim.state.manilhaRank}`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: '900',
        color: '#f5b82e',
      })
      .setOrigin(0.5, 0.5);
    this.viraContainer.add([viraLabelBg, this.manilhaPillText]);
  }

  private renderJokerShelf(): void {
    for (const c of this.jokerSlotContainers) {
      c.destroy();
    }
    this.jokerSlotContainers = [];

    const isPlaying = this.sim.state.phase === 'playing' || this.sim.state.phase === 'paused';
    if (!isPlaying) return;

    const l = this.layout;
    const slotCount = 4;
    const gap = l.mode === 'portrait' ? 16 : 22;
    const totalW = slotCount * l.jokerSize + (slotCount - 1) * gap;
    const startX = l.centerX - totalW / 2 + l.jokerSize / 2;

    for (let i = 0; i < slotCount; i++) {
      const x = startX + i * (l.jokerSize + gap);
      const y = l.jokerY;
      const slot = this.add.container(x, y).setDepth(18);
      const owned: OwnedJoker | undefined = this.sim.state.jokers[i];

      if (owned) {
        const def = getJokerDef(owned.id);
        const frame = this.add.graphics();
        frame.fillStyle(0x1a120b, 0.92);
        frame.fillRoundedRect(
          -l.jokerSize / 2 - 4,
          -l.jokerSize / 2 - 4,
          l.jokerSize + 8,
          l.jokerSize + 8,
          14,
        );
        frame.lineStyle(2.5, Phaser.Display.Color.HexStringToColor(def.accentHex).color, 0.95);
        frame.strokeRoundedRect(
          -l.jokerSize / 2 - 4,
          -l.jokerSize / 2 - 4,
          l.jokerSize + 8,
          l.jokerSize + 8,
          14,
        );

        const img = this.add.image(0, 0, def.assetKey);
        img.setDisplaySize(l.jokerSize, l.jokerSize);

        const labelBg = this.add.graphics();
        labelBg.fillStyle(0x140c07, 0.92);
        labelBg.fillRoundedRect(-l.jokerSize * 0.62, l.jokerSize / 2 + 4, l.jokerSize * 1.24, 22, 8);
        const ruleText = owned.id === 'caramelo' ? `+${4 + owned.bonusMult}× Mult` : def.shortRule;
        const lbl = this.add
          .text(0, l.jokerSize / 2 + 15, ruleText, {
            fontFamily: 'system-ui, sans-serif',
            fontSize: l.mode === 'landscape' ? '10px' : '11px',
            fontStyle: '800',
            color: '#fde68a',
          })
          .setOrigin(0.5, 0.5);

        slot.add([frame, img, labelBg, lbl]);
        slot.setData('jokerId', owned.id);
      } else {
        const empty = this.add.graphics();
        empty.fillStyle(0x072417, 0.45);
        empty.fillRoundedRect(-l.jokerSize / 2, -l.jokerSize / 2, l.jokerSize, l.jokerSize, 12);
        empty.lineStyle(1.5, 0xf5b82e, 0.25);
        empty.strokeRoundedRect(-l.jokerSize / 2, -l.jokerSize / 2, l.jokerSize, l.jokerSize, 12);
        const emptyTxt = this.add
          .text(0, 0, 'CORINGA', {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '10px',
            fontStyle: '700',
            color: 'rgba(251,243,224,0.34)',
          })
          .setOrigin(0.5, 0.5);
        slot.add([empty, emptyTxt]);
      }

      this.jokerSlotContainers.push(slot);
    }
  }

  private renderHandCards(animateEntry: boolean): void {
    if (!this.handContainer) return;
    this.handContainer.removeAll(true);

    const isPlaying = this.sim.state.phase === 'playing' || this.sim.state.phase === 'paused';
    this.handContainer.setVisible(isPlaying);
    if (!isPlaying) return;

    const hand = this.sim.state.hand;
    const selectedSet = new Set(this.sim.state.selectedIds);
    const positions = computeHandFanPositions(hand.length, this.layout);

    hand.forEach((card, idx) => {
      const pos = positions[idx];
      if (!pos) return;
      const isSelected = selectedSet.has(card.id);
      const isFocused = idx === this.sim.state.focusedIndex;
      const liftY = isSelected ? (this.layout.mode === 'portrait' ? -30 : -24) : 0;

      const visual = this.createCardContainer(
        card,
        this.sim.state.manilhaRank,
        pos.cardW,
        pos.cardH,
        isSelected,
        isFocused,
        true,
      );

      visual.setAngle(pos.angleDeg);
      visual.setScale(isSelected ? 1.07 : 1);

      if (animateEntry) {
        visual.setPosition(this.layout.deckX, this.layout.deckY);
        visual.setAlpha(0.2);
        this.tweens.add({
          targets: visual,
          x: pos.x,
          y: pos.y + liftY,
          alpha: 1,
          duration: 210,
          delay: idx * 24,
          ease: 'Back.Out',
        });
      } else {
        visual.setPosition(pos.x, pos.y + liftY);
      }

      this.handContainer?.add(visual);
    });
  }

  private renderLastPlayedCards(): void {
    if (!this.playedContainer) return;
    this.playedContainer.removeAll(true);

    const isPlaying = this.sim.state.phase === 'playing' || this.sim.state.phase === 'paused';
    this.playedContainer.setVisible(isPlaying);
    if (!isPlaying) return;

    const cards = this.sim.state.lastPlayedCards;
    if (cards.length === 0) return;

    const l = this.layout;
    const spacing = l.playCardW * 0.96;
    const startX = l.centerX - ((cards.length - 1) * spacing) / 2;

    cards.forEach((card, i) => {
      const visual = this.createCardContainer(
        card,
        this.sim.state.manilhaRank,
        l.playCardW,
        l.playCardH,
        false,
        false,
        false,
      );
      visual.setPosition(startX + i * spacing, l.playZoneY);
      visual.setAngle((i - (cards.length - 1) / 2) * 4);
      visual.setData('cardId', card.id);
      this.playedContainer?.add(visual);
    });
  }

  private clearTimers(): void {
    for (const t of this.activeTimers) {
      t.remove(false);
    }
    this.activeTimers = [];
  }

  resetTransientState(): void {
    this.clearTimers();
    this.trucoFlashAlpha = 0;
    if (this.trucoFlashRect) this.trucoFlashRect.setAlpha(0);
    if (this.scoreBannerContainer) this.scoreBannerContainer.setAlpha(0);
    if (this.playedContainer) this.playedContainer.removeAll(true);
    if (this.fxContainer) this.fxContainer.removeAll(true);
  }

  syncVisualsFromState(animateDeal = false): void {
    if (!this.assetsReady) return;
    const isTitle = this.sim.state.phase === 'title';
    if (this.demoGroup) this.demoGroup.setVisible(isTitle);

    this.drawTableMat();
    this.renderDeckAndVira();
    this.renderJokerShelf();
    this.renderLastPlayedCards();
    this.renderHandCards(animateDeal);
  }

  emitVisualEvents(events: TrucoSimEvent[]): void {
    if (!this.assetsReady) return;
    this.drawTableMat();

    for (const ev of events) {
      if (ev.type === 'blind-start') {
        this.clearTimers();
        if (this.scoreBannerContainer) this.scoreBannerContainer.setAlpha(0);
        this.syncVisualsFromState(true);
        this.spawnFloatingBanner(
          ev.blind.bossModifier !== 'none' ? `👑 ${ev.blind.name}` : ev.blind.name,
          '#f5b82e',
          this.layout.centerX,
          this.layout.playZoneY - 12,
        );
      } else if (ev.type === 'hand-played') {
        this.clearTimers();
        this.renderLastPlayedCards();
        this.renderHandCards(false);
        this.renderDeckAndVira();
        this.animateScoreBreakdown(ev.breakdown);
      } else if (ev.type === 'discard') {
        this.syncVisualsFromState(true);
        this.spawnBurst(this.layout.centerX, this.layout.handCenterY, 0x6ee7b7, 10);
      } else if (ev.type === 'truco-called') {
        this.trucoFlashAlpha = 0.42;
        this.cameras.main.shake(220, 0.012);
        this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 24);
        this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xd93829, 16);
        this.spawnFloatingBanner(
          `🔥 TRUCO, LADRÃO! META ${ev.newTarget.toLocaleString('pt-BR')}`,
          '#f5b82e',
          this.layout.centerX,
          this.layout.playZoneY,
        );
      } else if (ev.type === 'blind-cleared') {
        this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 28);
        this.spawnFloatingBanner(
          `MESA VENCIDA! +${ev.coinsEarned} FICHAS`,
          '#6ee7b7',
          this.layout.centerX,
          this.layout.playZoneY - 30,
        );
      } else if (ev.type === 'joker-bought' || ev.type === 'joker-sold') {
        this.renderJokerShelf();
      } else if (ev.type === 'invalid-action') {
        this.cameras.main.shake(90, 0.004);
      }
    }
  }

  private animateScoreBreakdown(breakdown: NonNullable<TrucoSim['state']['lastBreakdown']>): void {
    if (
      !this.scoreBannerContainer ||
      !this.scoreBannerTitle ||
      !this.scoreBannerMath ||
      !this.scoreBannerTotal
    ) {
      return;
    }

    this.scoreBannerContainer.setAlpha(1);
    this.scoreBannerContainer.setScale(0.92);
    this.tweens.add({
      targets: this.scoreBannerContainer,
      scale: 1,
      duration: 130,
      ease: 'Back.Out',
    });

    this.scoreBannerTitle.setText(breakdown.handInfo.name.toUpperCase());
    this.scoreBannerMath.setText(`${breakdown.handInfo.baseChips} × ${breakdown.handInfo.baseMult}`);
    this.scoreBannerTotal.setText(`+${breakdown.totalScore.toLocaleString('pt-BR')}`);

    breakdown.steps.slice(1).forEach((step, idx) => {
      const timer = this.time.delayedCall(90 + idx * 105, () => {
        if (!this.scoreBannerMath || !this.scoreBannerContainer) return;
        this.scoreBannerMath.setText(`${step.chipsAfter} × ${step.multAfter}`);
        this.callbacks.onScoreStepAudio(idx, step.deltaMult > 0 || step.multFactor > 1);

        // Pulse matching played card or joker slot
        if (step.kind === 'card' && step.cardId && this.playedContainer) {
          const cardObj = this.playedContainer.list.find(
            (obj) => obj instanceof Phaser.GameObjects.Container && obj.getData('cardId') === step.cardId,
          ) as Phaser.GameObjects.Container | undefined;
          if (cardObj) {
            this.tweens.add({
              targets: cardObj,
              scale: 1.15,
              duration: 90,
              yoyo: true,
              ease: 'Quad.Out',
            });
            this.spawnFloatingPop(step.callout, '#fde68a', cardObj.x, cardObj.y - 54);
            this.spawnBurst(cardObj.x, cardObj.y, step.deltaMult > 0 ? 0xf5b82e : 0x6ee7b7, 7);
          }
        } else if (step.kind === 'joker' && step.jokerId) {
          const jokerObj = this.jokerSlotContainers.find((c) => c.getData('jokerId') === step.jokerId);
          if (jokerObj) {
            this.tweens.add({
              targets: jokerObj,
              scale: 1.24,
              duration: 100,
              yoyo: true,
              ease: 'Back.Out',
            });
            this.spawnFloatingPop(step.callout, '#fb7185', jokerObj.x, jokerObj.y + 42);
            this.spawnBurst(jokerObj.x, jokerObj.y, 0xf5b82e, 10);
          }
        }

        this.tweens.add({
          targets: this.scoreBannerContainer,
          scale: 1.07,
          duration: 70,
          yoyo: true,
        });
      });
      this.activeTimers.push(timer);
    });

    if (breakdown.totalScore >= 300) {
      this.cameras.main.shake(150, 0.008);
      this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 18);
    }
  }

  private spawnFloatingPop(text: string, color: string, x: number, y: number): void {
    if (!this.fxContainer) return;
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '22px',
        fontStyle: '900',
        color,
        stroke: '#1a120b',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0.5);
    this.fxContainer.add(label);
    this.tweens.add({
      targets: label,
      y: y - 46,
      alpha: 0,
      scale: 1.15,
      duration: 620,
      ease: 'Cubic.Out',
      onComplete: () => label.destroy(),
    });
  }

  private spawnFloatingBanner(text: string, color: string, x: number, y: number): void {
    if (!this.fxContainer) return;
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: this.layout.mode === 'portrait' ? '26px' : '32px',
        fontStyle: '900',
        color,
        stroke: '#1a120b',
        strokeThickness: 7,
      })
      .setOrigin(0.5, 0.5)
      .setScale(0.6);
    this.fxContainer.add(label);
    this.tweens.add({
      targets: label,
      scale: 1.08,
      duration: 160,
      ease: 'Back.Out',
      onComplete: () => {
        this.tweens.add({
          targets: label,
          y: y - 42,
          alpha: 0,
          duration: 780,
          delay: 260,
          ease: 'Quad.Out',
          onComplete: () => label.destroy(),
        });
      },
    });
  }

  private spawnBurst(x: number, y: number, color: number, count: number): void {
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.life > 0) continue;
      const angle = (Math.PI * 2 * spawned) / Math.max(1, count) + (spawned % 3) * 0.25;
      const speed = 110 + (spawned % 5) * 48;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 60;
      p.maxLife = 0.48 + (spawned % 4) * 0.08;
      p.life = p.maxLife;
      p.gfx.setPosition(x, y);
      p.gfx.setFillStyle(color, 1);
      p.gfx.setScale(1);
      p.gfx.setAlpha(1);
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(0.05, Math.max(0.001, delta / 1000));
    this.elapsedTime += dt;

    // FPS sampler
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.callbacks.onFpsSample(Number((this.fpsFrames / this.fpsAccum).toFixed(1)));
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Gentle sunlit dust motes
    const w = this.scale.width;
    const h = this.scale.height;
    for (const m of this.ambientMotes) {
      m.dot.y -= m.speed * dt;
      m.dot.x += Math.sin(this.elapsedTime * 0.9 + m.phase) * 7 * dt;
      if (m.dot.y < -8) {
        m.dot.y = h + 8;
        m.dot.x = (m.dot.x + 137) % Math.max(200, w);
      }
    }

    // Live Frame 0 animated card arc on title screen
    if (this.sim.state.phase === 'title') {
      for (const dc of this.demoCards) {
        dc.container.y = dc.baseY + Math.sin(this.elapsedTime * 2.1 + dc.phase) * 10;
        dc.container.angle = dc.baseAngle + Math.sin(this.elapsedTime * 1.4 + dc.phase) * 2.2;
      }
    }

    // Truco slam flash fade
    if (this.trucoFlashAlpha > 0 && this.trucoFlashRect) {
      this.trucoFlashAlpha = Math.max(0, this.trucoFlashAlpha - dt * 1.4);
      this.trucoFlashRect.setAlpha(this.trucoFlashAlpha);
    }

    // Step pooled particles
    for (const p of this.particlePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.gfx.setAlpha(0);
        continue;
      }
      p.vy += 280 * dt;
      p.gfx.x += p.vx * dt;
      p.gfx.y += p.vy * dt;
      const ratio = p.life / p.maxLife;
      p.gfx.setAlpha(ratio);
      p.gfx.setScale(0.4 + ratio * 0.8);
    }
  }
}
