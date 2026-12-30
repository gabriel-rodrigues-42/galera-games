export type TilePalette = 'gold' | 'cobalt' | 'coral' | 'emerald' | 'acai' | 'onda';

export interface PaletteSpec {
  id: TilePalette;
  name: string;
  textureKey: string;
  hex: string;
  glowHex: string;
  emoji: string;
}

export const PALETTES: Record<TilePalette, PaletteSpec> = {
  gold: {
    id: 'gold',
    name: 'Ouro de Ipanema',
    textureKey: 'tile-gold',
    hex: '#f4b41a',
    glowHex: '#ffe066',
    emoji: '🟨',
  },
  cobalt: {
    id: 'cobalt',
    name: 'Azul Azulejo',
    textureKey: 'tile-cobalt',
    hex: '#2e74c0',
    glowHex: '#67b7f7',
    emoji: '🟦',
  },
  coral: {
    id: 'coral',
    name: 'Coral do Arpoador',
    textureKey: 'tile-coral',
    hex: '#e85d4a',
    glowHex: '#ff9b85',
    emoji: '🟥',
  },
  emerald: {
    id: 'emerald',
    name: 'Verde Tijuca',
    textureKey: 'tile-emerald',
    hex: '#2a9d6f',
    glowHex: '#64dfaa',
    emoji: '🟩',
  },
  acai: {
    id: 'acai',
    name: 'Roxo Açaí',
    textureKey: 'tile-acai',
    hex: '#8a4fbe',
    glowHex: '#c694f2',
    emoji: '🟪',
  },
  onda: {
    id: 'onda',
    name: 'Pedra Onda',
    textureKey: 'tile-onda',
    hex: '#f7efe0',
    glowHex: '#38e8ff',
    emoji: '🌊',
  },
};

export const STANDARD_PALETTES: readonly Exclude<TilePalette, 'onda'>[] = [
  'gold',
  'cobalt',
  'coral',
  'emerald',
  'acai',
];

export interface CellOffset {
  readonly r: number;
  readonly c: number;
}

export interface PieceTemplate {
  readonly id: string;
  readonly cells: readonly CellOffset[];
  readonly rows: number;
  readonly cols: number;
  readonly tier: 1 | 2 | 3;
  readonly baseWeight: number;
}

function makeTemplate(
  id: string,
  shape: readonly string[],
  tier: 1 | 2 | 3,
  baseWeight: number,
): PieceTemplate {
  const cells: CellOffset[] = [];
  let maxR = 0;
  let maxC = 0;
  for (let r = 0; r < shape.length; r++) {
    const line = shape[r];
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '#') {
        cells.push({ r, c });
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
    }
  }
  return {
    id,
    cells,
    rows: maxR + 1,
    cols: maxC + 1,
    tier,
    baseWeight,
  };
}

export const PIECE_TEMPLATES: readonly PieceTemplate[] = [
  // Tier 1: Versatile building stones
  makeTemplate('dot-1', ['#'], 1, 7),
  makeTemplate('domino-h', ['##'], 1, 11),
  makeTemplate('domino-v', ['#', '#'], 1, 11),
  makeTemplate('bar-3h', ['###'], 1, 12),
  makeTemplate('bar-3v', ['#', '#', '#'], 1, 12),
  makeTemplate('square-2', ['##', '##'], 1, 13),
  makeTemplate('corner-3a', ['##', '#.'], 1, 9),
  makeTemplate('corner-3b', ['##', '.#'], 1, 9),
  makeTemplate('corner-3c', ['.#', '##'], 1, 9),
  makeTemplate('corner-3d', ['#.', '##'], 1, 9),

  // Tier 2: Mid-run tactical polyominoes
  makeTemplate('bar-4h', ['####'], 2, 10),
  makeTemplate('bar-4v', ['#', '#', '#', '#'], 2, 10),
  makeTemplate('rect-2x3', ['###', '###'], 2, 7),
  makeTemplate('rect-3x2', ['##', '##', '##'], 2, 7),
  makeTemplate('t-up', ['.#.', '###'], 2, 8),
  makeTemplate('t-down', ['###', '.#.'], 2, 8),
  makeTemplate('l-4a', ['#.', '#.', '##'], 2, 7),
  makeTemplate('l-4b', ['.#', '.#', '##'], 2, 7),
  makeTemplate('s-4', ['.##', '##.'], 2, 6),
  makeTemplate('z-4', ['##.', '.##'], 2, 6),

  // Tier 3: Dramatic high-reward stones
  makeTemplate('bar-5h', ['#####'], 3, 5),
  makeTemplate('bar-5v', ['#', '#', '#', '#', '#'], 3, 5),
  makeTemplate('square-3', ['###', '###', '###'], 3, 5),
  makeTemplate('big-l-a', ['###', '#..', '#..'], 3, 4),
  makeTemplate('big-l-b', ['###', '..#', '..#'], 3, 4),
];

export function getPaletteSpec(palette: TilePalette): PaletteSpec {
  return PALETTES[palette] ?? PALETTES.gold;
}
