import { Canvas, useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { QuermesseSim, SimEvent } from '../sim/gameSim';
import { SLING_ORIGIN } from '../sim/physics';
import type { AmmoKind } from '../sim/stages';

export interface StageFxState {
  shake: number;
  hitstop: number;
  flash: number;
  shockwave: number;
  shockX: number;
  shockY: number;
  shockZ: number;
  shockColor: number;
}

export function createStageFxState(): StageFxState {
  return {
    shake: 0,
    hitstop: 0,
    flash: 0,
    shockwave: 0,
    shockX: 0,
    shockY: -20,
    shockZ: 0,
    shockColor: 0xffb830,
  };
}

interface TexturePack {
  wood: THREE.Texture;
  tin: THREE.Texture;
  crate: THREE.Texture;
  straw: THREE.Texture;
  pinata: THREE.Texture;
  backdrop: THREE.Texture;
}

function detectSoftwareGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const renderer = String(gl.getParameter(gl.RENDERER) || '');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoft = /swiftshader|llvmpipe|software|mesa offscreen|angle.*swiftshader/i.test(
      `${renderer} ${unmasked}`,
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSoft;
  } catch {
    return false;
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

let sharedTextures: TexturePack | null = null;
let textureRefCount = 0;
let textureDisposeTimer: ReturnType<typeof setTimeout> | null = null;

function acquireTexturePack(): TexturePack {
  if (textureDisposeTimer) {
    clearTimeout(textureDisposeTimer);
    textureDisposeTimer = null;
  }
  textureRefCount += 1;
  if (sharedTextures) return sharedTextures;

  const loader = new THREE.TextureLoader();
  const load = (url: string, repX: number, repY: number, repeat = true) => {
    const t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
    } else {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
    }
    t.anisotropy = 4;
    return t;
  };

  sharedTextures = {
    wood: load('./assets/wood-planks.webp', 2, 1, true),
    tin: load('./assets/painted-tin.webp', 1, 1, true),
    crate: load('./assets/crate-wood.webp', 1, 1, false),
    straw: load('./assets/straw-ground.webp', 4, 2, true),
    pinata: load('./assets/pinata-texture.webp', 1, 1, true),
    backdrop: load('./assets/booth-backdrop.webp', 1, 1, false),
  };
  return sharedTextures;
}

function releaseTexturePack(): void {
  textureRefCount = Math.max(0, textureRefCount - 1);
  if (textureRefCount === 0 && sharedTextures) {
    const pack = sharedTextures;
    textureDisposeTimer = setTimeout(() => {
      if (textureRefCount === 0 && sharedTextures === pack) {
        pack.wood.dispose();
        pack.tin.dispose();
        pack.crate.dispose();
        pack.straw.dispose();
        pack.pinata.dispose();
        pack.backdrop.dispose();
        sharedTextures = null;
      }
    }, 300);
  }
}

// Module-level scratch objects & helpers (ZERO hot-loop allocations per three-r3f-rapier)
const SCRATCH_OBJ = new THREE.Object3D();
const SCRATCH_COLOR = new THREE.Color();
const SCRATCH_VEC_A = new THREE.Vector3();
const SCRATCH_VEC_B = new THREE.Vector3();
const SCRATCH_MID = new THREE.Vector3();
const SCRATCH_UP = new THREE.Vector3(0, 1, 0);
const SCRATCH_QUAT = new THREE.Quaternion();
const COLLECTED_EVENTS: SimEvent[] = [];

const MAX_BLOCKS = 24;
const MAX_BARRELS = 8;
const MAX_LANTERNS = 10;
const MAX_PARTICLES = 72;
const MAX_TRAJ_DOTS = 16;
const MAX_PROJECTILES = 4;
const MAX_RAPIER_DEBRIS = 16;

interface ConfettiParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  scale: number;
  life: number;
  maxLife: number;
  colorHex: number;
}

const CONFETTI_PALETTE = [0xffb830, 0xe8453c, 0x18b8a4, 0xf2649d, 0xfff0b3];

interface RapierDebrisRuntime {
  world: import('@dimforge/rapier3d-compat').World;
  bodies: import('@dimforge/rapier3d-compat').RigidBody[];
  colors: number[];
  activeSec: number;
  dispose: () => void;
}

function makeParticlePool(): ConfettiParticle[] {
  return Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: -30,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    vrx: 0,
    vry: 0,
    scale: 0.12,
    life: 0,
    maxLife: 1,
    colorHex: 0xffb830,
  }));
}

function updateBandTransform(
  mesh: THREE.Mesh | null,
  forkX: number,
  pouchX: number,
  pouchY: number,
  pouchZ: number,
): void {
  if (!mesh) return;
  SCRATCH_VEC_A.set(SLING_ORIGIN.x + forkX, SLING_ORIGIN.y + 0.34, SLING_ORIGIN.z - 0.08);
  SCRATCH_VEC_B.set(pouchX, pouchY, pouchZ);
  SCRATCH_MID.copy(SCRATCH_VEC_A).add(SCRATCH_VEC_B).multiplyScalar(0.5);
  mesh.position.copy(SCRATCH_MID);
  const len = Math.max(0.08, SCRATCH_VEC_A.distanceTo(SCRATCH_VEC_B));
  mesh.scale.set(1, len, 1);
  SCRATCH_VEC_B.sub(SCRATCH_VEC_A).normalize();
  SCRATCH_QUAT.setFromUnitVectors(SCRATCH_UP, SCRATCH_VEC_B);
  mesh.quaternion.copy(SCRATCH_QUAT);
}

function hideInstancedTail(mesh: THREE.InstancedMesh | null, start: number, maxCount: number): void {
  if (!mesh) return;
  for (let i = start; i < maxCount; i++) {
    SCRATCH_OBJ.position.set(0, -40, 0);
    SCRATCH_OBJ.rotation.set(0, 0, 0);
    SCRATCH_OBJ.scale.setScalar(0.0001);
    SCRATCH_OBJ.updateMatrix();
    mesh.setMatrixAt(i, SCRATCH_OBJ.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

interface FlagSpec {
  x: number;
  y: number;
  z: number;
  color: number;
  phase: number;
}

const FLAG_SPECS: readonly FlagSpec[] = (() => {
  const items: FlagSpec[] = [];
  const palette = [0xe8453c, 0xffb830, 0x18b8a4, 0xf2649d, 0xff8d29];
  // Main booth bunting (15 flags)
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const x = -5.4 + t * 10.8;
    const sag = Math.sin(t * Math.PI) * 0.62;
    items.push({ x, y: 5.55 - sag, z: -2.85, color: palette[i % palette.length], phase: i * 0.55 });
  }
  // Flanking left & right fairground bunting (8 flags filling desktop widescreen)
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const sag = Math.sin(t * Math.PI) * 0.36;
    items.push({
      x: -8.6 + t * 3.6,
      y: 5.2 - sag,
      z: -3.2,
      color: palette[(i + 1) % palette.length],
      phase: i * 0.7,
    });
    items.push({
      x: 5.0 + t * 3.6,
      y: 5.2 - sag,
      z: -3.2,
      color: palette[(i + 3) % palette.length],
      phase: i * 0.7 + 1.2,
    });
  }
  return items;
})();

const SIDE_CRATE_POSITIONS: readonly [number, number, number, number][] = [
  [-6.2, 0.45, -1.6, 0.14],
  [-6.5, 1.32, -1.7, -0.08],
  [-5.7, 0.45, -0.5, -0.22],
  [6.2, 0.45, -1.6, -0.14],
  [6.5, 1.32, -1.7, 0.11],
  [5.7, 0.45, -0.5, 0.2],
];

/**
 * Renders the 3 unmistakable crafted Festa Junina projectile silhouettes
 * (Espiga corn cob with husk, fluffy triple-puff Pipoca, striped Rojão rocket with fuse)
 * using shared geometries & materials passed in from parent.
 */
function CraftedProjectileModel({
  kind,
  mats,
}: {
  kind: AmmoKind;
  mats: {
    corn: THREE.Material;
    husk: THREE.Material;
    popcorn: THREE.Material;
    rojaoBody: THREE.Material;
    rojaoStripe: THREE.Material;
    spark: THREE.Material;
  };
}) {
  if (kind === 'espiga') {
    return (
      <group>
        <mesh material={mats.corn}>
          <capsuleGeometry args={[0.17, 0.34, 6, 10]} />
        </mesh>
        <mesh position={[-0.12, -0.18, 0]} rotation={[0, 0, 0.35]} material={mats.husk}>
          <coneGeometry args={[0.12, 0.34, 6]} />
        </mesh>
        <mesh position={[0.12, -0.18, 0]} rotation={[0, 0, -0.35]} material={mats.husk}>
          <coneGeometry args={[0.12, 0.34, 6]} />
        </mesh>
        <mesh position={[0, -0.19, 0.1]} rotation={[0.35, 0, 0]} material={mats.husk}>
          <coneGeometry args={[0.12, 0.32, 6]} />
        </mesh>
      </group>
    );
  }
  if (kind === 'pipoca') {
    return (
      <group>
        <mesh position={[0, 0.08, 0]} material={mats.popcorn}>
          <dodecahedronGeometry args={[0.21, 0]} />
        </mesh>
        <mesh position={[-0.15, -0.06, 0.07]} material={mats.popcorn}>
          <dodecahedronGeometry args={[0.16, 0]} />
        </mesh>
        <mesh position={[0.15, -0.06, -0.05]} material={mats.popcorn}>
          <dodecahedronGeometry args={[0.16, 0]} />
        </mesh>
        <mesh position={[0, -0.14, 0]} material={mats.rojaoBody}>
          <torusGeometry args={[0.14, 0.035, 6, 10]} />
        </mesh>
      </group>
    );
  }
  return (
    <group>
      <mesh material={mats.rojaoBody}>
        <cylinderGeometry args={[0.14, 0.14, 0.42, 10]} />
      </mesh>
      <mesh position={[0, 0.02, 0]} material={mats.rojaoStripe}>
        <cylinderGeometry args={[0.15, 0.15, 0.12, 10]} />
      </mesh>
      <mesh position={[0, 0.3, 0]} material={mats.corn}>
        <coneGeometry args={[0.17, 0.24, 10]} />
      </mesh>
      <mesh position={[0, -0.27, 0]} material={mats.spark}>
        <octahedronGeometry args={[0.1, 0]} />
      </mesh>
    </group>
  );
}

interface InnerStageProps {
  sim: QuermesseSim;
  fxRef: React.MutableRefObject<StageFxState>;
  pendingEventsRef: React.MutableRefObject<SimEvent[]>;
  onSimEvents: (events: SimEvent[]) => void;
  fpsRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  softGL: boolean;
}

function QuermesseWorld({
  sim,
  fxRef,
  pendingEventsRef,
  onSimEvents,
  fpsRef,
  reducedMotion,
  softGL,
}: InnerStageProps) {
  const textures = useMemo(() => acquireTexturePack(), []);

  useEffect(() => {
    return () => releaseTexturePack();
  }, []);

  const lastAspectRef = useRef(-1);

  // Lazy Rapier3D rigid-body debris world (authentic bouncing carnival debris on hardware WebGL)
  const rapierRef = useRef<RapierDebrisRuntime | null>(null);
  const rapierMeshRef = useRef<THREE.InstancedMesh>(null);
  const rapierIdleRef = useRef(true);
  const particlesIdleRef = useRef(true);

  useEffect(() => {
    let cancelled = false;
    if (softGL) return undefined;

    import('@dimforge/rapier3d-compat')
      .then(async (mod) => {
        const RAPIER = mod.default ?? mod;
        await RAPIER.init();
        if (cancelled) return;
        const world = new RAPIER.World({ x: 0, y: -18, z: 0 });
        const floorDesc = RAPIER.ColliderDesc.cuboid(4.8, 0.2, 3.2).setTranslation(0, -0.2, -1.1);
        world.createCollider(floorDesc);

        const bodies: import('@dimforge/rapier3d-compat').RigidBody[] = [];
        const colors: number[] = [];
        for (let i = 0; i < MAX_RAPIER_DEBRIS; i++) {
          const rb = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(0, -25, 0)
              .setLinearDamping(0.35)
              .setAngularDamping(0.3),
          );
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.09, 0.05, 0.09).setRestitution(0.45).setFriction(0.5),
            rb,
          );
          rb.sleep();
          bodies.push(rb);
          colors.push(CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]);
        }

        rapierRef.current = {
          world,
          bodies,
          colors,
          activeSec: 0,
          dispose: () => {
            world.free();
          },
        };
      })
      .catch(() => {
        /* Fallback cleanly to pooled particle bursts if WASM init unavailable */
      });

    return () => {
      cancelled = true;
      rapierRef.current?.dispose();
      rapierRef.current = null;
    };
  }, [softGL]);

  // Pooled scene refs
  const canMeshRef = useRef<THREE.InstancedMesh>(null);
  const crateMeshRef = useRef<THREE.InstancedMesh>(null);
  const barrelMeshRef = useRef<THREE.InstancedMesh>(null);
  const barrelHoopMeshRef = useRef<THREE.InstancedMesh>(null);
  const barrelFuseMeshRef = useRef<THREE.InstancedMesh>(null);
  const lanternMeshRef = useRef<THREE.InstancedMesh>(null);
  const lanternTasselMeshRef = useRef<THREE.InstancedMesh>(null);
  const flagMeshRef = useRef<THREE.InstancedMesh>(null);
  const awningMeshRef = useRef<THREE.InstancedMesh>(null);
  const sideCratesMeshRef = useRef<THREE.InstancedMesh>(null);
  const trajMeshRef = useRef<THREE.InstancedMesh>(null);
  const particleMeshRef = useRef<THREE.InstancedMesh>(null);
  const shockMeshRef = useRef<THREE.Mesh>(null);

  const slingGroupRef = useRef<THREE.Group>(null);
  const bandLeftRef = useRef<THREE.Mesh>(null);
  const bandRightRef = useRef<THREE.Mesh>(null);
  const pouchMeshRef = useRef<THREE.Group>(null);
  const loadedEspigaRef = useRef<THREE.Group>(null);
  const loadedPipocaRef = useRef<THREE.Group>(null);
  const loadedRojaoRef = useRef<THREE.Group>(null);

  const pinataGroupRef = useRef<THREE.Group>(null);
  const pinataRopeRef = useRef<THREE.Mesh>(null);

  // Flying projectile groups (4 pooled slots, each containing espiga/pipoca/rojao child toggles)
  const projGroupRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const projEspigaRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const projPipocaRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const projRojaoRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);

  const particlesRef = useRef<ConfettiParticle[]>(makeParticlePool());
  const particleCursorRef = useRef(0);
  const accumulatorRef = useRef(0);
  const fpsAccRef = useRef({ frames: 0, elapsed: 0 });
  const simTimeRef = useRef(0);

  // Precomputed geometries/materials disposed on unmount
  const geometries = useMemo(
    () => ({
      can: new THREE.CylinderGeometry(0.31, 0.31, 0.78, 16),
      crate: new THREE.BoxGeometry(1, 1, 1),
      barrel: new THREE.CylinderGeometry(0.38, 0.36, 0.84, 16),
      barrelHoop: new THREE.TorusGeometry(0.39, 0.045, 6, 16),
      barrelFuse: new THREE.OctahedronGeometry(0.13, 0),
      lantern: new THREE.SphereGeometry(0.36, 10, 8),
      lanternTassel: new THREE.ConeGeometry(0.14, 0.32, 6),
      flag: new THREE.ConeGeometry(0.28, 0.52, 3),
      awning: new THREE.BoxGeometry(1.18, 0.48, 0.85),
      dot: new THREE.SphereGeometry(0.085, 8, 8),
      confetti: new THREE.BoxGeometry(1, 0.25, 1),
      shock: new THREE.RingGeometry(0.25, 0.45, 24),
      band: new THREE.CylinderGeometry(0.046, 0.046, 1, 8),
      starPoint: new THREE.ConeGeometry(0.2, 0.45, 5),
    }),
    [],
  );

  const materials = useMemo(() => {
    const surface = (opts: THREE.MeshStandardMaterialParameters): THREE.Material =>
      softGL
        ? new THREE.MeshLambertMaterial({
            map: opts.map,
            color: opts.color,
            emissive: opts.emissive,
            emissiveIntensity: opts.emissiveIntensity,
          })
        : new THREE.MeshStandardMaterial(opts);

    const woodMat = surface({ map: textures.wood, roughness: 0.76, metalness: 0.05 });
    const strawMat = surface({ map: textures.straw, roughness: 0.86, metalness: 0.02 });
    const tinMat = surface({
      map: textures.tin,
      emissive: '#352214',
      emissiveIntensity: 0.22,
      roughness: 0.32,
      metalness: 0.35,
    });
    const crateMat = surface({ map: textures.crate, roughness: 0.78, metalness: 0.04 });
    const barrelMat = surface({
      color: '#f0392f',
      emissive: '#78140c',
      emissiveIntensity: 0.45,
      roughness: 0.42,
      metalness: 0.22,
    });
    const barrelHoopMat = surface({
      color: '#ffd24d',
      emissive: '#9c6300',
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.65,
    });
    const barrelFuseMat = surface({
      color: '#fff4a3',
      emissive: '#ff8a1f',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const lanternMat = surface({
      color: '#ffe07d',
      emissive: '#ff9624',
      emissiveIntensity: 0.85,
      roughness: 0.35,
      metalness: 0.04,
    });
    const lanternTasselMat = surface({
      color: '#e8453c',
      emissive: '#6e1410',
      emissiveIntensity: 0.3,
      roughness: 0.6,
    });
    const pinataMat = surface({ map: textures.pinata, roughness: 0.6, metalness: 0.05 });
    const pinataGoldMat = surface({ color: '#ffb830', roughness: 0.45 });
    const pinataTealMat = surface({ color: '#18b8a4', roughness: 0.45 });
    const backdropMat = new THREE.MeshBasicMaterial({ map: textures.backdrop });
    const bandMat = surface({ color: '#e8453c', roughness: 0.5 });
    const leatherMat = surface({ color: '#542612', roughness: 0.82 });
    const brassMat = surface({ color: '#ffcb52', metalness: 0.7, roughness: 0.3 });
    const dotMat = surface({
      color: '#ffdf78',
      emissive: '#ffa624',
      emissiveIntensity: 0.7,
      roughness: 0.3,
    });
    const confettiMat = surface({ color: '#ffffff', roughness: 0.4, metalness: 0.1 });
    const flagMat = surface({ color: '#ffffff', roughness: 0.62 });
    const awningMat = surface({ color: '#ffffff', roughness: 0.68 });
    const shockMat = new THREE.MeshBasicMaterial({
      color: '#ffb830',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const corn = surface({
      color: '#ffc636',
      emissive: '#a66500',
      emissiveIntensity: 0.28,
      roughness: 0.42,
    });
    const husk = surface({ color: '#3ea84b', roughness: 0.65 });
    const popcorn = surface({
      color: '#fff6d6',
      emissive: '#6e5826',
      emissiveIntensity: 0.22,
      roughness: 0.5,
    });
    const rojaoBody = surface({
      color: '#ef3f36',
      emissive: '#781410',
      emissiveIntensity: 0.3,
      roughness: 0.4,
    });
    const rojaoStripe = surface({ color: '#18c4af', roughness: 0.45 });
    const spark = surface({
      color: '#fff2a6',
      emissive: '#ff951c',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    return {
      woodMat,
      strawMat,
      tinMat,
      crateMat,
      barrelMat,
      barrelHoopMat,
      barrelFuseMat,
      lanternMat,
      lanternTasselMat,
      pinataMat,
      pinataGoldMat,
      pinataTealMat,
      backdropMat,
      bandMat,
      leatherMat,
      brassMat,
      dotMat,
      confettiMat,
      flagMat,
      awningMat,
      shockMat,
      proj: { corn, husk, popcorn, rojaoBody, rojaoStripe, spark },
    };
  }, [softGL, textures]);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
      Object.entries(materials).forEach(([k, m]) => {
        if (k === 'proj') {
          Object.values(m as Record<string, THREE.Material>).forEach((pm) => pm.dispose());
        } else {
          (m as THREE.Material).dispose();
        }
      });
    };
  }, [geometries, materials]);

  // Populate static instanced meshes once (awning slats, side fairground crates, initial flags)
  useEffect(() => {
    if (awningMeshRef.current) {
      const xs = [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6];
      xs.forEach((x, idx) => {
        SCRATCH_OBJ.position.set(x, 5.95, -2.35);
        SCRATCH_OBJ.rotation.set(0, 0, 0);
        SCRATCH_OBJ.scale.set(1, 1, 1);
        SCRATCH_OBJ.updateMatrix();
        awningMeshRef.current!.setMatrixAt(idx, SCRATCH_OBJ.matrix);
        SCRATCH_COLOR.set(idx % 2 === 0 ? '#e8453c' : '#fff0cf');
        awningMeshRef.current!.setColorAt(idx, SCRATCH_COLOR);
      });
      awningMeshRef.current.instanceMatrix.needsUpdate = true;
      if (awningMeshRef.current.instanceColor) awningMeshRef.current.instanceColor.needsUpdate = true;
    }

    if (sideCratesMeshRef.current) {
      SIDE_CRATE_POSITIONS.forEach(([x, y, z, ry], idx) => {
        SCRATCH_OBJ.position.set(x, y, z);
        SCRATCH_OBJ.rotation.set(0, ry, 0);
        SCRATCH_OBJ.scale.set(0.95, 0.88, 0.92);
        SCRATCH_OBJ.updateMatrix();
        sideCratesMeshRef.current!.setMatrixAt(idx, SCRATCH_OBJ.matrix);
      });
      sideCratesMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (flagMeshRef.current) {
      FLAG_SPECS.forEach((f, idx) => {
        SCRATCH_OBJ.position.set(f.x, f.y, f.z);
        SCRATCH_OBJ.rotation.set(0, 0, Math.PI);
        SCRATCH_OBJ.scale.set(1, 1, 1);
        SCRATCH_OBJ.updateMatrix();
        flagMeshRef.current!.setMatrixAt(idx, SCRATCH_OBJ.matrix);
        SCRATCH_COLOR.setHex(f.color);
        flagMeshRef.current!.setColorAt(idx, SCRATCH_COLOR);
      });
      flagMeshRef.current.instanceMatrix.needsUpdate = true;
      if (flagMeshRef.current.instanceColor) flagMeshRef.current.instanceColor.needsUpdate = true;
    }
  }, []);

  const spawnBurst = (x: number, y: number, z: number, count: number, speed: number, tint?: number) => {
    if (reducedMotion) return;
    particlesIdleRef.current = false;
    const pool = particlesRef.current;
    for (let i = 0; i < count; i++) {
      const idx = particleCursorRef.current % MAX_PARTICLES;
      particleCursorRef.current += 1;
      const p = pool[idx];
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + (idx % 7) * 0.23;
      const elev = 0.35 + ((idx * 17) % 10) * 0.08;
      const mag = speed * (0.55 + ((idx * 13) % 10) * 0.07);
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(angle) * mag;
      p.vy = elev * mag + 2.2;
      p.vz = Math.sin(angle) * mag;
      p.rx = idx * 0.5;
      p.ry = idx * 0.8;
      p.vrx = 4 + (idx % 5) * 2;
      p.vry = 5 + (idx % 4) * 2;
      p.scale = 0.09 + (idx % 3) * 0.04;
      p.life = 0;
      p.maxLife = 0.65 + (idx % 4) * 0.14;
      p.colorHex = tint ?? CONFETTI_PALETTE[idx % CONFETTI_PALETTE.length];
    }

    const rt = rapierRef.current;
    if (rt) {
      rt.activeSec = 1.9;
      rapierIdleRef.current = false;
      for (let i = 0; i < rt.bodies.length; i++) {
        const rb = rt.bodies[i];
        const a = (i / rt.bodies.length) * Math.PI * 2;
        const s = 2.8 + (i % 4) * 1.1;
        rb.wakeUp();
        rb.setTranslation(
          { x: x + Math.cos(a) * 0.15, y: Math.max(0.25, y), z: z + Math.sin(a) * 0.15 },
          true,
        );
        rb.setLinvel({ x: Math.cos(a) * s, y: 4.0 + (i % 3) * 1.4, z: Math.sin(a) * s }, true);
        rb.setAngvel({ x: 5 - (i % 5) * 2, y: 4, z: -4 + (i % 4) * 2 }, true);
      }
    }
  };

  const processEvents = (events: SimEvent[]) => {
    const fx = fxRef.current;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'launch') {
        fx.shake = Math.max(fx.shake, 0.08);
      } else if (ev.type === 'impact') {
        fx.shake = Math.max(fx.shake, 0.12 * ev.intensity);
        spawnBurst(ev.x, ev.y, ev.z, 8, 4.2, ev.kind === 'crate' ? 0xc87d41 : undefined);
      } else if (ev.type === 'knockdown') {
        fx.shake = Math.max(fx.shake, 0.16);
        spawnBurst(ev.x, ev.y, ev.z, 12, 5.2);
      } else if (ev.type === 'explosion') {
        fx.shake = Math.max(fx.shake, 0.34);
        fx.hitstop = reducedMotion ? 0 : 0.04;
        if (!reducedMotion) {
          fx.shockwave = 1;
          fx.shockX = ev.x;
          fx.shockY = ev.y;
          fx.shockZ = ev.z;
          fx.shockColor = ev.source === 'barrel' ? 0xe8453c : 0x18b8a4;
        }
        spawnBurst(ev.x, ev.y, ev.z, 22, 7.6);
      } else if (ev.type === 'special') {
        fx.shake = Math.max(fx.shake, 0.15);
        spawnBurst(ev.x, ev.y, ev.z, 12, 5.0, ev.kind === 'pipoca' ? 0xfff4d2 : 0xffb830);
      } else if (ev.type === 'pinata-pop') {
        fx.shake = Math.max(fx.shake, 0.32);
        fx.hitstop = reducedMotion ? 0 : 0.045;
        if (!reducedMotion) {
          fx.shockwave = 1;
          fx.shockX = ev.x;
          fx.shockY = ev.y;
          fx.shockZ = ev.z;
          fx.shockColor = 0xf2649d;
        }
        spawnBurst(ev.x, ev.y, ev.z, 26, 8.0);
      } else if (ev.type === 'stage-clear') {
        spawnBurst(0, 2.5, -1.2, 24, 7.0);
      }
    }
  };

  useFrame((r3fState, rawDelta) => {
    const dt = Math.min(Math.max(rawDelta, 0), 0.05);
    simTimeRef.current += dt;

    // Responsive camera framing (portrait 390x660, landscape 844x390, desktop 1440x900)
    const cam = r3fState.camera as THREE.PerspectiveCamera;
    const aspect = r3fState.size.width / Math.max(1, r3fState.size.height);
    const baseY = aspect < 0.85 ? 3.8 : aspect > 1.85 ? 3.35 : 3.5;
    if (Math.abs(aspect - lastAspectRef.current) > 0.005) {
      lastAspectRef.current = aspect;
      if (aspect < 0.85) {
        cam.fov = 60;
        cam.position.set(0, 3.8, 10.2);
        cam.lookAt(0, 1.85, -1.2);
      } else if (aspect > 1.85) {
        cam.fov = 45;
        cam.position.set(0, 3.35, 8.85);
        cam.lookAt(0, 2.1, -1.2);
      } else {
        cam.fov = 46;
        cam.position.set(0, 3.5, 9.05);
        cam.lookAt(0, 2.0, -1.2);
      }
      cam.updateProjectionMatrix();
    }

    // FPS tracking (ref-only, zero React re-renders)
    fpsAccRef.current.frames += 1;
    fpsAccRef.current.elapsed += rawDelta;
    if (fpsAccRef.current.elapsed >= 0.45) {
      fpsRef.current = fpsAccRef.current.frames / fpsAccRef.current.elapsed;
      fpsAccRef.current.frames = 0;
      fpsAccRef.current.elapsed = 0;
    }

    // Drain events triggered externally without allocating
    if (pendingEventsRef.current.length > 0) {
      processEvents(pendingEventsRef.current);
      pendingEventsRef.current.length = 0;
    }

    // Clamped fixed-timestep simulation step (1/60s)
    const fx = fxRef.current;
    if (fx.hitstop > 0) {
      fx.hitstop = Math.max(0, fx.hitstop - dt);
    } else {
      accumulatorRef.current = Math.min(0.1, accumulatorRef.current + dt);
      COLLECTED_EVENTS.length = 0;
      const FIXED = 1 / 60;
      while (accumulatorRef.current >= FIXED) {
        accumulatorRef.current -= FIXED;
        const evs = sim.step(FIXED);
        for (let i = 0; i < evs.length; i++) {
          COLLECTED_EVENTS.push(evs[i]);
        }
      }
      if (COLLECTED_EVENTS.length > 0) {
        processEvents(COLLECTED_EVENTS);
        onSimEvents(COLLECTED_EVENTS);
      }
    }

    const st = sim.state;

    // Subtle camera shake decay
    if (fx.shake > 0.001 && !reducedMotion) {
      fx.shake = Math.max(0, fx.shake - dt * 1.6);
      cam.position.x = Math.sin(simTimeRef.current * 55) * fx.shake * 0.16;
      cam.position.y = baseY + Math.cos(simTimeRef.current * 47) * fx.shake * 0.12;
    } else {
      cam.position.x = 0;
      cam.position.y = baseY;
    }

    // Animate instanced bandeirinhas gently (skip when reducedMotion)
    if (flagMeshRef.current && !reducedMotion) {
      for (let i = 0; i < FLAG_SPECS.length; i++) {
        const f = FLAG_SPECS[i];
        SCRATCH_OBJ.position.set(f.x, f.y, f.z);
        SCRATCH_OBJ.rotation.set(Math.sin(simTimeRef.current * 3.0 + f.phase) * 0.18, 0, Math.PI);
        SCRATCH_OBJ.scale.set(1, 1, 1);
        SCRATCH_OBJ.updateMatrix();
        flagMeshRef.current.setMatrixAt(i, SCRATCH_OBJ.matrix);
      }
      flagMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // Swinging overhead piñata & rope
    if (pinataGroupRef.current && pinataRopeRef.current) {
      const p = st.pinata;
      pinataGroupRef.current.visible = !p.popped;
      pinataRopeRef.current.visible = !p.popped;
      if (!p.popped) {
        pinataGroupRef.current.position.set(p.x, p.y, p.z);
        pinataGroupRef.current.rotation.set(
          0,
          reducedMotion ? 0.3 : simTimeRef.current * 0.85,
          reducedMotion ? 0 : p.angle * 0.7,
        );
        SCRATCH_VEC_A.set(p.anchorX, p.anchorY, p.anchorZ);
        SCRATCH_VEC_B.set(p.x, p.y + 0.35, p.z);
        SCRATCH_MID.copy(SCRATCH_VEC_A).add(SCRATCH_VEC_B).multiplyScalar(0.5);
        pinataRopeRef.current.position.copy(SCRATCH_MID);
        const len = Math.max(0.1, SCRATCH_VEC_A.distanceTo(SCRATCH_VEC_B));
        pinataRopeRef.current.scale.set(1, len, 1);
        SCRATCH_VEC_B.sub(SCRATCH_VEC_A).normalize();
        SCRATCH_QUAT.setFromUnitVectors(SCRATCH_UP, SCRATCH_VEC_B);
        pinataRopeRef.current.quaternion.copy(SCRATCH_QUAT);
      }
    }

    // Slingshot elastic pullback, bands & crafted loaded projectile
    const idleBreath = reducedMotion ? 0 : Math.sin(simTimeRef.current * 3.0) * 0.035;
    const pullBack = st.isPulling ? 0.25 + st.pullRatio * 0.72 : 0.18 + idleBreath;
    const pouchX = SLING_ORIGIN.x - Math.sin(st.aim.yaw) * pullBack * 0.85;
    const pouchY = SLING_ORIGIN.y - Math.sin(st.aim.pitch) * pullBack * 0.55;
    const pouchZ = SLING_ORIGIN.z + Math.cos(st.aim.yaw) * pullBack;

    if (slingGroupRef.current) {
      slingGroupRef.current.rotation.y = -st.aim.yaw * 0.45;
    }
    if (pouchMeshRef.current) {
      pouchMeshRef.current.position.set(pouchX, pouchY, pouchZ);
      pouchMeshRef.current.rotation.y = -st.aim.yaw * 0.6;
    }

    const anyFlying =
      st.projectiles.length > 0 &&
      (st.projectiles[0]?.active ||
        st.projectiles[1]?.active ||
        st.projectiles[2]?.active ||
        st.projectiles[3]?.active);
    const showLoaded = Boolean(st.activeAmmo) && !anyFlying;
    const loadedSpinY = reducedMotion ? 0.2 : simTimeRef.current * 1.3;

    if (loadedEspigaRef.current) {
      loadedEspigaRef.current.visible = showLoaded && st.activeAmmo === 'espiga';
      loadedEspigaRef.current.position.set(pouchX, pouchY + 0.08, pouchZ - 0.05);
      loadedEspigaRef.current.rotation.set(0.22, loadedSpinY, 0);
    }
    if (loadedPipocaRef.current) {
      loadedPipocaRef.current.visible = showLoaded && st.activeAmmo === 'pipoca';
      loadedPipocaRef.current.position.set(pouchX, pouchY + 0.06, pouchZ - 0.05);
      loadedPipocaRef.current.rotation.set(0.15, loadedSpinY, 0);
    }
    if (loadedRojaoRef.current) {
      loadedRojaoRef.current.visible = showLoaded && st.activeAmmo === 'rojao';
      loadedRojaoRef.current.position.set(pouchX, pouchY + 0.08, pouchZ - 0.05);
      loadedRojaoRef.current.rotation.set(-0.45, -st.aim.yaw, 0);
    }

    updateBandTransform(bandLeftRef.current, -0.52, pouchX, pouchY, pouchZ);
    updateBandTransform(bandRightRef.current, 0.52, pouchX, pouchY, pouchZ);

    // Trajectory dotted preview arc
    if (trajMeshRef.current) {
      const showArc = (st.phase === 'playing' || st.phase === 'title') && showLoaded;
      const pts = st.trajectory;
      for (let i = 0; i < MAX_TRAJ_DOTS; i++) {
        if (showArc && i < pts.length) {
          const pt = pts[i];
          const pulse = 1 - (i / MAX_TRAJ_DOTS) * 0.55;
          SCRATCH_OBJ.position.set(pt.x, pt.y, pt.z);
          SCRATCH_OBJ.rotation.set(0, 0, 0);
          SCRATCH_OBJ.scale.setScalar(pulse);
        } else {
          SCRATCH_OBJ.position.set(0, -40, 0);
          SCRATCH_OBJ.scale.setScalar(0.0001);
        }
        SCRATCH_OBJ.updateMatrix();
        trajMeshRef.current.setMatrixAt(i, SCRATCH_OBJ.matrix);
      }
      trajMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    // Flying projectiles pool (with distinct crafted model per AmmoKind)
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const grp = projGroupRefs.current[i];
      if (!grp) continue;
      const proj = st.projectiles[i];
      if (proj && proj.active) {
        grp.visible = true;
        grp.position.set(proj.x, proj.y, proj.z);
        grp.rotation.set(proj.spinX, proj.spinY, 0);
        grp.scale.setScalar(proj.isSubmunition ? 0.88 : 1.12);
        const eRef = projEspigaRefs.current[i];
        const pRef = projPipocaRefs.current[i];
        const rRef = projRojaoRefs.current[i];
        if (eRef) eRef.visible = proj.kind === 'espiga';
        if (pRef) pRef.visible = proj.kind === 'pipoca';
        if (rRef) rRef.visible = proj.kind === 'rojao';
      } else {
        grp.visible = false;
      }
    }

    // Instanced tower blocks (cans, crates, barrels + golden hoops + fuses, lanterns + tassels)
    let canIdx = 0;
    let crateIdx = 0;
    let barrelIdx = 0;
    let lanternIdx = 0;
    const blocks = st.blocks;

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.destroyed) continue;
      SCRATCH_OBJ.position.set(b.x, b.y, b.z);
      SCRATCH_OBJ.rotation.set(b.rotX, b.rotY, b.rotZ);

      if (b.kind === 'can' && canMeshRef.current && canIdx < MAX_BLOCKS) {
        SCRATCH_OBJ.scale.set(b.sx / 0.62, b.sy / 0.78, b.sz / 0.62);
        SCRATCH_OBJ.updateMatrix();
        canMeshRef.current.setMatrixAt(canIdx, SCRATCH_OBJ.matrix);
        SCRATCH_COLOR.set(b.tint);
        canMeshRef.current.setColorAt(canIdx, SCRATCH_COLOR);
        canIdx += 1;
      } else if (b.kind === 'crate' && crateMeshRef.current && crateIdx < MAX_BLOCKS) {
        SCRATCH_OBJ.scale.set(b.sx, b.sy, b.sz);
        SCRATCH_OBJ.updateMatrix();
        crateMeshRef.current.setMatrixAt(crateIdx, SCRATCH_OBJ.matrix);
        crateIdx += 1;
      } else if (b.kind === 'barrel' && barrelMeshRef.current && barrelIdx < MAX_BARRELS) {
        const throb = reducedMotion ? 1 : 1 + Math.sin(simTimeRef.current * 4.5 + b.id) * 0.035;
        SCRATCH_OBJ.scale.set(throb, 1, throb);
        SCRATCH_OBJ.updateMatrix();
        barrelMeshRef.current.setMatrixAt(barrelIdx, SCRATCH_OBJ.matrix);

        // Two bright gold hoops + glowing top spark fuse per explosive barrel
        if (barrelHoopMeshRef.current) {
          SCRATCH_OBJ.position.set(b.x, b.y + 0.22, b.z);
          SCRATCH_OBJ.rotation.set(Math.PI / 2 + b.rotX, b.rotY, b.rotZ);
          SCRATCH_OBJ.scale.setScalar(throb);
          SCRATCH_OBJ.updateMatrix();
          barrelHoopMeshRef.current.setMatrixAt(barrelIdx * 2, SCRATCH_OBJ.matrix);

          SCRATCH_OBJ.position.set(b.x, b.y - 0.22, b.z);
          SCRATCH_OBJ.updateMatrix();
          barrelHoopMeshRef.current.setMatrixAt(barrelIdx * 2 + 1, SCRATCH_OBJ.matrix);
        }
        if (barrelFuseMeshRef.current) {
          const sparkScale = reducedMotion ? 1 : 0.9 + Math.sin(simTimeRef.current * 14 + b.id) * 0.3;
          SCRATCH_OBJ.position.set(b.x, b.y + 0.52, b.z);
          SCRATCH_OBJ.rotation.set(0, reducedMotion ? 0 : simTimeRef.current * 5, 0);
          SCRATCH_OBJ.scale.setScalar(sparkScale);
          SCRATCH_OBJ.updateMatrix();
          barrelFuseMeshRef.current.setMatrixAt(barrelIdx, SCRATCH_OBJ.matrix);
        }
        barrelIdx += 1;
      } else if (b.kind === 'lantern' && lanternMeshRef.current && lanternIdx < MAX_LANTERNS) {
        const glowPulse = reducedMotion ? 1 : 1 + Math.sin(simTimeRef.current * 5.0 + b.id) * 0.05;
        SCRATCH_OBJ.scale.set(glowPulse, 1.18 * glowPulse, glowPulse);
        SCRATCH_OBJ.updateMatrix();
        lanternMeshRef.current.setMatrixAt(lanternIdx, SCRATCH_OBJ.matrix);
        SCRATCH_COLOR.set(b.tint);
        lanternMeshRef.current.setColorAt(lanternIdx, SCRATCH_COLOR);

        if (lanternTasselMeshRef.current) {
          SCRATCH_OBJ.position.set(b.x, b.y - 0.44, b.z);
          SCRATCH_OBJ.rotation.set(b.rotX, b.rotY, Math.PI + b.rotZ);
          SCRATCH_OBJ.scale.setScalar(1);
          SCRATCH_OBJ.updateMatrix();
          lanternTasselMeshRef.current.setMatrixAt(lanternIdx, SCRATCH_OBJ.matrix);
        }
        lanternIdx += 1;
      }
    }

    hideInstancedTail(canMeshRef.current, canIdx, MAX_BLOCKS);
    hideInstancedTail(crateMeshRef.current, crateIdx, MAX_BLOCKS);
    hideInstancedTail(barrelMeshRef.current, barrelIdx, MAX_BARRELS);
    hideInstancedTail(barrelHoopMeshRef.current, barrelIdx * 2, MAX_BARRELS * 2);
    hideInstancedTail(barrelFuseMeshRef.current, barrelIdx, MAX_BARRELS);
    hideInstancedTail(lanternMeshRef.current, lanternIdx, MAX_LANTERNS);
    hideInstancedTail(lanternTasselMeshRef.current, lanternIdx, MAX_LANTERNS);

    // Shockwave ring
    if (shockMeshRef.current) {
      const shockMat = shockMeshRef.current.material as THREE.MeshBasicMaterial;
      if (fx.shockwave > 0.01 && !reducedMotion) {
        fx.shockwave = Math.max(0, fx.shockwave - dt * 2.8);
        const progress = 1 - fx.shockwave;
        shockMeshRef.current.visible = true;
        shockMeshRef.current.position.set(fx.shockX, fx.shockY, fx.shockZ);
        shockMeshRef.current.scale.setScalar(0.6 + progress * 5.5);
        shockMat.color.setHex(fx.shockColor);
        shockMat.opacity = fx.shockwave * 0.85;
      } else {
        fx.shockwave = 0;
        shockMeshRef.current.visible = false;
      }
    }

    // Pooled confetti particles (skip GPU upload when completely idle!)
    if (particleMeshRef.current && !particlesIdleRef.current) {
      const pool = particlesRef.current;
      let anyAlive = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = pool[i];
        if (p.active) {
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
          } else {
            anyAlive = true;
            p.vy -= 14 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            p.rx += p.vrx * dt;
            p.ry += p.vry * dt;
            const fade = Math.max(0.01, 1 - p.life / p.maxLife);
            SCRATCH_OBJ.position.set(p.x, p.y, p.z);
            SCRATCH_OBJ.rotation.set(p.rx, p.ry, 0);
            SCRATCH_OBJ.scale.setScalar(p.scale * fade);
            SCRATCH_OBJ.updateMatrix();
            particleMeshRef.current.setMatrixAt(i, SCRATCH_OBJ.matrix);
            SCRATCH_COLOR.setHex(p.colorHex);
            particleMeshRef.current.setColorAt(i, SCRATCH_COLOR);
            continue;
          }
        }
        SCRATCH_OBJ.position.set(0, -40, 0);
        SCRATCH_OBJ.scale.setScalar(0.0001);
        SCRATCH_OBJ.updateMatrix();
        particleMeshRef.current.setMatrixAt(i, SCRATCH_OBJ.matrix);
      }
      particleMeshRef.current.instanceMatrix.needsUpdate = true;
      if (particleMeshRef.current.instanceColor) particleMeshRef.current.instanceColor.needsUpdate = true;
      if (!anyAlive) particlesIdleRef.current = true;
    }

    // Rapier3D debris bodies (skip GPU upload when completely idle!)
    if (rapierMeshRef.current && rapierRef.current && !rapierIdleRef.current) {
      const rt = rapierRef.current;
      if (rt.activeSec > 0) {
        rt.activeSec = Math.max(0, rt.activeSec - dt);
        rt.world.timestep = dt;
        rt.world.step();
        const fade = Math.min(1, rt.activeSec * 1.4);
        for (let i = 0; i < rt.bodies.length; i++) {
          const pos = rt.bodies[i].translation();
          const rot = rt.bodies[i].rotation();
          SCRATCH_OBJ.position.set(pos.x, pos.y, pos.z);
          SCRATCH_OBJ.quaternion.set(rot.x, rot.y, rot.z, rot.w);
          SCRATCH_OBJ.scale.setScalar(0.16 * fade);
          SCRATCH_OBJ.updateMatrix();
          rapierMeshRef.current.setMatrixAt(i, SCRATCH_OBJ.matrix);
          SCRATCH_COLOR.setHex(rt.colors[i]);
          rapierMeshRef.current.setColorAt(i, SCRATCH_COLOR);
        }
      } else {
        for (let i = 0; i < MAX_RAPIER_DEBRIS; i++) {
          SCRATCH_OBJ.position.set(0, -40, 0);
          SCRATCH_OBJ.scale.setScalar(0.0001);
          SCRATCH_OBJ.updateMatrix();
          rapierMeshRef.current.setMatrixAt(i, SCRATCH_OBJ.matrix);
        }
        rapierIdleRef.current = true;
      }
      rapierMeshRef.current.instanceMatrix.needsUpdate = true;
      if (rapierMeshRef.current.instanceColor) rapierMeshRef.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <color attach="background" args={['#141838']} />
      {!softGL && <fog attach="fog" args={['#1c1d42', 20, 42]} />}

      {/* Warm bonfire key + cool starry sky hemisphere (extra point lights hardware-only for 60fps SwiftShader) */}
      <hemisphereLight args={['#a9c6ff', '#8f471d', softGL ? 1.25 : 1.0]} />
      <directionalLight
        position={[5.5, 9.5, 6.5]}
        intensity={softGL ? 2.05 : 1.8}
        color="#ffe6b3"
        castShadow={!softGL}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-bias={-0.0005}
      />
      {!softGL && (
        <>
          <pointLight position={[-4.2, 3.8, 1.5]} intensity={1.25} distance={14} color="#ff9d3b" />
          <pointLight position={[4.2, 3.8, 1.5]} intensity={1.05} distance={14} color="#18d8c2" />
        </>
      )}

      {/* Wide Scenic Nano Banana Twilight Festa Junina Sky Backdrop (zero edge cutoff on desktop/landscape) */}
      <mesh position={[0, 4.6, -11.5]} material={materials.backdropMat}>
        <planeGeometry args={[42, 23.6]} />
      </mesh>

      {/* Warm Wooden Fairground Floor Skirt filling desktop side voids */}
      <mesh position={[0, -2.55, -2.0]} material={materials.woodMat}>
        <boxGeometry args={[28, 0.4, 14]} />
      </mesh>

      {/* Wooden Carnival Booth Architecture */}
      <group>
        {/* Main braided-straw booth counter */}
        <mesh position={[0, -0.22, -1.1]} receiveShadow={!softGL} material={materials.strawMat}>
          <boxGeometry args={[9.4, 0.44, 5.6]} />
        </mesh>
        {/* Cedar counter apron & front lip */}
        <mesh position={[0, -1.55, 1.62]} material={materials.woodMat}>
          <boxGeometry args={[9.6, 2.35, 0.25]} />
        </mesh>
        <mesh position={[0, -0.45, 1.72]} material={materials.woodMat}>
          <boxGeometry args={[9.8, 0.28, 0.34]} />
        </mesh>

        {/* Main Booth Posts + Flanking Fairground Fence Posts */}
        <mesh position={[-4.55, 2.75, -2.85]} material={materials.woodMat}>
          <boxGeometry args={[0.38, 6.1, 0.38]} />
        </mesh>
        <mesh position={[4.55, 2.75, -2.85]} material={materials.woodMat}>
          <boxGeometry args={[0.38, 6.1, 0.38]} />
        </mesh>
        <mesh position={[-8.4, 2.2, -3.2]} material={materials.woodMat}>
          <boxGeometry args={[0.3, 5.8, 0.3]} />
        </mesh>
        <mesh position={[8.4, 2.2, -3.2]} material={materials.woodMat}>
          <boxGeometry args={[0.3, 5.8, 0.3]} />
        </mesh>
        <mesh position={[0, 5.82, -2.85]} material={materials.woodMat}>
          <boxGeometry args={[9.8, 0.42, 0.55]} />
        </mesh>

        {/* Instanced Striped Carnival Roof Valance (7 slats in 1 draw call) */}
        <instancedMesh
          ref={awningMeshRef}
          args={[geometries.awning, materials.awningMat, 7]}
          frustumCulled={false}
        />

        {/* Instanced Side Fairground Crates filling desktop 1440x900 side voids */}
        <instancedMesh
          ref={sideCratesMeshRef}
          args={[geometries.crate, materials.crateMat, SIDE_CRATE_POSITIONS.length]}
          frustumCulled={false}
        />

        {/* Glowing Booth & Side Fairground Paper Lanterns (shared material) */}
        <mesh position={[-4.1, 4.85, -2.2]} material={materials.lanternMat}>
          <sphereGeometry args={[0.32, 10, 8]} />
        </mesh>
        <mesh position={[4.1, 4.85, -2.2]} material={materials.lanternMat}>
          <sphereGeometry args={[0.32, 10, 8]} />
        </mesh>
        <mesh position={[-7.8, 4.5, -2.9]} material={materials.lanternMat}>
          <sphereGeometry args={[0.28, 10, 8]} />
        </mesh>
        <mesh position={[7.8, 4.5, -2.9]} material={materials.lanternMat}>
          <sphereGeometry args={[0.28, 10, 8]} />
        </mesh>

        {/* Instanced Fluttering Festa Junina Bandeirinhas (23 flags in 1 draw call) */}
        <instancedMesh
          ref={flagMeshRef}
          args={[geometries.flag, materials.flagMat, FLAG_SPECS.length]}
          frustumCulled={false}
        />
      </group>

      {/* Swinging Overhead Piñata Estrela & Rope */}
      <mesh ref={pinataRopeRef}>
        <cylinderGeometry args={[0.03, 0.03, 1, 6]} />
        <meshStandardMaterial color="#f5d59c" roughness={0.9} />
      </mesh>
      <group ref={pinataGroupRef} position={[0, 3.75, -1.0]}>
        <mesh material={materials.pinataMat}>
          <dodecahedronGeometry args={[0.52, 0]} />
        </mesh>
        <mesh
          position={[0.58, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
          geometry={geometries.starPoint}
          material={materials.pinataGoldMat}
        />
        <mesh
          position={[-0.58, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          geometry={geometries.starPoint}
          material={materials.pinataTealMat}
        />
        <mesh position={[0, 0.58, 0]} geometry={geometries.starPoint} material={materials.pinataGoldMat} />
        <mesh
          position={[0, -0.58, 0]}
          rotation={[0, 0, Math.PI]}
          geometry={geometries.starPoint}
          material={materials.pinataTealMat}
        />
      </group>

      {/* Foreground Carved Cedar Slingshot with Leather Wraps & Brass Rivets */}
      <group ref={slingGroupRef} position={[SLING_ORIGIN.x, 0.25, SLING_ORIGIN.z]}>
        <mesh position={[0, 0.45, 0]} material={materials.woodMat}>
          <cylinderGeometry args={[0.13, 0.16, 1.1, 10]} />
        </mesh>
        <mesh position={[-0.31, 1.18, -0.04]} rotation={[0, 0, 0.48]} material={materials.woodMat}>
          <cylinderGeometry args={[0.095, 0.12, 0.96, 10]} />
        </mesh>
        <mesh position={[0.31, 1.18, -0.04]} rotation={[0, 0, -0.48]} material={materials.woodMat}>
          <cylinderGeometry args={[0.095, 0.12, 0.96, 10]} />
        </mesh>
        <mesh position={[-0.5, 1.48, -0.07]} material={materials.bandMat}>
          <torusGeometry args={[0.1, 0.036, 8, 12]} />
        </mesh>
        <mesh position={[0.5, 1.48, -0.07]} material={materials.bandMat}>
          <torusGeometry args={[0.1, 0.036, 8, 12]} />
        </mesh>
        <mesh position={[0, 0.82, 0.14]} material={materials.brassMat}>
          <sphereGeometry args={[0.05, 8, 8]} />
        </mesh>
      </group>

      {/* Dynamic Elastic Rubber Bands & Sculpted Leather Pouch */}
      <mesh ref={bandLeftRef} geometry={geometries.band} material={materials.bandMat} />
      <mesh ref={bandRightRef} geometry={geometries.band} material={materials.bandMat} />
      <group ref={pouchMeshRef} position={[0, SLING_ORIGIN.y, SLING_ORIGIN.z + 0.2]}>
        <mesh material={materials.leatherMat}>
          <boxGeometry args={[0.38, 0.22, 0.14]} />
        </mesh>
        <mesh position={[-0.17, 0, 0.06]} material={materials.brassMat}>
          <sphereGeometry args={[0.035, 6, 6]} />
        </mesh>
        <mesh position={[0.17, 0, 0.06]} material={materials.brassMat}>
          <sphereGeometry args={[0.035, 6, 6]} />
        </mesh>
      </group>

      {/* Loaded Crafted Projectiles (toggled via refs, zero React re-renders) */}
      <group ref={loadedEspigaRef} position={[0, SLING_ORIGIN.y, SLING_ORIGIN.z + 0.15]}>
        <CraftedProjectileModel kind="espiga" mats={materials.proj} />
      </group>
      <group ref={loadedPipocaRef} visible={false} position={[0, SLING_ORIGIN.y, SLING_ORIGIN.z + 0.15]}>
        <CraftedProjectileModel kind="pipoca" mats={materials.proj} />
      </group>
      <group ref={loadedRojaoRef} visible={false} position={[0, SLING_ORIGIN.y, SLING_ORIGIN.z + 0.15]}>
        <CraftedProjectileModel kind="rojao" mats={materials.proj} />
      </group>

      {/* Flying Crafted Projectiles Pool (4 slots) */}
      {[0, 1, 2, 3].map((idx) => (
        <group
          key={idx}
          visible={false}
          ref={(el) => {
            projGroupRefs.current[idx] = el;
          }}
        >
          <group
            ref={(el) => {
              projEspigaRefs.current[idx] = el;
            }}
          >
            <CraftedProjectileModel kind="espiga" mats={materials.proj} />
          </group>
          <group
            visible={false}
            ref={(el) => {
              projPipocaRefs.current[idx] = el;
            }}
          >
            <CraftedProjectileModel kind="pipoca" mats={materials.proj} />
          </group>
          <group
            visible={false}
            ref={(el) => {
              projRojaoRefs.current[idx] = el;
            }}
          >
            <CraftedProjectileModel kind="rojao" mats={materials.proj} />
          </group>
        </group>
      ))}

      {/* Instanced 3D Booth Tower Blocks */}
      <instancedMesh
        ref={canMeshRef}
        args={[geometries.can, materials.tinMat, MAX_BLOCKS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={crateMeshRef}
        args={[geometries.crate, materials.crateMat, MAX_BLOCKS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={barrelMeshRef}
        args={[geometries.barrel, materials.barrelMat, MAX_BARRELS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={barrelHoopMeshRef}
        args={[geometries.barrelHoop, materials.barrelHoopMat, MAX_BARRELS * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={barrelFuseMeshRef}
        args={[geometries.barrelFuse, materials.barrelFuseMat, MAX_BARRELS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lanternMeshRef}
        args={[geometries.lantern, materials.lanternMat, MAX_LANTERNS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lanternTasselMeshRef}
        args={[geometries.lanternTassel, materials.lanternTasselMat, MAX_LANTERNS]}
        frustumCulled={false}
      />

      {/* Dotted 3D Parabolic Trajectory Preview */}
      <instancedMesh
        ref={trajMeshRef}
        args={[geometries.dot, materials.dotMat, MAX_TRAJ_DOTS]}
        frustumCulled={false}
      />

      {/* Pooled Confetti & Splinters */}
      <instancedMesh
        ref={particleMeshRef}
        args={[geometries.confetti, materials.confettiMat, MAX_PARTICLES]}
        frustumCulled={false}
      />

      {/* Rapier3D Rigid-Body Carnival Debris */}
      <instancedMesh
        ref={rapierMeshRef}
        args={[geometries.confetti, materials.confettiMat, MAX_RAPIER_DEBRIS]}
        frustumCulled={false}
      />

      {/* Explosion / Piñata Shockwave Ring */}
      <mesh ref={shockMeshRef} visible={false} geometry={geometries.shock} material={materials.shockMat} />
    </>
  );
}

export interface QuermesseStageProps {
  sim: QuermesseSim;
  fxRef: React.MutableRefObject<StageFxState>;
  pendingEventsRef: React.MutableRefObject<SimEvent[]>;
  onSimEvents: (events: SimEvent[]) => void;
  fpsRef: React.MutableRefObject<number>;
}

export const QuermesseStage = memo(function QuermesseStage({
  sim,
  fxRef,
  pendingEventsRef,
  onSimEvents,
  fpsRef,
}: QuermesseStageProps) {
  const softGL = useMemo(() => detectSoftwareGL(), []);
  const reducedMotion = useReducedMotion();

  // Adaptive DPR ONLY on CPU software WebGL (SwiftShader) so 1440x900 hits ~60 FPS; hardware GPUs stay crisp [1, 1.75]
  const softDpr = useMemo(() => {
    if (!softGL || typeof window === 'undefined') return 1;
    const area = Math.max(1, window.innerWidth * window.innerHeight);
    return Number(Math.max(0.38, Math.min(0.95, Math.sqrt(180_000 / area))).toFixed(2));
  }, [softGL]);

  const glConfig = useMemo(
    () => ({
      antialias: !softGL,
      powerPreference: 'high-performance' as const,
      alpha: false,
    }),
    [softGL],
  );

  const cameraConfig = useMemo(
    () => ({ fov: 46, near: 0.2, far: 70, position: [0, 3.5, 9.05] as [number, number, number] }),
    [],
  );

  return (
    <div className="quermesse-canvas-wrap">
      <Canvas shadows={!softGL} dpr={softGL ? softDpr : [1, 1.75]} gl={glConfig} camera={cameraConfig}>
        <QuermesseWorld
          sim={sim}
          fxRef={fxRef}
          pendingEventsRef={pendingEventsRef}
          onSimEvents={onSimEvents}
          fpsRef={fpsRef}
          reducedMotion={reducedMotion}
          softGL={softGL}
        />
      </Canvas>
    </div>
  );
});
