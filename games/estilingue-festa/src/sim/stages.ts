import { createMulberry32, shuffleSeeded } from '@galera/save';

export type AmmoKind = 'espiga' | 'pipoca' | 'rojao';

export type BlockKind = 'can' | 'lantern' | 'crate' | 'barrel';

export interface AmmoSpec {
  kind: AmmoKind;
  name: string;
  shortName: string;
  specialName: string;
  mass: number;
  radius: number;
  color: string;
  accent: string;
}

export const AMMO_SPECS: Record<AmmoKind, AmmoSpec> = {
  espiga: {
    kind: 'espiga',
    name: 'Espiga Pesada',
    shortName: 'Espiga',
    specialName: 'Mergulho',
    mass: 1.5,
    radius: 0.34,
    color: '#ffb830',
    accent: '#4aa348',
  },
  pipoca: {
    kind: 'pipoca',
    name: 'Pipoca Tripla',
    shortName: 'Pipoca',
    specialName: 'Tripla x3',
    mass: 0.95,
    radius: 0.3,
    color: '#fff4d2',
    accent: '#e8453c',
  },
  rojao: {
    kind: 'rojao',
    name: 'Rojão Confete',
    shortName: 'Rojão',
    specialName: 'Estouro',
    mass: 1.15,
    radius: 0.32,
    color: '#e8453c',
    accent: '#18b8a4',
  },
};

export interface BlockBlueprint {
  kind: BlockKind;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  tint?: string;
}

export interface PinataBlueprint {
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  ropeLength: number;
  swingAmp: number;
  swingSpeed: number;
  phase: number;
}

export interface StageBlueprint {
  id: string;
  index: number; // 1-based stage index
  name: string;
  shortName: string;
  subtitle: string;
  ammoQueue: readonly AmmoKind[];
  windX: number;
  blocks: readonly BlockBlueprint[];
  pinata: PinataBlueprint;
}

const CAN_S = { sx: 0.62, sy: 0.78, sz: 0.62 };
const LANTERN_S = { sx: 0.66, sy: 0.82, sz: 0.66 };
const CRATE_S = { sx: 0.92, sy: 0.84, sz: 0.86 };
const PLANK_S = { sx: 2.45, sy: 0.28, sz: 0.84 };
const BARREL_S = { sx: 0.78, sy: 0.84, sz: 0.78 };

function can(x: number, y: number, z: number, tint?: string): BlockBlueprint {
  return { kind: 'can', x, y, z, ...CAN_S, tint };
}

function lantern(x: number, y: number, z: number, tint?: string): BlockBlueprint {
  return { kind: 'lantern', x, y, z, ...LANTERN_S, tint };
}

function crate(
  x: number,
  y: number,
  z: number,
  sx = CRATE_S.sx,
  sy = CRATE_S.sy,
  sz = CRATE_S.sz,
): BlockBlueprint {
  return { kind: 'crate', x, y, z, sx, sy, sz };
}

function barrel(x: number, y: number, z: number): BlockBlueprint {
  return { kind: 'barrel', x, y, z, ...BARREL_S };
}

export const AUTHORED_STAGES: readonly Omit<StageBlueprint, 'index'>[] = [
  {
    id: 'torre-das-latas',
    name: 'Torre das Latas',
    shortName: 'Torre Latas',
    subtitle: 'Derrube a pirâmide da barraca!',
    ammoQueue: ['espiga', 'pipoca', 'rojao', 'espiga', 'pipoca'],
    windX: 0,
    blocks: [
      // Front pedestal & center target can (aligned cleanly with opening aim)
      crate(0, 0.42, -0.25, 0.95, 0.84, 0.86),
      can(0, 1.23, -0.25, '#ffffff'),
      // Flanking front cans
      can(-1.18, 0.39, -0.4, '#c7fff6'),
      can(1.18, 0.39, -0.4, '#fff0b3'),
      // Rear wooden tower with explosive barrel core
      crate(-1.1, 0.42, -1.55),
      crate(1.1, 0.42, -1.55),
      barrel(0, 0.42, -1.55),
      crate(0, 0.98, -1.55, PLANK_S.sx, PLANK_S.sy, PLANK_S.sz),
      can(-0.68, 1.51, -1.55, '#fff0b3'),
      can(0.68, 1.51, -1.55, '#c7fff6'),
      crate(0, 2.02, -1.55, 1.9, 0.24, 0.78),
      lantern(0, 2.55, -1.55, '#ff8d29'),
    ],
    pinata: {
      anchorX: 0,
      anchorY: 5.2,
      anchorZ: -1.0,
      ropeLength: 1.45,
      swingAmp: 0.48,
      swingSpeed: 1.55,
      phase: 0.3,
    },
  },
  {
    id: 'arco-da-fogueira',
    name: 'Arco da Fogueira',
    shortName: 'Arco Fogueira',
    subtitle: 'Acerte o barril sob o arco de cedro!',
    ammoQueue: ['rojao', 'espiga', 'pipoca', 'espiga', 'rojao'],
    windX: 0.45,
    blocks: [
      // Front quick-hit target stack
      crate(0, 0.42, -0.3, 0.92, 0.84, 0.84),
      can(0, 1.23, -0.3, '#fff0b3'),
      // Twin pillars & confetti barrel center
      crate(-1.55, 0.42, -1.45),
      crate(-1.55, 1.26, -1.45),
      crate(1.55, 0.42, -1.45),
      crate(1.55, 1.26, -1.45),
      barrel(0, 0.42, -1.45),
      crate(0, 1.82, -1.45, 3.6, 0.28, 0.86),
      can(-1.15, 2.35, -1.45, '#ffffff'),
      lantern(0, 2.37, -1.45, '#ffb830'),
      can(1.15, 2.35, -1.45, '#c7fff6'),
      crate(0, 2.86, -1.45, 2.6, 0.24, 0.78),
      can(-0.62, 3.37, -1.45, '#c7fff6'),
      can(0.62, 3.37, -1.45, '#ffd8d0'),
    ],
    pinata: {
      anchorX: 0.2,
      anchorY: 5.35,
      anchorZ: -0.95,
      ropeLength: 1.4,
      swingAmp: 0.56,
      swingSpeed: 1.75,
      phase: 1.1,
    },
  },
  {
    id: 'castelo-de-pacoca',
    name: 'Castelo de Paçoca',
    shortName: 'Castelo Paçoca',
    subtitle: 'Quebre os flancos e abra o forte!',
    ammoQueue: ['pipoca', 'rojao', 'espiga', 'pipoca', 'espiga'],
    windX: -0.65,
    blocks: [
      // Front sentry lantern on low crate
      crate(0, 0.42, -0.25, 0.9, 0.84, 0.82),
      lantern(0, 1.25, -0.25, '#ff8d29'),
      // Left bastion
      crate(-1.75, 0.42, -1.3),
      can(-1.75, 1.23, -1.3, '#ffffff'),
      can(-1.75, 2.01, -1.3, '#fff0b3'),
      // Right bastion
      crate(1.75, 0.42, -1.3),
      can(1.75, 1.23, -1.3, '#c7fff6'),
      can(1.75, 2.01, -1.3, '#ffd8d0'),
      // Inner keep with dual barrels
      barrel(-0.62, 0.42, -1.75),
      barrel(0.62, 0.42, -1.75),
      crate(0, 0.98, -1.75, 2.35, 0.28, 0.86),
      can(-0.65, 1.51, -1.75, '#fff0b3'),
      can(0.65, 1.51, -1.75, '#c7fff6'),
      crate(0, 2.02, -1.75, 1.85, 0.24, 0.78),
      lantern(0, 2.55, -1.75, '#ff5c5c'),
    ],
    pinata: {
      anchorX: -0.25,
      anchorY: 5.3,
      anchorZ: -1.1,
      ropeLength: 1.42,
      swingAmp: 0.62,
      swingSpeed: 1.9,
      phase: 2.0,
    },
  },
  {
    id: 'ponte-das-lanternas',
    name: 'Ponte das Lanternas',
    shortName: 'Ponte Lanternas',
    subtitle: 'Toque no ar com a Pipoca Tripla!',
    ammoQueue: ['pipoca', 'pipoca', 'rojao', 'espiga', 'rojao'],
    windX: 0.85,
    blocks: [
      // Front bridge pier
      crate(0, 0.42, -0.25, 0.9, 0.84, 0.82),
      can(0, 1.23, -0.25, '#c7fff6'),
      // Wide suspended shelf of lanterns & cans
      crate(-2.1, 0.42, -1.45),
      crate(0, 0.42, -1.45),
      crate(2.1, 0.42, -1.45),
      crate(-1.05, 0.98, -1.45, 2.3, 0.28, 0.84),
      crate(1.05, 0.98, -1.45, 2.3, 0.28, 0.84),
      lantern(-2.0, 1.53, -1.45, '#ffb830'),
      can(-1.0, 1.51, -1.45, '#ffffff'),
      barrel(0, 1.54, -1.45),
      can(1.0, 1.51, -1.45, '#c7fff6'),
      lantern(2.0, 1.53, -1.45, '#ff8d29'),
      crate(0, 2.08, -1.45, 2.2, 0.24, 0.78),
      can(-0.55, 2.59, -1.45, '#fff0b3'),
      can(0.55, 2.59, -1.45, '#ffd8d0'),
    ],
    pinata: {
      anchorX: 0,
      anchorY: 5.4,
      anchorZ: -0.95,
      ropeLength: 1.45,
      swingAmp: 0.68,
      swingSpeed: 2.05,
      phase: 0.8,
    },
  },
  {
    id: 'grande-quermesse',
    name: 'Grande Quermesse',
    shortName: 'Grande Festa',
    subtitle: 'Torre final da noite de São João!',
    ammoQueue: ['rojao', 'pipoca', 'espiga', 'rojao', 'pipoca', 'espiga'],
    windX: -1.05,
    blocks: [
      // Front lead stack
      crate(0, 0.42, -0.25, 0.92, 0.84, 0.84),
      can(0, 1.23, -0.25, '#ffffff'),
      // Left tower
      crate(-1.85, 0.42, -1.4),
      barrel(-1.85, 1.26, -1.4),
      lantern(-1.85, 2.09, -1.4, '#ffb830'),
      // Right tower
      crate(1.85, 0.42, -1.4),
      barrel(1.85, 1.26, -1.4),
      lantern(1.85, 2.09, -1.4, '#18b8a4'),
      // Grand center spire
      crate(-0.78, 0.42, -1.8),
      crate(0.78, 0.42, -1.8),
      crate(0, 0.98, -1.8, 2.3, 0.28, 0.86),
      can(-0.68, 1.51, -1.8, '#fff0b3'),
      can(0, 1.51, -1.8, '#ffffff'),
      can(0.68, 1.51, -1.8, '#c7fff6'),
      crate(0, 2.02, -1.8, 1.95, 0.24, 0.82),
      lantern(0, 2.55, -1.8, '#ff5c5c'),
    ],
    pinata: {
      anchorX: 0,
      anchorY: 5.5,
      anchorZ: -1.05,
      ropeLength: 1.48,
      swingAmp: 0.72,
      swingSpeed: 2.2,
      phase: 1.5,
    },
  },
];

export const DAILY_STAGE_COUNT = 5;

export function createStagePlan(mode: 'normal' | 'daily', seed: number, stageIndex: number): StageBlueprint {
  const safeIndex = Math.max(1, Math.floor(stageIndex));
  if (mode === 'daily') {
    const rng = createMulberry32(seed ^ 0x5f3759df);
    const order = shuffleSeeded([0, 1, 2, 3, 4], rng);
    const pickIdx = order[(safeIndex - 1) % order.length];
    const base = AUTHORED_STAGES[pickIdx];
    const stageRng = createMulberry32((seed + safeIndex * 7919) >>> 0);
    const windSign = stageRng() < 0.5 ? -1 : 1;
    const windMag = Number((0.25 + stageRng() * 1.15).toFixed(2));
    const mirror = stageRng() < 0.5 ? 1 : -1;
    const phase = Number((stageRng() * Math.PI * 2).toFixed(2));
    return {
      ...base,
      index: safeIndex,
      windX: Number((windSign * windMag).toFixed(2)),
      blocks: base.blocks.map((b) => ({
        ...b,
        x: Number((b.x * mirror).toFixed(3)),
      })),
      pinata: {
        ...base.pinata,
        anchorX: Number((base.pinata.anchorX * mirror).toFixed(3)),
        phase,
      },
    };
  }

  const loopTier = Math.floor((safeIndex - 1) / AUTHORED_STAGES.length);
  const base = AUTHORED_STAGES[(safeIndex - 1) % AUTHORED_STAGES.length];
  const mirror = loopTier % 2 === 1 ? -1 : 1;
  const extraWind = loopTier === 0 ? 0 : (loopTier % 2 === 0 ? 1 : -1) * Math.min(1.1, loopTier * 0.35);

  return {
    ...base,
    index: safeIndex,
    name: loopTier === 0 ? base.name : `${base.name} +${loopTier}`,
    shortName: loopTier === 0 ? base.shortName : `${base.shortName}+${loopTier}`,
    windX: Number((base.windX * mirror + extraWind).toFixed(2)),
    blocks: base.blocks.map((b) => ({
      ...b,
      x: Number((b.x * mirror).toFixed(3)),
    })),
    pinata: {
      ...base.pinata,
      anchorX: Number((base.pinata.anchorX * mirror).toFixed(3)),
      swingSpeed: Number((base.pinata.swingSpeed + loopTier * 0.22).toFixed(2)),
    },
  };
}
