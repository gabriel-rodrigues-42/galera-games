---
name: three-r3f-rapier
description: >-
  60fps Three.js, React Three Fiber (R3F), and Rapier3D engineering guide distilled from
  games/alex. Use when building, optimizing, or auditing 3D web games in galera-games.
---

# Three.js + React Three Fiber + Rapier3D Playbook (`galera-games`)

## 1. Architecture & Headless Separation

- **Pure Simulation Core:** Keep game rules, score/combo math, lane/wave state, AI decisions, and RNG in pure TypeScript modules (`src/sim/*.ts`) with zero `three` or DOM imports so Vitest runs fast headless tests.
- **R3F as Thin Presentation:** React components render scene state and HUD overlays; hot per-frame motion lives inside `useFrame((_, delta) => ...)` mutating refs directly — **never call React `setState` inside `useFrame`**.
- **Clamped Fixed Timestep:** Clamp `dt = Math.min(delta, 0.05)` and step physics/simulation with a fixed accumulator (`1/60`) so tab switches or mobile frame dips never tunnel characters through walls.

## 2. Toy-Diorama PBR Craft & Visual Readability

- **Lighting Stack:** Pair a warm key `directionalLight` (casting crisp shadows with tuned shadow-camera frustum + `shadow-bias={-0.0005}`), a cool sky/ground `hemisphereLight`, and subtle rim fill so silhouettes pop on both OLED phones and desktop monitors.
- **PBR Materials & Textures:** Avoid flat untextured `MeshBasicMaterial` boxes. Use `MeshStandardMaterial` with Nano Banana-generated diffuse/albedo + procedural or baked roughness/bump maps, beveled silhouettes, and high-contrast hero-vs-ground value separation.
- **Camera Readability:** Maintain clear sightlines on both `390x660` portrait (widen FOV slightly or pull camera back when `aspect < 1`) and `16:9` desktop so upcoming obstacles and hazards are readable ≥ 1.2s ahead.

## 3. 60fps Mobile & SwiftShader Performance Budget

- **Zero Hot-Loop Allocations:** Reuse module-level `THREE.Vector3`, `THREE.Quaternion`, `THREE.Euler`, `THREE.Matrix4`, and `THREE.Color` scratch objects inside `useFrame`.
- **Instancing & Pooling:** Use `THREE.InstancedMesh` for repeated props, coins, obstacles, and particles. Pool projectiles/VFX instead of mounting/unmounting React elements mid-run.
- **DPR & Shadow Caps:** Cap canvas DPR with `dpr={[1, 2]}` (or `[1, 1.5]` on low-end/SwiftShader), keep draw calls `< 80` per frame, and dispose geometries/materials/textures on unmount.
- **Rapier3D Hygiene:** Import `@dimforge/rapier3d-compat` lazily or once during boot, free removed rigid bodies/colliders cleanly, and never recreate physics worlds on retry — reset transforms and velocities in place.

## 4. Controls, iOS Gestures & QA Hook

- **iOS-Safe Full-Screen Gestures:** Attach `touch-action: none` on the gameplay canvas container, distinguish tap vs directional swipe with an explicit deadzone + chain cooldown, and wire keyboard + Gamepad via `@galera/input`.
- **Deterministic QA Hook:** Expose `registerGaleraQA(...)` from `@galera/game-kit` so Playwright SwiftShader runs can verify frame rate (`fps()`), step deterministic inputs, inspect coordinates/score, and capture clean contact sheets without flaky timing hacks.
