export type TrucoSuit = 'ouros' | 'espadas' | 'copas' | 'paus';

export type TrucoRank = '4' | '5' | '6' | '7' | 'Q' | 'J' | 'K' | 'A' | '2' | '3';

export const TRUCO_RANKS: readonly TrucoRank[] = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];

export const TRUCO_SUITS: readonly TrucoSuit[] = ['ouros', 'espadas', 'copas', 'paus'];

export interface SuitMeta {
  id: TrucoSuit;
  label: string;
  symbol: string;
  color: string;
  isRed: boolean;
  strength: number;
  manilhaName: string;
}

export const SUIT_META: Record<TrucoSuit, SuitMeta> = {
  ouros: {
    id: 'ouros',
    label: 'Ouros',
    symbol: '♦',
    color: '#d93829',
    isRed: true,
    strength: 1,
    manilhaName: 'Pica-fumo',
  },
  espadas: {
    id: 'espadas',
    label: 'Espadas',
    symbol: '♠',
    color: '#1a120b',
    isRed: false,
    strength: 2,
    manilhaName: 'Espadilha',
  },
  copas: {
    id: 'copas',
    label: 'Copas',
    symbol: '♥',
    color: '#d93829',
    isRed: true,
    strength: 3,
    manilhaName: 'Copas',
  },
  paus: {
    id: 'paus',
    label: 'Paus',
    symbol: '♣',
    color: '#1a120b',
    isRed: false,
    strength: 4,
    manilhaName: 'ZAP',
  },
};

export const RANK_CHIPS: Record<TrucoRank, number> = {
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  Q: 8,
  J: 9,
  K: 10,
  A: 11,
  '2': 12,
  '3': 14,
};

export interface TrucoCard {
  id: string;
  rank: TrucoRank;
  suit: TrucoSuit;
  faceDown?: boolean;
}

export function getRankOrder(rank: TrucoRank): number {
  return TRUCO_RANKS.indexOf(rank);
}

export function getManilhaRank(viraRank: TrucoRank): TrucoRank {
  const idx = getRankOrder(viraRank);
  return TRUCO_RANKS[(idx + 1) % TRUCO_RANKS.length];
}

export function isManilha(card: TrucoCard, manilhaRank: TrucoRank): boolean {
  return card.rank === manilhaRank;
}

export function isZap(card: TrucoCard, manilhaRank: TrucoRank): boolean {
  return card.rank === manilhaRank && card.suit === 'paus';
}

export function getCardSortValue(card: TrucoCard, manilhaRank: TrucoRank): number {
  if (isManilha(card, manilhaRank)) {
    return 100 + SUIT_META[card.suit].strength;
  }
  return getRankOrder(card.rank) * 5 + SUIT_META[card.suit].strength;
}

export function createTrucoDeck(): TrucoCard[] {
  const deck: TrucoCard[] = [];
  for (const suit of TRUCO_SUITS) {
    for (const rank of TRUCO_RANKS) {
      deck.push({
        id: `${rank}-${suit}`,
        rank,
        suit,
      });
    }
  }
  return deck;
}

export function shuffleDeckSeeded(deck: readonly TrucoCard[], rng: () => number): TrucoCard[] {
  const copy = deck.map((c) => ({ ...c, faceDown: false }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
