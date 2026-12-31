import Phaser from 'phaser';
import {
  CUSTOMER_SLOTS,
  FRYER_SLOTS,
  GOLDEN_MAX,
  GOLDEN_MIN,
  MAX_DRINKS,
  RACK_SLOTS,
  type PastelSim,
  type PastelSimEvent,
} from '../sim/pastelSim';
import { CUSTOMER_SPECS, FILLING_SPECS } from '../sim/recipes';

export interface SceneCallbacks {
  onEvents: (events: PastelSimEvent[]) => void;
  onSyncHud: () => void;
  onFirstInteraction: () => void;
}

interface LayoutMetrics {
  w: number;
  h: number;
  isLandscapeMobile: boolean;
  isPortrait: boolean;
  playLeft: number;
  playRight: number;
  playTop: number;
  playBottom: number;
  customerY: number;
  customerCenters: number[];
  customerCardW: number;
  customerScale: number;
  counterBarY: number;
  fryerY: number;
  fryerCenters: number[];
  fryerRadius: number;
  rackX: number;
  rackY: number;
  rackW: number;
  rackH: number;
  drinkX: number;
  drinkY: number;
  drinkW: number;
  drinkH: number;
}

interface FloatingTextItem {
  text: Phaser.GameObjects.Text;
  vy: number;
  life: number;
  maxLife: number;
}

interface CustomerSlotVisual {
  container: Phaser.GameObjects.Container;
  portrait: Phaser.GameObjects.Image;
  bubbleBg: Phaser.GameObjects.Graphics;
  fillingIcon: Phaser.GameObjects.Image;
  drinkIcon: Phaser.GameObjects.Image;
  checkPastel: Phaser.GameObjects.Text;
  checkDrink: Phaser.GameObjects.Text;
  patienceBg: Phaser.GameObjects.Rectangle;
  patienceFill: Phaser.GameObjects.Rectangle;
  nameTag: Phaser.GameObjects.Text;
  focusRing: Phaser.GameObjects.Graphics;
  hitZone: Phaser.GameObjects.Zone;
  currentKey: string;
}

interface FryerSlotVisual {
  container: Phaser.GameObjects.Container;
  pot: Phaser.GameObjects.Image;
  pastel: Phaser.GameObjects.Image;
  badgeBg: Phaser.GameObjects.Arc;
  badgeIcon: Phaser.GameObjects.Image;
  ringGfx: Phaser.GameObjects.Graphics;
  statusLabel: Phaser.GameObjects.Text;
  hitZone: Phaser.GameObjects.Zone;
  bubbleTimer: number;
}

interface RackSlotVisual {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  pastel: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Arc;
}

export class PastelScene extends Phaser.Scene {
  private sim: PastelSim;
  private callbacks: SceneCallbacks;
  private layout!: LayoutMetrics;

  private bgImage!: Phaser.GameObjects.Image;
  private counterGfx!: Phaser.GameObjects.Graphics;
  private customerVisuals: CustomerSlotVisual[] = [];
  private fryerVisuals: FryerSlotVisual[] = [];
  private rackVisuals: RackSlotVisual[] = [];

  private drinkContainer!: Phaser.GameObjects.Container;
  private drinkBg!: Phaser.GameObjects.Graphics;
  private drinkCup1!: Phaser.GameObjects.Image;
  private drinkCup2!: Phaser.GameObjects.Image;
  private drinkBarBg!: Phaser.GameObjects.Rectangle;
  private drinkBarFill!: Phaser.GameObjects.Rectangle;
  private drinkLabel!: Phaser.GameObjects.Text;
  private drinkHitZone!: Phaser.GameObjects.Zone;

  private rackTitle!: Phaser.GameObjects.Text;
  private waveBanner!: Phaser.GameObjects.Container;
  private waveBannerBg!: Phaser.GameObjects.Graphics;
  private waveBannerText!: Phaser.GameObjects.Text;
  private waveBannerTimer = 0;

  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private bubbleEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private smokeEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private floatingPool: FloatingTextItem[] = [];
  private hudAccum = 0;
  private animTime = 0;
  private reducedMotion = false;
  private fpsAvg = 60;

  // Demo title screen bobbing figures
  private titleDemoSprites: Phaser.GameObjects.Image[] = [];

  constructor(sim: PastelSim, callbacks: SceneCallbacks) {
    super('PastelScene');
    this.sim = sim;
    this.callbacks = callbacks;
  }

  getMeasuredFps(): number {
    return Math.round(this.fpsAvg);
  }

  preload() {
    this.load.image('bg-barraca', 'assets/bg-barraca.png');
    this.load.image('customer-cida', 'assets/customer-cida.png');
    this.load.image('customer-ze', 'assets/customer-ze.png');
    this.load.image('customer-bia', 'assets/customer-bia.png');
    this.load.image('customer-tonho', 'assets/customer-tonho.png');
    this.load.image('pastel-raw', 'assets/pastel-raw.png');
    this.load.image('pastel-golden', 'assets/pastel-golden.png');
    this.load.image('pastel-burnt', 'assets/pastel-burnt.png');
    this.load.image('filling-carne', 'assets/filling-carne.png');
    this.load.image('filling-queijo', 'assets/filling-queijo.png');
    this.load.image('filling-pizza', 'assets/filling-pizza.png');
    this.load.image('filling-palmito', 'assets/filling-palmito.png');
    this.load.image('caldo-cana', 'assets/caldo-cana.png');
    this.load.image('tacho-cobre', 'assets/tacho-cobre.png');
  }

  private ensureParticleTextures() {
    if (!this.textures.exists('vfx-dot')) {
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 1);
      g.fillCircle(8, 8, 8);
      g.generateTexture('vfx-dot', 16, 16);
      g.destroy();
    }
    if (!this.textures.exists('vfx-star')) {
      const g = this.add.graphics();
      g.fillStyle(0xffe173, 1);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const r = i % 2 === 0 ? 10 : 4.5;
        const x = 10 + Math.cos(a) * r;
        const y = 10 + Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillPath();
      g.generateTexture('vfx-star', 20, 20);
      g.destroy();
    }
  }

  create() {
    this.reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    this.ensureParticleTextures();

    this.bgImage = this.add.image(0, 0, 'bg-barraca').setOrigin(0.5, 0.5).setDepth(0);
    this.counterGfx = this.add.graphics().setDepth(5);

    // Build customer slots
    this.customerVisuals = [];
    for (let i = 0; i < CUSTOMER_SLOTS; i++) {
      const container = this.add.container(0, 0).setDepth(10);
      const focusRing = this.add.graphics();
      const portrait = this.add.image(0, 0, 'customer-cida').setOrigin(0.5, 0.85);
      const bubbleBg = this.add.graphics();
      const fillingIcon = this.add.image(0, 0, 'filling-queijo').setOrigin(0.5);
      const drinkIcon = this.add.image(0, 0, 'caldo-cana').setOrigin(0.5);
      const checkPastel = this.add
        .text(0, 0, '✓', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#22c55e',
          stroke: '#1a1109',
          strokeThickness: 4,
        })
        .setOrigin(0.5);
      const checkDrink = this.add
        .text(0, 0, '✓', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#22c55e',
          stroke: '#1a1109',
          strokeThickness: 4,
        })
        .setOrigin(0.5);
      const patienceBg = this.add.rectangle(0, 0, 74, 8, 0x2b1911, 0.92).setOrigin(0, 0.5);
      const patienceFill = this.add.rectangle(0, 0, 70, 5, 0x3dbe6c, 1).setOrigin(0, 0.5);
      const nameTag = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#fff8ea',
          stroke: '#2b1911',
          strokeThickness: 3,
        })
        .setOrigin(0.5);
      const hitZone = this.add.zone(0, 0, 100, 120).setOrigin(0.5).setInteractive({ useHandCursor: true });

      const slotIdx = i;
      hitZone.on('pointerdown', () => {
        this.callbacks.onFirstInteraction();
        if (this.sim.state.phase !== 'playing') return;
        const evs = this.sim.serveCustomer(slotIdx);
        this.handleSimEvents(evs);
        this.callbacks.onEvents(evs);
        this.callbacks.onSyncHud();
      });

      container.add([
        focusRing,
        portrait,
        bubbleBg,
        fillingIcon,
        drinkIcon,
        checkPastel,
        checkDrink,
        patienceBg,
        patienceFill,
        nameTag,
        hitZone,
      ]);

      this.customerVisuals.push({
        container,
        portrait,
        bubbleBg,
        fillingIcon,
        drinkIcon,
        checkPastel,
        checkDrink,
        patienceBg,
        patienceFill,
        nameTag,
        focusRing,
        hitZone,
        currentKey: 'customer-cida',
      });
    }

    // Build 3 copper fryer slots
    this.fryerVisuals = [];
    for (let i = 0; i < FRYER_SLOTS; i++) {
      const container = this.add.container(0, 0).setDepth(20);
      const pot = this.add.image(0, 0, 'tacho-cobre').setOrigin(0.5);
      const pastel = this.add.image(0, -4, 'pastel-raw').setOrigin(0.5).setVisible(false);
      const ringGfx = this.add.graphics();
      const badgeBg = this.add.circle(0, 0, 14, 0x2b1911, 0.92).setStrokeStyle(2, 0xf5b82e);
      const badgeIcon = this.add.image(0, 0, 'filling-queijo').setOrigin(0.5).setVisible(false);
      const statusLabel = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: '800',
          color: '#fff8ea',
          stroke: '#2b1911',
          strokeThickness: 4,
        })
        .setOrigin(0.5);
      const hitZone = this.add.zone(0, 0, 100, 100).setOrigin(0.5).setInteractive({ useHandCursor: true });

      const slotIdx = i;
      hitZone.on('pointerdown', () => {
        this.callbacks.onFirstInteraction();
        if (this.sim.state.phase !== 'playing') return;
        const f = this.sim.state.fryers[slotIdx];
        const evs = f.state === 'empty' ? this.sim.smartExpressAction() : this.sim.pullFryer(slotIdx);
        this.handleSimEvents(evs);
        this.callbacks.onEvents(evs);
        this.callbacks.onSyncHud();
      });

      container.add([pot, pastel, ringGfx, badgeBg, badgeIcon, statusLabel, hitZone]);
      this.fryerVisuals.push({
        container,
        pot,
        pastel,
        badgeBg,
        badgeIcon,
        ringGfx,
        statusLabel,
        hitZone,
        bubbleTimer: i * 0.25,
      });
    }

    // Build 2 warming rack slots
    this.rackTitle = this.add
      .text(0, 0, 'BANDEJA', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '10px',
        fontStyle: '800',
        color: '#ffe2a6',
        stroke: '#2b1911',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(21);

    this.rackVisuals = [];
    for (let i = 0; i < RACK_SLOTS; i++) {
      const container = this.add.container(0, 0).setDepth(20);
      const bg = this.add.graphics();
      const glow = this.add.circle(0, 0, 24, 0xffd25a, 0.28).setVisible(false);
      const pastel = this.add.image(0, 0, 'pastel-golden').setOrigin(0.5).setVisible(false);
      const badge = this.add.image(14, 12, 'filling-queijo').setOrigin(0.5).setVisible(false);
      container.add([bg, glow, pastel, badge]);
      this.rackVisuals.push({ container, bg, pastel, badge, glow });
    }

    // Build Caldo de Cana sugarcane press station
    this.drinkContainer = this.add.container(0, 0).setDepth(20);
    this.drinkBg = this.add.graphics();
    this.drinkCup1 = this.add.image(-16, -2, 'caldo-cana').setOrigin(0.5);
    this.drinkCup2 = this.add.image(18, -2, 'caldo-cana').setOrigin(0.5);
    this.drinkBarBg = this.add.rectangle(0, 24, 84, 7, 0x1b2d1b, 0.9).setOrigin(0.5);
    this.drinkBarFill = this.add.rectangle(-41, 24, 0, 5, 0x62e66b, 1).setOrigin(0, 0.5);
    this.drinkLabel = this.add
      .text(0, -28, 'CALDO DE CANA', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '10px',
        fontStyle: '800',
        color: '#d9ffd2',
        stroke: '#162b16',
        strokeThickness: 3,
      })
      .setOrigin(0.5);
    this.drinkHitZone = this.add.zone(0, 0, 120, 74).setOrigin(0.5).setInteractive({ useHandCursor: true });

    this.drinkHitZone.on('pointerdown', () => {
      this.callbacks.onFirstInteraction();
      if (this.sim.state.phase !== 'playing') return;
      const evs = this.sim.pressDrink();
      this.handleSimEvents(evs);
      this.callbacks.onEvents(evs);
      this.callbacks.onSyncHud();
    });

    this.drinkContainer.add([
      this.drinkBg,
      this.drinkCup1,
      this.drinkCup2,
      this.drinkBarBg,
      this.drinkBarFill,
      this.drinkLabel,
      this.drinkHitZone,
    ]);

    // Animated live-stall demo customers visible on Frame 0 title screen
    const demoKeys = ['customer-cida', 'customer-ze', 'customer-tonho'];
    this.titleDemoSprites = demoKeys.map((key) =>
      this.add.image(0, 0, key).setOrigin(0.5, 0.85).setDepth(9).setVisible(false),
    );

    // Particle emitters (pooled, zero per-frame object leaks)
    this.sparkEmitter = this.add
      .particles(0, 0, 'vfx-star', {
        emitting: false,
        lifespan: { min: 320, max: 620 },
        speed: { min: 65, max: 190 },
        scale: { start: 0.9, end: 0 },
        alpha: { start: 1, end: 0 },
        gravityY: 220,
        quantity: 12,
      })
      .setDepth(40);

    this.bubbleEmitter = this.add
      .particles(0, 0, 'vfx-dot', {
        emitting: false,
        lifespan: { min: 260, max: 460 },
        speedY: { min: -45, max: -18 },
        speedX: { min: -14, max: 14 },
        scale: { start: 0.45, end: 0.08 },
        alpha: { start: 0.85, end: 0 },
        tint: [0xffe07a, 0xffb338, 0xfff5c2],
        quantity: 2,
      })
      .setDepth(26);

    this.smokeEmitter = this.add
      .particles(0, 0, 'vfx-dot', {
        emitting: false,
        lifespan: { min: 400, max: 700 },
        speedY: { min: -65, max: -25 },
        speedX: { min: -20, max: 20 },
        scale: { start: 0.7, end: 1.5 },
        alpha: { start: 0.65, end: 0 },
        tint: [0x3d3533, 0x5c5350],
        quantity: 5,
      })
      .setDepth(35);

    // Wave escalation banner
    this.waveBanner = this.add.container(0, 0).setDepth(50).setVisible(false);
    this.waveBannerBg = this.add.graphics();
    this.waveBannerText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: '900',
        color: '#2b1911',
      })
      .setOrigin(0.5);
    this.waveBanner.add([this.waveBannerBg, this.waveBannerText]);

    // Pre-allocate floating callout text pool
    this.floatingPool = Array.from({ length: 12 }, () => {
      const text = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          fontStyle: '900',
          color: '#ffdf6b',
          stroke: '#2b1911',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(45)
        .setVisible(false);
      return { text, vy: -52, life: 0, maxLife: 0.85 };
    });

    // Global canvas tap fallback: tapping empty counter triggers smartExpressAction so quick mobile play feels super responsive
    this.input.on(
      'pointerdown',
      (_pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        this.callbacks.onFirstInteraction();
        if (this.sim.state.phase !== 'playing') return;
        if (currentlyOver.length > 0) return;
        const evs = this.sim.smartExpressAction();
        if (evs.length > 0) {
          this.handleSimEvents(evs);
          this.callbacks.onEvents(evs);
          this.callbacks.onSyncHud();
        }
      },
    );

    this.applyLayout(this.scale.width, this.scale.height);
    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.applyLayout(gameSize.width, gameSize.height);
    });
  }

  private computeLayout(w: number, h: number): LayoutMetrics {
    const winH = typeof window !== 'undefined' ? window.innerHeight : h;
    const isLandscapeMobile = w > h && (winH <= 460 || w / h >= 1.85);
    const isPortrait = h >= w;

    const scaleRatio = typeof window !== 'undefined' && window.innerWidth > 0 ? w / window.innerWidth : 1;
    const topHudH = Math.round((isLandscapeMobile ? 42 : isPortrait ? 52 : 58) * scaleRatio) + 4;
    const bottomDockH = Math.round((isLandscapeMobile ? 6 : isPortrait ? 102 : 112) * scaleRatio) + 4;
    const rightDockW = isLandscapeMobile ? Math.round(196 * scaleRatio) : 0;

    const playLeft = isLandscapeMobile ? 10 : Math.max(12, Math.round((w - Math.min(w - 24, 920)) / 2));
    const playRight = isLandscapeMobile ? w - rightDockW - 8 : w - playLeft;
    const playW = Math.max(240, playRight - playLeft);
    const playTop = topHudH + 4;
    const playBottom = h - bottomDockH - 4;
    const playH = Math.max(200, playBottom - playTop);

    const customerSlotW = playW / CUSTOMER_SLOTS;
    const customerCenters = [0, 1, 2].map((i) => Math.round(playLeft + customerSlotW * (i + 0.5)));

    if (isLandscapeMobile) {
      const counterBarY = Math.round(playTop + playH * 0.45);
      const customerY = counterBarY - 2;
      const fryerAreaW = Math.round(playW * 0.62);
      const fryerStep = fryerAreaW / FRYER_SLOTS;
      const fryerCenters = [0, 1, 2].map((i) => Math.round(playLeft + fryerStep * (i + 0.5)));
      const fryerY = Math.round(counterBarY + (playBottom - counterBarY) * 0.54);
      const fryerRadius = Math.min(44, Math.floor(fryerStep * 0.4));

      const sideX = Math.round(playLeft + fryerAreaW + (playW - fryerAreaW) * 0.5);
      const sideW = Math.max(130, Math.round(playW - fryerAreaW - 14));
      const rackH = Math.round((playBottom - counterBarY - 14) * 0.44);
      const drinkH = Math.round((playBottom - counterBarY - 14) * 0.46);

      return {
        w,
        h,
        isLandscapeMobile,
        isPortrait,
        playLeft,
        playRight,
        playTop,
        playBottom,
        customerY,
        customerCenters,
        customerCardW: customerSlotW - 8,
        customerScale: Math.min(0.4, (counterBarY - playTop) / 290),
        counterBarY,
        fryerY,
        fryerCenters,
        fryerRadius,
        rackX: sideX,
        rackY: Math.round(counterBarY + 14 + rackH * 0.5),
        rackW: sideW,
        rackH,
        drinkX: sideX,
        drinkY: Math.round(playBottom - drinkH * 0.5 - 2),
        drinkW: sideW,
        drinkH,
      };
    }

    if (isPortrait) {
      const counterBarY = Math.round(playTop + playH * 0.42);
      const customerY = counterBarY - 2;
      const fryerStep = playW / FRYER_SLOTS;
      const fryerCenters = [0, 1, 2].map((i) => Math.round(playLeft + fryerStep * (i + 0.5)));
      const fryerY = Math.round(counterBarY + playH * 0.23);
      const fryerRadius = Math.min(48, Math.floor(fryerStep * 0.41));

      const lowerY = Math.round(counterBarY + playH * 0.49);
      const lowerH = Math.max(66, Math.min(82, playBottom - (fryerY + fryerRadius + 16)));
      const rackW = Math.round(playW * 0.51);
      const drinkW = Math.round(playW * 0.44);

      return {
        w,
        h,
        isLandscapeMobile,
        isPortrait,
        playLeft,
        playRight,
        playTop,
        playBottom,
        customerY,
        customerCenters,
        customerCardW: customerSlotW - 6,
        customerScale: Math.min(0.39, (counterBarY - playTop) / 410),
        counterBarY,
        fryerY,
        fryerCenters,
        fryerRadius,
        rackX: Math.round(playLeft + rackW * 0.5),
        rackY: lowerY,
        rackW,
        rackH: lowerH,
        drinkX: Math.round(playRight - drinkW * 0.5),
        drinkY: lowerY,
        drinkW,
        drinkH: lowerH,
      };
    }

    // Desktop (960x600 scaled canvas)
    const counterBarY = Math.round(playTop + playH * 0.46);
    const customerY = counterBarY - 4;
    const fryerAreaW = Math.round(playW * 0.58);
    const fryerStep = fryerAreaW / FRYER_SLOTS;
    const fryerCenters = [0, 1, 2].map((i) => Math.round(playLeft + fryerStep * (i + 0.5)));
    const fryerY = Math.round(counterBarY + (playBottom - counterBarY) * 0.52);
    const fryerRadius = Math.min(62, Math.floor(fryerStep * 0.39));

    const sideW = Math.round(playW * 0.37);
    const sideX = Math.round(playRight - sideW * 0.5);
    const sideSpan = playBottom - counterBarY - 12;

    return {
      w,
      h,
      isLandscapeMobile,
      isPortrait,
      playLeft,
      playRight,
      playTop,
      playBottom,
      customerY,
      customerCenters,
      customerCardW: customerSlotW - 14,
      customerScale: Math.min(0.56, (counterBarY - playTop) / 380),
      counterBarY,
      fryerY,
      fryerCenters,
      fryerRadius,
      rackX: sideX,
      rackY: Math.round(counterBarY + 12 + sideSpan * 0.25),
      rackW: sideW,
      rackH: Math.round(sideSpan * 0.41),
      drinkX: sideX,
      drinkY: Math.round(counterBarY + 12 + sideSpan * 0.74),
      drinkW: sideW,
      drinkH: Math.round(sideSpan * 0.43),
    };
  }

  private applyLayout(w: number, h: number) {
    if (!this.bgImage) return;
    this.layout = this.computeLayout(w, h);
    const L = this.layout;

    // Cover-fit background image cleanly
    const bgTex = this.textures.get('bg-barraca').getSourceImage();
    const bw = bgTex.width || 1200;
    const bh = bgTex.height || 900;
    const bgScale = Math.max(w / bw, h / bh);
    this.bgImage.setPosition(w * 0.5, h * 0.5).setScale(bgScale);

    // Draw warm dark-wood counter bar & workbench deck so stations pop clearly
    this.counterGfx.clear();
    // Subtle translucent scrim over workbench lower half for figure-ground contrast
    this.counterGfx.fillStyle(0x23130b, 0.76);
    this.counterGfx.fillRoundedRect(
      L.playLeft - 4,
      L.counterBarY,
      L.playRight - L.playLeft + 8,
      L.playBottom - L.counterBarY + 6,
      16,
    );
    // Counter wood beam
    this.counterGfx.fillStyle(0x7c3e1d, 0.98);
    this.counterGfx.fillRoundedRect(L.playLeft - 6, L.counterBarY - 8, L.playRight - L.playLeft + 12, 16, 6);
    this.counterGfx.lineStyle(2, 0xf5b82e, 0.85);
    this.counterGfx.strokeRoundedRect(
      L.playLeft - 6,
      L.counterBarY - 8,
      L.playRight - L.playLeft + 12,
      16,
      6,
    );

    // Position title demo figures
    this.titleDemoSprites.forEach((sp, i) => {
      sp.setPosition(L.customerCenters[i], L.customerY + 2).setScale(L.customerScale);
    });

    // Position customers with 100% unobstructed faces + speech bubbles!
    this.customerVisuals.forEach((cv, i) => {
      const cx = L.customerCenters[i];
      cv.container.setPosition(cx, L.customerY);

      const pHeight = Math.round(256 * L.customerScale);
      const portraitX = L.isLandscapeMobile ? -Math.round(L.customerCardW * 0.23) : 0;
      cv.portrait.setPosition(portraitX, 0).setScale(L.customerScale);

      const iconScale = L.isLandscapeMobile ? 0.22 : L.isPortrait ? 0.25 : 0.3;
      cv.fillingIcon.setScale(iconScale);
      cv.drinkIcon.setScale(iconScale * 0.9);

      const barW = Math.min(L.customerCardW - 14, L.isLandscapeMobile ? 96 : L.isPortrait ? 86 : 128);
      cv.patienceBg.setPosition(-barW / 2, 1).setSize(barW, L.isLandscapeMobile ? 7 : 8);
      cv.patienceFill.setPosition(-barW / 2 + 2, 1).setSize(barW - 4, L.isLandscapeMobile ? 4 : 5);
      cv.nameTag.setPosition(portraitX, -pHeight - (L.isLandscapeMobile ? 4 : 56));
      cv.hitZone.setPosition(0, -pHeight * 0.55).setSize(L.customerCardW, pHeight + 52);
    });

    // Position fryers
    this.fryerVisuals.forEach((fv, i) => {
      const fx = L.fryerCenters[i];
      fv.container.setPosition(fx, L.fryerY);
      const potScale = (L.fryerRadius * 2.15) / 256;
      fv.pot.setScale(potScale);
      fv.pastel.setScale(potScale * 0.72);
      const badgeR = L.isLandscapeMobile ? 11 : L.isPortrait ? 13 : 18;
      fv.badgeBg.setPosition(L.fryerRadius * 0.65, -L.fryerRadius * 0.58).setRadius(badgeR);
      fv.badgeIcon.setPosition(L.fryerRadius * 0.65, -L.fryerRadius * 0.58).setScale((badgeR * 1.45) / 160);
      fv.statusLabel.setPosition(0, L.fryerRadius + (L.isLandscapeMobile ? 9 : 13));
      fv.hitZone.setSize(L.fryerRadius * 2.2, L.fryerRadius * 2.2);
    });

    // Position warming rack
    this.rackTitle.setPosition(L.rackX, L.rackY - L.rackH * 0.5 + 10);
    const rackSlotW = Math.round((L.rackW - 14) / RACK_SLOTS);
    const rackSlotH = Math.max(40, L.rackH - 22);
    this.rackVisuals.forEach((rv, i) => {
      const rx = Math.round(L.rackX - L.rackW * 0.5 + 7 + rackSlotW * (i + 0.5));
      const ry = L.rackY + 8;
      rv.container.setPosition(rx, ry);
      rv.bg.clear();
      rv.bg.fillStyle(0x3a2114, 0.92);
      rv.bg.fillRoundedRect(-rackSlotW * 0.46, -rackSlotH * 0.46, rackSlotW * 0.92, rackSlotH * 0.92, 10);
      rv.bg.lineStyle(1.5, 0xc78942, 0.65);
      rv.bg.strokeRoundedRect(-rackSlotW * 0.46, -rackSlotH * 0.46, rackSlotW * 0.92, rackSlotH * 0.92, 10);
      const pScale = Math.min(rackSlotW, rackSlotH) / 210;
      rv.pastel.setScale(pScale);
      rv.badge.setPosition(rackSlotW * 0.24, rackSlotH * 0.2).setScale(pScale * 0.52);
      rv.glow.setRadius(Math.min(rackSlotW, rackSlotH) * 0.38);
    });

    // Position Caldo de Cana press
    this.drinkContainer.setPosition(L.drinkX, L.drinkY);
    this.drinkBg.clear();
    this.drinkBg.fillStyle(0x163822, 0.94);
    this.drinkBg.fillRoundedRect(-L.drinkW * 0.5, -L.drinkH * 0.5, L.drinkW, L.drinkH, 12);
    this.drinkBg.lineStyle(2, 0x4cd964, 0.85);
    this.drinkBg.strokeRoundedRect(-L.drinkW * 0.5, -L.drinkH * 0.5, L.drinkW, L.drinkH, 12);

    const cupScale = Math.min(L.drinkH * 0.66, 62) / 192;
    this.drinkCup1.setPosition(-L.drinkW * 0.16, 0).setScale(cupScale);
    this.drinkCup2.setPosition(L.drinkW * 0.16, 0).setScale(cupScale);
    this.drinkLabel.setPosition(0, -L.drinkH * 0.5 + 11);
    const dBarW = Math.max(60, L.drinkW - 24);
    this.drinkBarBg.setPosition(0, L.drinkH * 0.5 - 10).setSize(dBarW, 7);
    this.drinkBarFill.setPosition(-dBarW / 2 + 1, L.drinkH * 0.5 - 10).setSize(0, 5);
    this.drinkHitZone.setSize(L.drinkW, L.drinkH);

    // Position wave banner
    this.waveBanner.setPosition(L.w * 0.5, L.counterBarY - 6);
  }

  private spawnFloatingText(x: number, y: number, label: string, color = '#ffdf6b') {
    const slot = this.floatingPool.find((f) => f.life <= 0) ?? this.floatingPool[0];
    slot.text.setText(label).setColor(color).setPosition(x, y).setAlpha(1).setScale(1).setVisible(true);
    slot.life = slot.maxLife;
    slot.vy = this.reducedMotion ? -20 : -56;
  }

  private showWaveBanner(label: string) {
    this.waveBannerText.setText(`🔥 ${label.toUpperCase()}!`);
    const bw = Math.max(210, this.waveBannerText.width + 44);
    this.waveBannerBg.clear();
    this.waveBannerBg.fillStyle(0xf5b82e, 0.96);
    this.waveBannerBg.fillRoundedRect(-bw / 2, -20, bw, 40, 20);
    this.waveBannerBg.lineStyle(3, 0x2b1911, 1);
    this.waveBannerBg.strokeRoundedRect(-bw / 2, -20, bw, 40, 20);
    this.waveBanner.setVisible(true).setAlpha(1);
    this.waveBannerTimer = 2.1;
  }

  handleSimEvents(events: PastelSimEvent[]) {
    if (!this.layout) return;
    const L = this.layout;

    for (const ev of events) {
      switch (ev.type) {
        case 'drop-fryer': {
          const fx = L.fryerCenters[ev.slot] ?? L.w * 0.5;
          this.bubbleEmitter.emitParticleAt(fx, L.fryerY, 6);
          break;
        }
        case 'fryer-golden': {
          const fx = L.fryerCenters[ev.slot] ?? L.w * 0.5;
          this.sparkEmitter.emitParticleAt(fx, L.fryerY - 6, 8);
          this.spawnFloatingText(fx, L.fryerY - L.fryerRadius, 'DOURADO!', '#ffd84d');
          break;
        }
        case 'fryer-burnt': {
          const fx = L.fryerCenters[ev.slot] ?? L.w * 0.5;
          this.smokeEmitter.emitParticleAt(fx, L.fryerY - 10, 8);
          this.spawnFloatingText(fx, L.fryerY - L.fryerRadius, 'QUEIMOU!', '#ff6b57');
          if (!this.reducedMotion) this.cameras.main.shake(120, 0.005);
          break;
        }
        case 'order-complete': {
          const cx = L.customerCenters[ev.slot] ?? L.w * 0.5;
          const cy = L.customerY - 46;
          this.sparkEmitter.emitParticleAt(cx, cy, ev.golden ? 16 : 10);
          const tag = ev.golden
            ? `✨ DOURADO! +${ev.points}`
            : ev.combo >= 3
              ? `COMBO x${ev.combo}! +${ev.points}`
              : `+${ev.points}`;
          this.spawnFloatingText(cx, cy, tag, ev.golden ? '#ffe169' : '#7ef29d');
          if (ev.golden && !this.reducedMotion) {
            this.cameras.main.shake(80, 0.0035);
          }
          break;
        }
        case 'customer-angry': {
          const cx = L.customerCenters[ev.slot] ?? L.w * 0.5;
          this.smokeEmitter.emitParticleAt(cx, L.customerY - 48, 6);
          this.spawnFloatingText(cx, L.customerY - 56, 'SEM PACIÊNCIA!', '#ff5c5c');
          if (!this.reducedMotion) this.cameras.main.shake(150, 0.007);
          break;
        }
        case 'wave-up': {
          this.showWaveBanner(ev.label);
          break;
        }
        case 'drink-ready': {
          this.sparkEmitter.emitParticleAt(L.drinkX, L.drinkY, 6);
          break;
        }
        default:
          break;
      }
    }
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(Math.max(deltaMs / 1000, 0.001), 0.05);
    this.animTime += dt;
    this.fpsAvg = this.fpsAvg * 0.9 + Math.min(120, 1000 / Math.max(deltaMs, 1)) * 0.1;

    const st = this.sim.state;

    // Step simulation during active play
    if (st.phase === 'playing') {
      const evs = this.sim.step(dt);
      if (evs.length > 0) {
        this.handleSimEvents(evs);
        this.callbacks.onEvents(evs);
        this.callbacks.onSyncHud();
      } else {
        this.hudAccum += dt;
        if (this.hudAccum >= 0.12) {
          this.hudAccum = 0;
          this.callbacks.onSyncHud();
        }
      }
    }

    // Update floating text pool
    for (const item of this.floatingPool) {
      if (item.life <= 0) continue;
      item.life -= dt;
      if (item.life <= 0) {
        item.text.setVisible(false);
      } else {
        item.text.y += item.vy * dt;
        item.text.setAlpha(Math.min(1, item.life / (item.maxLife * 0.55)));
      }
    }

    // Update wave banner
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner.setVisible(false);
      } else if (this.waveBannerTimer < 0.45) {
        this.waveBanner.setAlpha(this.waveBannerTimer / 0.45);
      }
    }

    this.renderStateVisuals(dt);
  }

  private renderStateVisuals(dt: number) {
    const st = this.sim.state;
    const L = this.layout;
    const isTitle = st.phase === 'title';

    // Show lively animated stall regulars on Frame 0 title screen
    this.titleDemoSprites.forEach((sp, i) => {
      sp.setVisible(isTitle);
      if (isTitle) {
        const bob = this.reducedMotion ? 0 : Math.sin(this.animTime * 2.4 + i * 1.3) * 4;
        sp.setY(L.customerY + 2 + bob);
      }
    });

    // Render customers
    for (let i = 0; i < CUSTOMER_SLOTS; i++) {
      const cv = this.customerVisuals[i];
      const order = st.customers[i];
      if (isTitle || !order) {
        cv.container.setVisible(false);
        continue;
      }

      cv.container.setVisible(true);
      const spec = CUSTOMER_SPECS[order.customerId];
      if (cv.currentKey !== spec.assetKey) {
        cv.portrait.setTexture(spec.assetKey);
        cv.currentKey = spec.assetKey;
      }

      const bobSpeed = order.mood === 'urgent' ? 10 : 3;
      const bobAmp = this.reducedMotion ? 0 : order.mood === 'urgent' ? 3.5 : 2.2;
      const bob = Math.sin(this.animTime * bobSpeed + i * 1.7) * bobAmp;
      cv.portrait.setY(bob);
      cv.nameTag.setText(spec.name);

      // Sleek counter plaque indicator for keyboard/gamepad focus (zero face clutter)
      cv.focusRing.clear();
      if (st.focusedCustomerSlot === i) {
        const bw = cv.patienceBg.width + 8;
        cv.focusRing.lineStyle(2, 0xffe169, 0.9);
        cv.focusRing.strokeRoundedRect(-bw / 2, -5, bw, 12, 6);
      }

      // Draw crisp icon-only speech bubble cleanly beside (landscape) or above (portrait/desktop) customer head!
      const pHeight = Math.round(256 * L.customerScale);
      const bubbleW = order.wantsDrink
        ? L.isLandscapeMobile
          ? 76
          : L.isPortrait
            ? 84
            : 98
        : L.isLandscapeMobile
          ? 46
          : L.isPortrait
            ? 50
            : 58;
      const bubbleH = L.isLandscapeMobile ? 42 : L.isPortrait ? 42 : 50;
      const bubbleX = L.isLandscapeMobile ? Math.round(L.customerCardW * 0.21) : 0;
      const bubbleY = L.isLandscapeMobile
        ? -Math.round(pHeight * 0.54)
        : -pHeight - Math.round(bubbleH * 0.5) - 6;
      const fillSpec = FILLING_SPECS[order.filling];

      cv.bubbleBg.clear();
      cv.bubbleBg.fillStyle(0xfff8ea, 0.97);
      cv.bubbleBg.fillRoundedRect(bubbleX - bubbleW / 2, bubbleY - bubbleH / 2, bubbleW, bubbleH, 12);
      // Cute speech bubble pointer tail toward customer
      if (L.isLandscapeMobile) {
        cv.bubbleBg.fillTriangle(
          bubbleX - bubbleW / 2 + 2,
          bubbleY - 5,
          bubbleX - bubbleW / 2 + 2,
          bubbleY + 6,
          bubbleX - bubbleW / 2 - 8,
          bubbleY + 1,
        );
      } else {
        cv.bubbleBg.fillTriangle(
          bubbleX - 6,
          bubbleY + bubbleH / 2 - 1,
          bubbleX + 6,
          bubbleY + bubbleH / 2 - 1,
          bubbleX,
          bubbleY + bubbleH / 2 + 7,
        );
      }
      cv.bubbleBg.lineStyle(3, order.mood === 'urgent' ? 0xd93829 : fillSpec.colorHex, 1);
      cv.bubbleBg.strokeRoundedRect(bubbleX - bubbleW / 2, bubbleY - bubbleH / 2, bubbleW, bubbleH, 12);

      const offsetX = order.wantsDrink ? -bubbleW * 0.22 : 0;
      cv.fillingIcon
        .setTexture(fillSpec.assetKey)
        .setPosition(bubbleX + offsetX, bubbleY)
        .setAlpha(order.pastelServed ? 0.35 : 1);
      cv.checkPastel.setPosition(bubbleX + offsetX, bubbleY).setVisible(order.pastelServed);

      cv.drinkIcon
        .setVisible(order.wantsDrink)
        .setPosition(bubbleX + bubbleW * 0.24, bubbleY)
        .setAlpha(order.drinkServed ? 0.35 : 1);
      cv.checkDrink
        .setPosition(bubbleX + bubbleW * 0.24, bubbleY)
        .setVisible(order.wantsDrink && order.drinkServed);

      // Position name tag neatly above speech bubble (or above head in landscape)
      cv.nameTag.setPosition(
        L.isLandscapeMobile ? -Math.round(L.customerCardW * 0.23) : 0,
        L.isLandscapeMobile ? -pHeight - 4 : bubbleY - bubbleH / 2 - 10,
      );

      // Patience bar
      const ratio = Math.max(0, Math.min(1, order.patience / order.maxPatience));
      const fullW = cv.patienceBg.width - 4;
      cv.patienceFill.setDisplaySize(Math.max(0, fullW * ratio), cv.patienceFill.height);
      cv.patienceFill.setFillStyle(
        order.mood === 'happy' ? 0x3dbe6c : order.mood === 'waiting' ? 0xf5b82e : 0xe53935,
      );
    }

    // Render 3 Copper Fryers
    for (let i = 0; i < FRYER_SLOTS; i++) {
      const fv = this.fryerVisuals[i];
      const slot = st.fryers[i];
      const R = L.fryerRadius;
      fv.ringGfx.clear();

      // Ambient sizzling bubbles on title screen or while frying
      fv.bubbleTimer -= dt;
      if ((isTitle || slot.state === 'frying' || slot.state === 'golden') && fv.bubbleTimer <= 0) {
        fv.bubbleTimer = slot.state === 'golden' ? 0.16 : 0.38;
        this.bubbleEmitter.emitParticleAt(
          L.fryerCenters[i] + (Math.random() - 0.5) * R * 0.8,
          L.fryerY + (Math.random() - 0.5) * R * 0.4,
          1,
        );
      }

      if (isTitle) {
        // Show one sizzling golden pastel in the middle pot for an irresistible Frame 0!
        const showDemo = i === 1;
        fv.pastel.setVisible(showDemo).setTexture('pastel-golden');
        fv.badgeBg.setVisible(false);
        fv.badgeIcon.setVisible(false);
        fv.statusLabel.setText('');
        continue;
      }

      if (slot.state === 'empty' || !slot.filling) {
        fv.pastel.setVisible(false);
        fv.badgeBg.setVisible(false);
        fv.badgeIcon.setVisible(false);
        fv.statusLabel.setText('LIVRE').setColor('#d4b896');
        continue;
      }

      const fillSpec = FILLING_SPECS[slot.filling];
      const texKey =
        slot.state === 'burnt'
          ? 'pastel-burnt'
          : slot.state === 'golden' || slot.state === 'done'
            ? 'pastel-golden'
            : 'pastel-raw';

      const pulse =
        slot.state === 'golden' && !this.reducedMotion ? 1 + Math.sin(this.animTime * 12) * 0.07 : 1;
      const potScale = (R * 2.15) / 256;
      fv.pastel
        .setVisible(true)
        .setTexture(texKey)
        .setScale(potScale * 0.72 * pulse);
      fv.badgeBg.setVisible(true).setStrokeStyle(2, fillSpec.colorHex);
      fv.badgeIcon.setVisible(true).setTexture(fillSpec.assetKey);

      // Circular fryer progress ring with highlighted GOLDEN sweet-spot arc (0.72..0.92)
      const ringR = R * 0.92;
      const startAng = -Math.PI / 2;
      fv.ringGfx.lineStyle(5, 0x2b1911, 0.8);
      fv.ringGfx.beginPath();
      fv.ringGfx.arc(0, 0, ringR, 0, Math.PI * 2);
      fv.ringGfx.strokePath();

      // Golden target zone segment
      fv.ringGfx.lineStyle(6, 0xffd84d, 0.95);
      fv.ringGfx.beginPath();
      fv.ringGfx.arc(0, 0, ringR, startAng + Math.PI * 2 * GOLDEN_MIN, startAng + Math.PI * 2 * GOLDEN_MAX);
      fv.ringGfx.strokePath();

      // Current progress arc
      const clampedProg = Math.min(1, slot.progress);
      const progColor =
        slot.state === 'burnt'
          ? 0xd93829
          : slot.state === 'golden'
            ? 0xfff08a
            : slot.state === 'done'
              ? 0xf59e0b
              : 0x3dbe6c;
      fv.ringGfx.lineStyle(4, progColor, 1);
      fv.ringGfx.beginPath();
      fv.ringGfx.arc(0, 0, ringR, startAng, startAng + Math.PI * 2 * clampedProg);
      fv.ringGfx.strokePath();

      if (slot.state === 'golden') {
        fv.statusLabel.setText('★ DOURADO!').setColor('#ffe169');
      } else if (slot.state === 'done') {
        fv.statusLabel.setText('TIRAR!').setColor('#ffb347');
      } else if (slot.state === 'burnt') {
        fv.statusLabel.setText('QUEIMOU ✕').setColor('#ff6b57');
      } else {
        fv.statusLabel.setText(fillSpec.shortName).setColor('#fff4dc');
      }
    }

    // Render 2 Warming Rack slots
    this.rackTitle.setVisible(!isTitle);
    for (let i = 0; i < RACK_SLOTS; i++) {
      const rv = this.rackVisuals[i];
      rv.container.setVisible(!isTitle);
      const item = st.rack[i];
      if (!item) {
        rv.pastel.setVisible(false);
        rv.badge.setVisible(false);
        rv.glow.setVisible(false);
      } else {
        rv.pastel.setVisible(true).setTexture('pastel-golden');
        rv.badge.setVisible(true).setTexture(FILLING_SPECS[item.filling].assetKey);
        rv.glow.setVisible(item.golden);
      }
    }

    // Render Caldo de Cana Press
    this.drinkContainer.setVisible(!isTitle);
    if (!isTitle) {
      const dp = st.drinkPress;
      this.drinkCup1.setAlpha(dp.readyCups >= 1 ? 1 : 0.22);
      this.drinkCup2.setAlpha(dp.readyCups >= 2 ? 1 : 0.22);
      this.drinkLabel.setText(dp.brewing ? 'MOENDO...' : `CALDO (${dp.readyCups}/${MAX_DRINKS}) [C]`);
      const fillW = dp.brewing
        ? Math.round((this.drinkBarBg.width - 2) * Math.min(1, dp.progress))
        : Math.round((this.drinkBarBg.width - 2) * (dp.readyCups / MAX_DRINKS));
      this.drinkBarFill.setDisplaySize(fillW, this.drinkBarFill.height);
    }
  }
}
