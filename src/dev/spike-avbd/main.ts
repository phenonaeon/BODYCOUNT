// D-021 spike: the gate's 500-ragdoll pile on three-avbd instead of the
// webphysics fork. Same ragdoll (10 segments, same sizes and masses), spawned as
// the gate's 5x5 column. Answers: cost per frame-step on this GPU, and whether
// piles need substeps here (D-014 found webphysics did).
//
// URL: ?mode=ball|plastic  ?sub=1|4 (steps per 1/60 s)  ?iters=10  ?n=500  ?yield=40
// window.__spike drives it: pause, timed steps, readback metrics.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { BodyMesh, World, type Body, type Joint, type Vec3 } from 'three-avbd';

const params = new URLSearchParams(location.search);
const num = (key: string, fallback: number): number => {
  const v = Number.parseFloat(params.get(key) ?? '');
  return Number.isFinite(v) ? v : fallback;
};
const MODE = params.get('mode') === 'plastic' ? 'plastic' : 'ball';
const SUBSTEPS = Math.max(1, Math.round(num('sub', 1)));
const ITERATIONS = Math.max(1, Math.round(num('iters', 10)));
const RAGDOLLS = Math.max(1, Math.round(num('n', 500)));
const YIELD = num('yield', 40);

// Gate geometry and spawn (src/dev/gate/main.ts, ragdollFactory.ts).
const TRUNK: Vec3 = [0.38, 0.64, 0.16];
const ARM: Vec3 = [0.1, 0.28, 0.1];
const LEG: Vec3 = [0.14, 0.38, 0.14];
const HEAD_R = 0.22;
const SPAWN_PER_LAYER = 25;
const SPAWN_GRID_SPACING = 2.3;
const SPAWN_LAYER_HEIGHT = 2.4;
const SPAWN_BASE_Y = 4.0;
const SETTLE_SPEED = 0.15;

const boxVolume = (h: Vec3): number => 8 * h[0] * h[1] * h[2];
// Densities from the gate's masses, so the mass ratios match.
const D_TRUNK = 2.85 / boxVolume(TRUNK);
const D_HEAD = 0.6 / ((4 / 3) * Math.PI * HEAD_R ** 3);
const D_UPPER_ARM = 0.45 / boxVolume(ARM);
const D_FOREARM = 0.38 / boxVolume(ARM);
const D_UPPER_LEG = 0.82 / boxVolume(LEG);
const D_LOWER_LEG = 0.7 / boxVolume(LEG);
const FRICTION = 0.62;

const hash01 = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
};

async function main(): Promise<void> {
  const hud = document.getElementById('spike-hud');
  if (!hud) throw new Error('spike DOM missing');

  const renderer = new WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);
  scene.add(new THREE.HemisphereLight(0xdfe6f4, 0x2a2a3a, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(20, 40, 10);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(22, 16, 22);
  camera.lookAt(0, 2, 0);

  const world = await World.create({
    renderer,
    maxBodies: RAGDOLLS * 10 + 16,
    dt: 1 / 60 / SUBSTEPS,
    iterations: ITERATIONS,
  });
  world.addBox({ size: [100, 1, 100], position: [0, -0.5, 0], fixed: true, friction: FRICTION });

  const limbJoints: Joint[] = [];
  const joint = (a: Body, b: Body, anchorA: Vec3, anchorB: Vec3): void => {
    if (MODE === 'plastic') limbJoints.push(world.addJoint(a, b, { anchorA, anchorB, type: 'fixed', yieldForce: YIELD }));
    else limbJoints.push(world.addJoint(a, b, { anchorA, anchorB, type: 'ball' }));
  };
  const box = (half: Vec3, position: Vec3, density: number, velocity: Vec3): Body => {
    const body = world.addBox({ size: [half[0] * 2, half[1] * 2, half[2] * 2], position, density, friction: FRICTION, velocity });
    if (!body) throw new Error('world full');
    return body;
  };

  // Upright, arms and legs hanging straight: every part starts at identity
  // rotation, so a fixed joint's default rest (rotations equal) is this pose.
  const spawnRagdoll = (index: number): void => {
    const layer = Math.floor(index / SPAWN_PER_LAYER);
    const local = index % SPAWN_PER_LAYER;
    const gx = (local % 5) - 2;
    const gz = Math.floor(local / 5) - 2;
    const jx = (hash01(index * 3 + 1) - 0.5) * 0.4;
    const jz = (hash01(index * 3 + 2) - 0.5) * 0.4;
    const x = gx * SPAWN_GRID_SPACING + jx;
    const y = SPAWN_BASE_Y + layer * SPAWN_LAYER_HEIGHT;
    const z = gz * SPAWN_GRID_SPACING + jz;
    const v: Vec3 = [(hash01(index * 7) - 0.5) * 0.6, -1, (hash01(index * 11) - 0.5) * 0.6];

    const trunk = box(TRUNK, [x, y, z], D_TRUNK, v);
    const head = world.addSphere({ radius: HEAD_R, position: [x, y + TRUNK[1] + HEAD_R, z], density: D_HEAD, friction: FRICTION, velocity: v });
    if (!head) throw new Error('world full');
    world.addJoint(trunk, head, { anchorA: [0, TRUNK[1], 0], anchorB: [0, -HEAD_R, 0], type: 'fixed' });

    for (const side of [-1, 1]) {
      const sx = side * (TRUNK[0] + 0.06);
      const sy = TRUNK[1] * 0.58;
      const upper = box(ARM, [x + sx, y + sy - ARM[1], z], D_UPPER_ARM, v);
      const fore = box(ARM, [x + sx, y + sy - 3 * ARM[1], z], D_FOREARM, v);
      joint(trunk, upper, [sx, sy, 0], [0, ARM[1], 0]);
      joint(upper, fore, [0, -ARM[1], 0], [0, ARM[1], 0]);

      const hx = side * 0.17;
      const hy = -TRUNK[1] + 0.22;
      const thigh = box(LEG, [x + hx, y + hy - LEG[1], z], D_UPPER_LEG, v);
      const shin = box(LEG, [x + hx, y + hy - 3 * LEG[1], z], D_LOWER_LEG, v);
      joint(trunk, thigh, [hx, hy, 0], [0, LEG[1], 0]);
      joint(thigh, shin, [0, -LEG[1], 0], [0, LEG[1], 0]);
    }
  };
  for (let i = 0; i < RAGDOLLS; i++) spawnRagdoll(i);

  scene.add(new BodyMesh(world, { bodies: 'box' }));
  scene.add(new BodyMesh(world, { bodies: 'sphere' }));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: 0x2c3044 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const device = world.device;
  let paused = false;
  let frameSteps = 0;
  let lastMs = 0;
  const simTime = (): number => frameSteps / 60;

  const frameStep = (): void => {
    for (let s = 0; s < SUBSTEPS; s++) world.step();
    frameSteps++;
  };

  const metrics = async (): Promise<Record<string, number>> => {
    await world.read();
    const dyn = world.bodies.filter((b) => !b.fixed);
    let settled = 0;
    let maxSpeed = 0;
    let sumSpeed = 0;
    let spinners = 0;
    let fast = 0;
    let top = 0;
    for (const b of dyn) {
      // b.state is the last *set* state; the getters read the last readback.
      const [vx, vy, vz] = b.velocity;
      const speed = Math.hypot(vx, vy, vz);
      const spin = Math.hypot(...b.angularVelocity);
      sumSpeed += speed;
      if (speed < SETTLE_SPEED) settled++;
      if (speed > 1) fast++;
      if (spin > 10) spinners++;
      maxSpeed = Math.max(maxSpeed, speed);
      top = Math.max(top, b.position[1]);
    }
    // Plastic joints: how far each has bent for good (rad), from the joint readback.
    const bends: number[] = [];
    if (MODE === 'plastic') {
      await world.readJoints();
      for (const j of limbJoints) bends.push(j.bend);
      bends.sort((a, b) => a - b);
    }
    const pct = (p: number): number => +((bends[Math.floor((bends.length - 1) * p)] ?? 0) * (180 / Math.PI)).toFixed(1);
    return {
      bendMedianDeg: pct(0.5),
      bendP90Deg: pct(0.9),
      bendMaxDeg: pct(1),
      bentOver30: bends.filter((b) => b > Math.PI / 6).length,
      t: +simTime().toFixed(2),
      bodies: dyn.length,
      settled: +(settled / dyn.length).toFixed(4),
      meanSpeed: +(sumSpeed / dyn.length).toFixed(3),
      maxSpeed: +maxSpeed.toFixed(2),
      over1ms: fast,
      spinnersOver10: spinners,
      topY: +top.toFixed(2),
    };
  };

  const driver = {
    mode: MODE, substeps: SUBSTEPS, iterations: ITERATIONS, ragdolls: RAGDOLLS, yieldForce: YIELD,
    pause: (p = true) => { paused = p; },
    /** Runs n frame-steps (each SUBSTEPS solver steps) and waits for the GPU: ms per frame-step. */
    timedSteps: async (n: number) => {
      await device.queue.onSubmittedWorkDone();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) frameStep();
      const t1 = performance.now();
      await device.queue.onSubmittedWorkDone();
      const t2 = performance.now();
      return { n, cpuMsPerStep: +((t1 - t0) / n).toFixed(2), totalMsPerStep: +((t2 - t0) / n).toFixed(2), t: +simTime().toFixed(2) };
    },
    /** Runs to sim time t in chunks of 30 frame-steps (no rendering). */
    runTo: async (t: number) => {
      while (simTime() < t) {
        for (let i = 0; i < 30; i++) frameStep();
        await device.queue.onSubmittedWorkDone();
      }
      return +simTime().toFixed(2);
    },
    metrics,
    t: simTime,
  };
  (window as unknown as { __spike: typeof driver }).__spike = driver;

  const loop = (): void => {
    requestAnimationFrame(loop);
    const t0 = performance.now();
    if (!paused) frameStep();
    renderer.render(scene, camera);
    lastMs = performance.now() - t0;
    hud.textContent =
      `three-avbd spike  mode ${MODE}${MODE === 'plastic' ? ` (yield ${YIELD})` : ''}  sub ${SUBSTEPS}  iters ${ITERATIONS}\n` +
      `ragdolls ${RAGDOLLS}  bodies ${world.bodies.length}  t=${simTime().toFixed(1)}s  ${paused ? 'PAUSED' : ''}\n` +
      `frame ${lastMs.toFixed(1)} ms (CPU)`;
  };
  loop();
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  (window as unknown as { __spikeBootError: string }).__spikeBootError = message;
  const hud = document.getElementById('spike-hud');
  if (hud) hud.textContent = `spike failed: ${message}`;
  console.error(err);
});
