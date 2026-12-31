import {
  clampInt,
  createMulberry32,
  createVersionedStore,
  getDailySeed,
  hashFnv1a,
  isIsoDateKey,
  type StorageLike,
  type VersionedStore,
} from '@galera/save';
import {
  createTrucoDeck,
  getCardSortValue,
  getManilhaRank,
  shuffleDeckSeeded,
  type TrucoCard,
  type TrucoRank,
} from './cards';
import {
  evaluateFullScore,
  findBestSelectionIndices,
  type BossModifierId,
  type ScoreBreakdown,
} from './hands';
import { getJokerDef, JOKER_DEFS, type JokerId, type OwnedJoker } from './jokers';

export type GameMode = 'normal' | 'daily';
export type GamePhase = 'title' | 'playing' | 'shop' | 'paused' | 'gameover';

export const HAND_SIZE = 7;
export const MAX_SELECT = 3;
export const MAX_JOKERS = 4;
export const BASE_HANDS_PER_BLIND = 4;
export const BASE_DISCARDS_PER_BLIND = 3;
export const SHOP_OFFER_COUNT = 3;
export const REROLL_COST = 3;
export const MAX_SAFE_SCORE = 999_999_999;

export interface BlindSpec {
  index: number; // 1-based
  ante: number; // 1-based
  name: string;
  shortName: string;
  targetScore: number;
  baseReward: number;
  bossModifier: BossModifierId;
  bossLabel: string;
}

export interface ShopOffer {
  offerId: string;
  jokerId: JokerId;
  cost: number;
  sold: boolean;
}

export interface TrucoSaveData {
  bestScore: number;
  bestHandScore: number;
  bestBlind: number;
  dailyDate: string;
  dailyBest: number;
  totalRuns: number;
}

export interface TrucoState {
  phase: GamePhase;
  previousPhase: 'playing' | 'shop';
  mode: GameMode;
  seed: number;
  dailyDate: string;
  dailyCode: string;

  score: number; // Cumulative run score across all blinds
  bestScore: number;
  dailyBest: number;
  bestHandScore: number;
  blindsCleared: number;
  trucoWins: number;
  coins: number;

  blind: BlindSpec;
  roundScore: number;
  handsLeft: number;
  handsPlayedInBlind: number;
  discardsLeft: number;
  trucoCalled: boolean;

  vira: TrucoCard;
  manilhaRank: TrucoRank;
  drawPile: TrucoCard[];
  discardPile: TrucoCard[];
  hand: TrucoCard[];
  selectedIds: string[];
  focusedIndex: number;

  jokers: OwnedJoker[];
  shopOffers: ShopOffer[];
  rerollCount: number;
  lastBreakdown: ScoreBreakdown | null;
  lastPlayedCards: TrucoCard[];
}

export type TrucoSimEvent =
  | { type: 'blind-start'; blind: BlindSpec; vira: TrucoCard; manilhaRank: TrucoRank }
  | { type: 'hand-played'; cards: TrucoCard[]; breakdown: ScoreBreakdown; roundScore: number }
  | { type: 'discard'; count: number }
  | { type: 'truco-called'; newTarget: number }
  | { type: 'blind-cleared'; blind: BlindSpec; coinsEarned: number; trucoBonusScore: number }
  | { type: 'joker-bought'; jokerId: JokerId; cost: number }
  | { type: 'joker-sold'; jokerId: JokerId; refund: number }
  | { type: 'shop-reroll'; cost: number }
  | { type: 'invalid-action'; reason: string }
  | { type: 'new-best'; score: number }
  | { type: 'gameover'; score: number; blindsCleared: number };

const PRESET_BLINDS: readonly Omit<BlindSpec, 'index'>[] = [
  {
    ante: 1,
    name: 'Mão de 1',
    shortName: 'M1·1',
    targetScore: 110,
    baseReward: 4,
    bossModifier: 'none',
    bossLabel: '',
  },
  {
    ante: 1,
    name: 'Mão de 3',
    shortName: 'M1·3',
    targetScore: 220,
    baseReward: 5,
    bossModifier: 'none',
    bossLabel: '',
  },
  {
    ante: 1,
    name: 'Chefe: Sem Ouros',
    shortName: 'M1·Chefe',
    targetScore: 360,
    baseReward: 7,
    bossModifier: 'sem-ouros',
    bossLabel: 'Chefe Sem Ouros: ♦ vale metade das Fichas',
  },
  {
    ante: 2,
    name: 'Mão de 6',
    shortName: 'M2·6',
    targetScore: 540,
    baseReward: 6,
    bossModifier: 'none',
    bossLabel: '',
  },
  {
    ante: 2,
    name: 'Mão de 9',
    shortName: 'M2·9',
    targetScore: 820,
    baseReward: 7,
    bossModifier: 'none',
    bossLabel: '',
  },
  {
    ante: 2,
    name: 'Chefe: Mão Virada',
    shortName: 'M2·Chefe',
    targetScore: 1200,
    baseReward: 9,
    bossModifier: 'mao-virada',
    bossLabel: 'Chefe Mão Virada: 1 carta inicia oculta',
  },
  {
    ante: 3,
    name: 'Mão de 12',
    shortName: 'M3·12',
    targetScore: 1750,
    baseReward: 8,
    bossModifier: 'none',
    bossLabel: '',
  },
  {
    ante: 3,
    name: 'Mão de Ferro',
    shortName: 'M3·Ferro',
    targetScore: 2500,
    baseReward: 9,
    bossModifier: 'none',
    bossLabel: '',
  },
  {
    ante: 3,
    name: 'Chefe: Rei do Boteco',
    shortName: 'M3·Rei',
    targetScore: 3600,
    baseReward: 12,
    bossModifier: 'rei-do-boteco',
    bossLabel: 'Rei do Boteco: 3 Mãos e 4 Descartes',
  },
];

export function getBlindSpec(blindIndex: number): BlindSpec {
  const idx = Math.max(1, Math.floor(blindIndex));
  if (idx <= PRESET_BLINDS.length) {
    return { index: idx, ...PRESET_BLINDS[idx - 1] };
  }
  const extra = idx - PRESET_BLINDS.length;
  const ante = 3 + Math.ceil(extra / 3);
  const targetScore = Math.min(MAX_SAFE_SCORE, Math.round(3600 * 1.48 ** extra));
  const isBoss = extra % 3 === 0;
  const bossCycle: readonly BossModifierId[] = ['sem-ouros', 'mao-virada', 'rei-do-boteco'];
  const bossModifier = isBoss ? bossCycle[(ante - 4) % bossCycle.length] : 'none';
  const bossLabel =
    bossModifier === 'sem-ouros'
      ? 'Chefe Sem Ouros: ♦ vale metade das Fichas'
      : bossModifier === 'mao-virada'
        ? 'Chefe Mão Virada: 1 carta inicia oculta'
        : bossModifier === 'rei-do-boteco'
          ? 'Rei do Boteco: 3 Mãos e 4 Descartes'
          : '';
  return {
    index: idx,
    ante,
    name: isBoss ? `Saideira Chefe ${ante}` : `Saideira ${idx}`,
    shortName: isBoss ? `M${ante}·Chefe` : `M${ante}·S${idx}`,
    targetScore,
    baseReward: Math.min(18, 9 + ante),
    bossModifier,
    bossLabel,
  };
}

export function createTrucoSaveStore(storage?: StorageLike): VersionedStore<TrucoSaveData> {
  return createVersionedStore<TrucoSaveData>({
    key: 'galera:truco-turbo:save:v1',
    version: 1,
    storage,
    defaultState: () => ({
      bestScore: 0,
      bestHandScore: 0,
      bestBlind: 0,
      dailyDate: '',
      dailyBest: 0,
      totalRuns: 0,
    }),
    sanitize: (raw) => {
      const dailyDate = isIsoDateKey(raw.dailyDate) ? raw.dailyDate : '';
      return {
        bestScore: clampInt(raw.bestScore, 0, MAX_SAFE_SCORE, 0),
        bestHandScore: clampInt(raw.bestHandScore, 0, MAX_SAFE_SCORE, 0),
        bestBlind: clampInt(raw.bestBlind, 0, 999, 0),
        dailyDate,
        dailyBest: dailyDate ? clampInt(raw.dailyBest, 0, MAX_SAFE_SCORE, 0) : 0,
        totalRuns: clampInt(raw.totalRuns, 0, 999_999, 0),
      };
    },
  });
}

export interface TrucoSimOptions {
  storage?: StorageLike;
  now?: () => Date;
  seed?: number;
}

export class TrucoSim {
  private readonly store: VersionedStore<TrucoSaveData>;
  private readonly nowFn: () => Date;
  private readonly fixedSeed?: number;
  private deckRng: () => number;
  private shopRng: () => number;
  private saveData: TrucoSaveData;
  private announcedNewBest = false;
  private offerSeq = 0;

  state: TrucoState;

  constructor(options: TrucoSimOptions = {}) {
    this.store = createTrucoSaveStore(options.storage);
    this.nowFn = options.now ?? (() => new Date());
    this.fixedSeed = options.seed;
    this.saveData = this.store.load();

    const daily = getDailySeed('truco-turbo', this.nowFn());
    const initSeed = this.fixedSeed ?? daily.seed;
    this.deckRng = createMulberry32(initSeed ^ 0x9e3779b9);
    this.shopRng = createMulberry32(initSeed ^ 0x85ebca6b);

    const effectiveDailyBest = this.saveData.dailyDate === daily.dateKey ? this.saveData.dailyBest : 0;

    const initialDeck = shuffleDeckSeeded(createTrucoDeck(), this.deckRng);
    const vira = initialDeck.pop()!;
    const manilhaRank = getManilhaRank(vira.rank);
    const hand = this.sortHand(initialDeck.splice(0, HAND_SIZE), manilhaRank);

    this.state = {
      phase: 'title',
      previousPhase: 'playing',
      mode: 'normal',
      seed: initSeed,
      dailyDate: daily.dateKey,
      dailyCode: daily.code,
      score: 0,
      bestScore: this.saveData.bestScore,
      dailyBest: effectiveDailyBest,
      bestHandScore: 0,
      blindsCleared: 0,
      trucoWins: 0,
      coins: 4,
      blind: getBlindSpec(1),
      roundScore: 0,
      handsLeft: BASE_HANDS_PER_BLIND,
      handsPlayedInBlind: 0,
      discardsLeft: BASE_DISCARDS_PER_BLIND,
      trucoCalled: false,
      vira,
      manilhaRank,
      drawPile: initialDeck,
      discardPile: [],
      hand,
      selectedIds: [],
      focusedIndex: 0,
      jokers: [],
      shopOffers: [],
      rerollCount: 0,
      lastBreakdown: null,
      lastPlayedCards: [],
    };
  }

  private sortHand(cards: TrucoCard[], manilhaRank: TrucoRank): TrucoCard[] {
    return [...cards].sort((a, b) => getCardSortValue(b, manilhaRank) - getCardSortValue(a, manilhaRank));
  }

  private getEvalContext() {
    return {
      manilhaRank: this.state.manilhaRank,
      bossModifier: this.state.blind.bossModifier,
      jokers: this.state.jokers,
      isFirstHandOfBlind: this.state.handsPlayedInBlind === 0,
      trucoCalled: this.state.trucoCalled,
      discardsLeft: this.state.discardsLeft,
      blindsCleared: this.state.blindsCleared,
    };
  }

  getSelectedCards(): TrucoCard[] {
    const idSet = new Set(this.state.selectedIds);
    return this.state.hand.filter((c) => idSet.has(c.id));
  }

  previewSelectedHand(): (ScoreBreakdown & { hasHiddenCard: boolean }) | null {
    const selected = this.getSelectedCards();
    if (selected.length === 0) return null;
    const hasHiddenCard = selected.some((c) => c.faceDown);
    if (hasHiddenCard) {
      // Do not leak hidden faceDown card values on Boss 'mao-virada'
      const visible = selected.filter((c) => !c.faceDown);
      if (visible.length === 0) {
        return {
          handInfo: { id: 'carta-alta', name: 'Carta Oculta (?)', baseChips: 0, baseMult: 0 },
          steps: [],
          finalChips: 0,
          finalMult: 0,
          totalScore: 0,
          hasHiddenCard: true,
        };
      }
      return { ...evaluateFullScore(visible, this.getEvalContext()), hasHiddenCard: true };
    }
    return { ...evaluateFullScore(selected, this.getEvalContext()), hasHiddenCard: false };
  }

  private preselectBestStarter(): void {
    const bestIndices = findBestSelectionIndices(this.state.hand, this.getEvalContext(), true);
    this.state.selectedIds = bestIndices
      .slice(0, MAX_SELECT)
      .map((i) => this.state.hand[i]?.id)
      .filter((id): id is string => Boolean(id));
    this.state.focusedIndex = bestIndices[0] ?? 0;
  }

  private initBlind(blindIndex: number): TrucoSimEvent[] {
    const spec = getBlindSpec(blindIndex);
    // Deterministic per-blind sub-stream derived from master seed so every blind is reproducible
    const blindDeckRng = createMulberry32(hashFnv1a(`${this.state.seed}:blind:${blindIndex}:deck`));
    this.deckRng = blindDeckRng;

    const deck = shuffleDeckSeeded(createTrucoDeck(), this.deckRng);
    const vira = deck.pop()!;
    const manilhaRank = getManilhaRank(vira.rank);
    const dealt = this.sortHand(deck.splice(0, HAND_SIZE), manilhaRank);

    if (spec.bossModifier === 'mao-virada' && dealt.length > 0) {
      dealt[dealt.length - 1] = { ...dealt[dealt.length - 1], faceDown: true };
    }

    this.state.phase = 'playing';
    this.state.previousPhase = 'playing';
    this.state.blind = spec;
    this.state.roundScore = 0;
    this.state.handsLeft = spec.bossModifier === 'rei-do-boteco' ? 3 : BASE_HANDS_PER_BLIND;
    this.state.handsPlayedInBlind = 0;
    this.state.discardsLeft = spec.bossModifier === 'rei-do-boteco' ? 4 : BASE_DISCARDS_PER_BLIND;
    this.state.trucoCalled = false;
    this.state.vira = vira;
    this.state.manilhaRank = manilhaRank;
    this.state.drawPile = deck;
    this.state.discardPile = [];
    this.state.hand = dealt;
    this.state.shopOffers = [];
    this.state.rerollCount = 0;
    this.state.lastPlayedCards = [];
    this.preselectBestStarter();

    return [{ type: 'blind-start', blind: spec, vira, manilhaRank }];
  }

  start(mode: GameMode = 'normal', explicitSeed?: number): TrucoSimEvent[] {
    const daily = getDailySeed('truco-turbo', this.nowFn());
    const runSeed =
      explicitSeed !== undefined
        ? explicitSeed >>> 0
        : mode === 'daily'
          ? daily.seed
          : this.fixedSeed !== undefined
            ? this.fixedSeed >>> 0
            : hashFnv1a(`normal:${Date.now()}:${this.saveData.totalRuns}:${Math.random()}`);

    this.deckRng = createMulberry32(runSeed ^ 0x9e3779b9);
    this.shopRng = createMulberry32(runSeed ^ 0x85ebca6b);
    this.announcedNewBest = false;
    this.offerSeq = 0;

    if (this.saveData.dailyDate !== daily.dateKey) {
      this.state.dailyBest = 0;
    } else {
      this.state.dailyBest = this.saveData.dailyBest;
    }

    this.saveData = {
      ...this.saveData,
      totalRuns: Math.min(999_999, this.saveData.totalRuns + 1),
    };
    this.store.save(this.saveData);

    this.state.mode = mode;
    this.state.seed = runSeed;
    this.state.dailyDate = daily.dateKey;
    this.state.dailyCode = daily.code;
    this.state.score = 0;
    this.state.bestScore = this.saveData.bestScore;
    this.state.bestHandScore = 0;
    this.state.blindsCleared = 0;
    this.state.trucoWins = 0;
    this.state.coins = 4;
    this.state.jokers = [];
    this.state.lastBreakdown = null;
    this.state.lastPlayedCards = [];

    return this.initBlind(1);
  }

  private persistScores(): TrucoSimEvent[] {
    const events: TrucoSimEvent[] = [];
    let dirty = false;

    if (this.state.score > this.saveData.bestScore) {
      this.saveData.bestScore = Math.min(MAX_SAFE_SCORE, this.state.score);
      this.state.bestScore = this.saveData.bestScore;
      dirty = true;
      if (!this.announcedNewBest) {
        this.announcedNewBest = true;
        events.push({ type: 'new-best', score: this.state.score });
      }
    }

    if (this.state.bestHandScore > this.saveData.bestHandScore) {
      this.saveData.bestHandScore = Math.min(MAX_SAFE_SCORE, this.state.bestHandScore);
      dirty = true;
    }

    if (this.state.blindsCleared > this.saveData.bestBlind) {
      this.saveData.bestBlind = Math.min(999, this.state.blindsCleared);
      dirty = true;
    }

    if (this.state.mode === 'daily') {
      const currentDailyBest = this.saveData.dailyDate === this.state.dailyDate ? this.saveData.dailyBest : 0;
      if (this.state.score > currentDailyBest || this.saveData.dailyDate !== this.state.dailyDate) {
        this.saveData.dailyDate = this.state.dailyDate;
        this.saveData.dailyBest = Math.min(MAX_SAFE_SCORE, Math.max(currentDailyBest, this.state.score));
        this.state.dailyBest = this.saveData.dailyBest;
        dirty = true;
      }
    }

    if (dirty) {
      this.store.save(this.saveData);
    }
    return events;
  }

  toggleCardById(cardId: string): boolean {
    if (this.state.phase !== 'playing') return false;
    const idx = this.state.hand.findIndex((c) => c.id === cardId);
    if (idx === -1) return false;
    this.state.focusedIndex = idx;

    const existingPos = this.state.selectedIds.indexOf(cardId);
    if (existingPos >= 0) {
      this.state.selectedIds = this.state.selectedIds.filter((id) => id !== cardId);
      return true;
    }
    if (this.state.selectedIds.length >= MAX_SELECT) {
      // Replace the oldest selection so tapping feels fluid on mobile
      this.state.selectedIds = [...this.state.selectedIds.slice(1), cardId];
      return true;
    }
    this.state.selectedIds = [...this.state.selectedIds, cardId];
    return true;
  }

  toggleCardByIndex(index: number): boolean {
    const card = this.state.hand[index];
    if (!card) return false;
    return this.toggleCardById(card.id);
  }

  moveFocus(delta: number): void {
    if (this.state.phase !== 'playing' || this.state.hand.length === 0) return;
    const len = this.state.hand.length;
    this.state.focusedIndex = (((this.state.focusedIndex + delta) % len) + len) % len;
  }

  clearSelection(): void {
    if (this.state.phase !== 'playing') return;
    this.state.selectedIds = [];
  }

  callTruco(): TrucoSimEvent[] {
    if (this.state.phase !== 'playing') return [];
    if (this.state.trucoCalled || this.state.roundScore >= this.state.blind.targetScore) {
      return [{ type: 'invalid-action', reason: 'truco-unavailable' }];
    }
    const newTarget = Math.min(MAX_SAFE_SCORE, Math.round(this.state.blind.targetScore * 1.5));
    this.state.blind = {
      ...this.state.blind,
      targetScore: newTarget,
    };
    this.state.trucoCalled = true;
    return [{ type: 'truco-called', newTarget }];
  }

  private drawUpToHandSize(): void {
    while (this.state.hand.length < HAND_SIZE) {
      if (this.state.drawPile.length === 0) {
        if (this.state.discardPile.length === 0) break;
        this.state.drawPile = shuffleDeckSeeded(this.state.discardPile, this.deckRng);
        this.state.discardPile = [];
      }
      const next = this.state.drawPile.pop();
      if (!next) break;
      this.state.hand.push({ ...next, faceDown: false });
    }
    this.state.hand = this.sortHand(this.state.hand, this.state.manilhaRank);
  }

  discardSelected(): TrucoSimEvent[] {
    if (this.state.phase !== 'playing') return [];
    if (this.state.discardsLeft <= 0 || this.state.selectedIds.length === 0) {
      return [{ type: 'invalid-action', reason: 'no-discards-or-selection' }];
    }
    const idSet = new Set(this.state.selectedIds);
    const removed = this.state.hand.filter((c) => idSet.has(c.id));
    if (removed.length === 0) return [{ type: 'invalid-action', reason: 'empty-selection' }];

    this.state.hand = this.state.hand.filter((c) => !idSet.has(c.id));
    this.state.discardPile.push(...removed.map((c) => ({ ...c, faceDown: false })));
    this.state.discardsLeft -= 1;
    this.state.selectedIds = [];
    this.drawUpToHandSize();
    this.preselectBestStarter();

    return [{ type: 'discard', count: removed.length }];
  }

  playSelectedHand(): TrucoSimEvent[] {
    if (this.state.phase !== 'playing') return [];
    if (this.state.handsLeft <= 0) {
      return [{ type: 'invalid-action', reason: 'no-hands-left' }];
    }

    // If user didn't select anything manually, auto-select the focused card or best starter so Space/tap never feels dead
    if (this.state.selectedIds.length === 0 && this.state.hand.length > 0) {
      this.preselectBestStarter();
    }

    const played = this.getSelectedCards().map((c) => ({ ...c, faceDown: false }));
    if (played.length === 0) {
      return [{ type: 'invalid-action', reason: 'no-cards' }];
    }

    const breakdown = evaluateFullScore(played, this.getEvalContext());
    const idSet = new Set(played.map((c) => c.id));

    this.state.hand = this.state.hand.filter((c) => !idSet.has(c.id));
    this.state.discardPile.push(...played);
    this.state.selectedIds = [];
    this.state.handsLeft -= 1;
    this.state.handsPlayedInBlind += 1;
    this.state.roundScore = Math.min(MAX_SAFE_SCORE, this.state.roundScore + breakdown.totalScore);
    this.state.score = Math.min(MAX_SAFE_SCORE, this.state.score + breakdown.totalScore);
    if (breakdown.totalScore > this.state.bestHandScore) {
      this.state.bestHandScore = breakdown.totalScore;
    }
    this.state.lastBreakdown = breakdown;
    this.state.lastPlayedCards = played;

    const events: TrucoSimEvent[] = [
      {
        type: 'hand-played',
        cards: played,
        breakdown,
        roundScore: this.state.roundScore,
      },
    ];

    // Check blind victory
    if (this.state.roundScore >= this.state.blind.targetScore) {
      const baseCoins = this.state.blind.baseReward + this.state.handsLeft;
      const coinsEarned = this.state.trucoCalled ? Math.round(baseCoins * 2.5) : baseCoins;
      // DESIGN.md §2: TRUCO! grants a 1.5x cumulative Run Score bonus (+50% of current cumulative score)
      const trucoBonusScore = this.state.trucoCalled
        ? Math.min(MAX_SAFE_SCORE - this.state.score, Math.round(this.state.score * 0.5))
        : 0;

      this.state.coins = Math.min(999, this.state.coins + coinsEarned);
      this.state.score = Math.min(MAX_SAFE_SCORE, this.state.score + trucoBonusScore);
      this.state.blindsCleared += 1;
      if (this.state.trucoCalled) {
        this.state.trucoWins += 1;
      }

      // Scale Cachorro Caramelo permanently on every blind clear
      this.state.jokers = this.state.jokers.map((j) =>
        j.id === 'caramelo' ? { ...j, bonusMult: j.bonusMult + 2 } : j,
      );

      events.push(...this.persistScores());
      events.push({
        type: 'blind-cleared',
        blind: this.state.blind,
        coinsEarned,
        trucoBonusScore,
      });

      this.openShop();
      return events;
    }

    // Check bust (out of hands below target)
    if (this.state.handsLeft <= 0) {
      events.push(...this.persistScores());
      this.state.phase = 'gameover';
      events.push({
        type: 'gameover',
        score: this.state.score,
        blindsCleared: this.state.blindsCleared,
      });
      return events;
    }

    // Still playing this blind: draw fresh cards and preselect best starter
    this.drawUpToHandSize();
    this.preselectBestStarter();
    events.push(...this.persistScores());
    return events;
  }

  private generateShopOffers(): ShopOffer[] {
    const ownedIds = new Set(this.state.jokers.map((j) => j.id));
    const available = JOKER_DEFS.filter((def) => !ownedIds.has(def.id));
    const pool = available.length >= SHOP_OFFER_COUNT ? available : [...JOKER_DEFS];

    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(this.shopRng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled.slice(0, SHOP_OFFER_COUNT).map((def) => {
      this.offerSeq += 1;
      return {
        offerId: `offer-${this.offerSeq}`,
        jokerId: def.id,
        cost: def.cost,
        sold: false,
      };
    });
  }

  private openShop(): void {
    this.state.phase = 'shop';
    this.state.previousPhase = 'shop';
    this.state.rerollCount = 0;
    this.state.shopOffers = this.generateShopOffers();
  }

  buyShopOffer(offerIndex: number): TrucoSimEvent[] {
    if (this.state.phase !== 'shop') return [];
    const offer = this.state.shopOffers[offerIndex];
    if (!offer || offer.sold) {
      return [{ type: 'invalid-action', reason: 'offer-unavailable' }];
    }
    if (this.state.jokers.length >= MAX_JOKERS) {
      return [{ type: 'invalid-action', reason: 'joker-slots-full' }];
    }
    if (this.state.jokers.some((j) => j.id === offer.jokerId)) {
      return [{ type: 'invalid-action', reason: 'duplicate-joker' }];
    }
    if (this.state.coins < offer.cost) {
      return [{ type: 'invalid-action', reason: 'insufficient-coins' }];
    }

    this.state.coins -= offer.cost;
    this.state.jokers = [...this.state.jokers, { id: offer.jokerId, bonusMult: 0 }];
    this.state.shopOffers = this.state.shopOffers.map((o, idx) =>
      idx === offerIndex ? { ...o, sold: true } : o,
    );
    return [{ type: 'joker-bought', jokerId: offer.jokerId, cost: offer.cost }];
  }

  sellJoker(slotIndex: number): TrucoSimEvent[] {
    if (this.state.phase !== 'shop' && this.state.phase !== 'playing') return [];
    const joker = this.state.jokers[slotIndex];
    if (!joker) return [{ type: 'invalid-action', reason: 'empty-joker-slot' }];
    const def = getJokerDef(joker.id);
    this.state.jokers = this.state.jokers.filter((_, i) => i !== slotIndex);
    this.state.coins = Math.min(999, this.state.coins + def.sellValue);
    return [{ type: 'joker-sold', jokerId: joker.id, refund: def.sellValue }];
  }

  rerollShop(): TrucoSimEvent[] {
    if (this.state.phase !== 'shop') return [];
    const cost = REROLL_COST + this.state.rerollCount;
    if (this.state.coins < cost) {
      return [{ type: 'invalid-action', reason: 'insufficient-coins' }];
    }
    this.state.coins -= cost;
    this.state.rerollCount += 1;
    this.state.shopOffers = this.generateShopOffers();
    return [{ type: 'shop-reroll', cost }];
  }

  proceedToNextBlind(): TrucoSimEvent[] {
    if (this.state.phase !== 'shop') return [];
    return this.initBlind(this.state.blind.index + 1);
  }

  pause(): void {
    if (this.state.phase === 'playing' || this.state.phase === 'shop') {
      this.state.previousPhase = this.state.phase;
      this.state.phase = 'paused';
    }
  }

  togglePause(): void {
    if (this.state.phase === 'playing' || this.state.phase === 'shop') {
      this.state.previousPhase = this.state.phase;
      this.state.phase = 'paused';
    } else if (this.state.phase === 'paused') {
      this.state.phase = this.state.previousPhase;
    }
  }

  triggerGameOver(): TrucoSimEvent[] {
    const events = this.persistScores();
    this.state.phase = 'gameover';
    events.push({
      type: 'gameover',
      score: this.state.score,
      blindsCleared: this.state.blindsCleared,
    });
    return events;
  }

  /**
   * Deterministic bot driver used by `window.__galeraQA.stepInput(...)` during 45s+ release QA.
   * Plays genuine optimal Truco hands, occasionally calls TRUCO!, drafts Cartas de Boteco in the
   * shop, and progresses through escalating blinds and bosses cleanly.
   */
  stepInput(input: { dx?: number; dy?: number; action?: string }): TrucoSimEvent[] {
    if (this.state.phase === 'title') {
      return this.start(this.state.mode);
    }
    if (this.state.phase === 'paused') {
      this.togglePause();
      return [];
    }
    if (this.state.phase === 'gameover') {
      return this.start(this.state.mode);
    }

    if (this.state.phase === 'shop') {
      // Draft the best affordable unsold joker if we have open slots
      if (this.state.jokers.length < MAX_JOKERS) {
        const buyIdx = this.state.shopOffers.findIndex(
          (o) => !o.sold && o.cost <= this.state.coins && !this.state.jokers.some((j) => j.id === o.jokerId),
        );
        if (buyIdx >= 0) {
          return this.buyShopOffer(buyIdx);
        }
      }
      return this.proceedToNextBlind();
    }

    // Playing phase
    if (input.dx && input.dx !== 0) {
      this.moveFocus(input.dx > 0 ? 1 : -1);
    }

    const bestIndices = findBestSelectionIndices(this.state.hand, this.getEvalContext(), true);
    this.state.selectedIds = bestIndices
      .slice(0, MAX_SELECT)
      .map((i) => this.state.hand[i]?.id)
      .filter((id): id is string => Boolean(id));

    const preview = this.previewSelectedHand();
    // Call TRUCO! boldly on Blind 2+ when preview is strong and we haven't called it yet
    if (
      !this.state.trucoCalled &&
      this.state.blind.index >= 2 &&
      this.state.handsLeft >= 2 &&
      preview &&
      preview.totalScore >= this.state.blind.targetScore * 0.48
    ) {
      return this.callTruco();
    }

    // Discard weak cards if hand preview is low and discards are available
    if (
      preview &&
      preview.handInfo.id === 'carta-alta' &&
      this.state.discardsLeft > 0 &&
      this.state.handsLeft >= 2 &&
      this.state.hand.length >= 4
    ) {
      const weakIds = this.state.hand.slice(-3).map((c) => c.id);
      this.state.selectedIds = weakIds;
      return this.discardSelected();
    }

    return this.playSelectedHand();
  }
}
