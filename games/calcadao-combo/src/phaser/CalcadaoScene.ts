import Phaser from 'phaser';
import { computeAdaptiveTouchDragY } from './layoutMath';
import { roundRectPath } from '@galera/share';
import {
  BOARD_SIZE,
  CalcadaoSim,
  TRAY_SIZE,
  type PlacementPreview,
  type SimEvent,
  type TrayPiece,
} from '../sim/calcadaoSim';
import { getPaletteSpec, PALETTES, type TilePalette } from '../sim/pieces';

export interface CalcadaoSceneCallbacks {
  onSimEvents: (events: SimEvent[]) => void;
  onHudSync: () => void;
  onPickupSound: () => void;
  onFpsSample: (fps: number) => void;
}

interface BoardMetrics {
  width: number;
  height: number;
  isLandscape: boolean;
  boardX: number;
  boardY: number;
  boardSizePx: number;
  cellSize: number;
  cellGap: number;
  traySlotCenters: Array<{ x: number; y: number }>;
  traySlotW: number;
  traySlotH: number;
  trayCellSize: number;
  trayBox: { x: number; y: number; w: number; h: number };
}

interface DragState {
  slot: number;
  piece: TrayPiece;
  pointerId: number;
  isTouch: boolean;
  screenX: number;
  screenY: number;
  preview: PlacementPreview | null;
  movedEnough: boolean;
  startX: number;
  startY: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  alpha: number;
  life: number;
  maxLife: number;
}

interface WaveSweep {
  axis: 'row' | 'col';
  index: number;
  progress: number;
  color: number;
  isOnda: boolean;
}

type BannerSlot = 'primary' | 'secondary' | 'tray';

interface FloatingBanner {
  slot: BannerSlot;
  text: Phaser.GameObjects.Text;
  vy: number;
  life: number;
  maxLife: number;
  minY: number;
  maxY: number;
  active: boolean;
}

const TOUCH_DRAG_LIFT_PX = 72;

export class CalcadaoScene extends Phaser.Scene {
  private sim: CalcadaoSim;
  private callbacks: CalcadaoSceneCallbacks;

  private staticLayer!: Phaser.GameObjects.Image;
  private trayFrameGfx!: Phaser.GameObjects.Graphics;
  private clearTelegraphGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;

  private filledCells: (Phaser.GameObjects.Image | null)[][] = [];
  private ghostPool: Phaser.GameObjects.Image[] = [];
  private trayTilePools: Phaser.GameObjects.Image[][] = [[], [], []];
  private traySlotLabels: Phaser.GameObjects.Text[] = [];
  private dragTilePool: Phaser.GameObjects.Image[] = [];
  private dragShadowGfx!: Phaser.GameObjects.Graphics;

  private metrics!: BoardMetrics;
  private drag: DragState | null = null;
  private pendingBoardTap: {
    pointerId: number;
    startX: number;
    startY: number;
    slot: number;
    pieceId: number;
  } | null = null;
  private particles: SparkParticle[] = [];
  private waves: WaveSweep[] = [];
  private bannerSlots!: Record<BannerSlot, FloatingBanner>;
  private bannerSlotList: FloatingBanner[] = [];

  private hitstopTimer = 0;
  private boardFlashTimer = 0;
  private boardFlashColor = 0x38e8ff;
  private lastBoardTapMs = 0;
  private fxDirty = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private demoTimer = 0;
  private demoStep = 0;
  private demoBoard: (TilePalette | null)[][] = [];
  private reducedMotion = false;
  private initialized = false;
  private cleanedUp = false;

  constructor(sim: CalcadaoSim, callbacks: CalcadaoSceneCallbacks) {
    super('CalcadaoScene');
    this.sim = sim;
    this.callbacks = callbacks;
  }

  preload(): void {
    this.load.image('bg-calcadao', 'assets/bg-calcadao.png');
    this.load.image('cell-empty', 'assets/cell-empty.png');
    this.load.image('tile-gold', 'assets/tile-gold.png');
    this.load.image('tile-cobalt', 'assets/tile-cobalt.png');
    this.load.image('tile-coral', 'assets/tile-coral.png');
    this.load.image('tile-emerald', 'assets/tile-emerald.png');
    this.load.image('tile-acai', 'assets/tile-acai.png');
    this.load.image('tile-onda', 'assets/tile-onda.png');
  }

  create(): void {
    this.cleanedUp = false;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.initDemoBoard();

    // Layer 0-1: Single pre-composited static backdrop + Copacabana board plinth + 64 sockets
    this.staticLayer = this.add.image(0, 0, '__DEFAULT').setOrigin(0, 0).setDepth(0);
    this.trayFrameGfx = this.add.graphics().setDepth(2);

    // Layer 2: Pre-allocated 8x8 placed tile sprites (empty sockets are pre-baked into staticLayer)
    this.filledCells = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      const filledRow: (Phaser.GameObjects.Image | null)[] = [];
      for (let c = 0; c < BOARD_SIZE; c++) {
        const tile = this.add.image(0, 0, 'tile-gold').setOrigin(0.5, 0.5).setDepth(5).setVisible(false);
        filledRow.push(tile);
      }
      this.filledCells.push(filledRow);
    }

    // Layer 3: Ghost snap pool (max 9 cells for 3x3 piece) & telegraph highlight
    this.clearTelegraphGfx = this.add.graphics().setDepth(6);
    this.ghostPool = [];
    for (let i = 0; i < 9; i++) {
      this.ghostPool.push(
        this.add.image(0, 0, 'tile-gold').setOrigin(0.5, 0.5).setDepth(7).setVisible(false),
      );
    }

    // Layer 4: Tray piece sprite pools (3 slots x 9 max cells each) + subtle slot key badges
    this.trayTilePools = [[], [], []];
    this.traySlotLabels = [];
    for (let s = 0; s < TRAY_SIZE; s++) {
      for (let i = 0; i < 9; i++) {
        this.trayTilePools[s].push(
          this.add.image(0, 0, 'tile-gold').setOrigin(0.5, 0.5).setDepth(8).setVisible(false),
        );
      }
      this.traySlotLabels.push(
        this.add
          .text(0, 0, String(s + 1), {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '11px',
            fontStyle: '800',
            color: '#7da6ba',
          })
          .setOrigin(0, 0)
          .setDepth(9)
          .setVisible(false),
      );
    }

    // Layer 5: Dragged piece shadow & elevated tile pool
    this.dragShadowGfx = this.add.graphics().setDepth(12);
    this.dragTilePool = [];
    for (let i = 0; i < 9; i++) {
      this.dragTilePool.push(
        this.add.image(0, 0, 'tile-gold').setOrigin(0.5, 0.5).setDepth(14).setVisible(false),
      );
    }

    // Layer 6: Wave sweeps & stone sparkle particles + pre-allocated 3 semantic callout banners (zero runtime GC!)
    this.fxGfx = this.add.graphics().setDepth(18);
    const makeSlotBanner = (slot: BannerSlot): FloatingBanner => ({
      slot,
      text: this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '20px',
          fontStyle: '900',
          color: '#ffe066',
          stroke: '#06111a',
          strokeThickness: 6,
          align: 'center',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(24)
        .setVisible(false),
      vy: 0,
      life: 0,
      maxLife: 0.85,
      minY: 0,
      maxY: 0,
      active: false,
    });
    this.bannerSlots = {
      primary: makeSlotBanner('primary'),
      secondary: makeSlotBanner('secondary'),
      tray: makeSlotBanner('tray'),
    };
    this.bannerSlotList = [this.bannerSlots.primary, this.bannerSlots.secondary, this.bannerSlots.tray];

    this.metrics = this.computeLayout(this.scale.width, this.scale.height);
    this.initialized = true;
    this.applyLayout();
    this.syncVisualsFromState(false);

    // Input listeners
    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUp, this);
    this.input.on('pointercancel', this.handlePointerCancel, this);
    this.scale.on('resize', this.handleResize, this);

    // Bind idempotent cleanup to both shutdown & destroy (React 19 StrictMode safe)
    this.events.once('shutdown', this.cleanup, this);
    this.events.once('destroy', this.cleanup, this);
  }

  private cleanup(): void {
    if (this.cleanedUp) return;
    this.cleanedUp = true;
    this.initialized = false;
    this.input?.off('pointerdown', this.handlePointerDown, this);
    this.input?.off('pointermove', this.handlePointerMove, this);
    this.input?.off('pointerup', this.handlePointerUp, this);
    this.input?.off('pointerupoutside', this.handlePointerUp, this);
    this.input?.off('pointercancel', this.handlePointerCancel, this);
    this.scale?.off('resize', this.handleResize, this);
    this.tweens?.killAll();
    if (this.bannerSlots) {
      for (const b of this.bannerSlotList) {
        b.active = false;
        b.text?.destroy();
      }
    }
    if (this.textures?.exists('calcadao-static-bg')) {
      this.textures.remove('calcadao-static-bg');
    }
    this.particles = [];
    this.waves = [];
    this.drag = null;
    this.pendingBoardTap = null;
  }

  private handleResize(gameSize: Phaser.Structs.Size): void {
    if (!this.initialized || this.cleanedUp) return;
    const w = Math.max(320, Math.round(gameSize.width));
    const h = Math.max(240, Math.round(gameSize.height));
    this.cameras?.main?.setViewport(0, 0, w, h);
    this.metrics = this.computeLayout(w, h);
    this.applyLayout();
    this.syncVisualsFromState(false);
  }

  private computeLayout(width: number, height: number): BoardMetrics {
    const isLandscape = width > height * 1.15;
    const topPad = isLandscape ? (height < 460 ? 52 : 76) : 78;
    const bottomPad = isLandscape ? (height < 460 ? 12 : 24) : 14;
    const sidePad = isLandscape ? (height < 460 ? 18 : 40) : 14;

    if (isLandscape) {
      const availH = Math.max(220, height - topPad - bottomPad);
      const trayW = Math.min(260, Math.max(152, Math.floor(width * 0.25)));
      const gapBetween = Math.min(34, Math.max(16, Math.floor(width * 0.025)));
      const maxBoardW = Math.max(220, width - sidePad * 2 - trayW - gapBetween);
      const boardSizePx = Math.floor(Math.min(availH, maxBoardW, 576));
      const totalGroupW = boardSizePx + gapBetween + trayW;
      const boardX = Math.floor((width - totalGroupW) / 2);
      const boardY = Math.floor(topPad + (availH - boardSizePx) / 2);

      const cellGap = Math.max(2, Math.round(boardSizePx * 0.008));
      const innerPad = Math.max(8, Math.round(boardSizePx * 0.026));
      const cellSize = (boardSizePx - innerPad * 2 - cellGap * (BOARD_SIZE - 1)) / BOARD_SIZE;

      const trayX = boardX + boardSizePx + gapBetween;
      const trayY = boardY;
      const trayH = boardSizePx;
      const slotH = trayH / TRAY_SIZE;
      const trayCellSize = Math.min(cellSize * 0.56, (trayW - 26) / 5, (slotH - 18) / 3.6);
      const traySlotCenters = Array.from({ length: TRAY_SIZE }, (_, i) => ({
        x: trayX + trayW / 2,
        y: trayY + slotH * (i + 0.5),
      }));

      return {
        width,
        height,
        isLandscape: true,
        boardX,
        boardY,
        boardSizePx,
        cellSize,
        cellGap,
        traySlotCenters,
        traySlotW: trayW - 14,
        traySlotH: slotH - 10,
        trayCellSize,
        trayBox: { x: trayX, y: trayY, w: trayW, h: trayH },
      };
    }

    // Portrait layout (390x660 or tall tablet): Board top-middle, 3-slot tray cleanly below
    const trayH = Math.min(138, Math.max(106, Math.floor(height * 0.195)));
    const gapBetween = 14;
    const availH = Math.max(220, height - topPad - bottomPad - trayH - gapBetween);
    const maxBoardW = width - sidePad * 2;
    const boardSizePx = Math.floor(Math.min(availH, maxBoardW, 520));
    const totalGroupH = boardSizePx + gapBetween + trayH;
    const boardX = Math.floor((width - boardSizePx) / 2);
    const boardY = Math.floor(topPad + (height - topPad - bottomPad - totalGroupH) / 2);

    const cellGap = Math.max(2, Math.round(boardSizePx * 0.008));
    const innerPad = Math.max(8, Math.round(boardSizePx * 0.026));
    const cellSize = (boardSizePx - innerPad * 2 - cellGap * (BOARD_SIZE - 1)) / BOARD_SIZE;

    const trayW = boardSizePx;
    const trayX = boardX;
    const trayY = boardY + boardSizePx + gapBetween;
    const slotW = trayW / TRAY_SIZE;
    const trayCellSize = Math.min(cellSize * 0.54, (slotW - 16) / 4.8, (trayH - 22) / 3.8);
    const traySlotCenters = Array.from({ length: TRAY_SIZE }, (_, i) => ({
      x: trayX + slotW * (i + 0.5),
      y: trayY + trayH / 2,
    }));

    return {
      width,
      height,
      isLandscape: false,
      boardX,
      boardY,
      boardSizePx,
      cellSize,
      cellGap,
      traySlotCenters,
      traySlotW: slotW - 10,
      traySlotH: trayH - 12,
      trayCellSize,
      trayBox: { x: trayX, y: trayY, w: trayW, h: trayH },
    };
  }

  private getCellCenter(row: number, col: number): { x: number; y: number } {
    const m = this.metrics;
    const innerPad = Math.max(8, Math.round(m.boardSizePx * 0.026));
    const x = m.boardX + innerPad + col * (m.cellSize + m.cellGap) + m.cellSize / 2;
    const y = m.boardY + innerPad + row * (m.cellSize + m.cellGap) + m.cellSize / 2;
    return { x, y };
  }

  private screenToBoardCell(x: number, y: number, piece: TrayPiece): { row: number; col: number } | null {
    const m = this.metrics;
    const innerPad = Math.max(8, Math.round(m.boardSizePx * 0.026));
    const step = m.cellSize + m.cellGap;
    const pieceW = piece.template.cols * step - m.cellGap;
    const pieceH = piece.template.rows * step - m.cellGap;
    const topLeftX = x - pieceW / 2;
    const topLeftY = y - pieceH / 2;
    const col = Math.round((topLeftX - (m.boardX + innerPad)) / step);
    const row = Math.round((topLeftY - (m.boardY + innerPad)) / step);
    if (row < -1 || col < -1 || row > BOARD_SIZE || col > BOARD_SIZE) return null;
    return {
      row: Math.max(0, Math.min(BOARD_SIZE - piece.template.rows, row)),
      col: Math.max(0, Math.min(BOARD_SIZE - piece.template.cols, col)),
    };
  }

  private applyLayout(): void {
    const m = this.metrics;

    // Pre-bake bg-calcadao + vignette + carved stone board plinth + wave trim + 64 empty sockets
    // into a single 1:1 CanvasTexture so Phaser performs 1 unscaled drawImage per frame!
    const key = 'calcadao-static-bg';
    this.staticLayer.setTexture('__DEFAULT');
    if (this.textures.exists(key)) {
      this.textures.remove(key);
    }
    const canvasTex = this.textures.createCanvas(
      key,
      Math.max(1, Math.round(m.width)),
      Math.max(1, Math.round(m.height)),
    );
    if (canvasTex) {
      const ctx = canvasTex.getContext();
      const srcImg = this.textures.get('bg-calcadao').getSourceImage() as HTMLImageElement | undefined;
      if (srcImg && srcImg.width > 0 && srcImg.height > 0) {
        const coverScale = Math.max(m.width / srcImg.width, m.height / srcImg.height);
        const dw = srcImg.width * coverScale;
        const dh = srcImg.height * coverScale;
        ctx.drawImage(srcImg, (m.width - dw) / 2, (m.height - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#0c2330';
        ctx.fillRect(0, 0, m.width, m.height);
      }

      ctx.fillStyle = 'rgba(9, 26, 36, 0.28)';
      ctx.fillRect(0, 0, m.width, m.height);

      const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
        roundRectPath(ctx, x, y, w, h, r);
      };

      drawRoundRect(m.boardX - 6, m.boardY + 6, m.boardSizePx + 12, m.boardSizePx + 12, 20);
      ctx.fillStyle = 'rgba(5, 12, 18, 0.56)';
      ctx.fill();

      drawRoundRect(m.boardX - 5, m.boardY - 5, m.boardSizePx + 10, m.boardSizePx + 10, 18);
      ctx.fillStyle = 'rgba(22, 34, 46, 0.96)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(244, 180, 26, 0.72)';
      ctx.stroke();

      drawRoundRect(m.boardX, m.boardY, m.boardSizePx, m.boardSizePx, 14);
      ctx.fillStyle = 'rgba(15, 24, 34, 0.98)';
      ctx.fill();

      const corners = [
        [m.boardX + 4, m.boardY + 4],
        [m.boardX + m.boardSizePx - 4, m.boardY + 4],
        [m.boardX + 4, m.boardY + m.boardSizePx - 4],
        [m.boardX + m.boardSizePx - 4, m.boardY + m.boardSizePx - 4],
      ];
      ctx.fillStyle = 'rgba(255, 224, 102, 0.85)';
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      const waveStartX = m.boardX + 20;
      const waveEndX = m.boardX + m.boardSizePx - 20;
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(245, 236, 215, 0.72)';
      for (const wy of [m.boardY - 2, m.boardY + m.boardSizePx + 2]) {
        ctx.beginPath();
        for (let x = waveStartX; x <= waveEndX; x += 6) {
          const y = wy + Math.sin(((x - waveStartX) / 26) * Math.PI) * 1.6;
          if (x === waveStartX) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      const socketImg = this.textures.get('cell-empty').getSourceImage() as HTMLImageElement | undefined;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const pos = this.getCellCenter(r, c);
          if (socketImg && socketImg.width > 0) {
            ctx.drawImage(socketImg, pos.x - m.cellSize / 2, pos.y - m.cellSize / 2, m.cellSize, m.cellSize);
          }
        }
      }

      canvasTex.refresh();
      this.staticLayer.setTexture(key).setPosition(0, 0).setDisplaySize(m.width, m.height);
    }

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const pos = this.getCellCenter(r, c);
        const tile = this.filledCells[r][c];
        if (tile) {
          tile.setPosition(pos.x, pos.y);
          tile.setDisplaySize(m.cellSize, m.cellSize);
        }
      }
    }

    this.drawTrayFrame();
  }

  private drawTrayFrame(): void {
    const m = this.metrics;
    const tb = m.trayBox;
    this.trayFrameGfx.clear();

    // Stone tray container
    this.trayFrameGfx.fillStyle(0x050c12, 0.45);
    this.trayFrameGfx.fillRoundedRect(tb.x - 2, tb.y + 4, tb.w + 4, tb.h + 4, 16);
    this.trayFrameGfx.fillStyle(0x13202d, 0.9);
    this.trayFrameGfx.fillRoundedRect(tb.x, tb.y, tb.w, tb.h, 15);
    this.trayFrameGfx.lineStyle(2, 0x5eead4, 0.32);
    this.trayFrameGfx.strokeRoundedRect(tb.x, tb.y, tb.w, tb.h, 15);

    // Individual slot wells with selected highlight & blocked indicator
    for (let i = 0; i < TRAY_SIZE; i++) {
      const center = m.traySlotCenters[i];
      const sx = center.x - m.traySlotW / 2 + 2;
      const sy = center.y - m.traySlotH / 2 + 2;
      const sw = m.traySlotW - 4;
      const sh = m.traySlotH - 4;

      const piece = this.sim.state.tray[i];
      const isSelected =
        this.sim.state.phase === 'playing' && this.sim.state.selectedSlot === i && piece !== null;
      const canFit = piece ? this.sim.hasAnyLegalPlacementForTemplate(piece.template) : true;

      this.trayFrameGfx.fillStyle(isSelected ? 0x1c3547 : 0x0d1721, 0.85);
      this.trayFrameGfx.fillRoundedRect(sx, sy, sw, sh, 11);

      if (piece && !canFit) {
        this.trayFrameGfx.lineStyle(2, 0xe85d4a, 0.75);
        this.trayFrameGfx.strokeRoundedRect(sx, sy, sw, sh, 11);
      } else if (isSelected) {
        this.trayFrameGfx.lineStyle(2.5, piece?.isOnda ? 0x38e8ff : 0xf4b41a, 0.9);
        this.trayFrameGfx.strokeRoundedRect(sx, sy, sw, sh, 11);
      } else {
        this.trayFrameGfx.lineStyle(1, 0x334b60, 0.45);
        this.trayFrameGfx.strokeRoundedRect(sx, sy, sw, sh, 11);
      }
    }
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    if (!this.initialized || this.cleanedUp || this.sim.state.phase !== 'playing') return;
    const m = this.metrics;

    // 1. Check if pointer hit a tray slot -> select slot & arm drag (wait for movement > 8px before lifting/previewing)
    for (let i = 0; i < TRAY_SIZE; i++) {
      const piece = this.sim.state.tray[i];
      if (!piece) continue;
      const c = m.traySlotCenters[i];
      if (
        Math.abs(pointer.x - c.x) <= m.traySlotW / 2 + 8 &&
        Math.abs(pointer.y - c.y) <= m.traySlotH / 2 + 8
      ) {
        this.sim.selectSlot(i);
        this.callbacks.onPickupSound();
        const isTouch = Boolean(pointer.wasTouch);
        this.drag = {
          slot: i,
          piece,
          pointerId: pointer.id,
          isTouch,
          screenX: pointer.x,
          screenY: pointer.y,
          preview: null,
          movedEnough: false,
          startX: pointer.x,
          startY: pointer.y,
        };
        this.drawTrayFrame();
        this.renderTrayPieces();
        this.renderGhostAndTelegraph();
        this.callbacks.onHudSync();
        return;
      }
    }

    // 2. Ergonomic tap-to-place on board — defer commit until valid pointerup so touchcancel never places!
    const inBoard =
      pointer.x >= m.boardX &&
      pointer.x <= m.boardX + m.boardSizePx &&
      pointer.y >= m.boardY &&
      pointer.y <= m.boardY + m.boardSizePx;

    if (inBoard) {
      let slot = this.sim.state.selectedSlot;
      if (!this.sim.state.tray[slot]) {
        const first = this.sim.state.tray.findIndex((p) => p !== null);
        if (first < 0) return;
        slot = first;
        this.sim.selectSlot(slot);
      }
      const piece = this.sim.state.tray[slot];
      if (!piece) return;

      this.pendingBoardTap = {
        pointerId: pointer.id,
        startX: pointer.x,
        startY: pointer.y,
        slot,
        pieceId: piece.id,
      };
      const cell = this.screenToBoardCell(pointer.x, pointer.y, piece);
      if (cell) {
        const validPos = this.sim.findNearestValidPlacement(slot, cell.row, cell.col, 1);
        if (validPos) {
          this.sim.setCursor(validPos.row, validPos.col);
        } else {
          this.sim.setCursor(cell.row, cell.col);
        }
        this.renderGhostAndTelegraph();
      }
    }
  }

  private isPointerInTray(x: number, y: number): boolean {
    const tb = this.metrics.trayBox;
    return x >= tb.x - 4 && x <= tb.x + tb.w + 4 && y >= tb.y - 4 && y <= tb.y + tb.h + 4;
  }

  private computeTouchDragY(pointerY: number): number {
    const m = this.metrics;
    return computeAdaptiveTouchDragY({
      pointerY,
      boardY: m.boardY,
      boardSizePx: m.boardSizePx,
      trayTopY: m.trayBox.y,
      viewportHeight: this.scale.height,
      isLandscape: m.isLandscape,
      maxLiftPx: TOUCH_DRAG_LIFT_PX,
    });
  }

  private handlePointerCancel(pointer: Phaser.Input.Pointer): void {
    if (!this.initialized || this.cleanedUp) return;
    if (this.pendingBoardTap && pointer.id === this.pendingBoardTap.pointerId) {
      this.pendingBoardTap = null;
    }
    if (this.drag && pointer.id === this.drag.pointerId) {
      this.cancelDrag();
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer): void {
    if (!this.initialized || this.cleanedUp) return;
    if (this.pendingBoardTap && pointer.id === this.pendingBoardTap.pointerId) {
      const tapDist = Math.hypot(
        pointer.x - this.pendingBoardTap.startX,
        pointer.y - this.pendingBoardTap.startY,
      );
      if (this.sim.state.phase !== 'playing' || pointer.wasCanceled || tapDist > 16) {
        this.pendingBoardTap = null;
      }
    }
    if (!this.drag || pointer.id !== this.drag.pointerId) return;
    if (this.sim.state.phase !== 'playing' || pointer.wasCanceled) {
      this.cancelDrag();
      return;
    }
    const current = this.sim.state.tray[this.drag.slot];
    if (!current || current.id !== this.drag.piece.id) {
      this.cancelDrag();
      return;
    }
    const dist = Math.hypot(pointer.x - this.drag.startX, pointer.y - this.drag.startY);
    if (!this.drag.movedEnough) {
      if (dist <= 8) return;
      this.drag.movedEnough = true;
    }
    this.drag.screenX = pointer.x;
    this.drag.screenY = this.drag.isTouch ? this.computeTouchDragY(pointer.y) : pointer.y;
    if (this.isPointerInTray(pointer.x, pointer.y)) {
      this.drag.preview = null;
    } else {
      this.updateDragPreview();
    }
    this.renderTrayPieces();
    this.renderDragPiece();
    this.renderGhostAndTelegraph();
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer): void {
    if (!this.initialized || this.cleanedUp) return;

    // Handle deferred board tap-to-place commit (only on non-canceled pointerup inside board)
    if (this.pendingBoardTap && pointer.id === this.pendingBoardTap.pointerId) {
      const tap = this.pendingBoardTap;
      this.pendingBoardTap = null;
      if (this.sim.state.phase !== 'playing' || pointer.wasCanceled) return;
      const tapDist = Math.hypot(pointer.x - tap.startX, pointer.y - tap.startY);
      const m = this.metrics;
      const inBoard =
        pointer.x >= m.boardX &&
        pointer.x <= m.boardX + m.boardSizePx &&
        pointer.y >= m.boardY &&
        pointer.y <= m.boardY + m.boardSizePx;
      if (tapDist > 16 || !inBoard) return;

      const nowMs = this.time.now;
      if (nowMs - this.lastBoardTapMs < 240) return;
      this.lastBoardTapMs = nowMs;

      const piece = this.sim.state.tray[tap.slot];
      if (!piece || piece.id !== tap.pieceId) return;

      const cell = this.screenToBoardCell(pointer.x, pointer.y, piece);
      if (cell) {
        const validPos = this.sim.findNearestValidPlacement(tap.slot, cell.row, cell.col, 1);
        if (validPos) {
          this.sim.setCursor(validPos.row, validPos.col);
          const events = this.sim.placePiece(tap.slot, validPos.row, validPos.col);
          this.emitVisualEvents(events);
          this.callbacks.onSimEvents(events);
          return;
        }
      }
      const events = this.sim.placePiece(tap.slot, cell?.row ?? -1, cell?.col ?? -1);
      this.emitVisualEvents(events);
      this.callbacks.onSimEvents(events);
      return;
    }

    if (!this.drag || pointer.id !== this.drag.pointerId) return;
    if (this.sim.state.phase !== 'playing' || pointer.wasCanceled) {
      this.cancelDrag();
      return;
    }
    const d = this.drag;
    const current = this.sim.state.tray[d.slot];
    if (!current || current.id !== d.piece.id) {
      this.cancelDrag();
      return;
    }

    // Stationary tray tap selects the slot cleanly without placing a piece
    if (!d.movedEnough) {
      this.drag = null;
      this.clearDragVisuals();
      this.syncVisualsFromState(false);
      return;
    }

    // Reject releases returned over the physical tray BEFORE applying the touch lift offset
    if (this.isPointerInTray(pointer.x, pointer.y)) {
      this.drag = null;
      this.clearDragVisuals();
      this.syncVisualsFromState(false);
      return;
    }

    // Re-validate final release coordinates against the board before committing
    d.screenX = pointer.x;
    d.screenY = d.isTouch ? this.computeTouchDragY(pointer.y) : pointer.y;
    this.updateDragPreview();
    const finalPreview = d.preview;

    this.drag = null;
    this.clearDragVisuals();

    const m = this.metrics;
    const margin = m.cellSize * 0.6;
    const releasedNearBoard =
      d.screenX >= m.boardX - margin &&
      d.screenX <= m.boardX + m.boardSizePx + margin &&
      d.screenY >= m.boardY - margin &&
      d.screenY <= m.boardY + m.boardSizePx + margin;

    if (releasedNearBoard && finalPreview && finalPreview.valid) {
      const events = this.sim.placePiece(d.slot, finalPreview.row, finalPreview.col);
      this.emitVisualEvents(events);
      this.callbacks.onSimEvents(events);
    } else {
      // Returned to tray cleanly without harsh invalid penalty unless released directly over board
      const overBoard =
        d.screenX >= m.boardX &&
        d.screenX <= m.boardX + m.boardSizePx &&
        d.screenY >= m.boardY &&
        d.screenY <= m.boardY + m.boardSizePx;
      if (overBoard) {
        this.callbacks.onSimEvents([{ type: 'invalid-place' }]);
      }
      this.syncVisualsFromState(false);
    }
  }

  private updateDragPreview(): void {
    if (!this.drag) return;
    const cell = this.screenToBoardCell(this.drag.screenX, this.drag.screenY, this.drag.piece);
    if (!cell) {
      this.drag.preview = null;
      return;
    }
    const near = this.sim.findNearestValidPlacement(this.drag.slot, cell.row, cell.col, 1);
    if (near) {
      this.drag.preview = this.sim.previewPlacement(this.drag.slot, near.row, near.col);
    } else {
      this.drag.preview = this.sim.previewPlacement(this.drag.slot, cell.row, cell.col);
    }
  }

  private clearDragVisuals(): void {
    this.dragShadowGfx?.clear();
    for (const img of this.dragTilePool) {
      img.setVisible(false);
    }
  }

  private renderDragPiece(): void {
    this.clearDragVisuals();
    if (!this.drag) return;

    const m = this.metrics;
    const piece = this.drag.piece;
    const step = m.cellSize + m.cellGap;
    const pieceW = piece.template.cols * step - m.cellGap;
    const pieceH = piece.template.rows * step - m.cellGap;
    const startX = this.drag.screenX - pieceW / 2 + m.cellSize / 2;
    const startY = this.drag.screenY - pieceH / 2 + m.cellSize / 2;
    const texKey = getPaletteSpec(piece.palette).textureKey;

    this.dragShadowGfx.fillStyle(0x040b10, 0.42);
    for (let i = 0; i < piece.template.cells.length && i < this.dragTilePool.length; i++) {
      const off = piece.template.cells[i];
      const cx = startX + off.c * step;
      const cy = startY + off.r * step;
      this.dragShadowGfx.fillRoundedRect(
        cx - m.cellSize * 0.46 + 4,
        cy - m.cellSize * 0.46 + 10,
        m.cellSize * 0.92,
        m.cellSize * 0.92,
        6,
      );

      const tile = this.dragTilePool[i];
      tile.setTexture(texKey);
      tile.setPosition(cx, cy);
      tile.setDisplaySize(m.cellSize * 0.96, m.cellSize * 0.96);
      tile.setAlpha(0.95);
      tile.setVisible(true);
    }
  }

  private renderTrayPieces(): void {
    const m = this.metrics;
    for (let s = 0; s < TRAY_SIZE; s++) {
      const pool = this.trayTilePools[s];
      const badge = this.traySlotLabels[s];
      const piece = this.sim.state.tray[s];
      const hideForDrag = this.drag !== null && this.drag.movedEnough && this.drag.slot === s;
      const center = m.traySlotCenters[s];
      if (badge) {
        badge.setPosition(center.x - m.traySlotW / 2 + 8, center.y - m.traySlotH / 2 + 6);
        badge.setVisible(this.sim.state.phase === 'playing' && piece !== null);
        badge.setColor(this.sim.state.selectedSlot === s ? '#ffe066' : '#6c93a8');
      }
      if (!piece || hideForDrag || this.sim.state.phase === 'title') {
        for (const img of pool) img.setVisible(false);
        continue;
      }

      const canFit = this.sim.hasAnyLegalPlacementForTemplate(piece.template);
      const cellPx = m.trayCellSize;
      const gap = Math.max(1.5, cellPx * 0.08);
      const step = cellPx + gap;
      const w = piece.template.cols * step - gap;
      const h = piece.template.rows * step - gap;
      const startX = center.x - w / 2 + cellPx / 2;
      const startY = center.y - h / 2 + cellPx / 2;
      const texKey = getPaletteSpec(piece.palette).textureKey;

      for (let i = 0; i < pool.length; i++) {
        const img = pool[i];
        if (i < piece.template.cells.length) {
          const off = piece.template.cells[i];
          img.setTexture(texKey);
          img.setPosition(startX + off.c * step, startY + off.r * step);
          img.setDisplaySize(cellPx, cellPx);
          img.setAlpha(canFit ? 1 : 0.42);
          img.setVisible(true);
        } else {
          img.setVisible(false);
        }
      }
    }
  }

  private renderGhostAndTelegraph(): void {
    this.clearTelegraphGfx.clear();
    for (const g of this.ghostPool) g.setVisible(false);

    if (this.sim.state.phase !== 'playing') return;

    let preview: PlacementPreview | null = null;
    let palette: TilePalette = 'gold';

    if (this.drag && this.drag.movedEnough) {
      preview = this.drag.preview;
      palette = this.drag.piece.palette;
    } else {
      const slot = this.sim.state.selectedSlot;
      const piece = this.sim.state.tray[slot];
      if (piece) {
        palette = piece.palette;
        preview = this.sim.previewPlacement(slot, this.sim.state.cursorRow, this.sim.state.cursorCol);
      }
    }

    if (!preview || preview.cells.length === 0) return;

    const m = this.metrics;
    const texKey = getPaletteSpec(palette).textureKey;
    const ghostAlpha = this.drag ? (preview.valid ? 0.52 : 0.22) : preview.valid ? 0.36 : 0.16;

    for (let i = 0; i < preview.cells.length && i < this.ghostPool.length; i++) {
      const cell = preview.cells[i];
      if (cell.r < 0 || cell.r >= BOARD_SIZE || cell.c < 0 || cell.c >= BOARD_SIZE) continue;
      const pos = this.getCellCenter(cell.r, cell.c);
      const img = this.ghostPool[i];
      img.setTexture(texKey);
      img.setPosition(pos.x, pos.y);
      img.setDisplaySize(m.cellSize * 0.96, m.cellSize * 0.96);
      img.setAlpha(ghostAlpha);
      img.setTint(preview.valid ? 0xffffff : 0xe85d4a);
      img.setVisible(true);
    }

    // Telegraph impending cleared rows & columns with shimmering coastal highlight!
    if (preview.valid && (preview.willClearRows.length > 0 || preview.willClearCols.length > 0)) {
      const innerPad = Math.max(8, Math.round(m.boardSizePx * 0.026));
      const highlightColor = preview.isOndaPerfeita ? 0x38e8ff : 0xf4b41a;
      const span = m.boardSizePx - innerPad * 2;

      for (const r of preview.willClearRows) {
        const y = m.boardY + innerPad + r * (m.cellSize + m.cellGap);
        this.clearTelegraphGfx.fillStyle(highlightColor, 0.22);
        this.clearTelegraphGfx.fillRoundedRect(m.boardX + innerPad - 2, y - 2, span + 4, m.cellSize + 4, 8);
        this.clearTelegraphGfx.lineStyle(2.5, highlightColor, 0.92);
        this.clearTelegraphGfx.strokeRoundedRect(m.boardX + innerPad - 2, y - 2, span + 4, m.cellSize + 4, 8);
      }

      for (const c of preview.willClearCols) {
        const x = m.boardX + innerPad + c * (m.cellSize + m.cellGap);
        this.clearTelegraphGfx.fillStyle(highlightColor, 0.24);
        this.clearTelegraphGfx.fillRoundedRect(x - 2, m.boardY + innerPad - 2, m.cellSize + 4, span + 4, 8);
        this.clearTelegraphGfx.lineStyle(2.5, highlightColor, 0.94);
        this.clearTelegraphGfx.strokeRoundedRect(x - 2, m.boardY + innerPad - 2, m.cellSize + 4, span + 4, 8);
      }

      if (preview.isOndaPerfeita) {
        for (const r of preview.willClearRows) {
          for (const c of preview.willClearCols) {
            const pos = this.getCellCenter(r, c);
            this.clearTelegraphGfx.fillStyle(0xffffff, 0.42);
            this.clearTelegraphGfx.fillCircle(pos.x, pos.y, m.cellSize * 0.42);
            this.clearTelegraphGfx.lineStyle(3, 0xffe066, 0.95);
            this.clearTelegraphGfx.strokeCircle(pos.x, pos.y, m.cellSize * 0.48);
          }
        }
      }
    }
  }

  cancelDrag(): void {
    this.pendingBoardTap = null;
    if (!this.initialized || this.cleanedUp) {
      this.drag = null;
      return;
    }
    this.drag = null;
    this.clearDragVisuals();
    this.renderTrayPieces();
    this.renderGhostAndTelegraph();
  }

  resetTransientState(): void {
    this.pendingBoardTap = null;
    if (!this.initialized || this.cleanedUp) {
      this.drag = null;
      this.particles.length = 0;
      this.waves.length = 0;
      this.hitstopTimer = 0;
      this.boardFlashTimer = 0;
      this.fxDirty = false;
      return;
    }
    this.drag = null;
    this.particles.length = 0;
    this.waves.length = 0;
    this.hitstopTimer = 0;
    this.boardFlashTimer = 0;
    this.fxDirty = false;
    this.clearDragVisuals();
    this.clearTelegraphGfx?.clear();
    this.fxGfx?.clear();
    this.tweens?.killAll();
    for (const b of this.bannerSlotList) {
      b.active = false;
      b.life = 0;
      b.text.setVisible(false);
    }
  }

  syncVisualsFromState(animateNew = false): void {
    if (!this.initialized || this.cleanedUp || !this.filledCells.length) return;
    if (this.sim.state.phase !== 'playing' && this.drag) {
      this.drag = null;
      this.clearDragVisuals();
    }
    const m = this.metrics;
    const sourceBoard = this.sim.state.phase === 'title' ? this.demoBoard : this.sim.state.board;

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const pal = sourceBoard[r]?.[c] ?? null;
        const img = this.filledCells[r][c];
        if (!img) continue;
        if (pal) {
          const texKey = getPaletteSpec(pal).textureKey;
          const wasHidden = !img.visible;
          img.setTexture(texKey);
          img.setDisplaySize(m.cellSize, m.cellSize);
          img.setAlpha(1);
          img.setVisible(true);
          if (animateNew && wasHidden && !this.reducedMotion) {
            img.setScale(img.scaleX * 0.76, img.scaleY * 0.76);
            this.tweens.add({
              targets: img,
              displayWidth: m.cellSize,
              displayHeight: m.cellSize,
              duration: 135,
              ease: 'Back.easeOut',
            });
          }
        } else {
          img.setVisible(false);
        }
      }
    }

    this.drawTrayFrame();
    this.renderTrayPieces();
    this.renderGhostAndTelegraph();
  }

  emitVisualEvents(events: SimEvent[]): void {
    if (!this.initialized || this.cleanedUp || !this.metrics) return;
    const m = this.metrics;

    for (const ev of events) {
      if (ev.type === 'brisa' || ev.type === 'tray-refill' || ev.type === 'gameover') {
        if (this.drag) {
          this.drag = null;
          this.clearDragVisuals();
        }
      }
      if (ev.type === 'place') {
        const colorNum = Phaser.Display.Color.HexStringToColor(getPaletteSpec(ev.palette).glowHex).color;
        for (const cell of ev.cells) {
          const pos = this.getCellCenter(cell.r, cell.c);
          this.spawnSparkBurst(pos.x, pos.y, colorNum, ev.isOnda ? 8 : 4, 85);
        }
      } else if (ev.type === 'clear') {
        if (!this.reducedMotion) {
          this.hitstopTimer = ev.isOndaPerfeita || ev.isBoardClear ? 0.055 : 0.032;
          const shakeIntensity = ev.isOndaPerfeita || ev.isBoardClear ? 0.0068 : 0.0036;
          this.cameras.main.shake(150, shakeIntensity);
        }
        if (!this.reducedMotion && (ev.isOndaPerfeita || ev.isBoardClear || ev.totalLines >= 2)) {
          this.boardFlashTimer = 0.36;
          this.boardFlashColor = ev.isOndaPerfeita ? 0x38f2ff : 0xffe066;
        }

        if (!this.reducedMotion) {
          const waveColor = ev.isOndaPerfeita ? 0x1fd8f2 : ev.totalLines >= 2 ? 0x22c8e5 : 0xf4b41a;
          for (const r of ev.rows) {
            this.waves.push({
              axis: 'row',
              index: r,
              progress: 0,
              color: waveColor,
              isOnda: ev.isOndaPerfeita,
            });
          }
          for (const c of ev.cols) {
            this.waves.push({
              axis: 'col',
              index: c,
              progress: 0,
              color: waveColor,
              isOnda: ev.isOndaPerfeita,
            });
          }
        }

        for (const cell of ev.clearedCells) {
          const pos = this.getCellCenter(cell.r, cell.c);
          const hex = getPaletteSpec(cell.palette).glowHex;
          const colorNum = Phaser.Display.Color.HexStringToColor(hex).color;
          this.spawnSparkBurst(pos.x, pos.y, colorNum, ev.isOndaPerfeita ? 8 : 5, 155);
          if (ev.isOndaPerfeita || ev.totalLines >= 2) {
            this.spawnSparkBurst(pos.x, pos.y, 0xd8fbff, 3, 125);
          }
        }

        const label = ev.isBoardClear
          ? `TABULEIRO LIMPO! +${ev.points}`
          : ev.isOndaPerfeita
            ? `ONDA PERFEITA! ×2  +${ev.points}`
            : ev.totalLines >= 3
              ? `COMBO ${ev.totalLines}×!  +${ev.points}`
              : ev.totalLines === 2
                ? `LINHA DUPLA!  +${ev.points}`
                : ev.streak >= 2
                  ? `SEQUÊNCIA ${ev.streak}×  +${ev.points}`
                  : `+${ev.points}`;

        const accent = ev.isOndaPerfeita ? '#5ef2ff' : ev.isBoardClear ? '#64dfaa' : '#ffe066';
        this.spawnFloatingBanner(
          'primary',
          m.boardX + m.boardSizePx / 2,
          m.boardY + m.boardSizePx * 0.48,
          label,
          accent,
          ev.isOndaPerfeita || ev.isBoardClear ? 22 : 19,
        );
      } else if (ev.type === 'brisa') {
        this.spawnFloatingBanner(
          'tray',
          m.trayBox.x + m.trayBox.w / 2,
          m.trayBox.y + m.trayBox.h * 0.5,
          'BRISA DO MAR!',
          '#67e8f9',
          17,
        );
        for (const slotPos of m.traySlotCenters) {
          this.spawnSparkBurst(slotPos.x, slotPos.y, 0x67e8f9, 9, 120);
        }
      } else if (ev.type === 'brisa-charged') {
        this.spawnFloatingBanner(
          'secondary',
          m.boardX + m.boardSizePx / 2,
          m.boardY + m.boardSizePx * 0.22,
          '+1 BRISA DO MAR!',
          '#67e8f9',
          16,
        );
      } else if (ev.type === 'new-best') {
        this.spawnFloatingBanner(
          'secondary',
          m.boardX + m.boardSizePx / 2,
          m.boardY + m.boardSizePx * 0.22,
          'NOVO RECORDE!',
          '#ffe066',
          18,
        );
      } else if (ev.type === 'invalid-place') {
        if (!this.reducedMotion) {
          this.cameras.main.shake(90, 0.0025);
        }
      }
    }

    this.syncVisualsFromState(true);
  }

  private spawnSparkBurst(x: number, y: number, color: number, count: number, speed: number): void {
    if (this.reducedMotion) return;
    const cap = count;
    for (let i = 0; i < cap; i++) {
      if (this.particles.length >= 160) break;
      const ang = (Math.PI * 2 * i) / cap + (Math.random() - 0.5) * 0.55;
      const spd = speed * (0.45 + Math.random() * 0.75);
      const maxLife = 0.28 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 24,
        size: 3 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
      });
    }
  }

  private spawnFloatingBanner(
    slot: BannerSlot,
    x: number,
    y: number,
    label: string,
    color: string,
    fontSize: number,
  ): void {
    const b = this.bannerSlots?.[slot];
    if (!b) return;

    const m = this.metrics;
    const minY = slot === 'tray' ? m.trayBox.y + 18 : m.boardY + 26;
    const maxY = slot === 'tray' ? m.trayBox.y + m.trayBox.h - 18 : m.boardY + m.boardSizePx - 26;
    const clampedY = Math.max(minY, Math.min(maxY, y));
    const clampedX = Math.max(88, Math.min(m.width - 88, x));
    const scaledSize = m.boardSizePx < 340 ? Math.max(14, fontSize - 3) : fontSize;

    this.tweens.killTweensOf(b.text);
    b.text
      .setPosition(clampedX, clampedY)
      .setFontSize(scaledSize)
      .setColor(color)
      .setText(label)
      .setAlpha(1)
      .setScale(1)
      .setVisible(true);

    if (!this.reducedMotion) {
      b.text.setScale(1.18);
      this.tweens.add({
        targets: b.text,
        scaleX: 1,
        scaleY: 1,
        duration: 140,
        ease: 'Back.easeOut',
      });
    }

    b.vy = slot === 'tray' ? -8 : -20;
    b.life = 0.85;
    b.maxLife = 0.85;
    b.minY = minY;
    b.maxY = maxY;
    b.active = true;
  }

  private initDemoBoard(): void {
    this.demoBoard = Array.from({ length: BOARD_SIZE }, () =>
      Array.from({ length: BOARD_SIZE }, () => null as TilePalette | null),
    );
    // Attractive initial Copacabana mosaic pattern for Frame 0 title screen!
    const preset: Array<[number, number, TilePalette]> = [
      [1, 1, 'cobalt'],
      [1, 2, 'cobalt'],
      [2, 1, 'cobalt'],
      [1, 5, 'gold'],
      [1, 6, 'gold'],
      [2, 5, 'gold'],
      [2, 6, 'gold'],
      [3, 2, 'emerald'],
      [3, 3, 'emerald'],
      [3, 4, 'emerald'],
      [4, 4, 'onda'],
      [4, 5, 'onda'],
      [5, 1, 'coral'],
      [5, 2, 'coral'],
      [6, 2, 'coral'],
      [6, 3, 'coral'],
      [5, 5, 'acai'],
      [5, 6, 'acai'],
      [6, 5, 'acai'],
      [6, 0, 'gold'],
      [6, 1, 'gold'],
      [6, 4, 'cobalt'],
      [6, 6, 'emerald'],
    ];
    for (const [r, c, pal] of preset) {
      this.demoBoard[r][c] = pal;
    }
  }

  private tickTitleDemo(dt: number): void {
    this.demoTimer += dt;
    if (this.demoTimer < 1.15) return;
    this.demoTimer = 0;
    this.demoStep = (this.demoStep + 1) % 6;

    const paletteKeys = Object.keys(PALETTES) as TilePalette[];
    if (this.demoStep === 3) {
      // Complete row 6 and trigger a celebratory Copacabana wave clear on the title screen!
      this.demoBoard[6][7] = 'onda';
      this.syncVisualsFromState(true);
      this.waves.push({ axis: 'row', index: 6, progress: 0, color: 0x38e8ff, isOnda: true });
      for (let c = 0; c < BOARD_SIZE; c++) {
        const pos = this.getCellCenter(6, c);
        this.spawnSparkBurst(pos.x, pos.y, 0x38e8ff, 4, 110);
        this.demoBoard[6][c] = null;
      }
      this.syncVisualsFromState(false);
      return;
    }

    if (this.demoStep === 5) {
      this.initDemoBoard();
      this.syncVisualsFromState(true);
      return;
    }

    // Place a decorative 2-cell stone cluster on an open pair
    const pal = paletteKeys[this.demoStep % paletteKeys.length];
    const spots: Array<[number, number]> = [
      [0, 3],
      [2, 3],
      [4, 2],
      [4, 6],
      [7, 2],
    ];
    const [sr, sc] = spots[this.demoStep % spots.length];
    this.demoBoard[sr][sc] = pal;
    if (sc + 1 < BOARD_SIZE) this.demoBoard[sr][sc + 1] = pal;
    const pos = this.getCellCenter(sr, sc);
    this.spawnSparkBurst(
      pos.x,
      pos.y,
      Phaser.Display.Color.HexStringToColor(PALETTES[pal].glowHex).color,
      4,
      70,
    );
    this.syncVisualsFromState(true);
  }

  update(_time: number, deltaMs: number): void {
    if (!this.initialized || this.cleanedUp) return;
    const dt = Math.min(0.05, Math.max(0.001, (Number.isFinite(deltaMs) ? deltaMs : 16.6) / 1000));

    // Track measured FPS cleanly
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.4) {
      this.callbacks.onFpsSample(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.sim.state.phase === 'title' && !this.reducedMotion) {
      this.tickTitleDemo(dt);
    }

    if (this.boardFlashTimer > 0) {
      this.boardFlashTimer = Math.max(0, this.boardFlashTimer - dt);
    }

    if (this.waves.length > 0 || this.particles.length > 0 || this.boardFlashTimer > 0 || this.fxDirty) {
      this.fxGfx.clear();
      this.fxDirty = this.waves.length > 0 || this.particles.length > 0 || this.boardFlashTimer > 0;
    }

    if (this.boardFlashTimer > 0) {
      const m = this.metrics;
      const pulseAlpha = Math.min(0.95, (this.boardFlashTimer / 0.36) * 0.95);
      this.fxGfx.lineStyle(5, this.boardFlashColor, pulseAlpha);
      this.fxGfx.strokeRoundedRect(m.boardX - 5, m.boardY - 5, m.boardSizePx + 10, m.boardSizePx + 10, 18);
    }

    if (this.waves.length > 0) {
      const m = this.metrics;
      const innerPad = Math.max(8, Math.round(m.boardSizePx * 0.026));
      const span = m.boardSizePx - innerPad * 2;
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i];
        w.progress += dt * 2.7;
        if (w.progress >= 1) {
          this.waves.splice(i, 1);
          continue;
        }
        const alpha = (1 - w.progress) * (w.isOnda ? 0.88 : 0.72);
        const headSpan = span * Math.min(1, w.progress * 1.45);
        this.fxGfx.fillStyle(w.color, alpha);
        if (w.axis === 'row') {
          const y = m.boardY + innerPad + w.index * (m.cellSize + m.cellGap);
          this.fxGfx.fillRoundedRect(m.boardX + innerPad, y, headSpan, m.cellSize, 8);
          this.fxGfx.fillStyle(w.isOnda ? 0x7ef9ff : 0xffe98a, alpha * 0.65);
          this.fxGfx.fillRoundedRect(
            m.boardX + innerPad,
            y + m.cellSize * 0.24,
            headSpan,
            m.cellSize * 0.52,
            6,
          );
          this.fxGfx.fillStyle(0xffffff, alpha * 0.95);
          this.fxGfx.fillRoundedRect(
            m.boardX + innerPad + Math.max(0, headSpan - 14),
            y + 2,
            12,
            m.cellSize - 4,
            6,
          );
        } else {
          const x = m.boardX + innerPad + w.index * (m.cellSize + m.cellGap);
          this.fxGfx.fillRoundedRect(x, m.boardY + innerPad, m.cellSize, headSpan, 8);
          this.fxGfx.fillStyle(w.isOnda ? 0x7ef9ff : 0xffe98a, alpha * 0.65);
          this.fxGfx.fillRoundedRect(
            x + m.cellSize * 0.24,
            m.boardY + innerPad,
            m.cellSize * 0.52,
            headSpan,
            6,
          );
          this.fxGfx.fillStyle(0xffffff, alpha * 0.95);
          this.fxGfx.fillRoundedRect(
            x + 2,
            m.boardY + innerPad + Math.max(0, headSpan - 14),
            m.cellSize - 4,
            12,
            6,
          );
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
      this.fxGfx.fillStyle(p.color, p.alpha);
      this.fxGfx.fillRoundedRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, 2);
    }

    for (const b of this.bannerSlotList) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.text.setVisible(false);
        continue;
      }
      b.text.y = Math.max(b.minY, Math.min(b.maxY, b.text.y + b.vy * dt));
      b.text.setAlpha(Math.min(1, (b.life / b.maxLife) * 1.6));
    }
  }
}
