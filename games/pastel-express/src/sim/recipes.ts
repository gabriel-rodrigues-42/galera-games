export type FillingId = 'carne' | 'queijo' | 'pizza' | 'palmito';
export type CustomerId = 'cida' | 'ze' | 'bia' | 'tonho';
export type ShiftGrade = 'S' | 'A' | 'B' | 'C';

export interface FillingSpec {
  id: FillingId;
  name: string;
  shortName: string;
  hotkey: string;
  color: string;
  colorHex: number;
  bgTint: string;
  fryDurationSec: number;
  basePoints: number;
  assetKey: string;
}

export const FILLING_IDS: readonly FillingId[] = ['carne', 'queijo', 'pizza', 'palmito'] as const;

export const FILLING_SPECS: Record<FillingId, FillingSpec> = {
  carne: {
    id: 'carne',
    name: 'Carne',
    shortName: 'CARNE',
    hotkey: '1',
    color: '#d94a2b',
    colorHex: 0xd94a2b,
    bgTint: '#4d1b12',
    fryDurationSec: 3.1,
    basePoints: 105,
    assetKey: 'filling-carne',
  },
  queijo: {
    id: 'queijo',
    name: 'Queijo',
    shortName: 'QUEIJO',
    hotkey: '2',
    color: '#f5b82e',
    colorHex: 0xf5b82e,
    bgTint: '#4e370a',
    fryDurationSec: 2.8,
    basePoints: 100,
    assetKey: 'filling-queijo',
  },
  pizza: {
    id: 'pizza',
    name: 'Pizza',
    shortName: 'PIZZA',
    hotkey: '3',
    color: '#e65b3c',
    colorHex: 0xe65b3c,
    bgTint: '#4c1e16',
    fryDurationSec: 3.2,
    basePoints: 110,
    assetKey: 'filling-pizza',
  },
  palmito: {
    id: 'palmito',
    name: 'Palmito',
    shortName: 'PALMITO',
    hotkey: '4',
    color: '#3dbe6c',
    colorHex: 0x3dbe6c,
    bgTint: '#123e24',
    fryDurationSec: 3.0,
    basePoints: 115,
    assetKey: 'filling-palmito',
  },
};

export interface CustomerSpec {
  id: CustomerId;
  name: string;
  assetKey: string;
  patienceScale: number;
  accentHex: number;
}

export const CUSTOMER_IDS: readonly CustomerId[] = ['cida', 'ze', 'bia', 'tonho'] as const;

export const CUSTOMER_SPECS: Record<CustomerId, CustomerSpec> = {
  cida: {
    id: 'cida',
    name: 'Dona Cida',
    assetKey: 'customer-cida',
    patienceScale: 1.08,
    accentHex: 0xf5843c,
  },
  ze: {
    id: 'ze',
    name: 'Seu Zé',
    assetKey: 'customer-ze',
    patienceScale: 1.0,
    accentHex: 0x4ca6df,
  },
  bia: {
    id: 'bia',
    name: 'Bia',
    assetKey: 'customer-bia',
    patienceScale: 0.92,
    accentHex: 0xf2c138,
  },
  tonho: {
    id: 'tonho',
    name: 'Mestre Tonho',
    assetKey: 'customer-tonho',
    patienceScale: 1.04,
    accentHex: 0x3dbe6c,
  },
};

export interface WaveSpec {
  wave: number;
  label: string;
  maxCustomers: number;
  spawnIntervalSec: number;
  basePatienceSec: number;
  drinkChance: number;
  tempoScale: number;
  frySpeedMult: number;
}

export function getWaveSpec(elapsedSec: number): WaveSpec {
  if (elapsedSec < 20) {
    return {
      wave: 1,
      label: 'Manhã Calma',
      maxCustomers: 2,
      spawnIntervalSec: 2.2,
      basePatienceSec: 27,
      drinkChance: 0.25,
      tempoScale: 1.0,
      frySpeedMult: 1.0,
    };
  }
  if (elapsedSec < 45) {
    return {
      wave: 2,
      label: 'Movimento da Feira',
      maxCustomers: 3,
      spawnIntervalSec: 1.7,
      basePatienceSec: 23,
      drinkChance: 0.48,
      tempoScale: 1.08,
      frySpeedMult: 1.06,
    };
  }
  if (elapsedSec < 72) {
    return {
      wave: 3,
      label: 'Hora do Pico',
      maxCustomers: 3,
      spawnIntervalSec: 1.35,
      basePatienceSec: 19.5,
      drinkChance: 0.62,
      tempoScale: 1.15,
      frySpeedMult: 1.12,
    };
  }
  return {
    wave: 4,
    label: 'Feira Lotada!',
    maxCustomers: 3,
    spawnIntervalSec: 1.1,
    basePatienceSec: 17.5,
    drinkChance: 0.72,
    tempoScale: 1.22,
    frySpeedMult: 1.18,
  };
}

export function computeShiftGrade(
  score: number,
  servedCount: number,
  goldenCount: number,
  lostCustomers: number,
): ShiftGrade {
  if ((score >= 2200 && servedCount >= 10) || (score >= 1750 && lostCustomers === 0 && goldenCount >= 6)) {
    return 'S';
  }
  if (score >= 1200 && servedCount >= 6) return 'A';
  if (score >= 550 && servedCount >= 3) return 'B';
  return 'C';
}

export function gradeToRank(grade: ShiftGrade | ''): number {
  switch (grade) {
    case 'S':
      return 4;
    case 'A':
      return 3;
    case 'B':
      return 2;
    case 'C':
      return 1;
    default:
      return 0;
  }
}

export function rankToGrade(rank: number): ShiftGrade | '' {
  switch (rank) {
    case 4:
      return 'S';
    case 3:
      return 'A';
    case 2:
      return 'B';
    case 1:
      return 'C';
    default:
      return '';
  }
}

export function getGradeLabel(grade: ShiftGrade): string {
  switch (grade) {
    case 'S':
      return 'Mestre do Pastel';
    case 'A':
      return 'Craque da Feira';
    case 'B':
      return 'Pastel Quentinho';
    case 'C':
      return 'Aprendiz da Barraca';
  }
}
