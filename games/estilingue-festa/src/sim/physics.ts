import {
  AMMO_SPECS,
  type AmmoKind,
  type BlockBlueprint,
  type BlockKind,
  type PinataBlueprint,
} from './stages';

export const SLING_ORIGIN = { x: 0, y: 1.45, z: 3.6 } as const;
export const GRAVITY = -22;
export const MIN_LAUNCH_SPEED = 13.5;
export const MAX_LAUNCH_SPEED = 27.5;
export const AIM_YAW_MIN = -0.54;
export const AIM_YAW_MAX = 0.54;
export const AIM_PITCH_MIN = 0.04;
export const AIM_PITCH_MAX = 0.68;
export const COUNTER_HALF_W = 4.6;
export const COUNTER_MIN_Z = -3.8;
export const COUNTER_MAX_Z = 1.6;
export const PINATA_RADIUS = 0.58;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AimState {
  yaw: number;
  pitch: number;
  power: number;
}

export interface ProjectileEntity {
  id: number;
  kind: AmmoKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  mass: number;
  age: number;
  active: boolean;
  specialUsed: boolean;
  isSubmunition: boolean;
  spinX: number;
  spinY: number;
}

export interface BlockEntity {
  id: number;
  kind: BlockKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sx: number;
  sy: number;
  sz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  angVx: number;
  angVz: number;
  hp: number;
  maxHp: number;
  tint: string;
  knocked: boolean;
  scored: boolean;
  destroyed: boolean;
  resting: boolean;
  spawnY: number;
}

export interface PinataEntity {
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  ropeLength: number;
  swingAmp: number;
  swingSpeed: number;
  phase: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  popped: boolean;
}

export type PhysicsEvent =
  | { type: 'impact'; kind: BlockKind; x: number; y: number; z: number; intensity: number; blockId: number }
  | { type: 'knockdown'; kind: BlockKind; x: number; y: number; z: number; points: number; blockId: number }
  | { type: 'explosion'; x: number; y: number; z: number; radius: number; source: 'barrel' | 'rojao' }
  | { type: 'special'; kind: AmmoKind; x: number; y: number; z: number }
  | { type: 'pinata-pop'; x: number; y: number; z: number; points: number };

export function clampAim(aim: AimState): AimState {
  return {
    yaw: Math.max(AIM_YAW_MIN, Math.min(AIM_YAW_MAX, Number.isFinite(aim.yaw) ? aim.yaw : 0)),
    pitch: Math.max(AIM_PITCH_MIN, Math.min(AIM_PITCH_MAX, Number.isFinite(aim.pitch) ? aim.pitch : 0.1)),
    power: Math.max(0.35, Math.min(1, Number.isFinite(aim.power) ? aim.power : 0.9)),
  };
}

export function computeLaunchVelocity(aim: AimState): Vec3 {
  const safe = clampAim(aim);
  const speed = MIN_LAUNCH_SPEED + (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED) * safe.power;
  const cosP = Math.cos(safe.pitch);
  return {
    x: Math.sin(safe.yaw) * cosP * speed,
    y: Math.sin(safe.pitch) * speed,
    z: -Math.cos(safe.yaw) * cosP * speed,
  };
}

export function computeTrajectoryPreview(aim: AimState, windX: number, count = 16, stepSec = 0.045): Vec3[] {
  const v = computeLaunchVelocity(aim);
  const pts: Vec3[] = [];
  for (let i = 1; i <= count; i++) {
    const t = i * stepSec;
    const x = SLING_ORIGIN.x + v.x * t + 0.5 * windX * t * t;
    const y = SLING_ORIGIN.y + v.y * t + 0.5 * GRAVITY * t * t;
    const z = SLING_ORIGIN.z + v.z * t;
    pts.push({ x, y, z });
    if (y < -0.25) break;
  }
  return pts;
}

export function createBlockEntities(blueprints: readonly BlockBlueprint[]): BlockEntity[] {
  return blueprints.map((bp, i) => {
    const maxHp = bp.kind === 'crate' ? 2 : 1;
    const defaultTint =
      bp.kind === 'can'
        ? '#e8453c'
        : bp.kind === 'lantern'
          ? '#ffb830'
          : bp.kind === 'barrel'
            ? '#d9322c'
            : '#c67c41';
    return {
      id: i + 1,
      kind: bp.kind,
      x: bp.x,
      y: bp.y,
      z: bp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      sx: bp.sx,
      sy: bp.sy,
      sz: bp.sz,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      angVx: 0,
      angVz: 0,
      hp: maxHp,
      maxHp,
      tint: bp.tint ?? defaultTint,
      knocked: false,
      scored: false,
      destroyed: false,
      resting: true,
      spawnY: bp.y,
    };
  });
}

export function createPinataEntity(bp: PinataBlueprint, elapsedSec = 0): PinataEntity {
  const entity: PinataEntity = {
    ...bp,
    x: bp.anchorX,
    y: bp.anchorY - bp.ropeLength,
    z: bp.anchorZ,
    angle: 0,
    popped: false,
  };
  updatePinataPose(entity, elapsedSec);
  return entity;
}

export function updatePinataPose(pinata: PinataEntity, elapsedSec: number): void {
  if (pinata.popped) return;
  const angle = Math.sin(elapsedSec * pinata.swingSpeed + pinata.phase) * pinata.swingAmp;
  pinata.angle = angle;
  pinata.x = pinata.anchorX + Math.sin(angle) * pinata.ropeLength;
  pinata.y = pinata.anchorY - Math.cos(angle) * pinata.ropeLength;
  pinata.z = pinata.anchorZ;
}

export function isPrimaryTarget(kind: BlockKind): boolean {
  return kind === 'can' || kind === 'lantern';
}

export function getBlockPoints(kind: BlockKind): number {
  switch (kind) {
    case 'can':
      return 250;
    case 'lantern':
      return 350;
    case 'barrel':
      return 300;
    case 'crate':
      return 100;
  }
}

export function createProjectile(id: number, kind: AmmoKind, aim: AimState): ProjectileEntity {
  const spec = AMMO_SPECS[kind];
  const v = computeLaunchVelocity(aim);
  return {
    id,
    kind,
    x: SLING_ORIGIN.x,
    y: SLING_ORIGIN.y,
    z: SLING_ORIGIN.z,
    vx: v.x,
    vy: v.y,
    vz: v.z,
    radius: spec.radius,
    mass: spec.mass,
    age: 0,
    active: true,
    specialUsed: false,
    isSubmunition: false,
    spinX: 0,
    spinY: 0,
  };
}

export function applyRadialExplosion(
  originX: number,
  originY: number,
  originZ: number,
  radius: number,
  strength: number,
  blocks: BlockEntity[],
  pinata: PinataEntity,
  events: PhysicsEvent[],
  source: 'barrel' | 'rojao',
  depth = 0,
): void {
  events.push({ type: 'explosion', x: originX, y: originY, z: originZ, radius, source });
  const chainedBarrels: BlockEntity[] = [];

  for (const b of blocks) {
    if (b.destroyed) continue;
    const dx = b.x - originX;
    const dy = b.y - originY;
    const dz = b.z - originZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > radius) continue;

    const falloff = Math.max(0.25, 1 - dist / radius);
    const inv = dist > 0.001 ? 1 / dist : 0;
    const nx = dist > 0.001 ? dx * inv : 0.3;
    const ny = dist > 0.001 ? Math.max(0.35, dy * inv + 0.4) : 0.9;
    const nz = dist > 0.001 ? dz * inv : -0.6;

    const impulse = strength * falloff;
    b.resting = false;
    b.vx += nx * impulse;
    b.vy += ny * impulse * 0.85;
    b.vz += nz * impulse;
    b.angVx += (ny * 3.8 + nz * 3.2) * falloff;
    b.angVz += -nx * 4.2 * falloff;
    b.hp = Math.max(0, b.hp - (falloff > 0.45 ? 2 : 1));

    if (b.kind === 'barrel' && !b.knocked && depth < 3) {
      b.knocked = true;
      b.destroyed = true;
      chainedBarrels.push(b);
      if (!b.scored) {
        b.scored = true;
        events.push({
          type: 'knockdown',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          points: getBlockPoints(b.kind),
          blockId: b.id,
        });
      }
    } else if (b.kind === 'lantern' && b.hp <= 0 && !b.knocked) {
      b.knocked = true;
      b.destroyed = true;
      if (!b.scored) {
        b.scored = true;
        events.push({
          type: 'knockdown',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          points: getBlockPoints(b.kind),
          blockId: b.id,
        });
      }
    } else if (b.kind === 'crate' && b.hp <= 0) {
      b.knocked = true;
      b.destroyed = true;
      if (!b.scored) {
        b.scored = true;
        events.push({
          type: 'knockdown',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          points: getBlockPoints(b.kind),
          blockId: b.id,
        });
      }
    } else if (b.kind === 'can' && falloff >= 0.35 && !b.knocked) {
      b.knocked = true;
      if (!b.scored) {
        b.scored = true;
        events.push({
          type: 'knockdown',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          points: getBlockPoints(b.kind),
          blockId: b.id,
        });
      }
    }
  }

  if (!pinata.popped) {
    const pDist = Math.hypot(pinata.x - originX, pinata.y - originY, pinata.z - originZ);
    if (pDist <= radius + PINATA_RADIUS * 0.8) {
      popPinata(pinata, blocks, events);
    }
  }

  for (const barrelBlock of chainedBarrels) {
    applyRadialExplosion(
      barrelBlock.x,
      barrelBlock.y,
      barrelBlock.z,
      3.25,
      11.5,
      blocks,
      pinata,
      events,
      'barrel',
      depth + 1,
    );
  }
}

export function popPinata(pinata: PinataEntity, blocks: BlockEntity[], events: PhysicsEvent[]): void {
  if (pinata.popped) return;
  pinata.popped = true;
  events.push({ type: 'pinata-pop', x: pinata.x, y: pinata.y, z: pinata.z, points: 750 });

  // Celebratory confetti rain impulse jostles top-tier cans directly beneath the piñata
  for (const b of blocks) {
    if (b.destroyed || b.knocked) continue;
    const horiz = Math.hypot(b.x - pinata.x, b.z - pinata.z);
    if (horiz < 1.9 && b.y > 1.1) {
      b.resting = false;
      b.vx += (b.x >= pinata.x ? 1 : -1) * 2.8;
      b.vy += 1.4;
      b.vz -= 2.2;
      b.angVz += b.x >= pinata.x ? -3.4 : 3.4;
    }
  }
}

export function triggerProjectileSpecial(
  projectiles: ProjectileEntity[],
  nextIdRef: { value: number },
  blocks: BlockEntity[],
  pinata: PinataEntity,
  events: PhysicsEvent[],
): boolean {
  const lead = projectiles.find((p) => p.active && !p.specialUsed && !p.isSubmunition);
  if (!lead) return false;
  lead.specialUsed = true;
  events.push({ type: 'special', kind: lead.kind, x: lead.x, y: lead.y, z: lead.z });

  if (lead.kind === 'espiga') {
    lead.vy = -19.5;
    lead.vx *= 0.45;
    lead.vz *= 0.55;
    lead.mass = 2.55;
    return true;
  }

  if (lead.kind === 'pipoca') {
    const speed = Math.max(12, Math.hypot(lead.vx, lead.vz));
    const baseYaw = Math.atan2(lead.vx, -lead.vz);
    for (const deltaYaw of [-0.22, 0.22]) {
      const yaw = baseYaw + deltaYaw;
      projectiles.push({
        id: nextIdRef.value++,
        kind: 'pipoca',
        x: lead.x,
        y: lead.y + 0.08,
        z: lead.z,
        vx: Math.sin(yaw) * speed,
        vy: Math.max(lead.vy + 1.8, 1.6),
        vz: -Math.cos(yaw) * speed,
        radius: lead.radius * 0.9,
        mass: 0.9,
        age: lead.age,
        active: true,
        specialUsed: true,
        isSubmunition: true,
        spinX: lead.spinX,
        spinY: lead.spinY,
      });
    }
    lead.vy = Math.max(lead.vy + 1.2, 0.8);
    return true;
  }

  if (lead.kind === 'rojao') {
    applyRadialExplosion(lead.x, lead.y, lead.z, 2.85, 10.5, blocks, pinata, events, 'rojao');
    lead.active = false;
    return true;
  }

  return false;
}

function sphereHitsBox(px: number, py: number, pz: number, r: number, b: BlockEntity): boolean {
  const hx = b.sx * 0.5;
  const hy = b.sy * 0.5;
  const hz = b.sz * 0.5;
  const cx = Math.max(b.x - hx, Math.min(px, b.x + hx));
  const cy = Math.max(b.y - hy, Math.min(py, b.y + hy));
  const cz = Math.max(b.z - hz, Math.min(pz, b.z + hz));
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz <= r * r;
}

function hasSupportBelow(block: BlockEntity, blocks: readonly BlockEntity[]): boolean {
  const bottom = block.y - block.sy * 0.5;
  if (bottom <= 0.08) {
    return Math.abs(block.x) <= COUNTER_HALF_W && block.z >= COUNTER_MIN_Z && block.z <= COUNTER_MAX_Z;
  }
  for (const other of blocks) {
    if (other.id === block.id || other.destroyed) continue;
    const otherTop = other.y + other.sy * 0.5;
    if (Math.abs(bottom - otherTop) > 0.14) continue;
    const overlapX = Math.abs(block.x - other.x) < (block.sx + other.sx) * 0.48;
    const overlapZ = Math.abs(block.z - other.z) < (block.sz + other.sz) * 0.48;
    if (overlapX && overlapZ) return true;
  }
  return false;
}

export function stepPhysicsWorld(
  dt: number,
  windX: number,
  projectiles: ProjectileEntity[],
  blocks: BlockEntity[],
  pinata: PinataEntity,
  elapsedSec: number,
): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  updatePinataPose(pinata, elapsedSec);

  // 1. Integrate projectiles in 2 substeps to prevent high-speed tunneling
  const subSteps = 2;
  const subDt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    for (const p of projectiles) {
      if (!p.active) continue;
      p.age += subDt;
      p.vx += windX * subDt;
      p.vy += GRAVITY * subDt;
      p.x += p.vx * subDt;
      p.y += p.vy * subDt;
      p.z += p.vz * subDt;
      p.spinX += p.vz * subDt * 1.2;
      p.spinY += p.vx * subDt * 1.1;

      // Check swinging piñata hit
      if (!pinata.popped) {
        const pd = Math.hypot(p.x - pinata.x, p.y - pinata.y, p.z - pinata.z);
        if (pd <= p.radius + PINATA_RADIUS) {
          popPinata(pinata, blocks, events);
          p.vx *= 0.6;
          p.vy = Math.min(p.vy, 1.5);
          p.vz *= 0.6;
        }
      }

      // Check block collisions
      for (const b of blocks) {
        if (b.destroyed) continue;
        if (!sphereHitsBox(p.x, p.y, p.z, p.radius, b)) continue;

        const speed = Math.hypot(p.vx, p.vy, p.vz);
        const energy = speed * p.mass;
        events.push({
          type: 'impact',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          intensity: Math.min(1, energy / 24),
          blockId: b.id,
        });

        if (p.kind === 'rojao' && !p.specialUsed) {
          p.specialUsed = true;
          applyRadialExplosion(p.x, p.y, p.z, 2.85, 10.5, blocks, pinata, events, 'rojao');
          p.active = false;
          break;
        }

        if (b.kind === 'barrel') {
          b.hp = 0;
          b.knocked = true;
          b.destroyed = true;
          if (!b.scored) {
            b.scored = true;
            events.push({
              type: 'knockdown',
              kind: 'barrel',
              x: b.x,
              y: b.y,
              z: b.z,
              points: getBlockPoints('barrel'),
              blockId: b.id,
            });
          }
          applyRadialExplosion(b.x, b.y, b.z, 3.25, 11.5, blocks, pinata, events, 'barrel');
          p.active = false;
          break;
        }

        // Apply crisp impulse to hit block
        const pushScale = (0.48 * p.mass) / (b.kind === 'crate' ? 1.15 : 0.72);
        b.resting = false;
        b.vx += p.vx * pushScale;
        b.vy += Math.max(2.0, p.vy * 0.25 + 2.4);
        b.vz += p.vz * pushScale;
        const offsetX = p.x - b.x;
        b.angVx += -Math.sign(p.vz || -1) * (4.2 + speed * 0.14);
        b.angVz += -offsetX * 5.2;

        const dmg = energy > 14 ? 2 : 1;
        b.hp = Math.max(0, b.hp - dmg);

        if (b.kind === 'lantern' && b.hp <= 0) {
          b.knocked = true;
          b.destroyed = true;
          if (!b.scored) {
            b.scored = true;
            events.push({
              type: 'knockdown',
              kind: 'lantern',
              x: b.x,
              y: b.y,
              z: b.z,
              points: getBlockPoints('lantern'),
              blockId: b.id,
            });
          }
        } else if (b.kind === 'can') {
          // Direct hit knocks a lightweight painted tin can decisively
          b.knocked = true;
          if (!b.scored) {
            b.scored = true;
            events.push({
              type: 'knockdown',
              kind: 'can',
              x: b.x,
              y: b.y,
              z: b.z,
              points: getBlockPoints('can'),
              blockId: b.id,
            });
          }
        } else if (b.kind === 'crate' && b.hp <= 0) {
          b.knocked = true;
          b.destroyed = true;
          if (!b.scored) {
            b.scored = true;
            events.push({
              type: 'knockdown',
              kind: 'crate',
              x: b.x,
              y: b.y,
              z: b.z,
              points: getBlockPoints('crate'),
              blockId: b.id,
            });
          }
        }

        // Deflect / slow projectile realistically so heavy Espiga punches through cans
        const retain = b.kind === 'crate' ? 0.28 : 0.62;
        p.vx *= retain;
        p.vy = Math.max(p.vy * 0.35, -6);
        p.vz *= retain;
        if (Math.hypot(p.vx, p.vy, p.vz) < 2.2) {
          p.active = false;
          break;
        }
      }

      // Counter bounce / out-of-bounds cleanup
      if (
        p.active &&
        p.y - p.radius <= 0 &&
        Math.abs(p.x) <= COUNTER_HALF_W &&
        p.z >= COUNTER_MIN_Z &&
        p.z <= COUNTER_MAX_Z
      ) {
        p.y = p.radius;
        if (Math.abs(p.vy) > 3.2) {
          p.vy = -p.vy * 0.38;
          p.vx *= 0.72;
          p.vz *= 0.72;
        } else {
          p.vy = 0;
          p.vx *= 0.85;
          p.vz *= 0.85;
        }
      }

      if (p.age > 3.2 || p.y < -4.2 || p.z < -10.5 || Math.abs(p.x) > 9.5) {
        p.active = false;
      }
    }
  }

  // 2. Wake unsupported blocks and integrate tumbling blocks
  for (const b of blocks) {
    if (b.destroyed) continue;
    if (b.resting && !hasSupportBelow(b, blocks)) {
      b.resting = false;
      b.vy -= 0.4;
      b.angVz += (b.x >= 0 ? -1 : 1) * 1.4;
    }
  }

  for (const b of blocks) {
    if (b.destroyed || b.resting) continue;

    b.vy += GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.rotX += b.angVx * dt;
    b.rotZ += b.angVz * dt;

    // Countertop collision
    const onCounter = Math.abs(b.x) <= COUNTER_HALF_W && b.z >= COUNTER_MIN_Z && b.z <= COUNTER_MAX_Z;
    const minY = b.sy * 0.5;
    if (onCounter && b.y < minY) {
      const impactSpeed = Math.abs(b.vy);
      b.y = minY;
      b.vy = impactSpeed > 3.0 ? impactSpeed * 0.25 : 0;
      b.vx *= 0.78;
      b.vz *= 0.78;
      b.angVx *= 0.82;
      b.angVz *= 0.82;

      if (impactSpeed > 5.8) {
        b.hp = Math.max(0, b.hp - 1);
        events.push({
          type: 'impact',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          intensity: Math.min(1, impactSpeed / 12),
          blockId: b.id,
        });
        if (b.kind === 'barrel' && !b.knocked) {
          b.knocked = true;
          b.destroyed = true;
          if (!b.scored) {
            b.scored = true;
            events.push({
              type: 'knockdown',
              kind: 'barrel',
              x: b.x,
              y: b.y,
              z: b.z,
              points: getBlockPoints('barrel'),
              blockId: b.id,
            });
          }
          applyRadialExplosion(b.x, b.y, b.z, 3.25, 11.5, blocks, pinata, events, 'barrel');
          continue;
        }
        if (b.kind === 'lantern' && b.hp <= 0) {
          b.knocked = true;
          b.destroyed = true;
          if (!b.scored) {
            b.scored = true;
            events.push({
              type: 'knockdown',
              kind: 'lantern',
              x: b.x,
              y: b.y,
              z: b.z,
              points: getBlockPoints('lantern'),
              blockId: b.id,
            });
          }
          continue;
        }
      }
    }

    // Domino block-to-block bumping
    for (const other of blocks) {
      if (other.id === b.id || other.destroyed) continue;
      const dx = other.x - b.x;
      const dy = other.y - b.y;
      const dz = other.z - b.z;
      const overlapX = (b.sx + other.sx) * 0.46 - Math.abs(dx);
      const overlapY = (b.sy + other.sy) * 0.46 - Math.abs(dy);
      const overlapZ = (b.sz + other.sz) * 0.46 - Math.abs(dz);
      if (overlapX > 0 && overlapY > 0 && overlapZ > 0) {
        const relSpeed = Math.hypot(b.vx - other.vx, b.vy - other.vy, b.vz - other.vz);
        if (relSpeed > 1.4) {
          other.resting = false;
          other.vx += b.vx * 0.42;
          other.vy += Math.max(0.6, Math.abs(b.vy) * 0.25);
          other.vz += b.vz * 0.42;
          other.angVz += dx >= 0 ? -2.2 : 2.2;
          b.vx *= 0.65;
          b.vz *= 0.65;

          if (other.kind === 'barrel' && relSpeed > 4.2 && !other.knocked) {
            other.knocked = true;
            other.destroyed = true;
            if (!other.scored) {
              other.scored = true;
              events.push({
                type: 'knockdown',
                kind: 'barrel',
                x: other.x,
                y: other.y,
                z: other.z,
                points: getBlockPoints('barrel'),
                blockId: other.id,
              });
            }
            applyRadialExplosion(other.x, other.y, other.z, 3.25, 11.5, blocks, pinata, events, 'barrel');
            if (b.destroyed) break;
          }
        }
      }
    }

    // Detect knockdown by topple tilt, drop height, or falling off counter
    const tilt = Math.max(Math.abs(b.rotX), Math.abs(b.rotZ));
    const fellOff = b.y < -0.25;
    const droppedFar = b.spawnY - b.y > 0.68 && Math.abs(b.vy) < 1.2 && onCounter;
    if (!b.knocked && (tilt >= 0.56 || fellOff || droppedFar)) {
      b.knocked = true;
      if (b.kind === 'lantern') {
        b.destroyed = true;
      }
    }

    if (b.knocked && !b.scored) {
      b.scored = true;
      events.push({
        type: 'knockdown',
        kind: b.kind,
        x: b.x,
        y: b.y,
        z: b.z,
        points: getBlockPoints(b.kind),
        blockId: b.id,
      });
    }

    if (b.y < -5.5 || Math.abs(b.x) > 10 || Math.abs(b.z) > 10) {
      b.knocked = true;
      b.destroyed = true;
      if (!b.scored) {
        b.scored = true;
        events.push({
          type: 'knockdown',
          kind: b.kind,
          x: b.x,
          y: b.y,
          z: b.z,
          points: getBlockPoints(b.kind),
          blockId: b.id,
        });
      }
    }
  }

  return events;
}
