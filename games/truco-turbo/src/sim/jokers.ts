import type { TrucoCard, TrucoRank } from './cards';
import { isManilha } from './cards';

export type JokerId =
  | 'zap'
  | 'cafe'
  | 'pao'
  | 'caramelo'
  | 'espetinho'
  | 'copo'
  | 'pandeiro'
  | 'chinelo'
  | 'bolinho'
  | 'cavaquinho';

export type HandTypeId =
  | 'carta-alta'
  | 'par'
  | 'envido'
  | 'sequencia'
  | 'flor'
  | 'trio'
  | 'flor-imperial'
  | 'casal-manilha'
  | 'trinca-manilha';

export interface JokerDef {
  id: JokerId;
  name: string;
  /** Strictly slot-bounded ultra-short table badge (<= 7 chars) so adjacent slots never collide */
  compactBadge: string;
  shortRule: string;
  description: string;
  cost: number;
  sellValue: number;
  assetKey: string;
  accentHex: string;
}

export interface OwnedJoker {
  id: JokerId;
  /** Persistent scaling bonus (used by Cachorro Caramelo: +2 mult per blind cleared) */
  bonusMult: number;
}

export interface JokerEvalContext {
  handType: HandTypeId;
  cards: readonly TrucoCard[];
  manilhaRank: TrucoRank;
  isFirstHandOfBlind: boolean;
  trucoCalled: boolean;
  discardsLeft: number;
  blindsCleared: number;
}

export interface JokerTriggerOutput {
  triggered: boolean;
  deltaChips: number;
  deltaMult: number;
  multFactor: number;
  callout: string;
}

export const JOKER_DEFS: readonly JokerDef[] = [
  {
    id: 'zap',
    name: 'Zap Dourado',
    compactBadge: '★ +6×',
    shortRule: 'Manilha: +30F +6×',
    description: 'Cada Manilha jogada soma +30 Fichas e +6 Mult.',
    cost: 6,
    sellValue: 3,
    assetKey: 'joker-zap',
    accentHex: '#f5b82e',
  },
  {
    id: 'cafe',
    name: 'Cafezinho Quente',
    compactBadge: '1ª ×1.6',
    shortRule: '1ª Mão: ×1.6 Mult',
    description: 'Multiplica o Mult por ×1.6 na primeira mão de cada mesa.',
    cost: 5,
    sellValue: 2,
    assetKey: 'joker-cafe',
    accentHex: '#e67e22',
  },
  {
    id: 'pao',
    name: 'Pão de Queijo ×2',
    compactBadge: 'PAR×1.75',
    shortRule: 'Par/Trio: ×1.75',
    description: 'Mãos de Par, Trio ou Manilhas ganham ×1.75 Mult.',
    cost: 6,
    sellValue: 3,
    assetKey: 'joker-pao',
    accentHex: '#f39c12',
  },
  {
    id: 'caramelo',
    name: 'Cachorro Caramelo',
    compactBadge: '+4×',
    shortRule: '+4× (+2/mesa)',
    description: 'Fiel! Começa em +4 Mult e ganha +2 Mult por mesa vencida.',
    cost: 5,
    sellValue: 2,
    assetKey: 'joker-caramelo',
    accentHex: '#d48a3c',
  },
  {
    id: 'espetinho',
    name: 'Espetinho Quente',
    compactBadge: '♥♦ +2×',
    shortRule: '♥/♦: +18F +2×',
    description: 'Cada carta de Copas ou Ouros soma +18 Fichas e +2 Mult.',
    cost: 4,
    sellValue: 2,
    assetKey: 'joker-espetinho',
    accentHex: '#d93829',
  },
  {
    id: 'copo',
    name: 'Copo Lagoinha',
    compactBadge: 'FLOR ×2',
    shortRule: 'Flor/Envido: ×2',
    description: 'Jogar Envido, Flor ou Flor Imperial aplica ×2.0 Mult.',
    cost: 6,
    sellValue: 3,
    assetKey: 'joker-copo',
    accentHex: '#2dd4bf',
  },
  {
    id: 'pandeiro',
    name: 'Pandeiro de Ouro',
    compactBadge: '3C +4×',
    shortRule: '3 cartas: +40F +4×',
    description: 'Mãos de 3 cartas ou Sequências somam +40 Fichas e +4 Mult.',
    cost: 5,
    sellValue: 2,
    assetKey: 'joker-pandeiro',
    accentHex: '#a855f7',
  },
  {
    id: 'chinelo',
    name: 'Chinelada Certeira',
    compactBadge: '🔥 ×2.2',
    shortRule: 'TRUCO!: ×2.2',
    description: 'Quando gritar TRUCO!, todas as mãos da mesa ganham ×2.2 Mult.',
    cost: 6,
    sellValue: 3,
    assetKey: 'joker-chinelo',
    accentHex: '#fb7185',
  },
  {
    id: 'bolinho',
    name: 'Bolinho Bacalhau',
    compactBadge: '+18F/D',
    shortRule: '+18F/descarte',
    description: 'Soma +18 Fichas por cada descarte restante na mesa.',
    cost: 4,
    sellValue: 2,
    assetKey: 'joker-bolinho',
    accentHex: '#38bdf8',
  },
  {
    id: 'cavaquinho',
    name: 'Cavaquinho Veloz',
    compactBadge: '♣♠ +20F',
    shortRule: '♣/♠: +20F (+3× A/2/3)',
    description: 'Paus/Espadas somam +20 Fichas; A, 2 ou 3 ainda dão +3 Mult.',
    cost: 5,
    sellValue: 2,
    assetKey: 'joker-cavaquinho',
    accentHex: '#22c55e',
  },
];

const JOKER_MAP: Record<JokerId, JokerDef> = Object.fromEntries(JOKER_DEFS.map((j) => [j.id, j])) as Record<
  JokerId,
  JokerDef
>;

export function getJokerDef(id: JokerId): JokerDef {
  return JOKER_MAP[id];
}

export function evaluateJokerTrigger(owned: OwnedJoker, ctx: JokerEvalContext): JokerTriggerOutput {
  switch (owned.id) {
    case 'zap': {
      const count = ctx.cards.filter((c) => isManilha(c, ctx.manilhaRank)).length;
      if (count <= 0) return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      return {
        triggered: true,
        deltaChips: count * 30,
        deltaMult: count * 6,
        multFactor: 1,
        callout: `+${count * 30}F +${count * 6}×`,
      };
    }
    case 'cafe': {
      if (!ctx.isFirstHandOfBlind) {
        return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      }
      return { triggered: true, deltaChips: 0, deltaMult: 0, multFactor: 1.6, callout: '×1.6!' };
    }
    case 'pao': {
      const matches =
        ctx.handType === 'par' ||
        ctx.handType === 'trio' ||
        ctx.handType === 'casal-manilha' ||
        ctx.handType === 'trinca-manilha';
      if (!matches) return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      return { triggered: true, deltaChips: 0, deltaMult: 0, multFactor: 1.75, callout: '×1.75!' };
    }
    case 'caramelo': {
      const total = 4 + Math.max(0, owned.bonusMult);
      return { triggered: true, deltaChips: 0, deltaMult: total, multFactor: 1, callout: `+${total}×` };
    }
    case 'espetinho': {
      const redCount = ctx.cards.filter((c) => c.suit === 'copas' || c.suit === 'ouros').length;
      if (redCount <= 0) {
        return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      }
      return {
        triggered: true,
        deltaChips: redCount * 18,
        deltaMult: redCount * 2,
        multFactor: 1,
        callout: `+${redCount * 18}F +${redCount * 2}×`,
      };
    }
    case 'copo': {
      const matches =
        ctx.handType === 'envido' || ctx.handType === 'flor' || ctx.handType === 'flor-imperial';
      if (!matches) return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      return { triggered: true, deltaChips: 0, deltaMult: 0, multFactor: 2.0, callout: '×2.0!' };
    }
    case 'pandeiro': {
      if (ctx.cards.length < 3 && ctx.handType !== 'sequencia' && ctx.handType !== 'flor-imperial') {
        return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      }
      return { triggered: true, deltaChips: 40, deltaMult: 4, multFactor: 1, callout: '+40F +4×' };
    }
    case 'chinelo': {
      if (!ctx.trucoCalled) {
        return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      }
      return { triggered: true, deltaChips: 0, deltaMult: 0, multFactor: 2.2, callout: '×2.2!' };
    }
    case 'bolinho': {
      if (ctx.discardsLeft <= 0) {
        return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      }
      const bonus = ctx.discardsLeft * 18;
      return { triggered: true, deltaChips: bonus, deltaMult: 0, multFactor: 1, callout: `+${bonus}F` };
    }
    case 'cavaquinho': {
      const blackCards = ctx.cards.filter((c) => c.suit === 'paus' || c.suit === 'espadas');
      if (blackCards.length === 0) {
        return { triggered: false, deltaChips: 0, deltaMult: 0, multFactor: 1, callout: '' };
      }
      const highCount = blackCards.filter((c) => c.rank === 'A' || c.rank === '2' || c.rank === '3').length;
      const deltaChips = blackCards.length * 20;
      const deltaMult = highCount * 3;
      return {
        triggered: true,
        deltaChips,
        deltaMult,
        multFactor: 1,
        callout: deltaMult > 0 ? `+${deltaChips}F +${deltaMult}×` : `+${deltaChips}F`,
      };
    }
  }
}
