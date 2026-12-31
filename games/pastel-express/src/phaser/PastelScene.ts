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
  isTouchLayout: boolean;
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
  patienceFrame: Phaser.GameObjects.Rectangle;
  patienceBg: Phaser.GameObjects.Rectangle;
  patienceFill: Phaser.GameObjects.Rectangle;
  nameTag: Phaser.GameObjects.Text;
  focusRing: Phaser.GameObjects.Graphics;
  hitZone: Phaser.GameObjects.Zone;
  currentKey: string;
  lastName: string;
  lastBubbleSig: string;
  lastFocusSig: string;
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
  smokeTimer: number;
  lastRingSig: string;
  lastLabelText: string;
  lastLabelColor: string;
}

interface RackSlotVisual {
  container: Phaser.GameObjects.Container;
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
  private feverGfx!: Phaser.GameObjects.Graphics;
  private customerVisuals: CustomerSlotVisual[] = [];
  private fryerVisuals: FryerSlotVisual[] = [];

  private rackBgImage!: Phaser.GameObjects.Image;
  private rackVisuals: RackSlotVisual[] = [];
  private rackTitle!: Phaser.GameObjects.Text;

  private drinkContainer!: Phaser.GameObjects.Container;
  private drinkBg!: Phaser.GameObjects.Graphics;
  private drinkPressArt!: Phaser.GameObjects.Image;
  private drinkCup1!: Phaser.GameObjects.Image;
  private drinkCup2!: Phaser.GameObjects.Image;
  private drinkBarBg!: Phaser.GameObjects.Rectangle;
  private drinkBarFill!: Phaser.GameObjects.Rectangle;
  private drinkLabel!: Phaser.GameObjects.Text;
  private drinkHitZone!: Phaser.GameObjects.Zone;
  private lastDrinkLabel = '';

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
  private lastFeverActive = false;

  private titleDemoSprites: Phaser.GameObjects.Image[] = [];
  private resizeHandler?: (gameSize: Phaser.Structs.Size) => void;
  private motionMedia?: MediaQueryList;
  private motionChangeHandler?: (e: MediaQueryListEvent) => void;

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
    this.load.image('bandeja-pastel', 'assets/bandeja-pastel.png');
    this.load.image('moenda-cana', 'assets/moenda-cana.png');
  }

  /**
   * Build pure luminous Canvas2D particle textures so Phaser.CANVAS never renders
   * dark/black tinted sprites on golden sparkles, oil bubbles, or warning smoke.
   */
  private ensureParticleTextures() {
    if (!this.textures.exists('vfx-bubble')) {
      const tex = this.textures.createCanvas('vfx-bubble', 20, 20);
      if (tex) {
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(8, 8, 1, 10, 10, 9);
        grad.addColorStop(0, 'rgba(255, 252, 224, 0.95)');
        grad.addColorStop(0.6, 'rgba(255, 210, 90, 0.85)');
        grad.addColorStop(1, 'rgba(245, 166, 35, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(10, 10, 9, 0, Math.PI * 2);
        ctx.fill();
        tex.refresh();
      }
    }

    if (!this.textures.exists('vfx-smoke')) {
      const tex = this.textures.createCanvas('vfx-smoke', 24, 24);
      if (tex) {
        const ctx = tex.getContext();
        const grad = ctx.createRadialGradient(12, 12, 2, 12, 12, 11);
        grad.addColorStop(0, 'rgba(130, 118, 112, 0.8)');
        grad.addColorStop(0.65, 'rgba(85, 76, 72, 0.45)');
        grad.addColorStop(1, 'rgba(60, 52, 48, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(12, 12, 11, 0, Math.PI * 2);
        ctx.fill();
        tex.refresh();
      }
    }

    if (!this.textures.exists('vfx-sparkle')) {
      const tex = this.textures.createCanvas('vfx-sparkle', 32, 32);
      if (tex) {
        const ctx = tex.getContext();
        const halo = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
        halo.addColorStop(0, 'rgba(255, 255, 240, 1)');
        halo.addColorStop(0.42, 'rgba(255, 224, 102, 0.92)');
        halo.addColorStop(1, 'rgba(255, 180, 36, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(16, 16, 15, 0, Math.PI * 2);
        ctx.fill();

        // Crisp luminous 4-point golden-white star
        ctx.fillStyle = '#fffdf0';
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 4) * i - Math.PI / 2;
          const r = i % 2 === 0 ? 13 : 4;
          const x = 16 + Math.cos(a) * r;
          const y = 16 + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        tex.refresh();
      }
    }
  }

  create() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.motionMedia.matches;
      this.motionChangeHandler = (e: MediaQueryListEvent) => {
        this.reducedMotion = e.matches;
      };
      this.motionMedia.addEventListener?.('change', this.motionChangeHandler);
    }

    this.ensureParticleTextures();

    this.bgImage = this.add.image(0, 0, 'bg-barraca').setOrigin(0.5, 0.5).setDepth(0);
    this.counterGfx = this.add.graphics().setDepth(5);
    this.feverGfx = this.add.graphics().setDepth(6);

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
      const patienceFrame = this.add.rectangle(0, 0, 82, 13, 0x1a0e08, 0.96).setOrigin(0.5);
      const patienceBg = this.add.rectangle(0, 0, 76, 9, 0x3b2214, 0.95).setOrigin(0, 0.5);
      const patienceFill = this.add.rectangle(0, 0, 74, 7, 0x3dbe6c, 1).setOrigin(0, 0.5);
      const nameTag = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#fff8ea',
          backgroundColor: 'rgba(34, 18, 10, 0.88)',
          padding: { x: 6, y: 2 },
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
        patienceFrame,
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
        patienceFrame,
        patienceBg,
        patienceFill,
        nameTag,
        focusRing,
        hitZone,
        currentKey: 'customer-cida',
        lastName: '',
        lastBubbleSig: '',
        lastFocusSig: '',
      });
    }

    // Build 3 copper fryer slots
    this.fryerVisuals = [];
    for (let i = 0; i < FRYER_SLOTS; i++) {
      const container = this.add.container(0, 0).setDepth(20);
      const pot = this.add.image(0, 0, 'tacho-cobre').setOrigin(0.5);
      const pastel = this.add.image(0, -4, 'pastel-raw').setOrigin(0.5).setVisible(false);
      const ringGfx = this.add.graphics();
      const badgeBg = this.add.circle(0, 0, 16, 0x2b1911, 0.94).setStrokeStyle(2.5, 0xf5b82e);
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
        smokeTimer: 0,
        lastRingSig: '',
        lastLabelText: '',
        lastLabelColor: '',
      });
    }

    // Build bespoke Warming Rack (Bandeja de Pastel)
    this.rackBgImage = this.add.image(0, 0, 'bandeja-pastel').setOrigin(0.5).setDepth(19);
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
      .setDepth(22);

    this.rackVisuals = [];
    for (let i = 0; i < RACK_SLOTS; i++) {
      const container = this.add.container(0, 0).setDepth(21);
      const glow = this.add.circle(0, 0, 24, 0xffd84d, 0.34).setVisible(false);
      const pastel = this.add.image(0, 0, 'pastel-golden').setOrigin(0.5).setVisible(false);
      const badge = this.add.image(14, 12, 'filling-queijo').setOrigin(0.5).setVisible(false);
      container.add([glow, pastel, badge]);
      this.rackVisuals.push({ container, pastel, badge, glow });
    }

    // Build bespoke Caldo de Cana Press station (Moenda de Cana)
    this.drinkContainer = this.add.container(0, 0).setDepth(20);
    this.drinkBg = this.add.graphics();
    this.drinkPressArt = this.add.image(0, 0, 'moenda-cana').setOrigin(0.5);
    this.drinkCup1 = this.add.image(0, 0, 'caldo-cana').setOrigin(0.5);
    this.drinkCup2 = this.add.image(0, 0, 'caldo-cana').setOrigin(0.5);
    this.drinkBarBg = this.add.rectangle(0, 24, 84, 7, 0x162b16, 0.92).setOrigin(0.5);
    this.drinkBarFill = this.add.rectangle(-41, 24, 0, 5, 0x62e66b, 1).setOrigin(0, 0.5);
    this.drinkLabel = this.add
      .text(0, -28, 'CALDO (0/2)', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '10px',
        fontStyle: '800',
        color: '#e5ffe0',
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
      this.drinkPressArt,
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

    // Pure luminous Canvas2D particle emitters (zero tint artifacts in Phaser.CANVAS!)
    this.sparkEmitter = this.add
      .particles(0, 0, 'vfx-sparkle', {
        emitting: false,
        lifespan: { min: 340, max: 620 },
        speed: { min: 65, max: 185 },
        scale: { start: 0.95, end: 0.1 },
        alpha: { start: 1, end: 0 },
        gravityY: 180,
        quantity: 10,
      })
      .setDepth(40);

    this.bubbleEmitter = this.add
      .particles(0, 0, 'vfx-bubble', {
        emitting: false,
        lifespan: { min: 260, max: 460 },
        speedY: { min: -42, max: -16 },
        speedX: { min: -12, max: 12 },
        scale: { start: 0.65, end: 0.15 },
        alpha: { start: 0.9, end: 0 },
        quantity: 2,
      })
      .setDepth(26);

    this.smokeEmitter = this.add
      .particles(0, 0, 'vfx-smoke', {
        emitting: false,
        lifespan: { min: 420, max: 720 },
        speedY: { min: -58, max: -22 },
        speedX: { min: -16, max: 16 },
        scale: { start: 0.65, end: 1.45 },
        alpha: { start: 0.72, end: 0 },
        quantity: 4,
      })
      .setDepth(35);

    // Wave escalation banner positioned cleanly on counter rail (never covering faces!)
    this.waveBanner = this.add.container(0, 0).setDepth(50).setVisible(false);
    this.waveBannerBg = this.add.graphics();
    this.waveBannerText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '16px',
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
          fontSize: '17px',
          fontStyle: '900',
          color: '#ffdf6b',
          stroke: '#2b1911',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(45)
        .setVisible(false);
      return { text, vy: -48, life: 0, maxLife: 0.85 };
    });

    // Global canvas tap fallback for effortless quick mobile service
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
    this.resizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.applyLayout(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', this.resizeHandler);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupListeners, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.cleanupListeners, this);
  }

  private cleanupListeners() {
    if (this.resizeHandler) {
      this.scale.off('resize', this.resizeHandler);
      this.resizeHandler = undefined;
    }
    if (this.motionMedia && this.motionChangeHandler) {
      this.motionMedia.removeEventListener?.('change', this.motionChangeHandler);
      this.motionChangeHandler = undefined;
    }
  }

  private computeLayout(w: number, h: number): LayoutMetrics {
    const winW = typeof window !== 'undefined' ? window.innerWidth : w;
    const winH = typeof window !== 'undefined' ? window.innerHeight : h;
    const isLandscapeMobile = w > h && (winH <= 460 || w / h >= 1.85);
    const isPortrait = h >= w;
    const isTouchLayout = isPortrait || isLandscapeMobile || winW <= 900;

    const scaleRatio = winW > 0 ? w / winW : 1;
    // Portrait uses a 2-tier top HUD (~68px) so 6-digit score + combo + all icons fit comfortably
    const topHudH = Math.round((isLandscapeMobile ? 42 : isPortrait ? 72 : 58) * scaleRatio) + 4;
    const bottomDockH = Math.round((isLandscapeMobile ? 6 : isPortrait ? 102 : 118) * scaleRatio) + 4;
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
      const customerY = counterBarY - 6;
      const fryerAreaW = Math.round(playW * 0.6);
      const fryerStep = fryerAreaW / FRYER_SLOTS;
      const fryerCenters = [0, 1, 2].map((i) => Math.round(playLeft + fryerStep * (i + 0.5)));
      const fryerY = Math.round(counterBarY + (playBottom - counterBarY) * 0.54);
      const fryerRadius = Math.min(43, Math.floor(fryerStep * 0.39));

      const sideX = Math.round(playLeft + fryerAreaW + (playW - fryerAreaW) * 0.5);
      const sideW = Math.max(140, Math.round(playW - fryerAreaW - 14));
      const rackH = Math.round((playBottom - counterBarY - 14) * 0.44);
      const drinkH = Math.round((playBottom - counterBarY - 14) * 0.46);

      return {
        w,
        h,
        isLandscapeMobile,
        isPortrait,
        isTouchLayout,
        playLeft,
        playRight,
        playTop,
        playBottom,
        customerY,
        customerCenters,
        customerCardW: customerSlotW - 8,
        customerScale: Math.min(0.39, (counterBarY - playTop) / 295),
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
      const counterBarY = Math.round(playTop + playH * 0.41);
      const customerY = counterBarY - 8;
      const fryerStep = playW / FRYER_SLOTS;
      const fryerCenters = [0, 1, 2].map((i) => Math.round(playLeft + fryerStep * (i + 0.5)));
      const fryerY = Math.round(counterBarY + playH * 0.24);
      const fryerRadius = Math.min(46, Math.floor(fryerStep * 0.4));

      const lowerY = Math.round(counterBarY + playH * 0.495);
      const lowerH = Math.max(66, Math.min(82, playBottom - (fryerY + fryerRadius + 16)));
      const rackW = Math.round(playW * 0.49);
      const drinkW = Math.round(playW * 0.47);

      return {
        w,
        h,
        isLandscapeMobile,
        isPortrait,
        isTouchLayout,
        playLeft,
        playRight,
        playTop,
        playBottom,
        customerY,
        customerCenters,
        customerCardW: customerSlotW - 6,
        customerScale: Math.min(0.36, (counterBarY - playTop) / 425),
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
    const customerY = counterBarY - 8;
    const fryerAreaW = Math.round(playW * 0.57);
    const fryerStep = fryerAreaW / FRYER_SLOTS;
    const fryerCenters = [0, 1, 2].map((i) => Math.round(playLeft + fryerStep * (i + 0.5)));
    const fryerY = Math.round(counterBarY + (playBottom - counterBarY) * 0.53);
    const fryerRadius = Math.min(60, Math.floor(fryerStep * 0.39));

    const sideW = Math.round(playW * 0.38);
    const sideX = Math.round(playRight - sideW * 0.5);
    const sideSpan = playBottom - counterBarY - 12;

    return {
      w,
      h,
      isLandscapeMobile,
      isPortrait,
      isTouchLayout,
      playLeft,
      playRight,
      playTop,
      playBottom,
      customerY,
      customerCenters,
      customerCardW: customerSlotW - 14,
      customerScale: Math.min(0.53, (counterBarY - playTop) / 390),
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

  private drawFeverBorder(active: boolean) {
    const L = this.layout;
    this.feverGfx.clear();
    if (!active) return;
    this.feverGfx.lineStyle(4, 0xffd84d, 0.85);
    this.feverGfx.strokeRoundedRect(
      L.playLeft - 6,
      L.counterBarY - 9,
      L.playRight - L.playLeft + 12,
      L.playBottom - L.counterBarY + 16,
      16,
    );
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

    // Draw warm dark-wood counter bar & workbench deck
    this.counterGfx.clear();
    this.counterGfx.fillStyle(0x23130b, 0.78);
    this.counterGfx.fillRoundedRect(
      L.playLeft - 4,
      L.counterBarY,
      L.playRight - L.playLeft + 8,
      L.playBottom - L.counterBarY + 6,
      16,
    );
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

    this.drawFeverBorder(this.lastFeverActive);

    // Position title demo figures
    for (let i = 0; i < this.titleDemoSprites.length; i++) {
      this.titleDemoSprites[i].setPosition(L.customerCenters[i], L.customerY + 2).setScale(L.customerScale);
    }

    // Position customers cleanly with thick patience bars clearly separated from wooden counter trim
    for (let i = 0; i < this.customerVisuals.length; i++) {
      const cv = this.customerVisuals[i];
      const cx = L.customerCenters[i];
      cv.container.setPosition(cx, L.customerY);

      const pHeight = Math.round(256 * L.customerScale);
      const portraitX = L.isLandscapeMobile ? -Math.round(L.customerCardW * 0.23) : 0;
      cv.portrait.setPosition(portraitX, 0).setScale(L.customerScale);

      const iconScale = L.isLandscapeMobile ? 0.22 : L.isPortrait ? 0.24 : 0.29;
      cv.fillingIcon.setScale(iconScale);
      cv.drinkIcon.setScale(iconScale * 0.9);

      const barW = Math.min(L.customerCardW - 14, L.isLandscapeMobile ? 104 : L.isPortrait ? 90 : 136);
      const barY = 7; // Centered cleanly on the counter plaque below portrait
      cv.patienceFrame.setPosition(0, barY).setSize(barW + 6, L.isLandscapeMobile ? 12 : 14);
      cv.patienceBg.setPosition(-barW / 2, barY).setSize(barW, L.isLandscapeMobile ? 8 : 10);
      cv.patienceFill.setPosition(-barW / 2 + 1, barY).setSize(barW - 2, L.isLandscapeMobile ? 6 : 8);
      cv.hitZone.setPosition(0, -pHeight * 0.55).setSize(L.customerCardW, pHeight + 54);
      cv.lastBubbleSig = '';
      cv.lastFocusSig = '';
    }

    // Position fryers with slightly larger filling badges for effortless multi-fryer scanning
    for (let i = 0; i < this.fryerVisuals.length; i++) {
      const fv = this.fryerVisuals[i];
      const fx = L.fryerCenters[i];
      fv.container.setPosition(fx, L.fryerY);
      const potScale = (L.fryerRadius * 2.12) / 256;
      fv.pot.setScale(potScale);
      fv.pastel.setScale(potScale * 0.72);
      const badgeR = L.isLandscapeMobile ? 13 : L.isPortrait ? 15 : 20;
      fv.badgeBg.setPosition(L.fryerRadius * 0.66, -L.fryerRadius * 0.56).setRadius(badgeR);
      fv.badgeIcon.setPosition(L.fryerRadius * 0.66, -L.fryerRadius * 0.56).setScale((badgeR * 1.5) / 160);
      fv.statusLabel.setPosition(0, L.fryerRadius + (L.isLandscapeMobile ? 10 : 14));
      fv.hitZone.setSize(L.fryerRadius * 2.2, L.fryerRadius * 2.2);
      fv.lastRingSig = '';
    }

    // Position bespoke Bandeja de Pastel warming tray
    this.rackBgImage.setPosition(L.rackX, L.rackY + 5).setDisplaySize(L.rackW, Math.max(46, L.rackH - 6));
    this.rackTitle.setPosition(L.rackX, L.rackY - L.rackH * 0.5 + 8);
    const rackSlotW = Math.round((L.rackW - 22) / RACK_SLOTS);
    const rackSlotH = Math.max(36, L.rackH - 22);
    for (let i = 0; i < this.rackVisuals.length; i++) {
      const rv = this.rackVisuals[i];
      const rx = Math.round(L.rackX - L.rackW * 0.5 + 11 + rackSlotW * (i + 0.5));
      const ry = L.rackY + 7;
      rv.container.setPosition(rx, ry);
      const pScale = Math.min(rackSlotW, rackSlotH) / 200;
      rv.pastel.setScale(pScale);
      rv.badge.setPosition(rackSlotW * 0.24, rackSlotH * 0.18).setScale(pScale * 0.54);
      rv.glow.setRadius(Math.min(rackSlotW, rackSlotH) * 0.4);
    }

    // Position bespoke Moenda de Cana press station
    this.drinkContainer.setPosition(L.drinkX, L.drinkY);
    this.drinkBg.clear();
    this.drinkBg.fillStyle(0x163822, 0.88);
    this.drinkBg.fillRoundedRect(-L.drinkW * 0.5, -L.drinkH * 0.5, L.drinkW, L.drinkH, 12);
    this.drinkBg.lineStyle(2, 0x4cd964, 0.88);
    this.drinkBg.strokeRoundedRect(-L.drinkW * 0.5, -L.drinkH * 0.5, L.drinkW, L.drinkH, 12);

    const pressH = Math.max(36, L.drinkH - 24);
    this.drinkPressArt
      .setPosition(-L.drinkW * 0.2, 2)
      .setDisplaySize(Math.min(L.drinkW * 0.48, pressH * 1.6), pressH);

    const cupScale = Math.min(L.drinkH * 0.62, 56) / 192;
    this.drinkCup1.setPosition(L.drinkW * 0.15, 2).setScale(cupScale);
    this.drinkCup2.setPosition(L.drinkW * 0.34, 2).setScale(cupScale);
    this.drinkLabel.setPosition(0, -L.drinkH * 0.5 + 10);
    const dBarW = Math.max(60, L.drinkW - 20);
    this.drinkBarBg.setPosition(0, L.drinkH * 0.5 - 9).setSize(dBarW, 7);
    this.drinkBarFill.setPosition(-dBarW / 2 + 1, L.drinkH * 0.5 - 9).setSize(0, 5);
    this.drinkHitZone.setSize(L.drinkW, L.drinkH);
    this.lastDrinkLabel = '';

    // Position wave banner cleanly on workbench below customer faces (zero face overlap!)
    this.waveBanner.setPosition(Math.round((L.playLeft + L.playRight) * 0.5), L.counterBarY + 26);
  }

  private spawnFloatingText(x: number, y: number, label: string, color = '#ffdf6b') {
    let slot = this.floatingPool[0];
    for (let i = 0; i < this.floatingPool.length; i++) {
      if (this.floatingPool[i].life <= 0) {
        slot = this.floatingPool[i];
        break;
      }
    }
    slot.text.setText(label).setColor(color).setPosition(x, y).setAlpha(1).setScale(1).setVisible(true);
    slot.life = slot.maxLife;
    slot.vy = this.reducedMotion ? -18 : -52;
  }

  private showWaveBanner(label: string) {
    this.waveBannerText.setText(`🔥 ${label.toUpperCase()}!`);
    const bw = Math.max(196, this.waveBannerText.width + 38);
    this.waveBannerBg.clear();
    this.waveBannerBg.fillStyle(0xf5b82e, 0.96);
    this.waveBannerBg.fillRoundedRect(-bw / 2, -18, bw, 36, 18);
    this.waveBannerBg.lineStyle(3, 0x2b1911, 1);
    this.waveBannerBg.strokeRoundedRect(-bw / 2, -18, bw, 36, 18);
    this.waveBanner.setVisible(true).setAlpha(1);
    this.waveBannerTimer = 2.0;
  }

  handleSimEvents(events: PastelSimEvent[]) {
    if (!this.layout) return;
    const L = this.layout;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'shift-start': {
          this.waveBannerTimer = 0;
          this.waveBanner.setVisible(false);
          for (let j = 0; j < this.floatingPool.length; j++) {
            this.floatingPool[j].life = 0;
            this.floatingPool[j].text.setVisible(false);
          }
          break;
        }
        case 'drop-fryer': {
          if (!this.reducedMotion) {
            const fx = L.fryerCenters[ev.slot] ?? L.w * 0.5;
            this.bubbleEmitter.emitParticleAt(fx, L.fryerY, 6);
          }
          break;
        }
        case 'fryer-golden': {
          const fx = L.fryerCenters[ev.slot] ?? L.w * 0.5;
          if (!this.reducedMotion) {
            this.sparkEmitter.emitParticleAt(fx, L.fryerY - 6, 8);
          }
          this.spawnFloatingText(fx, L.fryerY - L.fryerRadius, 'DOURADO!', '#ffd84d');
          break;
        }
        case 'fryer-burnt': {
          const fx = L.fryerCenters[ev.slot] ?? L.w * 0.5;
          if (!this.reducedMotion) {
            this.smokeEmitter.emitParticleAt(fx, L.fryerY - 10, 8);
            this.cameras.main.shake(120, 0.005);
          }
          this.spawnFloatingText(fx, L.fryerY - L.fryerRadius, 'QUEIMOU!', '#ff6b57');
          break;
        }
        case 'order-complete': {
          const cx = L.customerCenters[ev.slot] ?? L.w * 0.5;
          const cy = L.customerY - 42;
          if (!this.reducedMotion) {
            this.sparkEmitter.emitParticleAt(cx, cy, ev.golden ? 14 : 8);
            if (ev.golden) this.cameras.main.shake(75, 0.003);
          }
          const tag = ev.golden
            ? `★ DOURADO! +${ev.points}`
            : ev.combo >= 3
              ? `COMBO x${ev.combo}! +${ev.points}`
              : `+${ev.points}`;
          this.spawnFloatingText(cx, cy, tag, ev.golden ? '#ffe169' : '#7ef29d');
          break;
        }
        case 'customer-angry': {
          const cx = L.customerCenters[ev.slot] ?? L.w * 0.5;
          if (!this.reducedMotion) {
            this.smokeEmitter.emitParticleAt(cx, L.customerY - 44, 6);
            this.cameras.main.shake(140, 0.006);
          }
          this.spawnFloatingText(cx, L.customerY - 52, 'SEM PACIÊNCIA!', '#ff5c5c');
          break;
        }
        case 'wave-up': {
          this.showWaveBanner(ev.label);
          break;
        }
        case 'drink-ready': {
          if (!this.reducedMotion) {
            this.sparkEmitter.emitParticleAt(L.drinkX + L.drinkW * 0.2, L.drinkY, 6);
          }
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

    for (let i = 0; i < this.floatingPool.length; i++) {
      const item = this.floatingPool[i];
      if (item.life <= 0) continue;
      item.life -= dt;
      if (item.life <= 0) {
        item.text.setVisible(false);
      } else {
        item.text.y += item.vy * dt;
        item.text.setAlpha(Math.min(1, item.life / (item.maxLife * 0.55)));
      }
    }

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

    // Febre da Feira golden glow border on workbench when multiplier >= 2.0
    const feverActive = !isTitle && st.feverMultiplier >= 2.0;
    if (feverActive !== this.lastFeverActive) {
      this.lastFeverActive = feverActive;
      this.drawFeverBorder(feverActive);
    }

    // Animated stall regulars on Frame 0 title screen (zero-alloc loop)
    for (let i = 0; i < this.titleDemoSprites.length; i++) {
      const sp = this.titleDemoSprites[i];
      sp.setVisible(isTitle);
      if (isTitle) {
        const bob = this.reducedMotion ? 0 : Math.sin(this.animTime * 2.4 + i * 1.3) * 4;
        sp.setY(L.customerY + 2 + bob);
      }
    }

    // Render customers with cached static Graphics & text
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
      const bobAmp = this.reducedMotion ? 0 : order.mood === 'urgent' ? 3.5 : 2.0;
      cv.portrait.setY(Math.sin(this.animTime * bobSpeed + i * 1.7) * bobAmp);

      if (cv.lastName !== spec.name) {
        cv.nameTag.setText(spec.name);
        cv.lastName = spec.name;
      }

      // Focus indicator cached by signature
      const focusSig = st.focusedCustomerSlot === i ? 'on' : 'off';
      if (cv.lastFocusSig !== focusSig) {
        cv.lastFocusSig = focusSig;
        cv.focusRing.clear();
        if (focusSig === 'on') {
          const bw = cv.patienceFrame.width + 4;
          cv.focusRing.lineStyle(2, 0xffe169, 0.92);
          cv.focusRing.strokeRoundedRect(-bw / 2, cv.patienceFrame.y - 8, bw, 16, 7);
        }
      }

      // Speech bubble cached by order + mood signature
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
      const bubbleSig = `${order.filling}|${order.wantsDrink ? 1 : 0}|${order.mood}|${bubbleW}|${bubbleY}`;

      if (cv.lastBubbleSig !== bubbleSig) {
        cv.lastBubbleSig = bubbleSig;
        cv.bubbleBg.clear();
        cv.bubbleBg.fillStyle(0xfff8ea, 0.98);
        cv.bubbleBg.fillRoundedRect(bubbleX - bubbleW / 2, bubbleY - bubbleH / 2, bubbleW, bubbleH, 12);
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
        cv.bubbleBg.lineStyle(3, order.mood === 'urgent' ? 0xe53935 : fillSpec.colorHex, 1);
        cv.bubbleBg.strokeRoundedRect(bubbleX - bubbleW / 2, bubbleY - bubbleH / 2, bubbleW, bubbleH, 12);

        const offsetX = order.wantsDrink ? -bubbleW * 0.22 : 0;
        cv.fillingIcon.setTexture(fillSpec.assetKey).setPosition(bubbleX + offsetX, bubbleY);
        cv.checkPastel.setPosition(bubbleX + offsetX, bubbleY);
        cv.drinkIcon.setPosition(bubbleX + bubbleW * 0.24, bubbleY);
        cv.checkDrink.setPosition(bubbleX + bubbleW * 0.24, bubbleY);
        cv.nameTag.setPosition(
          L.isLandscapeMobile ? -Math.round(L.customerCardW * 0.23) : 0,
          L.isLandscapeMobile ? -pHeight - 4 : bubbleY - bubbleH / 2 - 10,
        );
      }

      cv.fillingIcon.setAlpha(order.pastelServed ? 0.35 : 1);
      cv.checkPastel.setVisible(order.pastelServed);
      cv.drinkIcon.setVisible(order.wantsDrink).setAlpha(order.drinkServed ? 0.35 : 1);
      cv.checkDrink.setVisible(order.wantsDrink && order.drinkServed);

      // Thick high-contrast patience bar
      const ratio = Math.max(0, Math.min(1, order.patience / order.maxPatience));
      const fullW = cv.patienceBg.width - 2;
      cv.patienceFill.setDisplaySize(Math.max(0, fullW * ratio), cv.patienceFill.height);
      cv.patienceFill.setFillStyle(
        order.mood === 'happy' ? 0x3dbe6c : order.mood === 'waiting' ? 0xf5b82e : 0xe53935,
      );
    }

    // Render 3 Copper Fryers with cached labels & quantized ring redraws
    for (let i = 0; i < FRYER_SLOTS; i++) {
      const fv = this.fryerVisuals[i];
      const slot = st.fryers[i];
      const R = L.fryerRadius;

      // Ambient sizzling oil bubbles & pre-burn warning smoke wisps (gated by reducedMotion)
      if (!this.reducedMotion) {
        fv.bubbleTimer -= dt;
        if ((isTitle || slot.state === 'frying' || slot.state === 'golden') && fv.bubbleTimer <= 0) {
          fv.bubbleTimer = slot.state === 'golden' ? 0.16 : 0.36;
          this.bubbleEmitter.emitParticleAt(
            L.fryerCenters[i] + (Math.random() - 0.5) * R * 0.75,
            L.fryerY + (Math.random() - 0.5) * R * 0.35,
            1,
          );
        }

        if (!isTitle && (slot.state === 'done' || slot.state === 'burnt')) {
          fv.smokeTimer -= dt;
          if (fv.smokeTimer <= 0) {
            fv.smokeTimer = slot.state === 'burnt' ? 0.35 : 0.22;
            this.smokeEmitter.emitParticleAt(
              L.fryerCenters[i] + (Math.random() - 0.5) * R * 0.5,
              L.fryerY - 8,
              1,
            );
          }
        }
      }

      if (isTitle) {
        const showDemo = i === 1;
        fv.pastel.setVisible(showDemo).setTexture('pastel-golden');
        fv.badgeBg.setVisible(false);
        fv.badgeIcon.setVisible(false);
        if (fv.lastRingSig !== 'title') {
          fv.lastRingSig = 'title';
          fv.ringGfx.clear();
        }
        if (fv.lastLabelText !== '') {
          fv.lastLabelText = '';
          fv.statusLabel.setText('');
        }
        continue;
      }

      if (slot.state === 'empty' || !slot.filling) {
        fv.pastel.setVisible(false);
        fv.badgeBg.setVisible(false);
        fv.badgeIcon.setVisible(false);
        if (fv.lastRingSig !== 'empty') {
          fv.lastRingSig = 'empty';
          fv.ringGfx.clear();
        }
        if (fv.lastLabelText !== 'LIVRE' || fv.lastLabelColor !== '#d4b896') {
          fv.lastLabelText = 'LIVRE';
          fv.lastLabelColor = '#d4b896';
          fv.statusLabel.setText('LIVRE').setColor('#d4b896');
        }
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
      const potScale = (R * 2.12) / 256;
      fv.pastel
        .setVisible(true)
        .setTexture(texKey)
        .setScale(potScale * 0.72 * pulse);
      fv.badgeBg.setVisible(true).setStrokeStyle(2.5, fillSpec.colorHex);
      fv.badgeIcon.setVisible(true).setTexture(fillSpec.assetKey);

      // Quantize progress ring redraws to 2% steps (or static for burnt) to avoid hot-loop rebuilds
      const pctBucket = slot.state === 'burnt' ? 100 : Math.min(100, Math.round(slot.progress * 50) * 2);
      const ringSig = `${slot.state}|${pctBucket}|${R}`;
      if (fv.lastRingSig !== ringSig) {
        fv.lastRingSig = ringSig;
        fv.ringGfx.clear();
        const ringR = R * 0.92;
        const startAng = -Math.PI / 2;
        fv.ringGfx.lineStyle(5, 0x2b1911, 0.85);
        fv.ringGfx.beginPath();
        fv.ringGfx.arc(0, 0, ringR, 0, Math.PI * 2);
        fv.ringGfx.strokePath();

        // Golden target zone segment
        fv.ringGfx.lineStyle(6, 0xffd84d, 0.96);
        fv.ringGfx.beginPath();
        fv.ringGfx.arc(0, 0, ringR, startAng + Math.PI * 2 * GOLDEN_MIN, startAng + Math.PI * 2 * GOLDEN_MAX);
        fv.ringGfx.strokePath();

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
      }

      // Keep filling name visible alongside DOURADO! / TIRAR! for effortless multi-fryer scanning
      let nextLabel = fillSpec.shortName;
      let nextColor = '#fff4dc';
      if (slot.state === 'golden') {
        nextLabel = `${fillSpec.shortName} ★`;
        nextColor = '#ffe169';
      } else if (slot.state === 'done') {
        nextLabel = `${fillSpec.shortName} · TIRAR!`;
        nextColor = '#ffb347';
      } else if (slot.state === 'burnt') {
        nextLabel = 'QUEIMOU ✕';
        nextColor = '#ff6b57';
      }

      if (fv.lastLabelText !== nextLabel || fv.lastLabelColor !== nextColor) {
        fv.lastLabelText = nextLabel;
        fv.lastLabelColor = nextColor;
        fv.statusLabel.setText(nextLabel).setColor(nextColor);
      }
    }

    // Render 2 Warming Rack slots on bespoke Bandeja
    this.rackBgImage.setVisible(!isTitle);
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

    // Render bespoke Moenda de Cana Press (hide [C] shortcut on touch layouts)
    this.drinkContainer.setVisible(!isTitle);
    if (!isTitle) {
      const dp = st.drinkPress;
      this.drinkCup1.setAlpha(dp.readyCups >= 1 ? 1 : 0.24);
      this.drinkCup2.setAlpha(dp.readyCups >= 2 ? 1 : 0.24);
      const keySuffix = L.isTouchLayout ? '' : ' [C]';
      const nextDrinkLbl = dp.brewing ? 'MOENDO...' : `CALDO (${dp.readyCups}/${MAX_DRINKS})${keySuffix}`;
      if (this.lastDrinkLabel !== nextDrinkLbl) {
        this.lastDrinkLabel = nextDrinkLbl;
        this.drinkLabel.setText(nextDrinkLbl);
      }
      const fillW = dp.brewing
        ? Math.round((this.drinkBarBg.width - 2) * Math.min(1, dp.progress))
        : Math.round((this.drinkBarBg.width - 2) * (dp.readyCups / MAX_DRINKS));
      this.drinkBarFill.setDisplaySize(fillW, this.drinkBarFill.height);
    }
  }
}
