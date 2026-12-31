import { getRankOrder, isManilha, isZap, RANK_CHIPS, type TrucoCard, type TrucoRank } from './cards';
import { evaluateJokerTrigger, getJokerDef, type HandTypeId, type JokerId, type OwnedJoker } from './jokers';

export type BossModifierId = 'none' | 'sem-ouros' | 'mao-virada' | 'rei-do-boteco';

export interface HandRankInfo {
  id: HandTypeId;
  name: string;
  baseChips: number;
  baseMult: number;
}

export const HAND_RANK_TABLE: Record<HandTypeId, HandRankInfo> = {
  'trinca-manilha': { id: 'trinca-manilha', name: 'Trinca de Manilha', baseChips: 180, baseMult: 10 },
  'casal-manilha': { id: 'casal-manilha', name: 'Casal de Manilha', baseChips: 110, baseMult: 7 },
  'flor-imperial': { id: 'flor-imperial', name: 'Flor Imperial', baseChips: 95, baseMult: 6 },
  trio: { id: 'trio', name: 'Trio de Boteco', baseChips: 75, baseMult: 5 },
  flor: { id: 'flor', name: 'Flor de Truco', baseChips: 60, baseMult: 4 },
  sequencia: { id: 'sequencia', name: 'Sequência', baseChips: 45, baseMult: 3 },
  envido: { id: 'envido', name: 'Envido (Naipe)', baseChips: 34, baseMult: 2 },
  par: { id: 'par', name: 'Par', baseChips: 28, baseMult: 2 },
  'carta-alta': { id: 'carta-alta', name: 'Carta Alta', baseChips: 12, baseMult: 1 },
};

export interface ScoreStep {
  kind: 'base' | 'card' | 'joker';
  cardId?: string;
  jokerId?: JokerId;
  label: string;
  callout: string;
  deltaChips: number;
  deltaMult: number;
  multFactor: number;
  chipsAfter: number;
  multAfter: number;
}

export interface ScoreBreakdown {
  handInfo: HandRankInfo;
  steps: ScoreStep[];
  finalChips: number;
  finalMult: number;
  totalScore: number;
}

export interface EvaluateHandContext {
  manilhaRank: TrucoRank;
  bossModifier: BossModifierId;
  jokers: readonly OwnedJoker[];
  isFirstHandOfBlind: boolean;
  trucoCalled: boolean;
  discardsLeft: number;
  blindsCleared: number;
}

export function classifyTrucoHand(cards: readonly TrucoCard[], manilhaRank: TrucoRank): HandRankInfo {
  if (cards.length === 0) {
    return HAND_RANK_TABLE['carta-alta'];
  }

  const manilhaCount = cards.filter((c) => isManilha(c, manilhaRank)).length;
  if (manilhaCount >= 3) return HAND_RANK_TABLE['trinca-manilha'];
  if (manilhaCount === 2) return HAND_RANK_TABLE['casal-manilha'];

  const sameSuit3 = cards.length === 3 && cards[0].suit === cards[1].suit && cards[1].suit === cards[2].suit;

  let isSequence3 = false;
  if (cards.length === 3) {
    const orders = cards.map((c) => getRankOrder(c.rank)).sort((a, b) => a - b);
    isSequence3 = orders[1] === orders[0] + 1 && orders[2] === orders[1] + 1;
  }

  if (sameSuit3 && isSequence3) return HAND_RANK_TABLE['flor-imperial'];

  const rankCounts = new Map<TrucoRank, number>();
  for (const c of cards) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
  }
  const maxRankCount = Math.max(...rankCounts.values());

  if (maxRankCount >= 3) return HAND_RANK_TABLE.trio;
  if (sameSuit3) return HAND_RANK_TABLE.flor;
  if (isSequence3) return HAND_RANK_TABLE.sequencia;

  const suitCounts = new Map<string, number>();
  for (const c of cards) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
  }
  const maxSuitCount = Math.max(...suitCounts.values());

  if (maxRankCount === 2 && maxSuitCount < 2) return HAND_RANK_TABLE.par;
  if (maxSuitCount >= 2 && maxRankCount < 2) return HAND_RANK_TABLE.envido;
  if (maxRankCount === 2) return HAND_RANK_TABLE.par;

  return HAND_RANK_TABLE['carta-alta'];
}

export function evaluateFullScore(cards: readonly TrucoCard[], ctx: EvaluateHandContext): ScoreBreakdown {
  const handInfo = classifyTrucoHand(cards, ctx.manilhaRank);
  let chips = handInfo.baseChips;
  let mult = handInfo.baseMult;
  const steps: ScoreStep[] = [
    {
      kind: 'base',
      label: handInfo.name,
      callout: `${chips} × ${mult}`,
      deltaChips: chips,
      deltaMult: mult,
      multFactor: 1,
      chipsAfter: chips,
      multAfter: mult,
    },
  ];

  // Score each played card left-to-right
  for (const card of cards) {
    const manilha = isManilha(card, ctx.manilhaRank);
    const zap = isZap(card, ctx.manilhaRank);
    let cardChips = RANK_CHIPS[card.rank];
    let cardMult = 0;

    if (ctx.bossModifier === 'sem-ouros' && card.suit === 'ouros' && !manilha) {
      cardChips = Math.max(2, Math.floor(cardChips / 2));
    }

    if (zap) {
      cardChips += 40;
      cardMult += 3;
    } else if (manilha) {
      cardChips += 25;
      cardMult += 2;
    }

    chips += cardChips;
    mult += cardMult;
    steps.push({
      kind: 'card',
      cardId: card.id,
      label: zap ? `ZAP ${card.rank}♣` : manilha ? `Manilha ${card.rank}` : `${card.rank}`,
      callout: cardMult > 0 ? `+${cardChips}F +${cardMult}×` : `+${cardChips}F`,
      deltaChips: cardChips,
      deltaMult: cardMult,
      multFactor: 1,
      chipsAfter: chips,
      multAfter: Number(mult.toFixed(2)),
    });
  }

  // Trigger owned Cartas de Boteco left-to-right
  for (const owned of ctx.jokers) {
    const out = evaluateJokerTrigger(owned, {
      handType: handInfo.id,
      cards,
      manilhaRank: ctx.manilhaRank,
      isFirstHandOfBlind: ctx.isFirstHandOfBlind,
      trucoCalled: ctx.trucoCalled,
      discardsLeft: ctx.discardsLeft,
      blindsCleared: ctx.blindsCleared,
    });
    if (!out.triggered) continue;
    chips += out.deltaChips;
    mult += out.deltaMult;
    if (out.multFactor !== 1) {
      mult = Number((mult * out.multFactor).toFixed(2));
    }
    const def = getJokerDef(owned.id);
    steps.push({
      kind: 'joker',
      jokerId: owned.id,
      label: def.name,
      callout: out.callout,
      deltaChips: out.deltaChips,
      deltaMult: out.deltaMult,
      multFactor: out.multFactor,
      chipsAfter: chips,
      multAfter: mult,
    });
  }

  const totalScore = Math.max(1, Math.round(chips * mult));
  return {
    handInfo,
    steps,
    finalChips: chips,
    finalMult: Number(mult.toFixed(2)),
    totalScore,
  };
}

/**
 * Finds the highest-scoring 1–3 card subset from a visible hand (ignoring face-down uncertainty
 * safely by only peeking at card metadata for bot/hint convenience when face-up, falling back cleanly).
 */
export function findBestSelectionIndices(
  hand: readonly TrucoCard[],
  ctx: EvaluateHandContext,
  respectFaceDown = true,
): number[] {
  if (hand.length === 0) return [];
  const candidates: number[] = [];
  for (let i = 0; i < hand.length; i++) {
    if (!respectFaceDown || !hand[i].faceDown) candidates.push(i);
  }
  const pool = candidates.length > 0 ? candidates : hand.map((_, i) => i);

  let bestIndices = [pool[0]];
  let bestScore = -1;

  const evalSubset = (indices: number[]) => {
    const cards = indices.map((idx) => hand[idx]);
    const score = evaluateFullScore(cards, ctx).totalScore;
    if (score > bestScore) {
      bestScore = score;
      bestIndices = indices;
    }
  };

  for (let i = 0; i < pool.length; i++) {
    evalSubset([pool[i]]);
    for (let j = i + 1; j < pool.length; j++) {
      evalSubset([pool[i], pool[j]]);
      for (let k = j + 1; k < pool.length; k++) {
        evalSubset([pool[i], pool[j], pool[k]]);
      }
    }
  }

  return bestIndices;
}
