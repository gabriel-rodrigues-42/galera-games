import { describe, expect, it } from 'vitest';
import { shareCalcadaoScore } from '../share/calcadaoShare';
import {
  BOARD_SIZE,
  BRISA_LINES_PER_CHARGE,
  BRISA_MAX_CHARGES,
  calcadaoSaveStore,
  CalcadaoSim,
  hasSolvableTraySequence,
  STREAK_WINDOW_MOVES,
} from './calcadaoSim';
import { PIECE_TEMPLATES } from './pieces';

function findTemplate(id: string) {
  const tpl = PIECE_TEMPLATES.find((t) => t.id === id);
  if (!tpl) throw new Error(`Missing template ${id}`);
  return tpl;
}

describe('CalcadaoSim pure headless engine', () => {
  it('validates placement bounds and prevents overlapping occupied cells', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('normal', 42);
    sim.state.tray[0] = { id: 100, template: findTemplate('square-2'), palette: 'gold', isOnda: false };

    expect(sim.canPlaceSlot(0, 0, 0)).toBe(true);
    expect(sim.canPlaceSlot(0, 7, 7)).toBe(false);
    expect(sim.canPlaceSlot(0, -1, 0)).toBe(false);

    const events = sim.placePiece(0, 0, 0);
    expect(events.some((e) => e.type === 'place')).toBe(true);
    expect(sim.state.score).toBe(40);
    expect(sim.state.board[0][0]).toBe('gold');
    expect(sim.state.board[1][1]).toBe('gold');

    // Attempt overlap on occupied cell fails cleanly
    sim.state.tray[1] = { id: 101, template: findTemplate('dot-1'), palette: 'coral', isOnda: false };
    const invalid = sim.placePiece(1, 0, 0);
    expect(invalid).toEqual([{ type: 'invalid-place' }]);
  });

  it('triggers Onda Perfeita 2x bonus on simultaneous row + column clear and queues Pedra Onda reward', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('normal', 99);

    // Fill row 3 except col 3, and col 3 except row 3
    for (let i = 0; i < BOARD_SIZE; i++) {
      if (i !== 3) {
        sim.state.board[3][i] = 'cobalt';
        sim.state.board[i][3] = 'emerald';
      }
    }
    sim.state.tray = [
      { id: 200, template: findTemplate('dot-1'), palette: 'gold', isOnda: false },
      { id: 201, template: findTemplate('dot-1'), palette: 'coral', isOnda: false },
      { id: 202, template: findTemplate('dot-1'), palette: 'acai', isOnda: false },
    ];

    const preview = sim.previewPlacement(0, 3, 3);
    expect(preview.valid).toBe(true);
    expect(preview.willClearRows).toEqual([3]);
    expect(preview.willClearCols).toEqual([3]);
    expect(preview.isOndaPerfeita).toBe(true);

    const events = sim.placePiece(0, 3, 3);
    const clearEv = events.find((e) => e.type === 'clear');
    expect(clearEv).toBeDefined();
    if (clearEv && clearEv.type === 'clear') {
      expect(clearEv.isOndaPerfeita).toBe(true);
      expect(clearEv.totalLines).toBe(2);
      expect(clearEv.isBoardClear).toBe(true);
      // 2 lines base = 200 + 75 = 275, x2 Onda = 550, + 600 board clear = 1150
      expect(clearEv.points).toBe(1150);
    }
    expect(sim.state.ondaPerfeitaCount).toBe(1);
    expect(sim.state.pendingOndaReward).toBe(true);
    expect(sim.state.board[3][3]).toBeNull();
  });

  it('preserves streak within 3 placements and resets after 3 non-clearing placements', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('normal', 77);

    // Prepare 1 row clear
    for (let c = 0; c < BOARD_SIZE - 1; c++) sim.state.board[0][c] = 'gold';
    sim.state.tray = [
      { id: 1, template: findTemplate('dot-1'), palette: 'gold', isOnda: false },
      { id: 2, template: findTemplate('dot-1'), palette: 'cobalt', isOnda: false },
      { id: 3, template: findTemplate('dot-1'), palette: 'coral', isOnda: false },
    ];

    sim.placePiece(0, 0, 7);
    expect(sim.state.streak).toBe(1);
    expect(sim.state.streakMovesLeft).toBe(STREAK_WINDOW_MOVES);

    // 2 non-clearing placements keep streak alive
    sim.placePiece(1, 7, 0);
    expect(sim.state.streak).toBe(1);
    expect(sim.state.streakMovesLeft).toBe(2);

    sim.placePiece(2, 7, 1);
    expect(sim.state.streak).toBe(1);
    expect(sim.state.streakMovesLeft).toBe(1);

    // 3rd non-clearing placement decays streak back to 0
    sim.state.tray[0] = { id: 4, template: findTemplate('dot-1'), palette: 'emerald', isOnda: false };
    sim.placePiece(0, 7, 2);
    expect(sim.state.streak).toBe(0);
    expect(sim.state.streakMovesLeft).toBe(0);
  });

  it('recharges Brisa do Mar cleanly every 10 cleared lines without over-cap exploits', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('normal', 101);
    expect(sim.state.brisaCharges).toBe(1);

    // Spend initial charge
    const brisaEvents = sim.useBrisaDoMar();
    expect(brisaEvents.some((e) => e.type === 'brisa')).toBe(true);
    expect(sim.state.brisaCharges).toBe(0);

    // Clear 10 lines one by one -> recharges +1
    for (let k = 0; k < BRISA_LINES_PER_CHARGE; k++) {
      for (let c = 0; c < BOARD_SIZE - 1; c++) sim.state.board[0][c] = 'cobalt';
      sim.state.tray[0] = { id: 500 + k, template: findTemplate('dot-1'), palette: 'cobalt', isOnda: false };
      sim.placePiece(0, 0, 7);
    }
    expect(sim.state.brisaCharges).toBe(1);

    // Fill to cap (2) and verify extra clears stay capped and progress resets cleanly
    sim.state.brisaCharges = BRISA_MAX_CHARGES;
    for (let c = 0; c < BOARD_SIZE - 1; c++) sim.state.board[1][c] = 'gold';
    sim.state.tray[0] = { id: 600, template: findTemplate('dot-1'), palette: 'gold', isOnda: false };
    sim.placePiece(0, 1, 7);
    expect(sim.state.brisaCharges).toBe(BRISA_MAX_CHARGES);
    expect(sim.state.brisaLineProgress).toBe(0);
  });

  it('detects Game Over cleanly when no remaining tray piece can legally fit and no Brisa charge remains', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('normal', 55);
    sim.state.brisaCharges = 0;

    // Checkerboard-like dense board: every row & col has empty cells, yet no 3x3 block can fit
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        sim.state.board[r][c] = (r + c) % 2 === 0 ? 'acai' : null;
      }
    }
    // Leave (0,1) open to place a 1x1 dot cleanly without completing row 0 or col 1
    sim.state.tray = [
      { id: 10, template: findTemplate('dot-1'), palette: 'gold', isOnda: false },
      { id: 11, template: findTemplate('square-3'), palette: 'coral', isOnda: false },
      null,
    ];

    const events = sim.placePiece(0, 0, 1);
    expect(sim.state.phase).toBe('gameover');
    expect(events.some((e) => e.type === 'gameover')).toBe(true);
  });

  it('auto-triggers Brisa do Mar as a lifesaver when a charge is available and the tray would brick', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('normal', 56);
    expect(sim.state.brisaCharges).toBe(1);

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        sim.state.board[r][c] = (r + c) % 2 === 0 ? 'acai' : null;
      }
    }
    sim.state.tray = [
      { id: 10, template: findTemplate('dot-1'), palette: 'gold', isOnda: false },
      { id: 11, template: findTemplate('square-3'), palette: 'coral', isOnda: false },
      null,
    ];

    const events = sim.placePiece(0, 0, 1);
    expect(events.some((e) => e.type === 'brisa')).toBe(true);
    expect(sim.state.brisaCharges).toBe(0);
    expect(sim.state.phase).toBe('playing');
  });

  it('produces identical deterministic trays for the same UTC daily seed and refreshes daily seed on restart', () => {
    const a = new CalcadaoSim({ persistSaves: false });
    const b = new CalcadaoSim({ persistSaves: false });
    a.start('daily', 20261230);
    b.start('daily', 20261230);

    expect(a.state.tray.map((p) => `${p?.template.id}:${p?.palette}`)).toEqual(
      b.state.tray.map((p) => `${p?.template.id}:${p?.palette}`),
    );

    // Restarting from a stale previous-day seed recomputes today's UTC daily seed cleanly
    a.restart();
    const todayRun = new CalcadaoSim({ persistSaves: false });
    todayRun.start('daily');
    expect(a.state.seed).toBe(todayRun.state.seed);
    expect(a.state.dailyDate).toBe(todayRun.state.dailyDate);
    expect(a.state.tray.map((p) => `${p?.template.id}:${p?.palette}`)).toEqual(
      todayRun.state.tray.map((p) => `${p?.template.id}:${p?.palette}`),
    );
  });

  it('keeps daily tray sequences identical across players making divergent valid moves', () => {
    const p1 = new CalcadaoSim({ persistSaves: false });
    const p2 = new CalcadaoSim({ persistSaves: false });
    p1.start('daily', 20261231);
    p2.start('daily', 20261231);

    // Clear 3 trays using different placement orders / positions (top-left vs bottom-right)
    for (let round = 0; round < 3; round++) {
      for (let s = 0; s < 3; s++) {
        const piece1 = p1.state.tray[s]!;
        const pos1 = p1.findNearestValidPlacement(s, 0, 0, BOARD_SIZE)!;
        expect(pos1).not.toBeNull();
        p1.placePiece(s, pos1.row, pos1.col);

        const piece2 = p2.state.tray[2 - s]!;
        expect(piece1).toBeTruthy();
        expect(piece2).toBeTruthy();
        const pos2 = p2.findNearestValidPlacement(2 - s, 7, 7, BOARD_SIZE)!;
        expect(pos2).not.toBeNull();
        p2.placePiece(2 - s, pos2.row, pos2.col);
      }
      expect(p1.state.tray.map((p) => `${p?.template.id}:${p?.palette}`)).toEqual(
        p2.state.tray.map((p) => `${p?.template.id}:${p?.palette}`),
      );
    }
  });

  it('keeps daily base tray templates identical even when one player earns Onda Perfeita reward', () => {
    const ondaRun = new CalcadaoSim({ persistSaves: false });
    const plainRun = new CalcadaoSim({ persistSaves: false });
    ondaRun.start('daily', 895939581);
    plainRun.start('daily', 895939581);

    // Trigger pendingOndaReward on ondaRun before clearing tray #1
    ondaRun.state.pendingOndaReward = true;
    for (let s = 0; s < 3; s++) {
      const pos1 = ondaRun.findNearestValidPlacement(s, 0, 0, BOARD_SIZE)!;
      ondaRun.placePiece(s, pos1.row, pos1.col);
      const pos2 = plainRun.findNearestValidPlacement(s, 0, 0, BOARD_SIZE)!;
      plainRun.placePiece(s, pos2.row, pos2.col);
    }

    // Both players MUST receive the exact same 3 base templates on tray #2; only 1 slot is upgraded to Pedra Onda
    expect(ondaRun.state.tray.map((p) => p?.template.id)).toEqual(
      plainRun.state.tray.map((p) => p?.template.id),
    );
    expect(ondaRun.state.tray.some((p) => p?.isOnda)).toBe(true);
    expect(plainRun.state.tray.some((p) => p?.isOnda)).toBe(false);
  });

  it('guarantees mathematically solvable 3-piece trays for Brisa do Mar and early game', () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('daily', 895939581);

    // Verify solver catches an unwinnable tray on a tight 3x2 pocket where no placement can clear
    // a row or column (every row/col has >=2 isolated singletons outside the 3x2 pocket)
    const tightBoard = Array.from({ length: BOARD_SIZE }, (_, r) =>
      Array.from({ length: BOARD_SIZE }, (_, c) => {
        if (r <= 1 && c <= 2) return null; // single 3x2 pocket
        if (r <= 1 && (c === 4 || c === 6)) return null; // 2 isolated empties on rows 0 & 1
        if (r >= 3 && (r + c) % 2 === 0) return null; // checkerboard: >=2 empties per col/row, zero 2x2 holes
        return 'gold' as const;
      }),
    );
    const rect3x2 = findTemplate('rect-3x2');
    const dot1 = findTemplate('dot-1');
    const square2 = findTemplate('square-2');
    expect(hasSolvableTraySequence(tightBoard, [rect3x2, dot1, square2])).toBe(false);

    // Force a Brisa refresh on that exact tight 6-cell pocket: the dealt 3-piece tray MUST be completely solvable!
    sim.state.board = tightBoard;
    sim.state.brisaCharges = 1;
    sim.useBrisaDoMar();
    const dealt = sim.state.tray.filter((p) => p !== null).map((p) => p!.template);
    expect(dealt.length).toBe(3);
    expect(hasSolvableTraySequence(sim.state.board, dealt)).toBe(true);
  });

  it('sanitizes corrupt saves and rejects impossible calendar dates without leaking dailyBest', () => {
    const raw = JSON.stringify({
      _v: 1,
      data: {
        bestScore: -50,
        dailyDate: '2026-02-31',
        dailyBest: 5000,
        bestStreak: 'NaN',
        totalOndaPerfeita: 12,
      },
    });
    const migrated = calcadaoSaveStore.parse(raw);
    expect(migrated.bestScore).toBe(0);
    expect(migrated.dailyDate).not.toBe('2026-02-31');
    expect(migrated.dailyBest).toBe(0);
    expect(migrated.bestStreak).toBe(0);
    expect(migrated.totalOndaPerfeita).toBe(12);
  });

  it('handles share cancellation, PNG failure, and WhatsApp fallback gracefully', async () => {
    const sim = new CalcadaoSim({ persistSaves: false });
    sim.start('daily', 20261230);
    const data = {
      score: 1450,
      bestScore: 2200,
      maxStreak: 4,
      totalLinesCleared: 9,
      ondaPerfeitaCount: 2,
      mode: 'daily' as const,
      dailyCode: '261230',
      board: sim.state.board,
    };

    // 1. User cancellation
    const cancelOutcome = await shareCalcadaoScore(data, {
      canvas: { toBlob: (cb) => cb(new Blob(['png'], { type: 'image/png' })) },
      navigatorOverride: {
        canShare: () => true,
        share: async () => {
          throw Object.assign(new Error('AbortError'), { name: 'AbortError' });
        },
      },
    });
    expect(cancelOutcome.method).toBe('cancelled');

    // 2. PNG failure falls back cleanly to WhatsApp
    let opened = '';
    const waOutcome = await shareCalcadaoScore(data, {
      canvas: { toBlob: (cb) => cb(null) },
      navigatorOverride: {},
      openUrl: (u) => {
        opened = u;
      },
    });
    expect(waOutcome.method).toBe('whatsapp');
    expect(opened).toContain('wa.me');
  });
});
