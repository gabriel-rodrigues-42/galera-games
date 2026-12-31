import {
  clampInt,
  createMulberry32,
  createVersionedStore,
  getDailySeed,
  getUtcDateKey,
  isIsoDateKey,
  type VersionedStore,
} from '@galera/save';
import {
  PIECE_TEMPLATES,
  STANDARD_PALETTES,
  type CellOffset,
  type PieceTemplate,
  type TilePalette,
} from './pieces';

export const BOARD_SIZE = 8;
export const TRAY_SIZE = 3;
export const STREAK_WINDOW_MOVES = 3;
export const BRISA_MAX_CHARGES = 2;
export const BRISA_LINES_PER_CHARGE = 10;

export type GameMode = 'normal' | 'daily';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface TrayPiece {
  id: number;
  template: PieceTemplate;
  palette: TilePalette;
  isOnda: boolean;
}

export interface PlacementPreview {
  valid: boolean;
  row: number;
  col: number;
  cells: CellOffset[];
  willClearRows: number[];
  willClearCols: number[];
  isOndaPerfeita: boolean;
}

export type SimEvent =
  | {
      type: 'place';
      pieceId: number;
      palette: TilePalette;
      cells: CellOffset[];
      points: number;
      isOnda: boolean;
    }
  | {
      type: 'clear';
      rows: number[];
      cols: number[];
      clearedCells: Array<{ r: number; c: number; palette: TilePalette }>;
      totalLines: number;
      points: number;
      streak: number;
      streakMult: number;
      isOndaPerfeita: boolean;
      isBoardClear: boolean;
    }
  | { type: 'tray-refill'; hasOndaPiece: boolean }
  | { type: 'brisa'; chargesLeft: number }
  | { type: 'brisa-charged'; chargesLeft: number }
  | { type: 'invalid-place' }
  | { type: 'new-best'; score: number }
  | { type: 'gameover'; score: number; bestScore: number };

export interface CalcadaoSaveV1 {
  bestScore: number;
  dailyDate: string;
  dailyBest: number;
  bestStreak: number;
  totalOndaPerfeita: number;
}

export const calcadaoSaveStore: VersionedStore<CalcadaoSaveV1> = createVersionedStore<CalcadaoSaveV1>({
  key: 'galera-calcadao-combo-v1',
  version: 1,
  defaultState: () => ({
    bestScore: 0,
    dailyDate: getUtcDateKey(),
    dailyBest: 0,
    bestStreak: 0,
    totalOndaPerfeita: 0,
  }),
  sanitize(raw) {
    const today = getUtcDateKey();
    const rawValidDate = isIsoDateKey(raw.dailyDate) ? raw.dailyDate : null;
    return {
      bestScore: clampInt(raw.bestScore, 0, 999_999_999, 0),
      dailyDate: rawValidDate ?? today,
      dailyBest: rawValidDate === today ? clampInt(raw.dailyBest, 0, 999_999_999, 0) : 0,
      bestStreak: clampInt(raw.bestStreak, 0, 999, 0),
      totalOndaPerfeita: clampInt(raw.totalOndaPerfeita, 0, 999_999, 0),
    };
  },
});

export function formatDailyCode(dateKey = getUtcDateKey()): string {
  return dateKey.replace(/-/g, '').slice(2);
}

export interface CalcadaoState {
  phase: GamePhase;
  mode: GameMode;
  seed: number;
  dailyDate: string;
  dailyCode: string;
  board: (TilePalette | null)[][];
  tray: (TrayPiece | null)[];
  selectedSlot: number;
  cursorRow: number;
  cursorCol: number;
  score: number;
  bestScore: number;
  dailyBest: number;
  streak: number;
  maxStreak: number;
  streakMovesLeft: number;
  totalLinesCleared: number;
  ondaPerfeitaCount: number;
  piecesPlaced: number;
  brisaCharges: number;
  brisaLineProgress: number;
  pendingOndaReward: boolean;
  newBestReached: boolean;
  lastCallout: string;
  lastCalloutPoints: number;
}

export function createEmptyBoard(): (TilePalette | null)[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null as TilePalette | null),
  );
}

/**
 * Exact solver checking whether all given templates can be legally placed in SOME order
 * on `board` (accounting for row & column clears after each placement).
 */
export function hasSolvableTraySequence(
  board: (TilePalette | null)[][],
  templates: PieceTemplate[],
): boolean {
  if (templates.length === 0) return true;
  const bits = new Uint8Array(BOARD_SIZE * BOARD_SIZE);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      bits[r * BOARD_SIZE + c] = board[r][c] !== null ? 1 : 0;
    }
  }

  let budget = 2500;

  const canPlaceBits = (grid: Uint8Array, tpl: PieceTemplate, row: number, col: number): boolean => {
    for (const off of tpl.cells) {
      const rr = row + off.r;
      const cc = col + off.c;
      if (rr < 0 || rr >= BOARD_SIZE || cc < 0 || cc >= BOARD_SIZE) return false;
      if (grid[rr * BOARD_SIZE + cc] !== 0) return false;
    }
    return true;
  };

  const applyBits = (
    grid: Uint8Array,
    tpl: PieceTemplate,
    row: number,
    col: number,
  ): { next: Uint8Array; cleared: number } => {
    const next = grid.slice();
    for (const off of tpl.cells) {
      next[(row + off.r) * BOARD_SIZE + (col + off.c)] = 1;
    }
    const fullRows: number[] = [];
    const fullCols: number[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      let ok = true;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (next[r * BOARD_SIZE + c] === 0) {
          ok = false;
          break;
        }
      }
      if (ok) fullRows.push(r);
    }
    for (let c = 0; c < BOARD_SIZE; c++) {
      let ok = true;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (next[r * BOARD_SIZE + c] === 0) {
          ok = false;
          break;
        }
      }
      if (ok) fullCols.push(c);
    }
    for (const r of fullRows) {
      for (let c = 0; c < BOARD_SIZE; c++) next[r * BOARD_SIZE + c] = 0;
    }
    for (const c of fullCols) {
      for (let r = 0; r < BOARD_SIZE; r++) next[r * BOARD_SIZE + c] = 0;
    }
    return { next, cleared: fullRows.length + fullCols.length };
  };

  const dfs = (grid: Uint8Array, remaining: PieceTemplate[]): boolean => {
    if (remaining.length === 0) return true;
    if (budget <= 0) return false;

    if (remaining.length === 1) {
      const tpl = remaining[0];
      for (let r = 0; r <= BOARD_SIZE - tpl.rows; r++) {
        for (let c = 0; c <= BOARD_SIZE - tpl.cols; c++) {
          if (canPlaceBits(grid, tpl, r, c)) return true;
        }
      }
      return false;
    }

    const triedIds = new Set<string>();
    for (let i = 0; i < remaining.length; i++) {
      const tpl = remaining[i];
      if (triedIds.has(tpl.id)) continue;
      triedIds.add(tpl.id);

      const rest = remaining.filter((_, idx) => idx !== i);
      const clearingMoves: Array<{ next: Uint8Array }> = [];
      const plainMoves: Array<{ next: Uint8Array }> = [];

      for (let r = 0; r <= BOARD_SIZE - tpl.rows; r++) {
        for (let c = 0; c <= BOARD_SIZE - tpl.cols; c++) {
          if (!canPlaceBits(grid, tpl, r, c)) continue;
          const res = applyBits(grid, tpl, r, c);
          if (res.cleared > 0) {
            clearingMoves.push({ next: res.next });
          } else {
            plainMoves.push({ next: res.next });
          }
        }
      }

      for (const mv of clearingMoves) {
        budget--;
        if (dfs(mv.next, rest)) return true;
        if (budget <= 0) return false;
      }
      for (const mv of plainMoves) {
        budget--;
        if (dfs(mv.next, rest)) return true;
        if (budget <= 0) return false;
      }
    }
    return false;
  };

  return dfs(bits, templates);
}

export class CalcadaoSim {
  state: CalcadaoState;
  private rng: () => number;
  private nextPieceId = 1;
  private trayIndex = 0;
  private brisaDealIndex = 0;
  private readonly persistSaves: boolean;

  constructor(options?: { persistSaves?: boolean; initialSeed?: number }) {
    this.persistSaves = options?.persistSaves ?? true;
    const saved = this.loadPersisted();
    const initSeed =
      typeof options?.initialSeed === 'number' && Number.isFinite(options.initialSeed)
        ? options.initialSeed >>> 0
        : getDailySeed('calcadao-combo').seed;
    this.rng = createMulberry32(initSeed);
    this.state = {
      phase: 'title',
      mode: 'normal',
      seed: initSeed,
      dailyDate: saved.dailyDate,
      dailyCode: formatDailyCode(saved.dailyDate),
      board: createEmptyBoard(),
      tray: [null, null, null],
      selectedSlot: 0,
      cursorRow: 3,
      cursorCol: 3,
      score: 0,
      bestScore: saved.bestScore,
      dailyBest: saved.dailyBest,
      streak: 0,
      maxStreak: 0,
      streakMovesLeft: 0,
      totalLinesCleared: 0,
      ondaPerfeitaCount: 0,
      piecesPlaced: 0,
      brisaCharges: 1,
      brisaLineProgress: 0,
      pendingOndaReward: false,
      newBestReached: false,
      lastCallout: '',
      lastCalloutPoints: 0,
    };
    this.dealTray();
  }

  private loadPersisted(): CalcadaoSaveV1 {
    if (!this.persistSaves || typeof window === 'undefined') {
      return calcadaoSaveStore.parse(null);
    }
    const today = getUtcDateKey();
    const loaded = calcadaoSaveStore.load();
    if (loaded.dailyDate !== today) {
      return {
        ...loaded,
        dailyDate: today,
        dailyBest: 0,
      };
    }
    return loaded;
  }

  private persist(): void {
    if (!this.persistSaves || typeof window === 'undefined') return;
    const prev = this.loadPersisted();
    const today = getUtcDateKey();
    const next: CalcadaoSaveV1 = {
      bestScore: Math.max(prev.bestScore, this.state.bestScore),
      dailyDate: today,
      dailyBest: Math.max(
        prev.dailyDate === today ? prev.dailyBest : 0,
        this.state.dailyDate === today ? this.state.dailyBest : 0,
      ),
      bestStreak: Math.max(prev.bestStreak, this.state.maxStreak),
      totalOndaPerfeita: Math.max(prev.totalOndaPerfeita, this.state.ondaPerfeitaCount),
    };
    calcadaoSaveStore.save(next);
  }

  start(mode: GameMode = 'normal', customSeed?: number): SimEvent[] {
    const daily = getDailySeed('calcadao-combo');
    const today = daily.dateKey;
    const seed =
      typeof customSeed === 'number' && Number.isFinite(customSeed)
        ? customSeed >>> 0
        : mode === 'daily'
          ? daily.seed
          : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1337;

    this.rng = createMulberry32(seed);
    this.nextPieceId = 1;
    this.trayIndex = 0;
    this.brisaDealIndex = 0;

    const saved = this.loadPersisted();
    this.state = {
      phase: 'playing',
      mode,
      seed,
      dailyDate: today,
      dailyCode: formatDailyCode(today),
      board: createEmptyBoard(),
      tray: [null, null, null],
      selectedSlot: 0,
      cursorRow: 3,
      cursorCol: 3,
      score: 0,
      bestScore: Math.max(saved.bestScore, this.state.bestScore),
      dailyBest: Math.max(saved.dailyBest, this.state.dailyDate === today ? this.state.dailyBest : 0),
      streak: 0,
      maxStreak: 0,
      streakMovesLeft: 0,
      totalLinesCleared: 0,
      ondaPerfeitaCount: 0,
      piecesPlaced: 0,
      brisaCharges: 1,
      brisaLineProgress: 0,
      pendingOndaReward: false,
      newBestReached: false,
      lastCallout: '',
      lastCalloutPoints: 0,
    };

    const events = this.dealTray();
    this.snapCursorToValidCell(0);
    return events;
  }

  restart(): SimEvent[] {
    return this.start(this.state.mode);
  }

  togglePause(): GamePhase {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
    } else if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
    }
    return this.state.phase;
  }

  pause(): void {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
    }
  }

  resume(): void {
    if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
    }
  }

  selectSlot(slot: number): number {
    if (!Number.isInteger(slot) || slot < 0 || slot >= TRAY_SIZE) return this.state.selectedSlot;
    if (this.state.tray[slot] != null) {
      this.state.selectedSlot = slot;
    }
    return this.state.selectedSlot;
  }

  cycleSelectedSlot(dir: 1 | -1 = 1): number {
    for (let step = 1; step <= TRAY_SIZE; step++) {
      const idx = (this.state.selectedSlot + dir * step + TRAY_SIZE) % TRAY_SIZE;
      if (this.state.tray[idx] != null) {
        this.state.selectedSlot = idx;
        return idx;
      }
    }
    return this.state.selectedSlot;
  }

  moveCursor(dr: number, dc: number): void {
    if (!Number.isFinite(dr) || !Number.isFinite(dc)) return;
    const piece = this.state.tray[this.state.selectedSlot];
    const maxR = piece ? BOARD_SIZE - piece.template.rows : BOARD_SIZE - 1;
    const maxC = piece ? BOARD_SIZE - piece.template.cols : BOARD_SIZE - 1;
    this.state.cursorRow = Math.max(0, Math.min(maxR, this.state.cursorRow + Math.trunc(dr)));
    this.state.cursorCol = Math.max(0, Math.min(maxC, this.state.cursorCol + Math.trunc(dc)));
  }

  setCursor(row: number, col: number): void {
    if (!Number.isFinite(row) || !Number.isFinite(col)) return;
    this.state.cursorRow = Math.max(0, Math.min(BOARD_SIZE - 1, Math.trunc(row)));
    this.state.cursorCol = Math.max(0, Math.min(BOARD_SIZE - 1, Math.trunc(col)));
  }

  canPlaceTemplate(
    template: PieceTemplate,
    row: number,
    col: number,
    board: (TilePalette | null)[][] = this.state.board,
  ): boolean {
    if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
    for (const cell of template.cells) {
      const r = row + cell.r;
      const c = col + cell.c;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
      if (board[r][c] !== null) return false;
    }
    return true;
  }

  canPlaceSlot(slot: number, row: number, col: number): boolean {
    const piece = this.state.tray[slot];
    if (!piece) return false;
    return this.canPlaceTemplate(piece.template, row, col);
  }

  previewPlacement(slot: number, row: number, col: number): PlacementPreview {
    const piece = this.state.tray[slot];
    if (!piece) {
      return {
        valid: false,
        row,
        col,
        cells: [],
        willClearRows: [],
        willClearCols: [],
        isOndaPerfeita: false,
      };
    }

    const cells = piece.template.cells.map((cell) => ({ r: row + cell.r, c: col + cell.c }));
    const valid = this.canPlaceTemplate(piece.template, row, col);
    if (!valid) {
      return {
        valid: false,
        row,
        col,
        cells,
        willClearRows: [],
        willClearCols: [],
        isOndaPerfeita: false,
      };
    }

    const placedSet = new Set(cells.map((c) => c.r * BOARD_SIZE + c.c));
    const willClearRows: number[] = [];
    const willClearCols: number[] = [];

    for (let r = 0; r < BOARD_SIZE; r++) {
      let full = true;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (this.state.board[r][c] === null && !placedSet.has(r * BOARD_SIZE + c)) {
          full = false;
          break;
        }
      }
      if (full) willClearRows.push(r);
    }

    for (let c = 0; c < BOARD_SIZE; c++) {
      let full = true;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (this.state.board[r][c] === null && !placedSet.has(r * BOARD_SIZE + c)) {
          full = false;
          break;
        }
      }
      if (full) willClearCols.push(c);
    }

    return {
      valid: true,
      row,
      col,
      cells,
      willClearRows,
      willClearCols,
      isOndaPerfeita: willClearRows.length > 0 && willClearCols.length > 0,
    };
  }

  /** Finds a legal placement near a target cell (great for forgiving tap/drop ergonomics). */
  findNearestValidPlacement(
    slot: number,
    targetRow: number,
    targetCol: number,
    maxRadius = 1,
  ): { row: number; col: number } | null {
    const piece = this.state.tray[slot];
    if (!piece) return null;
    if (this.canPlaceTemplate(piece.template, targetRow, targetCol)) {
      return { row: targetRow, col: targetCol };
    }
    let best: { row: number; col: number; dist: number } | null = null;
    for (let dr = -maxRadius; dr <= maxRadius; dr++) {
      for (let dc = -maxRadius; dc <= maxRadius; dc++) {
        const r = targetRow + dr;
        const c = targetCol + dc;
        if (this.canPlaceTemplate(piece.template, r, c)) {
          const dist = dr * dr + dc * dc;
          if (!best || dist < best.dist) {
            best = { row: r, col: c, dist };
          }
        }
      }
    }
    return best ? { row: best.row, col: best.col } : null;
  }

  hasAnyLegalPlacementForTemplate(
    template: PieceTemplate,
    board: (TilePalette | null)[][] = this.state.board,
  ): boolean {
    for (let r = 0; r <= BOARD_SIZE - template.rows; r++) {
      for (let c = 0; c <= BOARD_SIZE - template.cols; c++) {
        if (this.canPlaceTemplate(template, r, c, board)) return true;
      }
    }
    return false;
  }

  hasAnyValidMove(): boolean {
    for (const piece of this.state.tray) {
      if (piece && this.hasAnyLegalPlacementForTemplate(piece.template)) {
        return true;
      }
    }
    return false;
  }

  private pickWeightedTemplate(rng: () => number, difficulty: number): PieceTemplate {
    let totalWeight = 0;
    const weights = PIECE_TEMPLATES.map((tpl) => {
      const mult =
        tpl.tier === 1
          ? 1.35 - difficulty * 0.45
          : tpl.tier === 2
            ? 0.85 + difficulty * 0.35
            : 0.35 + difficulty * 0.9;
      const w = Math.max(1, tpl.baseWeight * mult);
      totalWeight += w;
      return w;
    });

    let roll = rng() * totalWeight;
    for (let i = 0; i < PIECE_TEMPLATES.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return PIECE_TEMPLATES[i];
    }
    return PIECE_TEMPLATES[0];
  }

  private createTrayPiece(template: PieceTemplate, rng: () => number, forceOnda = false): TrayPiece {
    // Always consume one palette roll from rng so applying/skipping Onda never perturbs the PRNG stream
    const standardPalette = STANDARD_PALETTES[Math.floor(rng() * STANDARD_PALETTES.length)];
    const palette: TilePalette = forceOnda ? 'onda' : standardPalette;
    return {
      id: this.nextPieceId++,
      template,
      palette,
      isOnda: forceOnda,
    };
  }

  private dealTray(options?: { isBrisa?: boolean }): SimEvent[] {
    const isBrisa = Boolean(options?.isBrisa);
    const isDaily = this.state.mode === 'daily' && !isBrisa;
    // Keep daily trayIndex strictly synchronized across players (Brisa uses its own counter)
    const trayIdx = isBrisa ? this.brisaDealIndex++ : this.trayIndex++;
    const nextTray: (TrayPiece | null)[] = [null, null, null];
    const grantOnda = this.state.pendingOndaReward;
    this.state.pendingOndaReward = false;

    // Daily mode derives an isolated per-tray PRNG stream so every player sharing a daily seed
    // receives the 100% identical base 3-piece tray sequence regardless of board layout or rewards.
    const baseRng = isDaily
      ? createMulberry32((this.state.seed ^ Math.imul(trayIdx + 1, 0x9e3779b1)) >>> 0)
      : this.rng;
    const rewardRng = createMulberry32((this.state.seed ^ Math.imul(trayIdx + 1, 0x27d4eb2f)) >>> 0);
    const rescueRng = createMulberry32(
      (this.state.seed ^ Math.imul(trayIdx + 1, 0x85ebca6b) ^ (isBrisa ? 0xc2b2ae35 : 0)) >>> 0,
    );

    const difficulty = isDaily ? Math.min(1, trayIdx / 22) : Math.min(1, this.state.score / 5000);

    let crowded = false;
    if (!isDaily) {
      let occupied = 0;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (this.state.board[r][c] !== null) occupied++;
        }
      }
      crowded = occupied >= Math.floor(BOARD_SIZE * BOARD_SIZE * 0.38);
    }
    // In daily mode, apply a deterministic board-independent early cap on Tier-3 pieces so trays
    // stay fair while remaining 100% identical across all players sharing the daily seed.
    const capTier3 = isDaily ? trayIdx < 10 : crowded;
    let tier3Count = 0;

    // Generate complete base 3-piece tray purely from baseRng before overlaying rewards
    for (let i = 0; i < TRAY_SIZE; i++) {
      let tpl = this.pickWeightedTemplate(baseRng, difficulty);
      if (capTier3 && tpl.tier === 3 && tier3Count >= 1) {
        const lighter = PIECE_TEMPLATES.filter((t) => t.tier <= 2);
        tpl = lighter[Math.floor(baseRng() * lighter.length)];
      }
      if (tpl.tier === 3) tier3Count++;
      nextTray[i] = this.createTrayPiece(tpl, baseRng, false);
    }

    // Apply Onda Perfeita reward overlay using isolated rewardRng (never alters base tray templates or baseRng)
    if (grantOnda) {
      const ondaSlot = Math.floor(rewardRng() * TRAY_SIZE);
      const target = nextTray[ondaSlot];
      if (target) {
        nextTray[ondaSlot] = {
          ...target,
          palette: 'onda',
          isOnda: true,
        };
      }
    }

    const currentTemplates = (): PieceTemplate[] =>
      nextTray.filter((p): p is TrayPiece => p !== null).map((p) => p.template);

    // Guaranteed-solvability anti-brick check:
    // Normal early/mid-game trays AND every Brisa do Mar refresh (in either mode) must admit a
    // complete 3-piece placement sequence. Normal daily deals stay strictly board-independent so
    // every player worldwide plays the exact same daily tray sequence.
    if (!isDaily) {
      const requireFullSequence = isBrisa || this.state.score < 2500 || trayIdx < 10;
      const fittingTemplates = PIECE_TEMPLATES.filter((t) => this.hasAnyLegalPlacementForTemplate(t));

      if (
        requireFullSequence &&
        fittingTemplates.length > 0 &&
        !hasSolvableTraySequence(this.state.board, currentTemplates())
      ) {
        const sortedSmallToLarge = [...fittingTemplates].sort((a, b) => a.cells.length - b.cells.length);
        // Rank slots hardest-first (unfit pieces first, then largest cell count)
        const slotOrder = [0, 1, 2].sort((a, b) => {
          const pa = nextTray[a]!;
          const pb = nextTray[b]!;
          const fa = this.hasAnyLegalPlacementForTemplate(pa.template) ? 1 : 0;
          const fb = this.hasAnyLegalPlacementForTemplate(pb.template) ? 1 : 0;
          if (fa !== fb) return fa - fb;
          return pb.template.cells.length - pa.template.cells.length;
        });

        // Step 1: Try swapping a single hardest piece to achieve full 3-piece solvability
        let solved = false;
        for (const slot of slotOrder) {
          const cur = nextTray[slot]!;
          const candidates = [...fittingTemplates].sort(
            (a, b) => a.cells.length - b.cells.length || (rescueRng() < 0.5 ? -1 : 1),
          );
          const preferred = candidates.filter((t) => t.cells.length >= 2 && t.cells.length <= 4);
          const fallback = candidates.filter((t) => t.cells.length === 1);
          for (const cand of [...preferred, ...fallback]) {
            const trial = currentTemplates();
            trial[slot] = cand;
            if (hasSolvableTraySequence(this.state.board, trial)) {
              nextTray[slot] = this.createTrayPiece(cand, rescueRng, cur.isOnda);
              solved = true;
              break;
            }
          }
          if (solved) break;
        }

        // Step 2: Progressively downsize remaining slots until the 3-piece sequence is mathematically solvable
        if (!solved) {
          const smallest = sortedSmallToLarge[0];
          for (const slot of slotOrder) {
            const cur = nextTray[slot]!;
            nextTray[slot] = this.createTrayPiece(smallest, rescueRng, cur.isOnda);
            if (hasSolvableTraySequence(this.state.board, currentTemplates())) {
              break;
            }
          }
        }
      } else if (!requireFullSequence && fittingTemplates.length > 0) {
        // Late-game normal trays still guarantee at least 1 fitting piece
        const hasAnyFit = nextTray.some(
          (p) => p !== null && this.hasAnyLegalPlacementForTemplate(p.template),
        );
        if (!hasAnyFit) {
          const pick = fittingTemplates[Math.floor(rescueRng() * fittingTemplates.length)];
          const cur = nextTray[0]!;
          nextTray[0] = this.createTrayPiece(pick, rescueRng, cur.isOnda);
        }
      }
    }

    this.state.tray = nextTray;
    const firstSlot = nextTray.findIndex((p) => p !== null);
    this.state.selectedSlot = firstSlot >= 0 ? firstSlot : 0;
    return [{ type: 'tray-refill', hasOndaPiece: grantOnda }];
  }

  private snapCursorToValidCell(slot: number): void {
    const piece = this.state.tray[slot];
    if (!piece) return;
    const best = this.findBestMove();
    if (best && best.slot === slot) {
      this.state.cursorRow = best.row;
      this.state.cursorCol = best.col;
      return;
    }
    const near = this.findNearestValidPlacement(slot, 3, 3, BOARD_SIZE);
    if (near) {
      this.state.cursorRow = near.row;
      this.state.cursorCol = near.col;
    }
  }

  placePiece(slot: number, row: number, col: number): SimEvent[] {
    if (this.state.phase !== 'playing') return [];
    const piece = this.state.tray[slot];
    if (!piece || !this.canPlaceTemplate(piece.template, row, col)) {
      return [{ type: 'invalid-place' }];
    }

    const events: SimEvent[] = [];
    const placedCells: CellOffset[] = [];
    for (const offset of piece.template.cells) {
      const r = row + offset.r;
      const c = col + offset.c;
      this.state.board[r][c] = piece.palette;
      placedCells.push({ r, c });
    }

    const placementPoints = Math.round(placedCells.length * 10 * (piece.isOnda ? 1.5 : 1));
    this.state.score += placementPoints;
    this.state.piecesPlaced += 1;
    this.state.tray[slot] = null;

    events.push({
      type: 'place',
      pieceId: piece.id,
      palette: piece.palette,
      cells: placedCells,
      points: placementPoints,
      isOnda: piece.isOnda,
    });

    // Check completed rows & columns
    const fullRows: number[] = [];
    const fullCols: number[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (this.state.board[r].every((cell) => cell !== null)) fullRows.push(r);
    }
    for (let c = 0; c < BOARD_SIZE; c++) {
      let full = true;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (this.state.board[r][c] === null) {
          full = false;
          break;
        }
      }
      if (full) fullCols.push(c);
    }

    const totalLines = fullRows.length + fullCols.length;
    if (totalLines > 0) {
      const isOndaPerfeita = fullRows.length > 0 && fullCols.length > 0;
      const clearedMap = new Map<number, { r: number; c: number; palette: TilePalette }>();
      for (const r of fullRows) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const pal = this.state.board[r][c];
          if (pal) clearedMap.set(r * BOARD_SIZE + c, { r, c, palette: pal });
        }
      }
      for (const c of fullCols) {
        for (let r = 0; r < BOARD_SIZE; r++) {
          const pal = this.state.board[r][c];
          if (pal) clearedMap.set(r * BOARD_SIZE + c, { r, c, palette: pal });
        }
      }

      let ondaTileCount = 0;
      for (const cell of clearedMap.values()) {
        if (cell.palette === 'onda') ondaTileCount++;
        this.state.board[cell.r][cell.c] = null;
      }

      // Update streak
      this.state.streak = this.state.streak > 0 ? this.state.streak + 1 : 1;
      if (this.state.streak > this.state.maxStreak) {
        this.state.maxStreak = this.state.streak;
      }
      this.state.streakMovesLeft = STREAK_WINDOW_MOVES;
      this.state.totalLinesCleared += totalLines;

      const isBoardClear = this.state.board.every((rArr) => rArr.every((cVal) => cVal === null));
      const streakMult = 1 + Math.min(this.state.streak - 1, 6) * 0.5;
      const ondaMult = isOndaPerfeita ? 2 : 1;
      const baseLinePts = totalLines * 100 + (totalLines > 1 ? (totalLines - 1) * 75 : 0);
      const ondaCellBonus = ondaTileCount * 35;
      const boardClearBonus = isBoardClear ? 600 : 0;
      const clearPoints = Math.round(baseLinePts * streakMult * ondaMult) + ondaCellBonus + boardClearBonus;

      this.state.score += clearPoints;

      if (isOndaPerfeita) {
        this.state.ondaPerfeitaCount += 1;
        this.state.pendingOndaReward = true;
      }

      // Exact Brisa charge progress (no exploit when already maxed)
      if (this.state.brisaCharges < BRISA_MAX_CHARGES) {
        this.state.brisaLineProgress += totalLines;
        while (
          this.state.brisaLineProgress >= BRISA_LINES_PER_CHARGE &&
          this.state.brisaCharges < BRISA_MAX_CHARGES
        ) {
          this.state.brisaLineProgress -= BRISA_LINES_PER_CHARGE;
          this.state.brisaCharges += 1;
          events.push({ type: 'brisa-charged', chargesLeft: this.state.brisaCharges });
        }
        if (this.state.brisaCharges >= BRISA_MAX_CHARGES) {
          this.state.brisaLineProgress = 0;
        }
      }

      if (isBoardClear) {
        this.state.lastCallout = 'TABULEIRO LIMPO!';
      } else if (isOndaPerfeita) {
        this.state.lastCallout = 'ONDA PERFEITA! ×2';
      } else if (totalLines >= 3) {
        this.state.lastCallout = `COMBO TRIPLO! ×${streakMult.toFixed(1).replace('.0', '')}`;
      } else if (totalLines === 2) {
        this.state.lastCallout = `LINHA DUPLA!`;
      } else if (this.state.streak >= 2) {
        this.state.lastCallout = `SEQUÊNCIA ${this.state.streak}×`;
      } else {
        this.state.lastCallout = 'LINHA FEITA!';
      }
      this.state.lastCalloutPoints = clearPoints;

      events.push({
        type: 'clear',
        rows: fullRows,
        cols: fullCols,
        clearedCells: Array.from(clearedMap.values()),
        totalLines,
        points: clearPoints,
        streak: this.state.streak,
        streakMult,
        isOndaPerfeita,
        isBoardClear,
      });
    } else if (this.state.streak > 0) {
      this.state.streakMovesLeft -= 1;
      if (this.state.streakMovesLeft <= 0) {
        this.state.streak = 0;
        this.state.streakMovesLeft = 0;
      }
    }

    // Update best scores
    if (this.state.score > this.state.bestScore) {
      const firstNewBest = !this.state.newBestReached && this.state.bestScore > 0;
      this.state.bestScore = this.state.score;
      if (firstNewBest) {
        this.state.newBestReached = true;
        events.push({ type: 'new-best', score: this.state.score });
      }
    }
    if (this.state.mode === 'daily' && this.state.score > this.state.dailyBest) {
      this.state.dailyBest = this.state.score;
    }

    // Refill tray if all 3 pieces placed
    const trayEmpty = this.state.tray.every((p) => p === null);
    if (trayEmpty) {
      events.push(...this.dealTray());
    } else {
      const nextSlot = this.state.tray.findIndex((p) => p !== null);
      if (nextSlot >= 0) this.state.selectedSlot = nextSlot;
    }

    // Check game over — if an earned Brisa do Mar charge is ready, auto-trigger it as a coastal lifesaver!
    if (!this.hasAnyValidMove()) {
      if (this.state.brisaCharges > 0) {
        events.push(...this.useBrisaDoMar());
      } else {
        this.state.phase = 'gameover';
        this.persist();
        events.push({ type: 'gameover', score: this.state.score, bestScore: this.state.bestScore });
      }
    } else {
      this.snapCursorToValidCell(this.state.selectedSlot);
      this.persist();
    }

    return events;
  }

  /** Signature tactical ability: Brisa do Mar refreshes the current tray with guaranteed-solvable pieces. */
  useBrisaDoMar(): SimEvent[] {
    if (this.state.phase !== 'playing' || this.state.brisaCharges <= 0) return [];
    this.state.brisaCharges -= 1;
    const events: SimEvent[] = [{ type: 'brisa', chargesLeft: this.state.brisaCharges }];
    events.push(...this.dealTray({ isBrisa: true }));
    if (!this.hasAnyValidMove()) {
      this.state.phase = 'gameover';
      this.persist();
      events.push({ type: 'gameover', score: this.state.score, bestScore: this.state.bestScore });
    } else {
      this.snapCursorToValidCell(this.state.selectedSlot);
      this.persist();
    }
    return events;
  }

  triggerGameOver(): SimEvent[] {
    if (this.state.phase === 'gameover') return [];
    this.state.phase = 'gameover';
    this.persist();
    return [{ type: 'gameover', score: this.state.score, bestScore: this.state.bestScore }];
  }

  /** Smart greedy evaluator (hole-avoidant + line-clearing) used by QA bot and keyboard assist. */
  findBestMove(): { slot: number; row: number; col: number; heuristic: number } | null {
    let best: { slot: number; row: number; col: number; heuristic: number } | null = null;
    for (let slot = 0; slot < TRAY_SIZE; slot++) {
      const piece = this.state.tray[slot];
      if (!piece) continue;
      for (let r = 0; r <= BOARD_SIZE - piece.template.rows; r++) {
        for (let c = 0; c <= BOARD_SIZE - piece.template.cols; c++) {
          const preview = this.previewPlacement(slot, r, c);
          if (!preview.valid) continue;

          const lines = preview.willClearRows.length + preview.willClearCols.length;
          const placedSet = new Set(preview.cells.map((cell) => cell.r * BOARD_SIZE + cell.c));
          const clearRowSet = new Set(preview.willClearRows);
          const clearColSet = new Set(preview.willClearCols);

          const isOccupiedAfter = (rr: number, cc: number): boolean => {
            if (clearRowSet.has(rr) || clearColSet.has(cc)) return false;
            return this.state.board[rr][cc] !== null || placedSet.has(rr * BOARD_SIZE + cc);
          };

          // Penalize isolated empty holes and fragmented rows/cols after placement
          let isolatedHoles = 0;
          let transitions = 0;
          let occupiedTotal = 0;
          for (let rr = 0; rr < BOARD_SIZE; rr++) {
            let prev = true;
            for (let cc = 0; cc < BOARD_SIZE; cc++) {
              const occ = isOccupiedAfter(rr, cc);
              if (occ) occupiedTotal++;
              if (occ !== prev) transitions++;
              prev = occ;
              if (!occ) {
                const blockedN = rr === 0 || isOccupiedAfter(rr - 1, cc);
                const blockedS = rr === BOARD_SIZE - 1 || isOccupiedAfter(rr + 1, cc);
                const blockedW = cc === 0 || isOccupiedAfter(rr, cc - 1);
                const blockedE = cc === BOARD_SIZE - 1 || isOccupiedAfter(rr, cc + 1);
                if (blockedN && blockedS && blockedW && blockedE) isolatedHoles++;
              }
            }
            if (!prev) transitions++;
          }
          for (let cc = 0; cc < BOARD_SIZE; cc++) {
            let prev = true;
            for (let rr = 0; rr < BOARD_SIZE; rr++) {
              const occ = isOccupiedAfter(rr, cc);
              if (occ !== prev) transitions++;
              prev = occ;
            }
            if (!prev) transitions++;
          }

          // Count almost-full rows/cols helped (encourages building clean clears)
          let lineProgress = 0;
          for (let rr = 0; rr < BOARD_SIZE; rr++) {
            let filled = 0;
            for (let cc = 0; cc < BOARD_SIZE; cc++) {
              if (isOccupiedAfter(rr, cc)) filled++;
            }
            if (filled >= 6) lineProgress += filled * 2.4;
          }
          for (let cc = 0; cc < BOARD_SIZE; cc++) {
            let filled = 0;
            for (let rr = 0; rr < BOARD_SIZE; rr++) {
              if (isOccupiedAfter(rr, cc)) filled++;
            }
            if (filled >= 6) lineProgress += filled * 2.4;
          }

          const heuristic =
            lines * 240 +
            (preview.isOndaPerfeita ? 280 : 0) -
            isolatedHoles * 34 -
            transitions * 2.6 -
            occupiedTotal * 1.4 +
            lineProgress +
            piece.template.cells.length * 2.0;

          if (!best || heuristic > best.heuristic) {
            best = { slot, row: r, col: c, heuristic };
          }
        }
      }
    }
    return best;
  }

  /** Deterministic QA / bot input step. */
  stepInput(input: { dx?: number; dy?: number; action?: string }): SimEvent[] {
    if (this.state.phase === 'title') {
      return this.start('normal');
    }
    if (this.state.phase === 'gameover') {
      if (input.action === 'primary' || input.action === 'auto') {
        return this.restart();
      }
      return [];
    }
    if (this.state.phase !== 'playing') return [];

    if (typeof input.dx === 'number' || typeof input.dy === 'number') {
      this.moveCursor(Math.sign(input.dy ?? 0), Math.sign(input.dx ?? 0));
    }

    if (input.action === 'brisa') {
      return this.useBrisaDoMar();
    }

    if (
      input.action === 'place' ||
      input.action === 'drop' ||
      input.action === 'primary' ||
      input.action === 'auto'
    ) {
      const move = this.findBestMove();
      if (move) {
        this.state.selectedSlot = move.slot;
        this.state.cursorRow = move.row;
        this.state.cursorCol = move.col;
        return this.placePiece(move.slot, move.row, move.col);
      }
      if (this.state.brisaCharges > 0) {
        return this.useBrisaDoMar();
      }
      return this.triggerGameOver();
    }

    return [];
  }
}
