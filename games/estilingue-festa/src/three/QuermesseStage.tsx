import { Canvas, useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { QuermesseSim, SimEvent } from '../sim/gameSim';
import { SLING_ORIGIN } from '../sim/physics';
import { AMMO_SPECS, type AmmoKind } from '../sim/stages';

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

// Module-level scratch objects (ZERO hot-loop allocations per three-r3f-rapier)
const SCRATCH_OBJ = new THREE.Object3D();
const SCRATCH_COLOR = new THREE.Color();
const SCRATCH_VEC_A = new THREE.Vector3();
const SCRATCH_VEC_B = new THREE.Vector3();
const SCRATCH_MID = new THREE.Vector3();
const SCRATCH_UP = new THREE.Vector3(0, 1, 0);
const SCRATCH_QUAT = new THREE.Quaternion();

const MAX_BLOCKS = 24;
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

interface InnerStageProps {
  sim: QuermesseSim;
  fxRef: React.MutableRefObject<StageFxState>;
  pendingEventsRef: React.MutableRefObject<SimEvent[]>;
  onSimEvents: (events: SimEvent[]) => void;
  onFpsSample: (fps: number) => void;
  reducedMotion: boolean;
  softGL: boolean;
}

function QuermesseWorld({
  sim,
  fxRef,
  pendingEventsRef,
  onSimEvents,
  onFpsSample,
  reducedMotion,
  softGL,
}: InnerStageProps) {
  const textures = useMemo(() => acquireTexturePack(), []);

  useEffect(() => {
    return () => releaseTexturePack();
  }, []);

  const lastAspectRef = useRef(-1);

  // Lazy Rapier3D rigid-body debris world (for authentic bouncing carnival confetti chips/splinters)
  const rapierRef = useRef<RapierDebrisRuntime | null>(null);
  const rapierMeshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    let cancelled = false;
    if (softGL) return undefined;

    import('@dimforge/rapier3d-compat')
      .then(async (mod) => {
        const RAPIER = mod.default ?? mod;
        await RAPIER.init();
        if (cancelled) return;
        const world = new RAPIER.World({ x: 0, y: -18, z: 0 });
        // Booth countertop collider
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
  const lanternMeshRef = useRef<THREE.InstancedMesh>(null);
  const trajMeshRef = useRef<THREE.InstancedMesh>(null);
  const particleMeshRef = useRef<THREE.InstancedMesh>(null);
  const shockMeshRef = useRef<THREE.Mesh>(null);

  const slingGroupRef = useRef<THREE.Group>(null);
  const bandLeftRef = useRef<THREE.Mesh>(null);
  const bandRightRef = useRef<THREE.Mesh>(null);
  const pouchMeshRef = useRef<THREE.Mesh>(null);
  const loadedAmmoRef = useRef<THREE.Group>(null);

  const pinataGroupRef = useRef<THREE.Group>(null);
  const pinataRopeRef = useRef<THREE.Mesh>(null);
  const bandeirinhasRef = useRef<THREE.Group>(null);
  const projectileRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);

  const particlesRef = useRef<ConfettiParticle[]>(makeParticlePool());
  const particleCursorRef = useRef(0);
  const accumulatorRef = useRef(0);
  const fpsAccRef = useRef({ frames: 0, elapsed: 0 });
  const simTimeRef = useRef(0);

  const spawnBurst = (x: number, y: number, z: number, count: number, speed: number, tint?: number) => {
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

    // Trigger Rapier3D bouncing debris burst if active
    const rt = rapierRef.current;
    if (rt && !reducedMotion) {
      rt.activeSec = 1.9;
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
    for (const ev of events) {
      if (ev.type === 'launch') {
        fx.shake = Math.max(fx.shake, 0.08);
      } else if (ev.type === 'impact') {
        fx.shake = Math.max(fx.shake, 0.12 * ev.intensity);
        spawnBurst(ev.x, ev.y, ev.z, 8, 4.2, ev.kind === 'crate' ? 0xc87d41 : undefined);
      } else if (ev.type === 'knockdown') {
        fx.shake = Math.max(fx.shake, 0.16);
        spawnBurst(ev.x, ev.y, ev.z, 12, 5.2);
      } else if (ev.type === 'explosion') {
        fx.shake = Math.max(fx.shake, 0.36);
        fx.hitstop = reducedMotion ? 0 : 0.045;
        fx.shockwave = 1;
        fx.shockX = ev.x;
        fx.shockY = ev.y;
        fx.shockZ = ev.z;
        fx.shockColor = ev.source === 'barrel' ? 0xe8453c : 0x18b8a4;
        spawnBurst(ev.x, ev.y, ev.z, 22, 7.6);
      } else if (ev.type === 'special') {
        fx.shake = Math.max(fx.shake, 0.15);
        spawnBurst(ev.x, ev.y, ev.z, 12, 5.0, ev.kind === 'pipoca' ? 0xfff4d2 : 0xffb830);
      } else if (ev.type === 'pinata-pop') {
        fx.shake = Math.max(fx.shake, 0.32);
        fx.hitstop = reducedMotion ? 0 : 0.05;
        fx.shockwave = 1;
        fx.shockX = ev.x;
        fx.shockY = ev.y;
        fx.shockZ = ev.z;
        fx.shockColor = 0xf2649d;
        spawnBurst(ev.x, ev.y, ev.z, 28, 8.2);
      } else if (ev.type === 'stage-clear') {
        spawnBurst(0, 2.5, -1.2, 26, 7.2);
      }
    }
  };

  // Precomputed geometries/materials disposed on unmount
  const geometries = useMemo(
    () => ({
      can: new THREE.CylinderGeometry(0.31, 0.31, 0.78, 16),
      crate: new THREE.BoxGeometry(1, 1, 1),
      barrel: new THREE.CylinderGeometry(0.38, 0.35, 0.92, 16),
      lantern: new THREE.OctahedronGeometry(0.38, 1),
      dot: new THREE.SphereGeometry(0.085, 8, 8),
      confetti: new THREE.BoxGeometry(1, 0.25, 1),
      shock: new THREE.RingGeometry(0.25, 0.45, 24),
      band: new THREE.CylinderGeometry(0.045, 0.045, 1, 8),
    }),
    [],
  );

  const materials = useMemo(() => {
    const woodMat = new THREE.MeshStandardMaterial({
      map: textures.wood,
      roughness: 0.78,
      metalness: 0.05,
    });
    const strawMat = new THREE.MeshStandardMaterial({
      map: textures.straw,
      roughness: 0.88,
      metalness: 0.02,
    });
    const tinMat = new THREE.MeshStandardMaterial({
      map: textures.tin,
      roughness: 0.34,
      metalness: 0.45,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      map: textures.crate,
      roughness: 0.8,
      metalness: 0.04,
    });
    const barrelMat = new THREE.MeshStandardMaterial({
      map: textures.tin,
      color: '#ff6959',
      emissive: '#5a120a',
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.25,
    });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#ff8a1f',
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.05,
    });
    const pinataMat = new THREE.MeshStandardMaterial({
      map: textures.pinata,
      roughness: 0.65,
      metalness: 0.05,
    });
    const backdropMat = new THREE.MeshBasicMaterial({
      map: textures.backdrop,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: '#e8453c',
      roughness: 0.55,
    });
    const dotMat = new THREE.MeshStandardMaterial({
      color: '#ffda6b',
      emissive: '#ff9f1c',
      emissiveIntensity: 0.65,
      roughness: 0.3,
    });
    const confettiMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.4,
      metalness: 0.1,
    });
    const shockMat = new THREE.MeshBasicMaterial({
      color: '#ffb830',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    return {
      woodMat,
      strawMat,
      tinMat,
      crateMat,
      barrelMat,
      lanternMat,
      pinataMat,
      backdropMat,
      bandMat,
      dotMat,
      confettiMat,
      shockMat,
    };
  }, [textures]);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [geometries, materials]);

  // Decorative bandeirinhas layout (precomputed once, zero hot-loop allocations)
  const flags = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; color: string; phase: number }> = [];
    const palette = ['#e8453c', '#ffb830', '#18b8a4', '#f2649d', '#ff8d29'];
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      const x = -5.6 + t * 11.2;
      const sag = Math.sin(t * Math.PI) * 0.62;
      items.push({ x, y: 5.55 - sag, z: -2.85, color: palette[i % palette.length], phase: i * 0.6 });
    }
    return items;
  }, []);

  useFrame((r3fState, rawDelta) => {
    const dt = Math.min(Math.max(rawDelta, 0), 0.05);
    simTimeRef.current += dt;

    // Responsive camera framing updated cleanly inside useFrame when viewport aspect changes
    const cam = r3fState.camera as THREE.PerspectiveCamera;
    const aspect = r3fState.size.width / Math.max(1, r3fState.size.height);
    const baseY = aspect < 0.85 ? 3.65 : aspect > 1.85 ? 3.25 : 3.45;
    if (Math.abs(aspect - lastAspectRef.current) > 0.005) {
      lastAspectRef.current = aspect;
      if (aspect < 0.85) {
        cam.fov = 58;
        cam.position.set(0, 3.65, 9.65);
      } else if (aspect > 1.85) {
        cam.fov = 44;
        cam.position.set(0, 3.25, 8.6);
      } else {
        cam.fov = 46;
        cam.position.set(0, 3.45, 8.95);
      }
      cam.lookAt(0, 1.95, -1.2);
      cam.updateProjectionMatrix();
    }

    // FPS tracking
    fpsAccRef.current.frames += 1;
    fpsAccRef.current.elapsed += rawDelta;
    if (fpsAccRef.current.elapsed >= 0.45) {
      onFpsSample(fpsAccRef.current.frames / fpsAccRef.current.elapsed);
      fpsAccRef.current.frames = 0;
      fpsAccRef.current.elapsed = 0;
    }

    // Drain any events triggered by UI/QA/keyboard outside useFrame
    if (pendingEventsRef.current.length > 0) {
      const queued = pendingEventsRef.current.splice(0, pendingEventsRef.current.length);
      processEvents(queued);
    }

    // Fixed-timestep simulation step (1/60s clamped)
    const fx = fxRef.current;
    if (fx.hitstop > 0) {
      fx.hitstop = Math.max(0, fx.hitstop - dt);
    } else {
      accumulatorRef.current = Math.min(0.1, accumulatorRef.current + dt);
      const collected: SimEvent[] = [];
      const FIXED = 1 / 60;
      while (accumulatorRef.current >= FIXED) {
        accumulatorRef.current -= FIXED;
        const evs = sim.step(FIXED);
        if (evs.length > 0) collected.push(...evs);
      }
      if (collected.length > 0) {
        processEvents(collected);
        onSimEvents(collected);
      }
    }

    const st = sim.state;

    // Subtle camera shake decay
    if (fx.shake > 0.001 && !reducedMotion) {
      fx.shake = Math.max(0, fx.shake - dt * 1.6);
      const sx = Math.sin(simTimeRef.current * 55) * fx.shake * 0.16;
      const sy = Math.cos(simTimeRef.current * 47) * fx.shake * 0.12;
      cam.position.x = sx;
      cam.position.y = baseY + sy;
    } else {
      cam.position.x = 0;
      cam.position.y = baseY;
    }

    // Animate fluttering bandeirinhas
    if (bandeirinhasRef.current && !reducedMotion) {
      const children = bandeirinhasRef.current.children;
      for (let i = 0; i < children.length; i++) {
        children[i].rotation.x = Math.sin(simTimeRef.current * 3.1 + i * 0.55) * 0.18;
      }
    }

    // Update swinging overhead piñata & rope
    if (pinataGroupRef.current && pinataRopeRef.current) {
      const p = st.pinata;
      pinataGroupRef.current.visible = !p.popped;
      pinataRopeRef.current.visible = !p.popped;
      if (!p.popped) {
        pinataGroupRef.current.position.set(p.x, p.y, p.z);
        pinataGroupRef.current.rotation.set(0, simTimeRef.current * 0.85, p.angle * 0.7);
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

    // Update slingshot elastic pullback, bands, and loaded projectile preview
    const pullBack = st.isPulling
      ? 0.25 + st.pullRatio * 0.72
      : 0.18 + Math.sin(simTimeRef.current * 3.2) * 0.04;
    const pouchX = SLING_ORIGIN.x - Math.sin(st.aim.yaw) * pullBack * 0.85;
    const pouchY = SLING_ORIGIN.y - Math.sin(st.aim.pitch) * pullBack * 0.55;
    const pouchZ = SLING_ORIGIN.z + Math.cos(st.aim.yaw) * pullBack;

    if (slingGroupRef.current) {
      slingGroupRef.current.rotation.y = -st.aim.yaw * 0.45;
    }
    if (pouchMeshRef.current) {
      pouchMeshRef.current.position.set(pouchX, pouchY, pouchZ);
    }
    if (loadedAmmoRef.current) {
      const showLoaded = Boolean(st.activeAmmo) && st.projectiles.every((p) => !p.active);
      loadedAmmoRef.current.visible = showLoaded;
      loadedAmmoRef.current.position.set(pouchX, pouchY + 0.06, pouchZ - 0.05);
      loadedAmmoRef.current.rotation.set(0.25, simTimeRef.current * 1.4, 0);
    }

    const updateBand = (mesh: THREE.Mesh | null, forkX: number) => {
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
    };
    updateBand(bandLeftRef.current, -0.52);
    updateBand(bandRightRef.current, 0.52);

    // Update trajectory dotted preview arc
    if (trajMeshRef.current) {
      const showArc =
        (st.phase === 'playing' || st.phase === 'title') &&
        Boolean(st.activeAmmo) &&
        st.projectiles.every((p) => !p.active);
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

    // Update active flying projectiles (up to 4 pooled groups)
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const grp = projectileRefs.current[i];
      if (!grp) continue;
      const proj = st.projectiles[i];
      if (proj && proj.active) {
        grp.visible = true;
        grp.position.set(proj.x, proj.y, proj.z);
        grp.rotation.set(proj.spinX, proj.spinY, 0);
        const s = proj.isSubmunition ? 0.85 : 1.05;
        grp.scale.setScalar(s);
      } else {
        grp.visible = false;
      }
    }

    // Update instanced blocks by category (cans, crates, barrels, lanterns)
    let canIdx = 0;
    let crateIdx = 0;
    let barrelIdx = 0;
    let lanternIdx = 0;

    for (const b of st.blocks) {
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
      } else if (b.kind === 'barrel' && barrelMeshRef.current && barrelIdx < MAX_BLOCKS) {
        const throb = 1 + Math.sin(simTimeRef.current * 4.5 + b.id) * 0.03;
        SCRATCH_OBJ.scale.set(throb, 1, throb);
        SCRATCH_OBJ.updateMatrix();
        barrelMeshRef.current.setMatrixAt(barrelIdx, SCRATCH_OBJ.matrix);
        barrelIdx += 1;
      } else if (b.kind === 'lantern' && lanternMeshRef.current && lanternIdx < MAX_BLOCKS) {
        const glowPulse = 1 + Math.sin(simTimeRef.current * 5.2 + b.id) * 0.06;
        SCRATCH_OBJ.scale.set(glowPulse, 1.15 * glowPulse, glowPulse);
        SCRATCH_OBJ.updateMatrix();
        lanternMeshRef.current.setMatrixAt(lanternIdx, SCRATCH_OBJ.matrix);
        SCRATCH_COLOR.set(b.tint);
        lanternMeshRef.current.setColorAt(lanternIdx, SCRATCH_COLOR);
        lanternIdx += 1;
      }
    }

    const hideTail = (mesh: THREE.InstancedMesh | null, start: number) => {
      if (!mesh) return;
      for (let i = start; i < MAX_BLOCKS; i++) {
        SCRATCH_OBJ.position.set(0, -40, 0);
        SCRATCH_OBJ.scale.setScalar(0.0001);
        SCRATCH_OBJ.updateMatrix();
        mesh.setMatrixAt(i, SCRATCH_OBJ.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    hideTail(canMeshRef.current, canIdx);
    hideTail(crateMeshRef.current, crateIdx);
    hideTail(barrelMeshRef.current, barrelIdx);
    hideTail(lanternMeshRef.current, lanternIdx);

    // Update shockwave ring
    if (shockMeshRef.current) {
      const shockMat = shockMeshRef.current.material as THREE.MeshBasicMaterial;
      if (fx.shockwave > 0.01) {
        fx.shockwave = Math.max(0, fx.shockwave - dt * 2.8);
        const progress = 1 - fx.shockwave;
        shockMeshRef.current.visible = true;
        shockMeshRef.current.position.set(fx.shockX, fx.shockY, fx.shockZ);
        shockMeshRef.current.scale.setScalar(0.6 + progress * 5.5);
        shockMat.color.setHex(fx.shockColor);
        shockMat.opacity = fx.shockwave * 0.85;
      } else {
        shockMeshRef.current.visible = false;
      }
    }

    // Update pooled confetti particles
    if (particleMeshRef.current) {
      const pool = particlesRef.current;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = pool[i];
        if (p.active) {
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
          } else {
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
    }

    // Step lazy Rapier3D debris bodies when active
    if (rapierMeshRef.current && rapierRef.current) {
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
      }
      rapierMeshRef.current.instanceMatrix.needsUpdate = true;
      if (rapierMeshRef.current.instanceColor) rapierMeshRef.current.instanceColor.needsUpdate = true;
    }
  });

  const activeKind: AmmoKind = sim.state.activeAmmo ?? 'espiga';
  const activeSpec = AMMO_SPECS[activeKind];

  return (
    <>
      <color attach="background" args={['#141838']} />
      <fog attach="fog" args={['#1b1c40', 18, 36]} />

      {/* Warm bonfire key + cool starry sky fill + festive booth glow */}
      <hemisphereLight args={['#8fb2ff', '#703818', 0.95]} />
      <directionalLight
        position={[5.5, 9.5, 6.5]}
        intensity={1.75}
        color="#ffe1a8"
        castShadow={!softGL}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-bias={-0.0005}
      />
      <pointLight position={[-4.2, 3.8, 1.5]} intensity={1.3} distance={14} color="#ff9d3b" />
      <pointLight position={[4.2, 3.8, 1.5]} intensity={1.1} distance={14} color="#18d8c2" />

      {/* Scenic Nano Banana Twilight Festa Junina Sky Backdrop */}
      <mesh position={[0, 4.4, -10.5]} material={materials.backdropMat}>
        <planeGeometry args={[28, 15.8]} />
      </mesh>

      {/* Wooden Carnival Booth Architecture */}
      <group>
        {/* Main straw-topped booth counter */}
        <mesh position={[0, -0.22, -1.1]} receiveShadow material={materials.strawMat}>
          <boxGeometry args={[9.4, 0.44, 5.6]} />
        </mesh>
        {/* Cedar counter apron & lower booth skirt */}
        <mesh position={[0, -1.55, 1.62]} material={materials.woodMat}>
          <boxGeometry args={[9.6, 2.35, 0.25]} />
        </mesh>
        <mesh position={[0, -0.45, 1.72]} material={materials.woodMat}>
          <boxGeometry args={[9.8, 0.28, 0.34]} />
        </mesh>

        {/* Left & Right Cedar Booth Posts */}
        <mesh position={[-4.55, 2.75, -2.85]} material={materials.woodMat}>
          <boxGeometry args={[0.38, 6.1, 0.38]} />
        </mesh>
        <mesh position={[4.55, 2.75, -2.85]} material={materials.woodMat}>
          <boxGeometry args={[0.38, 6.1, 0.38]} />
        </mesh>
        {/* Overhead Booth Crossbeam & Awning Valance */}
        <mesh position={[0, 5.82, -2.85]} material={materials.woodMat}>
          <boxGeometry args={[9.8, 0.42, 0.55]} />
        </mesh>
        {/* Striped carnival booth roof valance */}
        {[-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].map((x, idx) => (
          <mesh key={x} position={[x, 5.95, -2.35]}>
            <boxGeometry args={[1.18, 0.48, 0.85]} />
            <meshStandardMaterial color={idx % 2 === 0 ? '#e8453c' : '#fff0cf'} roughness={0.7} />
          </mesh>
        ))}

        {/* Decorative Glowing Booth Corner Lanterns */}
        {[-4.1, 4.1].map((lx) => (
          <group key={lx} position={[lx, 4.85, -2.2]}>
            <mesh>
              <sphereGeometry args={[0.32, 12, 12]} />
              <meshStandardMaterial
                color="#ffe08a"
                emissive="#ff9f1c"
                emissiveIntensity={1.1}
                roughness={0.3}
              />
            </mesh>
          </group>
        ))}

        {/* Fluttering Festa Junina Bandeirinhas */}
        <group ref={bandeirinhasRef}>
          {flags.map((f, idx) => (
            <mesh key={idx} position={[f.x, f.y, f.z]} rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.28, 0.52, 3]} />
              <meshStandardMaterial color={f.color} roughness={0.65} />
            </mesh>
          ))}
        </group>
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
        {/* Star points */}
        {[
          [0.58, 0, 0, 0, 0, -Math.PI / 2],
          [-0.58, 0, 0, 0, 0, Math.PI / 2],
          [0, 0.58, 0, 0, 0, 0],
          [0, -0.58, 0, 0, 0, Math.PI],
        ].map(([x, y, z, rx, ry, rz], idx) => (
          <mesh key={idx} position={[x, y, z]} rotation={[rx, ry, rz]}>
            <coneGeometry args={[0.2, 0.45, 5]} />
            <meshStandardMaterial color={idx % 2 === 0 ? '#ffb830' : '#18b8a4'} roughness={0.5} />
          </mesh>
        ))}
      </group>

      {/* Foreground Carved Cedar Slingshot + Elastic Bands + Loaded Projectile */}
      <group ref={slingGroupRef} position={[SLING_ORIGIN.x, 0.25, SLING_ORIGIN.z]}>
        {/* Handle */}
        <mesh position={[0, 0.45, 0]} material={materials.woodMat}>
          <cylinderGeometry args={[0.13, 0.16, 1.1, 10]} />
        </mesh>
        {/* Left Y-fork */}
        <mesh position={[-0.31, 1.18, -0.04]} rotation={[0, 0, 0.48]} material={materials.woodMat}>
          <cylinderGeometry args={[0.095, 0.12, 0.96, 10]} />
        </mesh>
        {/* Right Y-fork */}
        <mesh position={[0.31, 1.18, -0.04]} rotation={[0, 0, -0.48]} material={materials.woodMat}>
          <cylinderGeometry args={[0.095, 0.12, 0.96, 10]} />
        </mesh>
        {/* Red leather wraps on fork tips */}
        <mesh position={[-0.5, 1.48, -0.07]} material={materials.bandMat}>
          <torusGeometry args={[0.1, 0.035, 8, 12]} />
        </mesh>
        <mesh position={[0.5, 1.48, -0.07]} material={materials.bandMat}>
          <torusGeometry args={[0.1, 0.035, 8, 12]} />
        </mesh>
      </group>

      {/* Dynamic stretched rubber bands & leather pouch */}
      <mesh ref={bandLeftRef} geometry={geometries.band} material={materials.bandMat} />
      <mesh ref={bandRightRef} geometry={geometries.band} material={materials.bandMat} />
      <mesh ref={pouchMeshRef} position={[0, SLING_ORIGIN.y, SLING_ORIGIN.z + 0.2]}>
        <boxGeometry args={[0.34, 0.22, 0.14]} />
        <meshStandardMaterial color="#5c2c16" roughness={0.85} />
      </mesh>

      {/* Loaded Projectile sitting in pouch */}
      <group ref={loadedAmmoRef} position={[0, SLING_ORIGIN.y, SLING_ORIGIN.z + 0.15]}>
        <mesh>
          <capsuleGeometry args={[0.18, 0.28, 6, 12]} />
          <meshStandardMaterial
            color={activeSpec.color}
            emissive={activeSpec.color}
            emissiveIntensity={0.18}
            roughness={0.4}
          />
        </mesh>
        <mesh position={[0, -0.18, 0]}>
          <coneGeometry args={[0.2, 0.24, 8]} />
          <meshStandardMaterial color={activeSpec.accent} roughness={0.6} />
        </mesh>
      </group>

      {/* Flying Projectiles Pool (up to 4 simultaneous for Pipoca Tripla splits) */}
      {[0, 1, 2, 3].map((idx) => (
        <group
          key={idx}
          visible={false}
          ref={(el) => {
            projectileRefs.current[idx] = el;
          }}
        >
          <mesh>
            <dodecahedronGeometry args={[0.3, 1]} />
            <meshStandardMaterial
              color={idx === 0 ? activeSpec.color : '#fff4d2'}
              emissive="#ff9f1c"
              emissiveIntensity={0.35}
              roughness={0.35}
            />
          </mesh>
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
        args={[geometries.barrel, materials.barrelMat, MAX_BLOCKS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lanternMeshRef}
        args={[geometries.lantern, materials.lanternMat, MAX_BLOCKS]}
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
  onFpsSample: (fps: number) => void;
}

export const QuermesseStage = memo(function QuermesseStage({
  sim,
  fxRef,
  pendingEventsRef,
  onSimEvents,
  onFpsSample,
}: QuermesseStageProps) {
  const softGL = useMemo(() => detectSoftwareGL(), []);
  const reducedMotion = useReducedMotion();

  return (
    <div className="quermesse-canvas-wrap">
      <Canvas
        shadows={!softGL}
        dpr={softGL ? [1, 1] : [1, 1.75]}
        gl={{
          antialias: !softGL,
          powerPreference: 'high-performance',
          alpha: false,
        }}
        camera={{ fov: 46, near: 0.2, far: 65, position: [0, 3.45, 8.95] }}
      >
        <QuermesseWorld
          sim={sim}
          fxRef={fxRef}
          pendingEventsRef={pendingEventsRef}
          onSimEvents={onSimEvents}
          onFpsSample={onFpsSample}
          reducedMotion={reducedMotion}
          softGL={softGL}
        />
      </Canvas>
    </div>
  );
});
