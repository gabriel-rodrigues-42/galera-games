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
  img: Phaser.GameObjects.Image;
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
  private viraContainer: Phaser.GameObjects.Container | null = null;

  private jokerSlotContainers: Phaser.GameObjects.Container[] = [];
  private handContainer: Phaser.GameObjects.Container | null = null;
  private playedContainer: Phaser.GameObjects.Container | null = null;
  private fxContainer: Phaser.GameObjects.Container | null = null;

  private scoreBannerContainer: Phaser.GameObjects.Container | null = null;
  private scoreBannerBg: Phaser.GameObjects.Graphics | null = null;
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
  private cachedCardTextureKeys = new Set<string>();

  constructor(sim: TrucoSim, callbacks: TrucoSceneCallbacks) {
    super('truco-table');
    this.sim = sim;
    this.callbacks = callbacks;
    this.layout = computeTableLayout(840, 525);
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

    this.bgImage = this.add.image(this.scale.width / 2, this.scale.height / 2, 'bg-table');
    this.fitBackground();

    this.tableVignette = this.add.graphics();
    this.playMatGraphics = this.add.graphics();
    this.buildAmbientMotes();

    this.centerPlayZone = this.add
      .zone(this.layout.centerX, this.layout.playZoneY, 320, 180)
      .setInteractive({ useHandCursor: true });
    this.centerPlayZone.on('pointerdown', () => {
      if (this.sim.state.phase === 'playing') {
        this.callbacks.onCenterPlayTap();
      }
    });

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

    for (let i = 0; i < 40; i++) {
      const gfx = this.add.circle(-100, -100, 4, 0xf5b82e, 0).setDepth(45);
      this.particlePool.push({ gfx, vx: 0, vy: 0, life: 0, maxLife: 1 });
    }

    this.buildTitleDemoCards();
    this.drawTableMat();
    this.syncVisualsFromState(true);

    this.scale.on('resize', this.handleResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.handleResize, this);
      this.clearTimers();
      for (const key of this.cachedCardTextureKeys) {
        if (this.textures.exists(key)) this.textures.remove(key);
      }
      this.cachedCardTextureKeys.clear();
    });
  }

  /**
   * Pre-bakes crisp Truco card textures onto offscreen CanvasTexture once per (rank, suit, manilha)
   * on top of our bespoke Nano Banana `card-face` plate, eliminating per-hand Phaser Text canvas
   * allocation stalls and locking 60 FPS under SwiftShader.
   */
  private getCardTextureKey(card: TrucoCard, manilhaRank: TrucoRank): string {
    if (card.faceDown) return 'card-back';
    const manilha = isManilha(card, manilhaRank);
    const zap = isZap(card, manilhaRank);
    const tag = zap ? 'zap' : manilha ? 'man' : 'std';
    const key = `card-tex-${card.rank}-${card.suit}-${tag}`;
    if (this.textures.exists(key)) return key;

    const w = 160;
    const h = 224;
    const canvasTex = this.textures.createCanvas(key, w, h);
    if (!canvasTex) return 'card-face';
    const ctx = canvasTex.getContext();

    // Draw bespoke Nano Banana warm cream linen card base
    const baseSrc = this.textures.get('card-face').getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    if (baseSrc) {
      ctx.drawImage(baseSrc, 0, 0, w, h);
    }

    const suit = SUIT_META[card.suit];

    // Golden shimmer border for Manilha / Zap
    if (manilha) {
      ctx.strokeStyle = zap ? '#d93829' : '#f5b82e';
      ctx.lineWidth = 7;
      ctx.strokeRect(5, 5, w - 10, h - 10);
    }

    // Top-left rank & suit
    ctx.fillStyle = suit.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 36px system-ui, sans-serif';
    ctx.fillText(card.rank, 28, 34);
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText(suit.symbol, 28, 66);

    // Center ornate suit glyph
    ctx.font = '900 72px system-ui, sans-serif';
    if (manilha) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#f5b82e';
      ctx.strokeText(suit.symbol, w / 2, h / 2 - 8);
      ctx.fillStyle = zap ? '#0e4a31' : suit.color;
    } else {
      ctx.fillStyle = suit.color;
    }
    ctx.fillText(suit.symbol, w / 2, manilha ? h / 2 - 8 : h / 2 + 4);

    // Bottom-right rank
    ctx.fillStyle = suit.color;
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText(card.rank, w - 28, h - 30);

    // Manilha / ZAP ribbon
    if (manilha) {
      ctx.fillStyle = zap ? '#d93829' : '#f5b82e';
      ctx.beginPath();
      ctx.roundRect(22, h - 72, w - 44, 28, 8);
      ctx.fill();
      ctx.fillStyle = zap ? '#fffbeb' : '#1a120b';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.fillText(zap ? '⚡ ZAP' : '★ MANILHA', w / 2, h - 57);
    }

    canvasTex.refresh();
    this.cachedCardTextureKeys.add(key);
    return key;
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
    const scale = Math.max(w / this.bgImage.width, h / this.bgImage.height);
    this.bgImage.setScale(scale);
  }

  private drawTableMat(): void {
    if (!this.playMatGraphics || !this.tableVignette) return;
    const w = this.scale.width;
    const h = this.scale.height;
    const l = this.layout;

    this.tableVignette.clear();
    this.tableVignette.fillStyle(0x061911, 0.2);
    this.tableVignette.fillRect(0, 0, w, h);

    this.playMatGraphics.clear();
    const matW = l.mode === 'portrait' ? w * 0.84 : l.mode === 'landscape' ? w * 0.45 : w * 0.44;
    const matH = l.mode === 'portrait' ? l.playCardH * 1.24 : l.playCardH * 1.18;
    const matX = l.centerX - matW / 2;
    const matY = l.playZoneY - matH / 2;

    this.playMatGraphics.fillStyle(0x0a2e1e, 0.46);
    this.playMatGraphics.fillRoundedRect(matX, matY, matW, matH, 16);
    this.playMatGraphics.lineStyle(2, 0xf5b82e, this.sim.state.trucoCalled ? 0.9 : 0.4);
    this.playMatGraphics.strokeRoundedRect(matX, matY, matW, matH, 16);

    this.playMatGraphics.lineStyle(1, 0xfbf3e0, 0.14);
    this.playMatGraphics.strokeRoundedRect(matX + 5, matY + 5, matW - 10, matH - 10, 12);

    if (this.centerPlayZone) {
      this.centerPlayZone.setPosition(l.centerX, l.playZoneY);
      this.centerPlayZone.setSize(matW, matH + 26);
    }

    if (this.scoreBannerContainer && this.scoreBannerBg) {
      const bw = l.mode === 'portrait' ? Math.min(340, w * 0.84) : 290;
      const bh = 34;
      this.scoreBannerBg.clear();
      this.scoreBannerBg.fillStyle(0x140c07, 0.92);
      this.scoreBannerBg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 11);
      this.scoreBannerBg.lineStyle(1.5, 0xf5b82e, 0.85);
      this.scoreBannerBg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 11);

      this.scoreBannerTitle?.setPosition(-bw / 2 + 12, 0);
      this.scoreBannerMath?.setPosition(16, 0);
      this.scoreBannerTotal?.setPosition(bw / 2 - 12, 0);
      this.scoreBannerContainer.setPosition(l.centerX, matY - 22);
    }
  }

  private buildAmbientMotes(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    for (let i = 0; i < 10; i++) {
      const dot = this.add.circle(
        (i * 97) % Math.max(200, w),
        (i * 61) % Math.max(200, h),
        1.8 + (i % 2),
        0xfde68a,
        0.16,
      );
      this.ambientMotes.push({
        dot,
        speed: 6 + (i % 4) * 3,
        phase: i * 0.8,
      });
    }
  }

  private buildScoreBanner(): void {
    this.scoreBannerContainer = this.add
      .container(this.layout.centerX, this.layout.playZoneY - 84)
      .setDepth(35);
    this.scoreBannerBg = this.add.graphics();

    this.scoreBannerTitle = this.add
      .text(-130, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: '800',
        color: '#fde68a',
      })
      .setOrigin(0, 0.5);

    this.scoreBannerMath = this.add
      .text(16, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: '900',
        color: '#6ee7b7',
      })
      .setOrigin(0.5, 0.5);

    this.scoreBannerTotal = this.add
      .text(130, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '14px',
        fontStyle: '900',
        color: '#f5b82e',
      })
      .setOrigin(1, 0.5);

    this.scoreBannerContainer.add([
      this.scoreBannerBg,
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
      const texKey = this.getCardTextureKey(card, '4');
      const img = this.add.image(0, 0, texKey);
      img.setDisplaySize(86, 120);
      this.demoGroup?.add(img);
      this.demoCards.push({
        img,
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
    const spread = Math.min(w * 0.72, 380);
    const cardW = Math.round(Math.min(86, w * 0.16));
    const cardH = Math.round(cardW * 1.4);
    this.demoCards.forEach((dc, i) => {
      const norm = (i - 2) / 2;
      dc.baseX = w * 0.5 + norm * (spread * 0.5);
      dc.baseY = h * 0.82 + Math.abs(norm) * 18;
      dc.img.setDisplaySize(cardW, cardH);
      dc.img.setPosition(dc.baseX, dc.baseY);
      dc.img.setAngle(dc.baseAngle);
    });
  }

  private createCardSprite(
    card: TrucoCard,
    manilhaRank: TrucoRank,
    cardW: number,
    cardH: number,
    selected: boolean,
    focused: boolean,
    interactive: boolean,
  ): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const shadow = this.add.rectangle(3, 5, cardW, cardH, 0x05110b, 0.38);
    container.add(shadow);

    if (selected || focused) {
      const glow = this.add.graphics();
      glow.lineStyle(selected ? 3.5 : 2.5, selected ? 0xf5b82e : 0x5eead4, selected ? 0.98 : 0.82);
      glow.strokeRoundedRect(-cardW / 2 - 3, -cardH / 2 - 3, cardW + 6, cardH + 6, 9);
      container.add(glow);
    }

    const texKey = this.getCardTextureKey(card, manilhaRank);
    const img = this.add.image(0, 0, texKey);
    img.setDisplaySize(cardW, cardH);
    container.add(img);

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

    for (let i = 2; i >= 0; i--) {
      const back = this.add.image(l.deckX - i * 2, l.deckY - i * 2, 'card-back');
      back.setDisplaySize(l.viraW, l.viraH);
      this.deckContainer.add(back);
    }

    const countBg = this.add.graphics();
    countBg.fillStyle(0x1a120b, 0.92);
    countBg.fillRoundedRect(l.deckX - 28, l.deckY + l.viraH * 0.5 + 5, 56, 18, 7);
    countBg.lineStyle(1, 0xf5b82e, 0.7);
    countBg.strokeRoundedRect(l.deckX - 28, l.deckY + l.viraH * 0.5 + 5, 56, 18, 7);
    const countTxt = this.add
      .text(l.deckX, l.deckY + l.viraH * 0.5 + 14, `${this.sim.state.drawPile.length} cart.`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '9.5px',
        fontStyle: '800',
        color: '#fbf3e0',
      })
      .setOrigin(0.5, 0.5);
    this.deckContainer.add([countBg, countTxt]);

    const viraCard = this.createCardSprite(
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
    viraLabelBg.fillStyle(0x1a120b, 0.94);
    viraLabelBg.fillRoundedRect(l.viraX - 40, l.viraY + l.viraH * 0.5 + 5, 80, 19, 7);
    viraLabelBg.lineStyle(1.5, 0xf5b82e, 0.95);
    viraLabelBg.strokeRoundedRect(l.viraX - 40, l.viraY + l.viraH * 0.5 + 5, 80, 19, 7);
    const manilhaTxt = this.add
      .text(l.viraX, l.viraY + l.viraH * 0.5 + 14.5, `MANILHA: ${this.sim.state.manilhaRank}`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '9.5px',
        fontStyle: '900',
        color: '#f5b82e',
      })
      .setOrigin(0.5, 0.5);
    this.viraContainer.add([viraLabelBg, manilhaTxt]);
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
    const gap = l.mode === 'portrait' ? 12 : 16;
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
          -l.jokerSize / 2 - 3,
          -l.jokerSize / 2 - 3,
          l.jokerSize + 6,
          l.jokerSize + 6,
          10,
        );
        frame.lineStyle(2, Phaser.Display.Color.HexStringToColor(def.accentHex).color, 0.95);
        frame.strokeRoundedRect(
          -l.jokerSize / 2 - 3,
          -l.jokerSize / 2 - 3,
          l.jokerSize + 6,
          l.jokerSize + 6,
          10,
        );

        const img = this.add.image(0, 0, def.assetKey);
        img.setDisplaySize(l.jokerSize, l.jokerSize);

        const labelW = Math.max(l.jokerSize * 1.18, 62);
        const labelBg = this.add.graphics();
        labelBg.fillStyle(0x140c07, 0.94);
        labelBg.fillRoundedRect(-labelW / 2, l.jokerSize / 2 + 3, labelW, 15, 6);
        const ruleText = owned.id === 'caramelo' ? `+${4 + owned.bonusMult}× Mult` : def.shortRule;
        const lbl = this.add
          .text(0, l.jokerSize / 2 + 10.5, ruleText, {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '8.5px',
            fontStyle: '800',
            color: '#fde68a',
          })
          .setOrigin(0.5, 0.5);

        slot.add([frame, img, labelBg, lbl]);
        slot.setData('jokerId', owned.id);
      } else {
        const empty = this.add.graphics();
        empty.fillStyle(0x072417, 0.45);
        empty.fillRoundedRect(-l.jokerSize / 2, -l.jokerSize / 2, l.jokerSize, l.jokerSize, 9);
        empty.lineStyle(1, 0xf5b82e, 0.25);
        empty.strokeRoundedRect(-l.jokerSize / 2, -l.jokerSize / 2, l.jokerSize, l.jokerSize, 9);
        const emptyTxt = this.add
          .text(0, 0, 'CORINGA', {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '8px',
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
      const liftY = isSelected ? (this.layout.mode === 'portrait' ? -18 : -15) : 0;

      const visual = this.createCardSprite(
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
        visual.setAlpha(0.25);
        this.tweens.add({
          targets: visual,
          x: pos.x,
          y: pos.y + liftY,
          alpha: 1,
          duration: 190,
          delay: idx * 20,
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
      const visual = this.createCardSprite(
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
          this.layout.playZoneY - 8,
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
        this.trucoFlashAlpha = 0.4;
        this.cameras.main.shake(200, 0.012);
        this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 20);
        this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xd93829, 14);
        this.spawnFloatingBanner(
          `🔥 TRUCO! META ${ev.newTarget.toLocaleString('pt-BR')}`,
          '#f5b82e',
          this.layout.centerX,
          this.layout.playZoneY,
        );
      } else if (ev.type === 'blind-cleared') {
        this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 24);
        this.spawnFloatingBanner(
          `MESA VENCIDA! +${ev.coinsEarned} FICHAS`,
          '#6ee7b7',
          this.layout.centerX,
          this.layout.playZoneY - 20,
        );
      } else if (ev.type === 'joker-bought' || ev.type === 'joker-sold') {
        this.renderJokerShelf();
      } else if (ev.type === 'invalid-action') {
        this.cameras.main.shake(80, 0.004);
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
      duration: 120,
      ease: 'Back.Out',
    });

    this.scoreBannerTitle.setText(breakdown.handInfo.name.toUpperCase());
    this.scoreBannerMath.setText(`${breakdown.handInfo.baseChips} × ${breakdown.handInfo.baseMult}`);
    this.scoreBannerTotal.setText(`+${breakdown.totalScore.toLocaleString('pt-BR')}`);

    breakdown.steps.slice(1).forEach((step, idx) => {
      const timer = this.time.delayedCall(80 + idx * 95, () => {
        if (!this.scoreBannerMath || !this.scoreBannerContainer) return;
        this.scoreBannerMath.setText(`${step.chipsAfter} × ${step.multAfter}`);
        this.callbacks.onScoreStepAudio(idx, step.deltaMult > 0 || step.multFactor > 1);

        if (step.kind === 'card' && step.cardId && this.playedContainer) {
          const cardObj = this.playedContainer.list.find(
            (obj) => obj instanceof Phaser.GameObjects.Container && obj.getData('cardId') === step.cardId,
          ) as Phaser.GameObjects.Container | undefined;
          if (cardObj) {
            this.tweens.add({
              targets: cardObj,
              scale: 1.14,
              duration: 85,
              yoyo: true,
              ease: 'Quad.Out',
            });
            this.spawnFloatingPop(step.callout, '#fde68a', cardObj.x, cardObj.y - 36);
            this.spawnBurst(cardObj.x, cardObj.y, step.deltaMult > 0 ? 0xf5b82e : 0x6ee7b7, 6);
          }
        } else if (step.kind === 'joker' && step.jokerId) {
          const jokerObj = this.jokerSlotContainers.find((c) => c.getData('jokerId') === step.jokerId);
          if (jokerObj) {
            this.tweens.add({
              targets: jokerObj,
              scale: 1.22,
              duration: 95,
              yoyo: true,
              ease: 'Back.Out',
            });
            this.spawnFloatingPop(step.callout, '#fb7185', jokerObj.x, jokerObj.y + 28);
            this.spawnBurst(jokerObj.x, jokerObj.y, 0xf5b82e, 8);
          }
        }

        this.tweens.add({
          targets: this.scoreBannerContainer,
          scale: 1.06,
          duration: 65,
          yoyo: true,
        });
      });
      this.activeTimers.push(timer);
    });

    if (breakdown.totalScore >= 300) {
      this.cameras.main.shake(140, 0.008);
      this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 14);
    }
  }

  private spawnFloatingPop(text: string, color: string, x: number, y: number): void {
    if (!this.fxContainer) return;
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '15px',
        fontStyle: '900',
        color,
        stroke: '#1a120b',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5);
    this.fxContainer.add(label);
    this.tweens.add({
      targets: label,
      y: y - 30,
      alpha: 0,
      scale: 1.12,
      duration: 560,
      ease: 'Cubic.Out',
      onComplete: () => label.destroy(),
    });
  }

  private spawnFloatingBanner(text: string, color: string, x: number, y: number): void {
    if (!this.fxContainer) return;
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: this.layout.mode === 'portrait' ? '18px' : '21px',
        fontStyle: '900',
        color,
        stroke: '#1a120b',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0.5)
      .setScale(0.65);
    this.fxContainer.add(label);
    this.tweens.add({
      targets: label,
      scale: 1.06,
      duration: 150,
      ease: 'Back.Out',
      onComplete: () => {
        this.tweens.add({
          targets: label,
          y: y - 28,
          alpha: 0,
          duration: 720,
          delay: 240,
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
      const speed = 75 + (spawned % 5) * 32;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 40;
      p.maxLife = 0.44 + (spawned % 4) * 0.07;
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

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.callbacks.onFpsSample(Number((this.fpsFrames / this.fpsAccum).toFixed(1)));
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const w = this.scale.width;
    const h = this.scale.height;
    for (const m of this.ambientMotes) {
      m.dot.y -= m.speed * dt;
      m.dot.x += Math.sin(this.elapsedTime * 0.9 + m.phase) * 5 * dt;
      if (m.dot.y < -6) {
        m.dot.y = h + 6;
        m.dot.x = (m.dot.x + 97) % Math.max(200, w);
      }
    }

    if (this.sim.state.phase === 'title') {
      for (const dc of this.demoCards) {
        dc.img.y = dc.baseY + Math.sin(this.elapsedTime * 2.1 + dc.phase) * 7;
        dc.img.angle = dc.baseAngle + Math.sin(this.elapsedTime * 1.4 + dc.phase) * 2.2;
      }
    }

    if (this.trucoFlashAlpha > 0 && this.trucoFlashRect) {
      this.trucoFlashAlpha = Math.max(0, this.trucoFlashAlpha - dt * 1.5);
      this.trucoFlashRect.setAlpha(this.trucoFlashAlpha);
    }

    for (const p of this.particlePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.gfx.setAlpha(0);
        continue;
      }
      p.vy += 200 * dt;
      p.gfx.x += p.vx * dt;
      p.gfx.y += p.vy * dt;
      const ratio = p.life / p.maxLife;
      p.gfx.setAlpha(ratio);
      p.gfx.setScale(0.4 + ratio * 0.8);
    }
  }
}
