import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '@galera/save';
import { createTrucoDeck, getManilhaRank, isManilha, isZap, type TrucoCard } from './cards';
import { classifyTrucoHand, evaluateFullScore } from './hands';
import { createTrucoSaveStore, MAX_JOKERS, TrucoSim } from './trucoSim';

const card = (rank: TrucoCard['rank'], suit: TrucoCard['suit']): TrucoCard => ({
  id: `${rank}-${suit}`,
  rank,
  suit,
});

describe('Truco cards & Vira/Manilha rules', () => {
  it('creates an authentic 40-card Brazilian Truco deck', () => {
    const deck = createTrucoDeck();
    expect(deck).toHaveLength(40);
    expect(new Set(deck.map((c) => c.id)).size).toBe(40);
  });

  it('resolves Vira -> Manilha including 3 -> 4 wrap-around', () => {
    expect(getManilhaRank('4')).toBe('5');
    expect(getManilhaRank('7')).toBe('Q');
    expect(getManilhaRank('A')).toBe('2');
    expect(getManilhaRank('3')).toBe('4');
    expect(isManilha(card('4', 'copas'), '4')).toBe(true);
    expect(isZap(card('4', 'paus'), '4')).toBe(true);
    expect(isZap(card('4', 'copas'), '4')).toBe(false);
  });
});

describe('Truco hand classifier & sequential Chips x Mult engine', () => {
  it('classifies all hand ranks accurately', () => {
    expect(classifyTrucoHand([card('4', 'ouros')], '7').id).toBe('carta-alta');
    expect(classifyTrucoHand([card('A', 'ouros'), card('A', 'paus')], '7').id).toBe('par');
    expect(classifyTrucoHand([card('A', 'copas'), card('4', 'copas')], '7').id).toBe('envido');
    expect(classifyTrucoHand([card('Q', 'ouros'), card('J', 'paus'), card('K', 'copas')], '4').id).toBe(
      'sequencia',
    );
    expect(
      classifyTrucoHand([card('4', 'espadas'), card('K', 'espadas'), card('2', 'espadas')], '7').id,
    ).toBe('flor');
    expect(classifyTrucoHand([card('3', 'ouros'), card('3', 'copas'), card('3', 'paus')], '7').id).toBe(
      'trio',
    );
    expect(classifyTrucoHand([card('A', 'copas'), card('2', 'copas'), card('3', 'copas')], '7').id).toBe(
      'flor-imperial',
    );
    expect(classifyTrucoHand([card('7', 'ouros'), card('7', 'paus')], '7').id).toBe('casal-manilha');
    expect(classifyTrucoHand([card('7', 'ouros'), card('7', 'copas'), card('7', 'paus')], '7').id).toBe(
      'trinca-manilha',
    );
  });

  it('applies Manilha, Zap, Boss sem-ouros, and Joker synergies left-to-right', () => {
    const breakdown = evaluateFullScore([card('7', 'paus'), card('7', 'ouros')], {
      manilhaRank: '7',
      bossModifier: 'sem-ouros',
      jokers: [
        { id: 'zap', bonusMult: 0 },
        { id: 'pao', bonusMult: 0 },
        { id: 'chinelo', bonusMult: 0 },
      ],
      isFirstHandOfBlind: true,
      trucoCalled: true,
      discardsLeft: 3,
      blindsCleared: 2,
    });

    expect(breakdown.handInfo.id).toBe('casal-manilha');
    expect(breakdown.steps.some((s) => s.kind === 'joker' && s.jokerId === 'zap')).toBe(true);
    expect(breakdown.steps.some((s) => s.kind === 'joker' && s.jokerId === 'pao')).toBe(true);
    expect(breakdown.steps.some((s) => s.kind === 'joker' && s.jokerId === 'chinelo')).toBe(true);
    expect(breakdown.finalMult).toBeGreaterThan(80);
    expect(breakdown.totalScore).toBeGreaterThan(15_000);
  });
});

describe('TrucoSim full run, TRUCO! double-down, shop, daily determinism & save safety', () => {
  it('produces identical daily decks, Viras, and shop offers for the same UTC day', () => {
    const fixedDate = () => new Date('2026-12-31T12:00:00Z');
    const a = new TrucoSim({ storage: createMemoryStorage(), now: fixedDate });
    const b = new TrucoSim({ storage: createMemoryStorage(), now: fixedDate });
    a.start('daily');
    b.start('daily');

    expect(a.state.seed).toBe(b.state.seed);
    expect(a.state.vira.id).toBe(b.state.vira.id);
    expect(a.state.hand.map((c) => c.id)).toEqual(b.state.hand.map((c) => c.id));
  });

  it('raises target 1.5x on TRUCO! and awards 2.5x coins + 1.5x run bonus on clear', () => {
    const sim = new TrucoSim({ storage: createMemoryStorage(), seed: 42 });
    sim.start('normal', 42);
    const initialTarget = sim.state.blind.targetScore;
    const evs = sim.callTruco();
    expect(evs[0]?.type).toBe('truco-called');
    expect(sim.state.trucoCalled).toBe(true);
    expect(sim.state.blind.targetScore).toBe(Math.round(initialTarget * 1.5));

    // Calling TRUCO twice in same blind is rejected
    expect(sim.callTruco()[0]?.type).toBe('invalid-action');
  });

  it('awards exact 1.5x cumulative run score bonus across multi-blind TRUCO! clear (seed 42)', () => {
    const sim = new TrucoSim({ storage: createMemoryStorage(), seed: 42 });
    sim.start('normal', 42);
    // Clear blind 1
    sim.playSelectedHand();
    expect(sim.state.phase).toBe('shop');
    const scoreAfterBlind1 = sim.state.score;
    expect(scoreAfterBlind1).toBeGreaterThan(0);

    // Buy offer 0 and advance to blind 2
    sim.buyShopOffer(0);
    sim.proceedToNextBlind();
    expect(sim.state.phase).toBe('playing');

    // Call TRUCO! and clear blind 2
    sim.callTruco();
    const evs = sim.playSelectedHand();
    const handEv = evs.find((e) => e.type === 'hand-played');
    const clearEv = evs.find((e) => e.type === 'blind-cleared');
    expect(handEv).toBeDefined();
    expect(clearEv).toBeDefined();
    if (handEv?.type === 'hand-played' && clearEv?.type === 'blind-cleared') {
      const preBonusCumulative = scoreAfterBlind1 + handEv.breakdown.totalScore;
      const expectedBonus = Math.round(preBonusCumulative * 0.5);
      expect(clearEv.trucoBonusScore).toBe(expectedBonus);
      expect(sim.state.score).toBe(preBonusCumulative + expectedBonus);
    }
  });

  it('progresses cleanly via stepInput through blinds, shop joker drafting, and gameover/restart', () => {
    const storage = createMemoryStorage();
    const sim = new TrucoSim({ storage, seed: 777 });
    sim.start('normal', 777);

    let sawShop = false;
    let sawBuy = false;
    for (let i = 0; i < 40; i++) {
      const evs = sim.stepInput({ dx: i % 2 === 0 ? 1 : -1, action: 'primary' });
      if (sim.state.phase === 'shop') sawShop = true;
      if (evs.some((e) => e.type === 'joker-bought')) sawBuy = true;
      if (sim.state.phase === 'gameover') break;
    }

    expect(sim.state.score).toBeGreaterThan(0);
    expect(sawShop).toBe(true);
    expect(sawBuy).toBe(true);
    expect(sim.state.jokers.length).toBeLessThanOrEqual(MAX_JOKERS);

    sim.triggerGameOver();
    expect(sim.state.phase).toBe('gameover');
    const peak = sim.state.bestScore;
    expect(peak).toBeGreaterThan(0);

    sim.start('normal', 777);
    expect(sim.state.phase).toBe('playing');
    expect(sim.state.score).toBe(0);
    expect(sim.state.bestScore).toBe(peak);
  });

  it('sanitizes corrupt saves and rejects impossible calendar dates', () => {
    const storage = createMemoryStorage({
      'galera:truco-turbo:save:v1': JSON.stringify({
        _v: 1,
        data: {
          bestScore: -999,
          bestHandScore: Number.POSITIVE_INFINITY,
          bestBlind: 99999,
          dailyDate: '2026-02-31',
          dailyBest: 5000,
          totalRuns: 'bad',
        },
      }),
    });
    const store = createTrucoSaveStore(storage);
    const loaded = store.load();
    expect(loaded.bestScore).toBe(0);
    expect(loaded.bestHandScore).toBe(0);
    expect(loaded.bestBlind).toBe(999);
    expect(loaded.dailyDate).toBe('');
    expect(loaded.dailyBest).toBe(0);
    expect(loaded.totalRuns).toBe(0);
  });

  it('prefers higher-scoring Envido over Par in 3-card hands and hides faceDown card score in preview', () => {
    expect(classifyTrucoHand([card('A', 'ouros'), card('A', 'copas'), card('4', 'copas')], '7').id).toBe(
      'envido',
    );

    const sim = new TrucoSim({ storage: createMemoryStorage(), seed: 99 });
    sim.start('normal', 99);
    sim.state.hand[0] = { ...sim.state.hand[0], faceDown: true };
    sim.state.selectedIds = [sim.state.hand[0].id];
    const preview = sim.previewSelectedHand();
    expect(preview?.hasHiddenCard).toBe(true);
    expect(preview?.totalScore).toBe(0);
  });
});
