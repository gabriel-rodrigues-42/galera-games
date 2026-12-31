import Phaser from 'phaser';
import { CRATE_HEIGHT, CRATE_WIDTH, DANGER_Y, SPAWN_Y, type FeiraSim, type SimEvent } from '../sim/feiraSim';
import { FRUIT_SPECS, getFruitSpec } from '../sim/fruits';

interface JuiceParticle {
  gfx: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface ShockRing {
  gfx: Phaser.GameObjects.Arc;
  life: number;
  maxLife: number;
  startR: number;
  endR: number;
  active: boolean;
}

interface FloatText {
  text: Phaser.GameObjects.Text;
  vy: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface FruitVisual {
  shadow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
}

export interface FeiraSceneCallbacks {
  sim: FeiraSim;
  onSimEvents: (events: SimEvent[]) => void;
  onPointerDrop: (crateX: number) => void;
  onPointerAim: (crateX: number) => void;
  onFpsSample: (fps: number) => void;
}

export class FeiraScene extends Phaser.Scene {
  private callbacks!: FeiraSceneCallbacks;
  private bgImage!: Phaser.GameObjects.Image;
  private crateContainer!: Phaser.GameObjects.Container;
  private fruitLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private crateBackGfx!: Phaser.GameObjects.Graphics;
  private crateLeftWall!: Phaser.GameObjects.Image;
  private crateRightWall!: Phaser.GameObjects.Image;
  private crateFloorWall!: Phaser.GameObjects.Image;
  private crateTrimGfx!: Phaser.GameObjects.Graphics;
  private aimGuideGfx!: Phaser.GameObjects.Graphics;
  private dangerLineGfx!: Phaser.GameObjects.Graphics;
  private limitLabel!: Phaser.GameObjects.Text;
  private dangerBadge!: Phaser.GameObjects.Text;
  private danglingFruit!: Phaser.GameObjects.Image;
  private fruitVisuals = new Map<number, FruitVisual>();

  private particles: JuiceParticle[] = [];
  private rings: ShockRing[] = [];
  private floatTexts: FloatText[] = [];

  private crateOriginX = 0;
  private crateOriginY = 0;
  private crateScale = 1;
  private shakeVisualTimer = 0;
  private feverSparkleTimer = 0;
  private lastFloatSpawnAt = -1;
  private pointerDown = false;
  private fpsAccum = 60;
  private texturesReady = false;
  private lastAimDrawKey = '';
  private lastDangerDrawTick = -1;
  private lastDangerBadgeText = '';
  private activeFruitIds = new Set<number>();
  private prefersReducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;
  private reducedMotionListener: ((e: MediaQueryListEvent) => void) | null = null;
  private cleanedUp = false;
  private floatStaggerIndex = 0;

  constructor() {
    super('feira-play');
  }

  init(data: FeiraSceneCallbacks) {
    this.callbacks = data;
    this.fruitVisuals.clear();
    this.particles = [];
    this.rings = [];
    this.floatTexts = [];
    this.shakeVisualTimer = 0;
    this.feverSparkleTimer = 0;
    this.lastFloatSpawnAt = -1;
    this.pointerDown = false;
    this.texturesReady = false;
    this.lastAimDrawKey = '';
    this.lastDangerDrawTick = -1;
    this.lastDangerBadgeText = '';
    this.activeFruitIds.clear();
    this.cleanedUp = false;
    this.floatStaggerIndex = 0;
  }

  preload() {
    this.load.image('bg-feira', './assets/bg-feira.png');
    this.load.image('crate-wood', './assets/crate-wood.png');
    for (const spec of FRUIT_SPECS) {
      this.load.image(spec.spriteKey, spec.assetPath);
    }
  }

  create() {
    this.texturesReady = true;

    // Pre-bake tiny elliptical contact-shadow texture once (fast image blit, zero vector overhead)
    if (!this.textures.exists('fruit-shadow')) {
      const canvasTex = this.textures.createCanvas('fruit-shadow', 48, 18);
      if (canvasTex) {
        const ctx = canvasTex.getContext();
        const grad = ctx.createRadialGradient(24, 9, 2, 24, 9, 22);
        grad.addColorStop(0, 'rgba(59, 31, 16, 0.34)');
        grad.addColorStop(1, 'rgba(59, 31, 16, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 48, 18);
        canvasTex.refresh();
      }
    }

    this.bgImage = this.add.image(0, 0, 'bg-feira').setOrigin(0.5, 0.5).setDepth(0);

    // Layered crate hierarchy: back/aim/danger -> fruitLayer -> wooden walls/trim -> fxLayer
    // Eliminates ALL per-frame bringToTop() display-list churn!
    this.crateContainer = this.add.container(0, 0).setDepth(10);
    this.crateBackGfx = this.add.graphics();
    this.aimGuideGfx = this.add.graphics();
    this.dangerLineGfx = this.add.graphics();
    this.danglingFruit = this.add.image(CRATE_WIDTH * 0.5, SPAWN_Y, 'fruit-0').setOrigin(0.5, 0.5);
    this.fruitLayer = this.add.container(0, 0);

    this.crateLeftWall = this.add
      .image(-16, CRATE_HEIGHT / 2 + 8, 'crate-wood')
      .setDisplaySize(24, CRATE_HEIGHT + 18);
    this.crateRightWall = this.add
      .image(CRATE_WIDTH + 16, CRATE_HEIGHT / 2 + 8, 'crate-wood')
      .setDisplaySize(24, CRATE_HEIGHT + 18);
    this.crateFloorWall = this.add
      .image(CRATE_WIDTH / 2, CRATE_HEIGHT + 14, 'crate-wood')
      .setDisplaySize(CRATE_WIDTH + 56, 28);
    this.crateTrimGfx = this.add.graphics();

    this.limitLabel = this.add
      .text(CRATE_WIDTH - 10, DANGER_Y - 12, 'LIMITE', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#fff8e7',
        backgroundColor: '#b91c1c',
        padding: { x: 12, y: 4 },
      })
      .setOrigin(1, 0.5)
      .setScale(0.5)
      .setAlpha(0.86);

    this.dangerBadge = this.add
      .text(CRATE_WIDTH * 0.5, DANGER_Y - 22, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#fff8e7',
        backgroundColor: '#dc2626',
        stroke: '#2a160c',
        strokeThickness: 4,
        padding: { x: 20, y: 8 },
      })
      .setOrigin(0.5, 0.5)
      .setScale(0.5)
      .setVisible(false);

    this.fxLayer = this.add.container(0, 0);

    this.crateContainer.add([
      this.crateBackGfx,
      this.aimGuideGfx,
      this.dangerLineGfx,
      this.danglingFruit,
      this.fruitLayer,
      this.crateLeftWall,
      this.crateRightWall,
      this.crateFloorWall,
      this.crateTrimGfx,
      this.limitLabel,
      this.fxLayer,
      this.dangerBadge,
    ]);

    // Pre-allocated VFX pools inside fxLayer (fixed font size -> zero synchronous canvas resize stalls)
    for (let i = 0; i < 48; i++) {
      const gfx = this.add.circle(0, 0, 5, 0xffca44, 1).setVisible(false);
      this.fxLayer.add(gfx);
      this.particles.push({ gfx, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0.42, active: false });
    }
    for (let i = 0; i < 10; i++) {
      const gfx = this.add.circle(0, 0, 20, 0xffffff, 0).setStrokeStyle(5, 0xfef08a, 1).setVisible(false);
      this.fxLayer.add(gfx);
      this.rings.push({ gfx, life: 0, maxLife: 0.36, startR: 16, endR: 90, active: false });
    }
    for (let i = 0; i < 6; i++) {
      const text = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '48px',
          fontStyle: 'bold',
          color: '#fff8e7',
          stroke: '#2a160c',
          strokeThickness: 10,
        })
        .setOrigin(0.5, 0.5)
        .setScale(0.5)
        .setVisible(false);
      this.fxLayer.add(text);
      this.floatTexts.push({ text, vy: -58, life: 0, maxLife: 1.0, active: false });
    }

    this.drawStaticCrateBack();
    this.layoutScene(this.scale.width, this.scale.height);

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.prefersReducedMotion = mq.matches;
      const onChange = (ev: MediaQueryListEvent) => {
        this.prefersReducedMotion = ev.matches;
      };
      mq.addEventListener?.('change', onChange);
      this.reducedMotionQuery = mq;
      this.reducedMotionListener = onChange;
    }

    this.scale.on('resize', this.handleResize, this);
    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);

    this.cleanedUp = false;
    const cleanup = () => {
      if (this.cleanedUp) return;
      this.cleanedUp = true;
      if (this.reducedMotionQuery && this.reducedMotionListener) {
        this.reducedMotionQuery.removeEventListener?.('change', this.reducedMotionListener);
        this.reducedMotionQuery = null;
        this.reducedMotionListener = null;
      }
      this.scale?.off('resize', this.handleResize, this);
      this.input?.off('pointerdown', this.handlePointerDown, this);
      this.input?.off('pointermove', this.handlePointerMove, this);
      this.input?.off('pointerup', this.handlePointerUp, this);
      for (const vis of this.fruitVisuals.values()) {
        vis.shadow.destroy();
        vis.sprite.destroy();
      }
      this.fruitVisuals.clear();
    };

    this.events.once('shutdown', cleanup);
    this.events.once('destroy', cleanup);
  }

  /** Receives all simulation events from App so zero merge/drop/shake VFX are ever missed */
  emitVisualEvents(events: SimEvent[]) {
    if (!this.texturesReady || events.length === 0) return;
    this.handleSimEvents(events);
  }

  private drawStaticCrateBack() {
    const g = this.crateBackGfx;
    g.clear();

    // Exterior warm wooden drop shadow behind crate
    g.fillStyle(0x2a160c, 0.45);
    g.fillRoundedRect(-28, 22, CRATE_WIDTH + 56, CRATE_HEIGHT + 18, 18);

    // Rich sunlit honey-parchment wooden crate interior
    g.fillStyle(0xf6dfae, 0.94);
    g.fillRoundedRect(0, 18, CRATE_WIDTH, CRATE_HEIGHT - 18, 8);

    // Subtle warm timber plank stripes inside crate backing
    for (let i = 0; i < 8; i++) {
      const py = 24 + i * 67;
      g.fillStyle(i % 2 === 0 ? 0xecd099 : 0xf6dfae, 0.45);
      g.fillRect(2, py, CRATE_WIDTH - 4, 65);
      g.lineStyle(2, 0xd4a96a, 0.55);
      g.lineBetween(2, py + 65, CRATE_WIDTH - 2, py + 65);
    }

    // Soft inner rim drop-shadows cast by the wooden walls & floor for 3D toy-box depth
    g.fillStyle(0x5c2e0e, 0.24);
    g.fillRect(0, 18, 14, CRATE_HEIGHT - 18);
    g.fillRect(CRATE_WIDTH - 14, 18, 14, CRATE_HEIGHT - 18);
    g.fillRect(0, CRATE_HEIGHT - 16, CRATE_WIDTH, 16);
    g.fillStyle(0x5c2e0e, 0.11);
    g.fillRect(14, 18, 12, CRATE_HEIGHT - 18);
    g.fillRect(CRATE_WIDTH - 26, 18, 12, CRATE_HEIGHT - 18);

    // Crisp outer espresso ink frame around wood walls + brass nails
    const t = this.crateTrimGfx;
    t.clear();
    t.lineStyle(4, 0x2a160c, 0.96);
    t.strokeRoundedRect(-28, 8, 24, CRATE_HEIGHT + 20, 6);
    t.strokeRoundedRect(CRATE_WIDTH + 4, 8, 24, CRATE_HEIGHT + 20, 6);
    t.strokeRoundedRect(-28, CRATE_HEIGHT, CRATE_WIDTH + 56, 28, 7);

    t.lineStyle(2, 0xfde68a, 0.55);
    t.lineBetween(-24, 11, -8, 11);
    t.lineBetween(CRATE_WIDTH + 8, 11, CRATE_WIDTH + 24, 11);
    t.lineBetween(-22, CRATE_HEIGHT + 3, CRATE_WIDTH + 22, CRATE_HEIGHT + 3);

    t.fillStyle(0xfbbf24, 1);
    const nails: Array<[number, number]> = [
      [-16, 28],
      [CRATE_WIDTH + 16, 28],
      [-16, CRATE_HEIGHT * 0.5],
      [CRATE_WIDTH + 16, CRATE_HEIGHT * 0.5],
      [-16, CRATE_HEIGHT + 14],
      [CRATE_WIDTH + 16, CRATE_HEIGHT + 14],
      [CRATE_WIDTH * 0.5, CRATE_HEIGHT + 14],
    ];
    for (const [nx, ny] of nails) {
      t.fillCircle(nx, ny, 4);
      t.lineStyle(2, 0x2a160c, 0.9);
      t.strokeCircle(nx, ny, 4);
    }
  }

  private enableHighQualitySmoothing() {
    const ctx = this.sys.game.canvas?.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }
  }

  private handleResize(gameSize: Phaser.Structs.Size) {
    this.layoutScene(gameSize.width, gameSize.height);
  }

  private layoutScene(width: number, height: number) {
    if (!this.texturesReady) return;
    this.enableHighQualitySmoothing();

    const parent = this.sys.game.canvas?.parentElement;
    const cssW = Math.max(320, parent?.clientWidth || window.innerWidth || width);
    const cssH = Math.max(240, parent?.clientHeight || window.innerHeight || height);
    const scaleRatio = width / cssW;
    const isLandscapeCompact = cssW > cssH && cssH <= 460;
    const isPortrait = cssH >= cssW;

    const bgTex = this.textures.get('bg-feira').getSourceImage();
    const bgW = bgTex ? bgTex.width : 1200;
    const bgH = bgTex ? bgTex.height : 900;
    const coverScale = Math.max(width / bgW, height / bgH);
    this.bgImage.setPosition(width * 0.5, height * 0.5).setScale(coverScale);

    const topReserve = Math.round((isPortrait ? 124 : isLandscapeCompact ? 14 : 56) * scaleRatio);
    const bottomReserve = Math.round((isPortrait ? 60 : isLandscapeCompact ? 14 : 84) * scaleRatio);
    const sideReserve = Math.round((isPortrait ? 18 : isLandscapeCompact ? 205 : 320) * scaleRatio);

    const totalLogicalW = CRATE_WIDTH + 68;
    const totalLogicalH = CRATE_HEIGHT + 48;
    const availW = Math.max(180 * scaleRatio, width - sideReserve * 2);
    const availH = Math.max(200 * scaleRatio, height - topReserve - bottomReserve);

    this.crateScale = Math.min(availW / totalLogicalW, availH / totalLogicalH);
    const renderedCrateW = CRATE_WIDTH * this.crateScale;
    const renderedCrateH = CRATE_HEIGHT * this.crateScale;

    this.crateOriginX = (width - renderedCrateW) * 0.5;
    this.crateOriginY = topReserve + (availH - renderedCrateH) * 0.5;

    this.crateContainer.setPosition(this.crateOriginX, this.crateOriginY).setScale(this.crateScale);
  }

  private screenToCrateX(pointerX: number): number {
    return (pointerX - this.crateOriginX) / Math.max(0.01, this.crateScale);
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer) {
    if (this.callbacks.sim.state.phase !== 'playing') return;
    this.pointerDown = true;
    this.callbacks.onPointerAim(this.screenToCrateX(pointer.x));
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer) {
    if (this.callbacks.sim.state.phase !== 'playing') return;
    if (pointer.isDown || !this.sys.game.device.input.touch) {
      this.callbacks.onPointerAim(this.screenToCrateX(pointer.x));
    }
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer) {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    if (this.callbacks.sim.state.phase !== 'playing') return;
    this.callbacks.onPointerDrop(this.screenToCrateX(pointer.x));
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.fpsAccum = this.fpsAccum * 0.88 + Math.min(120, 1 / dt) * 0.12;
    this.callbacks.onFpsSample(Math.round(this.fpsAccum));

    const sim = this.callbacks.sim;
    const events = sim.drainEvents();
    if (events.length > 0) {
      this.handleSimEvents(events);
      this.callbacks.onSimEvents(events);
    }

    this.syncCrateVisuals(dt);
    this.syncFruitSprites();
    this.updateEffects(dt);
  }

  private handleSimEvents(events: SimEvent[]) {
    const nowSec = this.callbacks.sim.state.elapsedSec;
    let bestMergeEv: Extract<SimEvent, { type: 'merge' }> | null = null;

    for (const ev of events) {
      if (ev.type === 'drop') {
        const spec = getFruitSpec(ev.tier);
        this.spawnBurst(ev.x, ev.y + spec.radius * 0.35, 0xfff8e7, 4, 85);
      } else if (ev.type === 'merge') {
        const spec = getFruitSpec(ev.tier);
        this.spawnBurst(ev.x, ev.y, spec.juiceColor, 10, 220 + ev.tier * 12);
        this.spawnRing(ev.x, ev.y, spec.radius * 0.55, spec.radius * 1.85, spec.juiceColor);
        if (!bestMergeEv || ev.points >= bestMergeEv.points) {
          bestMergeEv = ev;
        }
      } else if (ev.type === 'super-safra') {
        this.spawnBurst(ev.x, ev.y, 0xfbbf24, 18, 320);
        this.spawnRing(ev.x, ev.y, 40, 220, 0xfbbf24);
        this.spawnFloatText(ev.x, ev.y, `SUPER SAFRA! +${ev.points}`, '#fde047', 1.22, true);
        if (!this.prefersReducedMotion) this.cameras.main.shake(200, 0.011);
      } else if (ev.type === 'new-best-fruit') {
        const spec = getFruitSpec(ev.tier);
        this.spawnFloatText(
          CRATE_WIDTH * 0.5,
          DANGER_Y + 46,
          `NOVA: ${spec.name.toUpperCase()}!`,
          '#86efac',
          1.08,
          true,
        );
      } else if (ev.type === 'shake') {
        this.shakeVisualTimer = this.prefersReducedMotion ? 0 : 0.38;
        if (!this.prefersReducedMotion) this.cameras.main.shake(220, 0.0085);
        this.spawnBurst(CRATE_WIDTH * 0.25, CRATE_HEIGHT - 12, 0xe8cfa2, 7, 140);
        this.spawnBurst(CRATE_WIDTH * 0.75, CRATE_HEIGHT - 12, 0xe8cfa2, 7, 140);
        this.spawnFloatText(CRATE_WIDTH * 0.5, DANGER_Y + 26, 'SACUDIDA!', '#fde047', 1.15, true);
      }
    }

    if (bestMergeEv) {
      const spec = getFruitSpec(bestMergeEv.tier);
      const label =
        bestMergeEv.combo >= 2 ? `+${bestMergeEv.points} · ${bestMergeEv.combo}x!` : `+${bestMergeEv.points}`;
      const force = nowSec - this.lastFloatSpawnAt >= 0.22;
      if (force) {
        this.lastFloatSpawnAt = nowSec;
        this.spawnFloatText(
          bestMergeEv.x,
          bestMergeEv.y - spec.radius * 0.55,
          label,
          bestMergeEv.combo >= 2 ? '#fde047' : '#fff8e7',
          bestMergeEv.combo >= 3 ? 1.18 : 1.0,
          false,
        );
      }
      if (!this.prefersReducedMotion) {
        this.cameras.main.shake(
          bestMergeEv.tier >= 5 || bestMergeEv.combo >= 2 ? 115 : 55,
          Math.min(0.008, 0.002 + bestMergeEv.tier * 0.0005),
        );
      }
    }
  }

  /** Computes exact landing Y for the aim guide landing dot */
  private computeLandingY(aimX: number, radius: number): number {
    let bestY = CRATE_HEIGHT - radius;
    const fruits = this.callbacks.sim.state.fruits;
    for (const f of fruits) {
      const dx = Math.abs(f.x - aimX);
      const sumR = f.radius + radius;
      if (dx < sumR) {
        const dy = Math.sqrt(Math.max(0, sumR * sumR - dx * dx));
        const contactY = f.y - dy;
        if (contactY < bestY && contactY > SPAWN_Y) {
          bestY = contactY;
        }
      }
    }
    return bestY;
  }

  private syncCrateVisuals(dt: number) {
    const state = this.callbacks.sim.state;

    // Crate physical shake offset (suppressed under prefers-reduced-motion)
    let shakeOffsetX = 0;
    let shakeOffsetY = 0;
    if (this.shakeVisualTimer > 0 && !this.prefersReducedMotion) {
      this.shakeVisualTimer = Math.max(0, this.shakeVisualTimer - dt);
      const amp = (this.shakeVisualTimer / 0.38) * 14;
      shakeOffsetX = Math.sin(this.shakeVisualTimer * 58) * amp;
      shakeOffsetY = Math.cos(this.shakeVisualTimer * 44) * amp * 0.35;
    } else if (this.prefersReducedMotion) {
      this.shakeVisualTimer = 0;
    }
    this.crateContainer.setPosition(
      this.crateOriginX + shakeOffsetX * this.crateScale,
      this.crateOriginY + shakeOffsetY * this.crateScale,
    );

    // Subtle rising golden sparkles when Feira Quente Fever is hot
    if (state.phase === 'playing' && state.feverHeat > 0.25) {
      this.feverSparkleTimer -= dt;
      if (this.feverSparkleTimer <= 0) {
        this.feverSparkleTimer = 0.32;
        const sideX = Math.random() < 0.5 ? 10 : CRATE_WIDTH - 10;
        const sideY = DANGER_Y + Math.random() * (CRATE_HEIGHT - DANGER_Y - 40);
        this.spawnBurst(sideX, sideY, 0xfde047, 2, 70);
      }
    }

    // Aim guide, tactile bamboo hanger clip, and quantized landing contact ring
    const showAim = state.phase === 'playing' || state.phase === 'title';
    const curSpec = getFruitSpec(state.currentTier);
    const ready = state.dropCooldown <= 0 || state.phase === 'title';
    const landY =
      showAim && ready ? Math.round(this.computeLandingY(state.aimX, curSpec.radius) / 20) * 20 : 0;
    const aimKey =
      showAim && ready ? `${Math.round(state.aimX / 4)}:${state.currentTier}:${landY}` : 'hidden';

    if (showAim) {
      this.danglingFruit.setVisible(ready);
      if (ready) {
        const bob = this.prefersReducedMotion ? 0 : Math.sin(state.elapsedSec * 5) * 2.2;
        if (this.danglingFruit.texture.key !== curSpec.spriteKey) {
          this.danglingFruit.setTexture(curSpec.spriteKey);
        }
        this.danglingFruit
          .setPosition(state.aimX, SPAWN_Y + bob)
          .setDisplaySize(curSpec.radius * curSpec.visualScale, curSpec.radius * curSpec.visualScale)
          .setAlpha(state.phase === 'title' ? 0.8 : 1);
      }
    } else {
      this.danglingFruit.setVisible(false);
    }

    if (aimKey !== this.lastAimDrawKey) {
      this.lastAimDrawKey = aimKey;
      this.aimGuideGfx.clear();
      if (showAim && ready) {
        const clipY = Math.max(4, SPAWN_Y - curSpec.radius - 10);
        this.aimGuideGfx.fillStyle(0x92400e, 0.95);
        this.aimGuideGfx.fillRoundedRect(state.aimX - 18, clipY - 6, 36, 10, 5);
        this.aimGuideGfx.lineStyle(2, 0x2a160c, 0.95);
        this.aimGuideGfx.strokeRoundedRect(state.aimX - 18, clipY - 6, 36, 10, 5);

        const dashLen = 10;
        const gap = 8;
        const startY = SPAWN_Y + curSpec.radius + 6;
        const endY = Math.max(startY + 8, landY);

        this.aimGuideGfx.lineStyle(4, 0x2a160c, 0.32);
        for (let y = startY; y < endY; y += dashLen + gap) {
          this.aimGuideGfx.lineBetween(state.aimX, y, state.aimX, Math.min(endY, y + dashLen));
        }
        this.aimGuideGfx.lineStyle(2.5, 0xf59e0b, 0.88);
        for (let y = startY; y < endY; y += dashLen + gap) {
          this.aimGuideGfx.lineBetween(state.aimX, y, state.aimX, Math.min(endY, y + dashLen));
        }

        const ringR = Math.min(curSpec.radius * 0.58, 15);
        this.aimGuideGfx.fillStyle(0xf59e0b, 0.16);
        this.aimGuideGfx.fillCircle(state.aimX, endY, ringR);
        this.aimGuideGfx.lineStyle(2.5, 0xb45309, 0.75);
        this.aimGuideGfx.strokeCircle(state.aimX, endY, ringR);
      }
    }

    // Overflow danger coral-red rope + hazard top band + golden Fever crate border (10Hz)
    const dangerTick = Math.floor(state.elapsedSec * 10);
    const danger = state.dangerRatio;
    if (dangerTick !== this.lastDangerDrawTick) {
      this.lastDangerDrawTick = dangerTick;
      this.dangerLineGfx.clear();
      const pulse = 0.62 + Math.sin(state.elapsedSec * (danger > 0 ? 14 : 3.5)) * 0.32;

      if (danger > 0.03) {
        this.dangerLineGfx.fillStyle(0xe11d48, 0.14 + danger * 0.24 * pulse);
        this.dangerLineGfx.fillRect(0, 18, CRATE_WIDTH, DANGER_Y - 18);
      }

      const ropeColor = danger > 0.03 ? 0xe11d48 : 0xd93829;
      const ropeAlpha = danger > 0.03 ? 0.98 : 0.74;
      this.dangerLineGfx.lineStyle(danger > 0.03 ? 4.5 : 3, ropeColor, ropeAlpha * pulse);
      for (let x = 8; x < CRATE_WIDTH - 68; x += 20) {
        this.dangerLineGfx.lineBetween(x, DANGER_Y, Math.min(CRATE_WIDTH - 68, x + 12), DANGER_Y);
      }

      if (state.feverHeat > 0.12) {
        const glow = Math.min(1, state.feverHeat);
        this.dangerLineGfx.lineStyle(10, 0xf59e0b, glow * 0.42 * pulse);
        this.dangerLineGfx.strokeRoundedRect(-10, 12, CRATE_WIDTH + 20, CRATE_HEIGHT - 6, 12);
        this.dangerLineGfx.lineStyle(5, 0xfde047, glow * 0.85);
        this.dangerLineGfx.strokeRoundedRect(-3, 17, CRATE_WIDTH + 6, CRATE_HEIGHT - 16, 10);
      }
    }

    if (danger > 0.04 && state.phase === 'playing') {
      const nextText = `CUIDADO! ${Math.max(0.1, (1 - danger) * 2.5).toFixed(1)}s`;
      if (nextText !== this.lastDangerBadgeText) {
        this.lastDangerBadgeText = nextText;
        this.dangerBadge.setText(nextText);
      }
      this.dangerBadge.setVisible(true);
    } else {
      this.dangerBadge.setVisible(false);
    }
  }

  private syncFruitSprites() {
    const fruits = this.callbacks.sim.state.fruits;
    const activeIds = this.activeFruitIds;
    activeIds.clear();

    for (const f of fruits) {
      activeIds.add(f.id);
      const spec = getFruitSpec(f.tier);
      let vis = this.fruitVisuals.get(f.id);
      if (!vis) {
        const shadow = this.add.image(f.x, f.y + f.radius * 0.82, 'fruit-shadow').setOrigin(0.5, 0.5);
        const sprite = this.add.image(f.x, f.y, spec.spriteKey).setOrigin(0.5, 0.5);
        this.fruitLayer.add([shadow, sprite]);
        vis = { shadow, sprite };
        this.fruitVisuals.set(f.id, vis);
      } else if (vis.sprite.texture.key !== spec.spriteKey) {
        vis.sprite.setTexture(spec.spriteKey);
      }

      const targetDia = f.radius * spec.visualScale;
      const sx = 1 + f.squash * 0.32;
      const sy = 1 - f.squash * 0.24;
      vis.shadow.setPosition(f.x + 2, f.y + f.radius * 0.82).setDisplaySize(f.radius * 1.5, f.radius * 0.42);
      vis.sprite.setPosition(f.x, f.y);
      vis.sprite.setDisplaySize(targetDia * sx, targetDia * sy);
      vis.sprite.setRotation(f.angle);
    }

    for (const [id, vis] of this.fruitVisuals.entries()) {
      if (!activeIds.has(id)) {
        vis.shadow.destroy();
        vis.sprite.destroy();
        this.fruitVisuals.delete(id);
      }
    }
  }

  private spawnBurst(x: number, y: number, color: number, count: number, speed: number) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const angle = (Math.PI * 2 * spawned) / Math.max(1, count) + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.85);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd - 80;
      p.life = 0;
      p.maxLife = 0.38 + Math.random() * 0.24;
      p.gfx
        .setFillStyle(color, 1)
        .setRadius(4.5 + Math.random() * 5)
        .setPosition(x, y)
        .setAlpha(1)
        .setVisible(true);
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnRing(x: number, y: number, startR: number, endR: number, color: number) {
    for (const r of this.rings) {
      if (r.active) continue;
      r.active = true;
      r.life = 0;
      r.maxLife = 0.38;
      r.startR = startR;
      r.endR = endR;
      r.gfx
        .setPosition(x, y)
        .setRadius(startR)
        .setStrokeStyle(5, color, 0.95)
        .setAlpha(0.95)
        .setVisible(true);
      break;
    }
  }

  private spawnFloatText(
    x: number,
    y: number,
    message: string,
    color: string,
    scaleMul: number,
    priority: boolean,
  ) {
    let slot = this.floatTexts.find((f) => !f.active);
    if (!slot && priority) {
      slot = this.floatTexts[0];
    }
    if (!slot) return;

    const staggerY = (this.floatStaggerIndex++ % 3) * 22;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 1.0;
    slot.vy = -56;
    slot.text
      .setText(message)
      .setColor(color)
      .setPosition(Math.max(90, Math.min(CRATE_WIDTH - 90, x)), Math.max(DANGER_Y + 24, y - staggerY))
      .setScale(scaleMul * 0.5)
      .setAlpha(1)
      .setVisible(true);
  }

  private updateEffects(dt: number) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.gfx.setVisible(false);
        continue;
      }
      p.vy += 580 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const t = 1 - p.life / p.maxLife;
      p.gfx
        .setPosition(p.x, p.y)
        .setAlpha(t)
        .setScale(0.45 + t * 0.8);
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.gfx.setVisible(false);
        continue;
      }
      const p = r.life / r.maxLife;
      const curR = r.startR + (r.endR - r.startR) * p;
      r.gfx.setRadius(curR).setAlpha(1 - p);
    }

    for (const ft of this.floatTexts) {
      if (!ft.active) continue;
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        ft.active = false;
        ft.text.setVisible(false);
        continue;
      }
      ft.text.y += ft.vy * dt;
      const t = 1 - ft.life / ft.maxLife;
      ft.text.setAlpha(Math.min(1, t * 1.8));
    }
  }
}
