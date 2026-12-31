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
  onResolutionComplete: () => void;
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
  private trucoRimGlow: Phaser.GameObjects.Graphics | null = null;

  private demoGroup: Phaser.GameObjects.Container | null = null;
  private demoCards: DemoCardVisual[] = [];

  private deckContainer: Phaser.GameObjects.Container | null = null;
  private viraContainer: Phaser.GameObjects.Container | null = null;

  private jokerSlotContainers: Phaser.GameObjects.Container[] = [];
  private handContainer: Phaser.GameObjects.Container | null = null;
  private playedContainer: Phaser.GameObjects.Container | null = null;
  private fxContainer: Phaser.GameObjects.Container | null = null;
  private activePops: Phaser.GameObjects.Text[] = [];

  /** Single unified Status / TRUCO / Score Banner in its own dedicated vertical band */
  private scoreBannerContainer: Phaser.GameObjects.Container | null = null;
  private scoreBannerBg: Phaser.GameObjects.Graphics | null = null;
  private scoreBannerTitle: Phaser.GameObjects.Text | null = null;
  private scoreBannerMath: Phaser.GameObjects.Text | null = null;
  private scoreBannerTotal: Phaser.GameObjects.Text | null = null;
  private bannerAccentColor = 0xf5b82e;

  private layout: TableLayoutMetrics;
  private particlePool: FloatingParticle[] = [];
  private ambientMotes: Array<{ dot: Phaser.GameObjects.Arc; speed: number; phase: number }> = [];
  private activeTimers: Phaser.Time.TimerEvent[] = [];
  private trucoFlashAlpha = 0;
  private trucoFlashRect: Phaser.GameObjects.Rectangle | null = null;
  private assetsReady = false;
  private cleanedUp = false;
  private resolvingPresentation = false;
  private resolvingBlindClear = false;
  private elapsedTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private cachedCardTextureKeys = new Set<string>();

  private reducedMotion = false;
  private motionMql: MediaQueryList | null = null;
  private readonly onMotionChange = (ev: MediaQueryListEvent) => {
    this.reducedMotion = ev.matches;
    if (this.reducedMotion) {
      this.trucoFlashAlpha = 0;
      this.trucoFlashRect?.setAlpha(0);
      this.zeroParticles();
    }
  };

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
    this.cleanedUp = false;
    this.assetsReady = true;
    this.layout = computeTableLayout(this.scale.width, this.scale.height);

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.motionMql.matches;
      this.motionMql.addEventListener?.('change', this.onMotionChange);
    }

    this.bgImage = this.add.image(this.scale.width / 2, this.scale.height / 2, 'bg-table');
    this.fitBackground();

    this.tableVignette = this.add.graphics();
    this.playMatGraphics = this.add.graphics();
    this.trucoRimGlow = this.add.graphics();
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
    this.fxContainer = this.add.container(0, 0).setDepth(42);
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
    const runCleanup = () => this.cleanupScene();
    this.events.once('shutdown', runCleanup);
    this.events.once('destroy', runCleanup);
  }

  private cleanupScene(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;
    this.assetsReady = false;
    this.scale?.off('resize', this.handleResize, this);
    this.motionMql?.removeEventListener?.('change', this.onMotionChange);
    this.motionMql = null;
    this.clearTimersAndPops();
    this.tweens?.killAll();
    this.zeroParticles();
    if (this.textures) {
      for (const key of this.cachedCardTextureKeys) {
        if (this.textures.exists(key)) this.textures.remove(key);
      }
    }
    this.cachedCardTextureKeys.clear();
  }

  private zeroParticles(): void {
    for (const p of this.particlePool) {
      p.life = 0;
      p.vx = 0;
      p.vy = 0;
      if (p.gfx && p.gfx.active) {
        p.gfx.setAlpha(0);
      }
    }
  }

  private getHiddenCardTextureKey(): string {
    const key = 'card-tex-hidden-seal';
    if (this.textures.exists(key)) return key;

    const w = 160;
    const h = 224;
    const canvasTex = this.textures.createCanvas(key, w, h);
    if (!canvasTex) return 'card-back';
    const ctx = canvasTex.getContext();

    const baseSrc = this.textures.get('card-back').getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    if (baseSrc) {
      ctx.drawImage(baseSrc, 0, 0, w, h);
    }

    // Distinct golden mystery medallion for Boss Mão Virada hidden cards
    ctx.fillStyle = 'rgba(18, 10, 6, 0.88)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#f5b82e';
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText('?', w / 2, h / 2 - 4);

    ctx.fillStyle = '#1a120b';
    ctx.beginPath();
    ctx.roundRect(24, h - 52, w - 48, 24, 7);
    ctx.fill();
    ctx.strokeStyle = '#f5b82e';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.fillText('OCULTA', w / 2, h - 40);

    canvasTex.refresh();
    this.cachedCardTextureKeys.add(key);
    return key;
  }

  /**
   * Pre-bakes heirloom Truco card textures onto offscreen CanvasTexture once per (rank, suit, manilha)
   * over our bespoke Nano Banana `card-face` linen plate.
   */
  private getCardTextureKey(card: TrucoCard, manilhaRank: TrucoRank): string {
    if (card.faceDown) return this.getHiddenCardTextureKey();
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

    const baseSrc = this.textures.get('card-face').getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    if (baseSrc) {
      ctx.drawImage(baseSrc, 0, 0, w, h);
    }

    const suit = SUIT_META[card.suit];
    const isCourt = card.rank === 'A' || card.rank === 'K' || card.rank === 'Q' || card.rank === 'J';

    if (isCourt || manilha) {
      ctx.save();
      ctx.strokeStyle = zap ? '#d93829' : 'rgba(212, 152, 30, 0.55)';
      ctx.lineWidth = manilha ? 3 : 2;
      ctx.strokeRect(18, 22, w - 36, h - 44);
      const grad = ctx.createRadialGradient(w / 2, h / 2 + 4, 4, w / 2, h / 2 + 4, 44);
      grad.addColorStop(0, manilha ? 'rgba(245, 184, 46, 0.34)' : 'rgba(245, 184, 46, 0.16)');
      grad.addColorStop(1, 'rgba(245, 184, 46, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 + 4, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (manilha) {
      ctx.strokeStyle = zap ? '#d93829' : '#f5b82e';
      ctx.lineWidth = 7;
      ctx.strokeRect(5, 5, w - 10, h - 10);
    }

    ctx.fillStyle = suit.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 36px system-ui, sans-serif';
    ctx.fillText(card.rank, 28, 34);
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText(suit.symbol, 28, 66);

    if (manilha) {
      ctx.fillStyle = zap ? '#d93829' : '#f5b82e';
      ctx.beginPath();
      ctx.roundRect(10, 82, 36, 22, 6);
      ctx.fill();
      ctx.fillStyle = zap ? '#fffbeb' : '#1a120b';
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.fillText(zap ? '⚡Z' : '★M', 28, 93);
    }

    ctx.font = '900 72px system-ui, sans-serif';
    if (manilha) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#f5b82e';
      ctx.strokeText(suit.symbol, w / 2, h / 2 + 6);
      ctx.fillStyle = zap ? '#0e4a31' : suit.color;
    } else {
      ctx.fillStyle = suit.color;
    }
    ctx.fillText(suit.symbol, w / 2, h / 2 + 6);

    ctx.fillStyle = suit.color;
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillText(card.rank, w - 26, h - 28);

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

  private drawBannerFrame(accentColor: number): void {
    if (!this.scoreBannerContainer || !this.scoreBannerBg) return;
    this.bannerAccentColor = accentColor;
    const l = this.layout;
    const w = this.scale.width;
    const bw = l.mode === 'portrait' ? Math.min(350, w * 0.86) : Math.min(340, l.matW);
    const bh = l.scoreBannerH;
    this.scoreBannerBg.clear();
    this.scoreBannerBg.fillStyle(0x140c07, 0.95);
    this.scoreBannerBg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 10);
    this.scoreBannerBg.lineStyle(1.75, accentColor, 0.92);
    this.scoreBannerBg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 10);

    this.scoreBannerTitle?.setPosition(-bw / 2 + 10, 0);
    this.scoreBannerMath?.setPosition(14, 0);
    this.scoreBannerTotal?.setPosition(bw / 2 - 10, 0);
    this.scoreBannerContainer.setPosition(l.centerX, l.scoreBannerY);
  }

  private setUnifiedBanner(title: string, mid: string, right: string, accentColor = 0xf5b82e): void {
    if (
      !this.scoreBannerContainer ||
      !this.scoreBannerTitle ||
      !this.scoreBannerMath ||
      !this.scoreBannerTotal
    ) {
      return;
    }
    this.drawBannerFrame(accentColor);
    this.scoreBannerTitle.setText(title);
    this.scoreBannerMath.setText(mid);
    this.scoreBannerTotal.setText(right);
    this.scoreBannerContainer.setVisible(true);
    this.scoreBannerContainer.setAlpha(1);
    if (!this.reducedMotion) {
      this.scoreBannerContainer.setScale(0.93);
      this.tweens.add({
        targets: this.scoreBannerContainer,
        scale: 1,
        duration: 115,
        ease: 'Back.Out',
      });
    } else {
      this.scoreBannerContainer.setScale(1);
    }
  }

  private isTableVisible(): boolean {
    return (
      this.sim.state.phase === 'playing' || this.sim.state.phase === 'paused' || this.resolvingPresentation
    );
  }

  private drawTableMat(): void {
    if (!this.playMatGraphics || !this.tableVignette || !this.trucoRimGlow) return;
    const w = this.scale.width;
    const h = this.scale.height;
    const l = this.layout;
    const isPlaying = this.isTableVisible();

    this.tableVignette.clear();
    this.tableVignette.fillStyle(0x061911, 0.22);
    this.tableVignette.fillRect(0, 0, w, h);

    this.playMatGraphics.clear();
    this.trucoRimGlow.clear();

    const matX = l.centerX - l.matW / 2;
    const matY = l.playZoneY - l.matH / 2;

    if (isPlaying) {
      this.playMatGraphics.fillStyle(0x082719, 0.58);
      this.playMatGraphics.fillRoundedRect(matX, matY, l.matW, l.matH, 16);
      this.playMatGraphics.lineStyle(
        2,
        this.sim.state.trucoCalled ? 0xf5b82e : 0xd4a03a,
        this.sim.state.trucoCalled ? 0.96 : 0.48,
      );
      this.playMatGraphics.strokeRoundedRect(matX, matY, l.matW, l.matH, 16);

      this.playMatGraphics.lineStyle(1, 0xfbf3e0, 0.14);
      this.playMatGraphics.strokeRoundedRect(matX + 6, matY + 6, l.matW - 12, l.matH - 12, 11);
      this.playMatGraphics.fillStyle(0xf5b82e, 0.72);
      for (const [rx, ry] of [
        [matX + 12, matY + 12],
        [matX + l.matW - 12, matY + 12],
        [matX + 12, matY + l.matH - 12],
        [matX + l.matW - 12, matY + l.matH - 12],
      ]) {
        this.playMatGraphics.fillCircle(rx, ry, 2.5);
      }

      if (this.sim.state.trucoCalled) {
        this.trucoRimGlow.lineStyle(4, 0xf59e0b, 0.46);
        this.trucoRimGlow.strokeRoundedRect(matX - 4, matY - 4, l.matW + 8, l.matH + 8, 19);
      }
    }

    if (this.centerPlayZone) {
      this.centerPlayZone.setPosition(l.centerX, l.playZoneY);
      this.centerPlayZone.setSize(l.matW, l.matH + 24);
    }

    if (this.scoreBannerContainer) {
      this.scoreBannerContainer.setVisible(isPlaying && this.scoreBannerContainer.alpha > 0);
      this.drawBannerFrame(this.bannerAccentColor);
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
      .container(this.layout.centerX, this.layout.scoreBannerY)
      .setDepth(35);
    this.scoreBannerBg = this.add.graphics();

    this.scoreBannerTitle = this.add
      .text(-130, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: '800',
        color: '#fde68a',
      })
      .setOrigin(0, 0.5);

    this.scoreBannerMath = this.add
      .text(14, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: '900',
        color: '#6ee7b7',
      })
      .setOrigin(0.5, 0.5);

    this.scoreBannerTotal = this.add
      .text(130, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12.5px',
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
    this.scoreBannerContainer.setVisible(false);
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
    const shadow = this.add.rectangle(3, 5, cardW, cardH, 0x05110b, 0.42);
    container.add(shadow);

    if (selected || focused) {
      const glow = this.add.graphics();
      if (selected) {
        glow.fillStyle(0xf5b82e, 0.22);
        glow.fillRoundedRect(-cardW / 2 - 5, -cardH / 2 - 5, cardW + 10, cardH + 10, 11);
      }
      glow.lineStyle(selected ? 3.5 : 2.5, selected ? 0xf5b82e : 0x5eead4, selected ? 1 : 0.85);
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
    const isPlaying = this.isTableVisible();
    this.deckContainer.setVisible(isPlaying);
    this.viraContainer.setVisible(isPlaying);
    if (!isPlaying) return;

    for (let i = 2; i >= 0; i--) {
      const back = this.add.image(l.deckX - i * 2, l.deckY - i * 2, 'card-back');
      back.setDisplaySize(l.viraW, l.viraH);
      this.deckContainer.add(back);
    }

    const countBg = this.add.graphics();
    countBg.fillStyle(0x1a120b, 0.94);
    countBg.fillRoundedRect(l.deckX - 27, l.deckY + l.viraH * 0.5 + 4, 54, 17, 6);
    countBg.lineStyle(1, 0xf5b82e, 0.72);
    countBg.strokeRoundedRect(l.deckX - 27, l.deckY + l.viraH * 0.5 + 4, 54, 17, 6);
    const countTxt = this.add
      .text(l.deckX, l.deckY + l.viraH * 0.5 + 12.5, `${this.sim.state.drawPile.length} cart.`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '9px',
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
    viraCard.setAngle(5);
    this.viraContainer.add(viraCard);

    const viraLabelBg = this.add.graphics();
    viraLabelBg.fillStyle(0x1a120b, 0.95);
    viraLabelBg.fillRoundedRect(l.viraX - 37, l.viraY + l.viraH * 0.5 + 4, 74, 17, 6);
    viraLabelBg.lineStyle(1.5, 0xf5b82e, 0.95);
    viraLabelBg.strokeRoundedRect(l.viraX - 37, l.viraY + l.viraH * 0.5 + 4, 74, 17, 6);
    const manilhaTxt = this.add
      .text(l.viraX, l.viraY + l.viraH * 0.5 + 12.5, `MANILHA ${this.sim.state.manilhaRank}`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '9px',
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

    const isPlaying = this.isTableVisible();
    if (!isPlaying) return;

    const l = this.layout;
    const slotCount = 4;
    const slotPitch = l.jokerSize + l.jokerGap;
    const totalW = slotCount * l.jokerSize + (slotCount - 1) * l.jokerGap;
    const startX = l.centerX - totalW / 2 + l.jokerSize / 2;

    const badgeW = Math.min(l.jokerSize + 18, slotPitch - 8);

    for (let i = 0; i < slotCount; i++) {
      const x = startX + i * slotPitch;
      const y = l.jokerY;
      const slot = this.add.container(x, y).setDepth(18);
      const owned: OwnedJoker | undefined = this.sim.state.jokers[i];

      if (owned) {
        const def = getJokerDef(owned.id);
        const frame = this.add.graphics();
        frame.fillStyle(0x1a120b, 0.94);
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

        const labelBg = this.add.graphics();
        labelBg.fillStyle(0x140c07, 0.95);
        labelBg.fillRoundedRect(-badgeW / 2, l.jokerSize / 2 + 3, badgeW, 15, 6);
        labelBg.lineStyle(1, 0xf5b82e, 0.45);
        labelBg.strokeRoundedRect(-badgeW / 2, l.jokerSize / 2 + 3, badgeW, 15, 6);

        const carameloBonus =
          this.resolvingBlindClear && owned.id === 'caramelo'
            ? Math.max(0, owned.bonusMult - 2)
            : owned.bonusMult;
        const badgeText = owned.id === 'caramelo' ? `+${4 + carameloBonus}×` : def.compactBadge;
        const lbl = this.add
          .text(0, l.jokerSize / 2 + 10.5, badgeText, {
            fontFamily: 'system-ui, sans-serif',
            fontSize: l.mode === 'landscape' ? '8px' : '9px',
            fontStyle: '900',
            color: '#fde68a',
          })
          .setOrigin(0.5, 0.5);

        slot.add([frame, img, labelBg, lbl]);
        slot.setData('jokerId', owned.id);
        slot.setData('artImg', img);
      } else {
        const empty = this.add.graphics();
        empty.fillStyle(0x072417, 0.48);
        empty.fillRoundedRect(-l.jokerSize / 2, -l.jokerSize / 2, l.jokerSize, l.jokerSize, 9);
        empty.lineStyle(1, 0xf5b82e, 0.25);
        empty.strokeRoundedRect(-l.jokerSize / 2, -l.jokerSize / 2, l.jokerSize, l.jokerSize, 9);
        const emptyTxt = this.add
          .text(0, 0, 'CORINGA', {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '7.5px',
            fontStyle: '700',
            color: 'rgba(251,243,224,0.36)',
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

    const isPlaying = this.isTableVisible();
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
      const liftY = isSelected ? this.layout.handLiftY : 0;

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
      visual.setScale(isSelected ? this.layout.handSelectedScale : 1);

      if (animateEntry && !this.reducedMotion) {
        // Keep mid-flight deal cards non-interactive until they land so they never intercept centerPlayZone taps
        visual.disableInteractive();
        visual.setPosition(this.layout.deckX, this.layout.deckY);
        visual.setAlpha(0.25);
        this.tweens.add({
          targets: visual,
          x: pos.x,
          y: pos.y + liftY,
          alpha: 1,
          duration: 185,
          delay: idx * 18,
          ease: 'Cubic.Out',
          onComplete: () => {
            if (visual.active) {
              visual.setInteractive({ useHandCursor: true });
            }
          },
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

    const isPlaying = this.isTableVisible();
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
      visual.setAngle((i - (cards.length - 1) / 2) * 3.5);
      visual.setData('cardId', card.id);
      this.playedContainer?.add(visual);
    });
  }

  private clearTimersAndPops(): void {
    for (const t of this.activeTimers) {
      t.remove(false);
    }
    this.activeTimers = [];
    for (const pop of this.activePops) {
      if (pop && pop.active) {
        this.tweens?.killTweensOf(pop);
        pop.destroy();
      }
    }
    this.activePops = [];
  }

  flushResolution(): void {
    if (!this.resolvingPresentation) return;
    this.resolvingPresentation = false;
    this.resolvingBlindClear = false;
    this.clearTimersAndPops();
    this.syncVisualsFromState(false);
  }

  resetTransientState(): void {
    this.resolvingPresentation = false;
    this.resolvingBlindClear = false;
    this.clearTimersAndPops();
    this.tweens?.killAll();
    this.zeroParticles();
    this.trucoFlashAlpha = 0;
    if (this.trucoFlashRect) this.trucoFlashRect.setAlpha(0);
    if (this.scoreBannerContainer) {
      this.scoreBannerContainer.setAlpha(0);
      this.scoreBannerContainer.setVisible(false);
    }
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

  emitVisualEvents(events: TrucoSimEvent[], holdForResolution = false): boolean {
    if (!this.assetsReady) return false;

    const hasHandPlayed = events.some((e) => e.type === 'hand-played');
    const clearEvent = events.find((e) => e.type === 'blind-cleared');
    const hasGameOver = events.some((e) => e.type === 'gameover');
    const shouldHold = holdForResolution && hasHandPlayed && Boolean(clearEvent || hasGameOver);

    this.resolvingPresentation = shouldHold;
    this.resolvingBlindClear = shouldHold && Boolean(clearEvent);
    this.drawTableMat();

    let cascadeEndMs = 0;

    for (const ev of events) {
      if (ev.type === 'blind-start') {
        this.resolvingPresentation = false;
        this.resolvingBlindClear = false;
        this.clearTimersAndPops();
        this.syncVisualsFromState(true);
        const title = ev.blind.bossModifier !== 'none' ? `👑 ${ev.blind.name}` : ev.blind.name.toUpperCase();
        this.setUnifiedBanner(title, '', `META ${ev.blind.targetScore.toLocaleString('pt-BR')}`, 0xf5b82e);
      } else if (ev.type === 'hand-played') {
        this.clearTimersAndPops();
        this.renderLastPlayedCards();
        this.renderHandCards(false);
        this.renderDeckAndVira();
        this.renderJokerShelf();
        cascadeEndMs = this.animateScoreBreakdown(ev.breakdown);
      } else if (ev.type === 'discard') {
        this.syncVisualsFromState(true);
        this.spawnBurst(this.layout.centerX, this.layout.handCenterY, 0x6ee7b7, 10);
      } else if (ev.type === 'truco-called') {
        this.clearTimersAndPops();
        this.drawTableMat();
        if (!this.reducedMotion) {
          this.trucoFlashAlpha = 0.34;
          this.cameras.main.shake(180, 0.01);
          this.spawnBurst(this.layout.centerX, this.layout.scoreBannerY, 0xf5b82e, 18);
          this.spawnBurst(this.layout.centerX, this.layout.scoreBannerY, 0xd93829, 12);
        }
        this.setUnifiedBanner(
          '🔥 TRUCO, LADRÃO!',
          `META ${ev.newTarget.toLocaleString('pt-BR')}`,
          '×2.5 FICHAS',
          0xd93829,
        );
      } else if (ev.type === 'blind-cleared') {
        if (shouldHold) {
          const bannerTimer = this.time.delayedCall(cascadeEndMs, () => {
            if (!this.reducedMotion) {
              this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 22);
            }
            this.setUnifiedBanner('✨ MESA VENCIDA!', '', `+${ev.coinsEarned} FICHAS`, 0x22c55e);
          });
          const doneTimer = this.time.delayedCall(cascadeEndMs + (this.reducedMotion ? 180 : 340), () => {
            this.resolvingPresentation = false;
            this.resolvingBlindClear = false;
            this.syncVisualsFromState(false);
            this.callbacks.onResolutionComplete();
          });
          this.activeTimers.push(bannerTimer, doneTimer);
        } else {
          if (!hasHandPlayed) this.clearTimersAndPops();
          if (!this.reducedMotion) {
            this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 22);
          }
          this.setUnifiedBanner('✨ MESA VENCIDA!', '', `+${ev.coinsEarned} FICHAS`, 0x22c55e);
        }
      } else if (ev.type === 'gameover') {
        if (shouldHold) {
          const doneTimer = this.time.delayedCall(cascadeEndMs + (this.reducedMotion ? 140 : 240), () => {
            this.resolvingPresentation = false;
            this.resolvingBlindClear = false;
            this.syncVisualsFromState(false);
            this.callbacks.onResolutionComplete();
          });
          this.activeTimers.push(doneTimer);
        } else {
          this.resolvingPresentation = false;
          this.resolvingBlindClear = false;
          this.clearTimersAndPops();
        }
      } else if (ev.type === 'joker-bought' || ev.type === 'joker-sold') {
        this.renderJokerShelf();
      } else if (ev.type === 'invalid-action') {
        if (!this.reducedMotion) {
          this.cameras.main.shake(80, 0.004);
        }
      }
    }

    return shouldHold;
  }

  private animateScoreBreakdown(breakdown: NonNullable<TrucoSim['state']['lastBreakdown']>): number {
    this.setUnifiedBanner(
      breakdown.handInfo.name.toUpperCase(),
      `${breakdown.handInfo.baseChips} × ${breakdown.handInfo.baseMult}`,
      `+${breakdown.totalScore.toLocaleString('pt-BR')}`,
      this.sim.state.trucoCalled ? 0xf59e0b : 0xf5b82e,
    );

    const stepGap = this.reducedMotion ? 45 : 90;
    const stepBase = this.reducedMotion ? 40 : 75;
    const stepCount = Math.max(0, breakdown.steps.length - 1);

    breakdown.steps.slice(1).forEach((step, idx) => {
      const timer = this.time.delayedCall(stepBase + idx * stepGap, () => {
        if (!this.scoreBannerMath || !this.scoreBannerContainer) return;
        this.scoreBannerMath.setText(`${step.chipsAfter} × ${step.multAfter}`);
        this.callbacks.onScoreStepAudio(idx, step.deltaMult > 0 || step.multFactor > 1);

        if (step.kind === 'card' && step.cardId && this.playedContainer) {
          const cardObj = this.playedContainer.list.find(
            (obj) => obj instanceof Phaser.GameObjects.Container && obj.getData('cardId') === step.cardId,
          ) as Phaser.GameObjects.Container | undefined;
          if (cardObj) {
            if (!this.reducedMotion) {
              this.tweens.add({
                targets: cardObj,
                scale: this.layout.playBounceScale,
                angle: cardObj.angle + (idx % 2 === 0 ? 4 : -4),
                duration: 85,
                yoyo: true,
                ease: 'Quad.Out',
              });
            }
            const popY = Math.max(
              this.layout.scoreBannerY + this.layout.scoreBannerH / 2 + 12,
              cardObj.y - this.layout.playCardH * 0.54,
            );
            this.spawnFloatingPop(step.callout, '#fde68a', cardObj.x, popY);
            this.spawnBurst(cardObj.x, cardObj.y - 10, step.deltaMult > 0 ? 0xf5b82e : 0x6ee7b7, 6);
          }
        } else if (step.kind === 'joker' && step.jokerId) {
          const jokerObj = this.jokerSlotContainers.find((c) => c.getData('jokerId') === step.jokerId);
          if (jokerObj) {
            if (!this.reducedMotion) {
              // Pulse only the portrait artwork with non-overshooting Quad.Out so the badge pill never shifts into the banner/deck
              const artImg = jokerObj.getData('artImg') as Phaser.GameObjects.Image | undefined;
              if (artImg && artImg.active) {
                const baseScaleX = artImg.scaleX;
                const baseScaleY = artImg.scaleY;
                this.tweens.add({
                  targets: artImg,
                  scaleX: baseScaleX * 1.12,
                  scaleY: baseScaleY * 1.12,
                  duration: 95,
                  yoyo: true,
                  ease: 'Quad.Out',
                });
              }
            }
            this.spawnFloatingPop(
              step.callout,
              '#fb7185',
              jokerObj.x,
              jokerObj.y - this.layout.jokerSize * 0.52,
            );
            this.spawnBurst(jokerObj.x, jokerObj.y, 0xf5b82e, 8);
          }
        }

        if (!this.reducedMotion) {
          this.tweens.add({
            targets: this.scoreBannerContainer,
            scale: 1.05,
            duration: 60,
            yoyo: true,
          });
        }
      });
      this.activeTimers.push(timer);
    });

    if (breakdown.totalScore >= 300 && !this.reducedMotion) {
      this.cameras.main.shake(130, 0.007);
      this.spawnBurst(this.layout.centerX, this.layout.playZoneY, 0xf5b82e, 14);
    }

    return stepBase + stepCount * stepGap + (this.reducedMotion ? 80 : 180);
  }

  private removePop(label: Phaser.GameObjects.Text): void {
    const idx = this.activePops.indexOf(label);
    if (idx >= 0) this.activePops.splice(idx, 1);
    if (label.active) label.destroy();
  }

  private spawnFloatingPop(text: string, color: string, x: number, y: number): void {
    if (!this.fxContainer) return;
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: '900',
        color,
        stroke: '#1a120b',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5);
    this.fxContainer.add(label);
    this.activePops.push(label);

    if (this.reducedMotion) {
      const t = this.time.delayedCall(400, () => this.removePop(label));
      this.activeTimers.push(t);
      return;
    }
    this.tweens.add({
      targets: label,
      y: y - 20,
      alpha: 0,
      scale: 1.08,
      duration: 480,
      ease: 'Cubic.Out',
      onComplete: () => this.removePop(label),
    });
  }

  private spawnBurst(x: number, y: number, color: number, count: number): void {
    if (this.reducedMotion) return;
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.life > 0) continue;
      const angle = (Math.PI * 2 * spawned) / Math.max(1, count) + (spawned % 3) * 0.25;
      const speed = 70 + (spawned % 5) * 30;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 36;
      p.maxLife = 0.42 + (spawned % 4) * 0.06;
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
    const rawSec = Number.isFinite(delta) ? Math.min(1, Math.max(0.001, delta / 1000)) : 0.016;
    const dt = Math.min(0.05, rawSec);
    this.elapsedTime += dt;

    this.fpsAccum += rawSec;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.callbacks.onFpsSample(Number((this.fpsFrames / this.fpsAccum).toFixed(1)));
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.reducedMotion) return;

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

    if (this.sim.state.trucoCalled && this.trucoRimGlow) {
      this.trucoRimGlow.setAlpha(0.55 + Math.sin(this.elapsedTime * 6.5) * 0.35);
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
