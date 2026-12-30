export interface FruitSpec {
  tier: number;
  id: string;
  name: string;
  shortName: string;
  radius: number;
  mass: number;
  mergeScore: number;
  juiceColor: number;
  juiceHex: string;
  accentHex: string;
  spriteKey: string;
  assetPath: string;
}

export const FRUIT_SPECS: readonly FruitSpec[] = [
  {
    tier: 0,
    id: 'jabuticaba',
    name: 'Jabuticaba',
    shortName: 'Jabu',
    radius: 19,
    mass: 1.0,
    mergeScore: 20,
    juiceColor: 0x7c3aed,
    juiceHex: '#7c3aed',
    accentHex: '#c4b5fd',
    spriteKey: 'fruit-0',
    assetPath: './assets/fruit-0.png',
  },
  {
    tier: 1,
    id: 'acerola',
    name: 'Acerola',
    shortName: 'Acer',
    radius: 25,
    mass: 1.4,
    mergeScore: 40,
    juiceColor: 0xe11d48,
    juiceHex: '#e11d48',
    accentHex: '#fda4af',
    spriteKey: 'fruit-1',
    assetPath: './assets/fruit-1.png',
  },
  {
    tier: 2,
    id: 'caju',
    name: 'Caju',
    shortName: 'Caju',
    radius: 32,
    mass: 2.0,
    mergeScore: 70,
    juiceColor: 0xf97316,
    juiceHex: '#f97316',
    accentHex: '#fed7aa',
    spriteKey: 'fruit-2',
    assetPath: './assets/fruit-2.png',
  },
  {
    tier: 3,
    id: 'maracuja',
    name: 'Maracujá',
    shortName: 'Mara',
    radius: 40,
    mass: 2.8,
    mergeScore: 110,
    juiceColor: 0xeab308,
    juiceHex: '#eab308',
    accentHex: '#fef08a',
    spriteKey: 'fruit-3',
    assetPath: './assets/fruit-3.png',
  },
  {
    tier: 4,
    id: 'goiaba',
    name: 'Goiaba',
    shortName: 'Goia',
    radius: 49,
    mass: 3.8,
    mergeScore: 170,
    juiceColor: 0x22c55e,
    juiceHex: '#22c55e',
    accentHex: '#fbcfe8',
    spriteKey: 'fruit-4',
    assetPath: './assets/fruit-4.png',
  },
  {
    tier: 5,
    id: 'manga',
    name: 'Manga',
    shortName: 'Mang',
    radius: 59,
    mass: 5.0,
    mergeScore: 260,
    juiceColor: 0xf59e0b,
    juiceHex: '#f59e0b',
    accentHex: '#fecaca',
    spriteKey: 'fruit-5',
    assetPath: './assets/fruit-5.png',
  },
  {
    tier: 6,
    id: 'abacaxi',
    name: 'Abacaxi',
    shortName: 'Abac',
    radius: 70,
    mass: 6.5,
    mergeScore: 380,
    juiceColor: 0xfacc15,
    juiceHex: '#facc15',
    accentHex: '#bbf7d0',
    spriteKey: 'fruit-6',
    assetPath: './assets/fruit-6.png',
  },
  {
    tier: 7,
    id: 'mamao',
    name: 'Mamão',
    shortName: 'Mamã',
    radius: 82,
    mass: 8.2,
    mergeScore: 540,
    juiceColor: 0xfb923c,
    juiceHex: '#fb923c',
    accentHex: '#fde68a',
    spriteKey: 'fruit-7',
    assetPath: './assets/fruit-7.png',
  },
  {
    tier: 8,
    id: 'coco-verde',
    name: 'Coco Verde',
    shortName: 'Coco',
    radius: 95,
    mass: 10.2,
    mergeScore: 760,
    juiceColor: 0x16a34a,
    juiceHex: '#16a34a',
    accentHex: '#dcfce7',
    spriteKey: 'fruit-8',
    assetPath: './assets/fruit-8.png',
  },
  {
    tier: 9,
    id: 'melancia',
    name: 'Melancia',
    shortName: 'Mela',
    radius: 109,
    mass: 12.6,
    mergeScore: 1100,
    juiceColor: 0x15803d,
    juiceHex: '#15803d',
    accentHex: '#fca5a5',
    spriteKey: 'fruit-9',
    assetPath: './assets/fruit-9.png',
  },
  {
    tier: 10,
    id: 'jaca-gigante',
    name: 'Jaca Gigante',
    shortName: 'Jaca',
    radius: 123,
    mass: 15.5,
    mergeScore: 2500,
    juiceColor: 0x84cc16,
    juiceHex: '#84cc16',
    accentHex: '#fef08a',
    spriteKey: 'fruit-10',
    assetPath: './assets/fruit-10.png',
  },
];

export const MAX_FRUIT_TIER = FRUIT_SPECS.length - 1;

export function getFruitSpec(tier: number): FruitSpec {
  if (!Number.isFinite(tier)) return FRUIT_SPECS[0];
  const clamped = Math.max(0, Math.min(MAX_FRUIT_TIER, Math.floor(tier)));
  return FRUIT_SPECS[clamped];
}
