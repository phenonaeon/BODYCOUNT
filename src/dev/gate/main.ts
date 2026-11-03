// Pile gate — regression harness for every physics change (todo 1.E.8–1.E.10).
// Dev-only page (/src/dev/gate/index.html); never part of the production bundle.
// Rains 500 ten-part ragdolls onto a plane and instruments settle quality,
// then pokes a bottom body and drops 100 more. `?auto=1` runs the whole
// protocol unattended through a MessageChannel pump, which keeps stepping in
// hidden tabs where requestAnimationFrame is throttled; verdicts go to the
// console and to window.__gateReport.

import * as THREE from 'three';
import { MeshStandardNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { floor } from 'three/tsl';
import { createInkPipeline, setInkId } from '../../render/ink';
import { createToonMaterial, createToonRamp } from '../../render/toon';
import { syncViewport } from '../../render/viewport';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { D019_RAGDOLL_LIMITS, PILE_DEFAULTS, PileSolver, createRagdollFactory, requestSolverDevice, type RigidBodyReadbackState } from '../../physics/avbd/solver';

const COLLISION_GROUP_WORLD = 0x01;
const COLLISION_GROUP_RAGDOLL = 0x04;

// Muted gray-box flesh/cloth tones for the inked look; colour carries no meaning yet.
const INK_PALETTE = [0xc9765b, 0xb5654d, 0xd08c6a, 0x9d5a47, 0xc27f66, 0xa86b55];
const PAPER = 0xe9e2d0;
const BODIES_PER_RAGDOLL = 10;

const GATE_RAGDOLLS = 500;
const COMPRESSION_RAGDOLLS = 100;
const MAX_BODIES = 8192;

const SPAWN_PER_LAYER = 25; // 5x5
const SPAWN_GRID_SPACING = 2.3;
const SPAWN_LAYER_HEIGHT = 2.4;
const SPAWN_BASE_Y = 4.0;

const SETTLE_SPEED = 0.15; // m/s: a body counts as settled below this
const SETTLE_FRACTION_PASS = 0.9;
const ASLEEP_FRACTION_PASS = 0.9; // with island sleep on (D-017)
const SETTLE_MAX_SPEED_PASS = 1.0;
const MIN_PILE_HEIGHT_PASS = 1.0; // a sheet of bodies is not a pile
const EXPLOSION_SPEED = 15.0; // any body this fast after a poke = explosion
const SETTLE_MIN_S = 10.0; // earliest verdict after the rain lands
const PLATEAU_WINDOW_S = 5.0; // settled fraction must hold this long...
const PLATEAU_TOLERANCE = 0.02; // ...within this band before a verdict
const POKE_WINDOW_S = 3.0;
const SETTLE_TIMEOUT_S = 90;
const COMPRESS_TIMEOUT_S = 150;

type GatePhase = 'raining' | 'settling' | 'settled' | 'poked' | 'poke-evaluated' | 'compressing' | 'compression-evaluated';

interface Metrics {
  dynamicCount: number;
  meanSpeed: number;
  maxSpeed: number;
  settledFraction: number;
  pileHeight: number;
  spreadRadius: number;
  angleOfReposeDeg: number;
  bottomMeanY: number | null;
  asleepFraction: number;
  /** Share of the first wave's bodies awake; null before the compression wave. */
  firstWaveAwake: number | null;
}

interface Verdicts {
  settle: string;
  poke: string;
  compression: string;
}

interface GateReport {
  done: true;
  timedOut: boolean;
  simTime: number;
  verdicts: Verdicts;
  log: Snapshot[];
}

interface Snapshot {
  t: number;
  phase: GatePhase;
  metrics: Metrics | null;
}

interface GateDriver {
  step: (n: number) => Promise<Snapshot>;
  /** Steps inside a WebGPU validation scope; resolves to the first error message, or null. */
  stepChecked: (n: number) => Promise<string | null>;
  /** Island-sleep internals: why bodies are (not) falling asleep. */
  sleepStats: () => Promise<Record<string, unknown> | null>;
  /** The fastest dynamic bodies, with ragdoll and part index (part 0..9 per ragdollFactory order). */
  outliers: (count?: number) => Promise<Record<string, unknown>[] | null>;
  poke: () => Promise<void>;
  drop: () => void;
  state: () => Snapshot & { verdicts: Verdicts; ragdolls: number };
  tune: PileSolver['tune'];
}

declare global {
  interface Window {
    __gate?: GateDriver;
    __gateReport?: GateReport;
    __gateBootError?: string;
  }
}

const hash01 = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
};

const quatFromEuler = (x: number, y: number, z: number): [number, number, number, number] => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
  return [q.x, q.y, q.z, q.w];
};

const speedOf = (s: RigidBodyReadbackState): number => Math.hypot(...s.velocity);

async function main(): Promise<void> {
  const hud = document.getElementById('gate-hud');
  const controls = document.getElementById('gate-controls');
  if (!hud || !controls) throw new Error('gate DOM missing');

  const device = await requestSolverDevice();
  const renderer = new WebGPURenderer({ device, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  const look = new URLSearchParams(location.search).get('look') ?? 'ink';
  renderer.setClearColor(look === 'ink' ? PAPER : 0x1a1a2e);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  if (look === 'ink') scene.background = new THREE.Color(PAPER);
  const sun = new THREE.DirectionalLight(0xffffff, 2.8);
  sun.position.set(8, 12, 5);
  scene.add(sun, new THREE.HemisphereLight(0xc7dcff, 0x425160, 1.35));

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(26, 14, 26);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 2, 0);
  orbit.update();

  const ramp = createToonRamp();
  const groundMaterial = look === 'ink'
    ? createToonMaterial(0xb9ad94, ramp)
    : new MeshStandardNodeMaterial({ color: 0x333344, roughness: 0.8 });
  if (look === 'ink') setInkId(groundMaterial, 65535);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100).rotateX(-Math.PI / 2), groundMaterial);
  const grid = new THREE.GridHelper(100, 100, 0x555577, 0x444466);
  grid.position.y = 0.001;
  scene.add(ground);
  if (look !== 'ink') scene.add(grid);

  const params = new URLSearchParams(location.search);
  const sleepOn = params.get('sleep') !== '0';
  // `?lindamp=` / `?angdamp=` override the D-019 damping for A/B runs.
  const dampParam = (key: string, fallback: number): number => {
    const v = Number.parseFloat(params.get(key) ?? '');
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  const linearDamping = dampParam('lindamp', PILE_DEFAULTS.linearDamping);
  const angularDamping = dampParam('angdamp', PILE_DEFAULTS.angularDamping);
  const solver = new PileSolver(device, { maxBodies: MAX_BODIES, sleep: sleepOn, linearDamping, angularDamping });
  const limitsOn = params.get('limits') !== '0';
  console.info(
    `[GATE] island sleep ${sleepOn ? 'ON' : 'OFF'}, D-019 joint limits ${limitsOn ? 'ON' : 'OFF'}, damping lin ${linearDamping} ang ${angularDamping}`,
  );
  // Static ground slab; its top face sits at y = 0 under the visual plane.
  solver.addBody({
    position: [0, -1, 0],
    halfExtents: [50, 1, 50],
    mass: 0,
    collisionGroup: COLLISION_GROUP_WORLD,
    collisionMask: 0xff,
  });

  const ragdolls = createRagdollFactory({
    scene,
    physics: solver.engine,
    totalRagdolls: GATE_RAGDOLLS + COMPRESSION_RAGDOLLS,
    collisionGroup: COLLISION_GROUP_RAGDOLL,
    collisionMask: COLLISION_GROUP_WORLD | COLLISION_GROUP_RAGDOLL,
    colorBucketCount: 24,
    scale: 1.0,
    defaultPose: 'standing',
    ...(limitsOn ? { jointLimits: D019_RAGDOLL_LIMITS } : {}),
    ...(look === 'ink' ? {
      palette: INK_PALETTE,
      showOutline: false,
      materialFactory: (color: number) => createToonMaterial(color, ramp),
      // One ink ID per ragdoll (body 0 is the ground slab; each ragdoll is 10
      // contiguous bodies), so people separate but joints stay seamless.
      onBind: (material, bodyIndex) => setInkId(material, floor(bodyIndex.sub(1).div(BODIES_PER_RAGDOLL)).add(1)),
    } : {}),
  });
  const ink = look === 'ink' ? createInkPipeline(renderer, scene, camera, { fullWidthDistance: 30 }) : null;

  let ragdollsSpawned = 0;
  // `local` positions the ragdoll within its wave; `index` keeps jitter and colour unique.
  const spawnRagdoll = (index: number, baseY: number, local = index): void => {
    const slot = local % SPAWN_PER_LAYER;
    const layer = Math.floor(local / SPAWN_PER_LAYER);
    const x = ((slot % 5) - 2) * SPAWN_GRID_SPACING + (hash01(index * 13.1 + 0.7) - 0.5) * 0.9;
    const z = (Math.floor(slot / 5) - 2) * SPAWN_GRID_SPACING + (hash01(index * 17.3 + 2.1) - 0.5) * 0.9;
    const y = baseY + layer * SPAWN_LAYER_HEIGHT + hash01(index * 23.7 + 4.9) * 0.8;
    ragdolls.addRagdoll({
      index,
      rootPosition: [x, y, z],
      rootQuaternion: quatFromEuler(
        (hash01(index * 31.1 + 9.0) - 0.5) * 0.6,
        (hash01(index * 29.9 + 7.0) - 0.5) * Math.PI,
        (hash01(index * 37.7 + 11.0) - 0.5) * 0.6,
      ),
      linearVelocity: [0, 0, 0],
    });
    ragdollsSpawned++;
  };
  for (let i = 0; i < GATE_RAGDOLLS; i++) spawnRagdoll(i, SPAWN_BASE_Y);
  const firstWaveLastBody = solver.bodyCount - 1;

  let simTime = 0;
  let phase: GatePhase = 'raining';
  const setPhase = (next: GatePhase, why: string): void => {
    console.info(`[GATE phase] t=${simTime.toFixed(2)} ${phase} -> ${next} (${why})`);
    phase = next;
  };
  const verdicts: Verdicts = { settle: 'pending', poke: 'not run', compression: 'not run' };
  let settleTimerStart: number | null = null;
  const settledHistory: [number, number][] = [];
  let pokeTime = 0;
  let pokeWindowMaxSpeed = 0;
  let compressionBaselineMeanY: number | null = null;
  let peakFirstWaveAwake = 0;
  let bottomCohort: number[] = [];
  let metrics: Metrics | null = null;
  let readbackFailures = 0;

  let sleepFlags: Uint8Array | null = null;
  const readStates = async (): Promise<RigidBodyReadbackState[] | null> => {
    try {
      const states = await solver.readStates(renderer);
      sleepFlags = await solver.readSleepFlags(renderer);
      return states;
    } catch (err) {
      // Buffers can be GPU-unrealized for the first frames; render once and retry next sample.
      if (++readbackFailures <= 3) console.warn('[GATE] readback skipped:', err);
      // Inked materials carry an inkId-only MRT; r187 compiles a bare render of
      // them to an empty output struct, so render through the pipeline.
      if (ink) ink.render();
      else renderer.render(scene, camera);
      return null;
    }
  };

  const sampleMetrics = async (): Promise<void> => {
    const states = await readStates();
    if (!states) return;
    const dyn = states.filter((s) => s.inverseMass > 0);
    if (dyn.length === 0) return;
    let meanSpeed = 0;
    let maxSpeed = 0;
    let settled = 0;
    let pileHeight = 0;
    let cx = 0;
    let cz = 0;
    for (const s of dyn) {
      const speed = speedOf(s);
      meanSpeed += speed;
      maxSpeed = Math.max(maxSpeed, speed);
      if (speed < SETTLE_SPEED) settled++;
      pileHeight = Math.max(pileHeight, s.position[1]);
      cx += s.position[0];
      cz += s.position[2];
    }
    meanSpeed /= dyn.length;
    cx /= dyn.length;
    cz /= dyn.length;
    const radii = dyn.map((s) => Math.hypot(s.position[0] - cx, s.position[2] - cz)).sort((a, b) => a - b);
    const spreadRadius = radii[Math.floor(radii.length * 0.9)] ?? 0;
    let bottomMeanY: number | null = null;
    if (bottomCohort.length > 0) {
      const ys = bottomCohort.map((b) => states[b]?.position[1]).filter((y): y is number => y !== undefined);
      bottomMeanY = ys.length > 0 ? ys.reduce((a, b) => a + b, 0) / ys.length : null;
    }
    let asleep = 0;
    let firstWave = 0;
    let firstWaveAwake = 0;
    for (const s of dyn) {
      const isAsleep = (sleepFlags?.[s.body] ?? 0) === 1;
      if (isAsleep) asleep++;
      if (s.body <= firstWaveLastBody) {
        firstWave++;
        if (!isAsleep) firstWaveAwake++;
      }
    }
    metrics = {
      asleepFraction: asleep / dyn.length,
      firstWaveAwake: ragdollsSpawned > GATE_RAGDOLLS && firstWave > 0 ? firstWaveAwake / firstWave : null,
      dynamicCount: dyn.length,
      meanSpeed,
      maxSpeed,
      settledFraction: settled / dyn.length,
      pileHeight,
      spreadRadius,
      angleOfReposeDeg: spreadRadius > 0 ? (Math.atan2(pileHeight, spreadRadius) * 180) / Math.PI : 0,
      bottomMeanY,
    };
    if (phase === 'poked') pokeWindowMaxSpeed = Math.max(pokeWindowMaxSpeed, maxSpeed);
    if (phase === 'compressing' && metrics.firstWaveAwake !== null) peakFirstWaveAwake = Math.max(peakFirstWaveAwake, metrics.firstWaveAwake);
    if (phase === 'settled' && bottomCohort.length === 0) {
      bottomCohort = [...dyn].sort((a, b) => a.position[1] - b.position[1]).slice(0, 50).map((s) => s.body);
    }
  };

  const evaluateSettle = (m: Metrics, label: string): string => {
    const checks: [string, boolean][] = [
      [`settled ${(m.settledFraction * 100).toFixed(1)}% >= ${SETTLE_FRACTION_PASS * 100}%`, m.settledFraction >= SETTLE_FRACTION_PASS],
      [`maxSpeed ${m.maxSpeed.toFixed(2)} <= ${SETTLE_MAX_SPEED_PASS}`, m.maxSpeed <= SETTLE_MAX_SPEED_PASS],
      [`pileHeight ${m.pileHeight.toFixed(2)}m >= ${MIN_PILE_HEIGHT_PASS}m`, m.pileHeight >= MIN_PILE_HEIGHT_PASS],
    ];
    if (sleepOn) {
      checks.push([`asleep ${(m.asleepFraction * 100).toFixed(1)}% >= ${ASLEEP_FRACTION_PASS * 100}%`, m.asleepFraction >= ASLEEP_FRACTION_PASS]);
    }
    const pass = checks.every(([, ok]) => ok);
    const detail = checks.map(([txt, ok]) => `${ok ? 'OK' : 'X'} ${txt}`).join(' | ');
    console.info(`[GATE ${label}] ${pass ? 'PASS' : 'FAIL'} -- ${detail}`);
    return `${pass ? 'PASS' : 'FAIL'} (${detail})`;
  };

  const poke = async (): Promise<void> => {
    const states = await readStates();
    if (!states) return;
    const dyn = states.filter((s) => s.inverseMass > 0);
    const cx = dyn.reduce((a, s) => a + s.position[0], 0) / dyn.length;
    const cz = dyn.reduce((a, s) => a + s.position[2], 0) / dyn.length;
    const target = dyn
      .filter((s) => Math.hypot(s.position[0] - cx, s.position[2] - cz) < 3.0)
      .sort((a, b) => a.position[1] - b.position[1])[0];
    if (!target) return;
    solver.setBodyState(target.body, target.position, [5.0, 2.0, 0.0], [3.0, 0.0, 0.0]);
    setPhase('poked', `shoved body ${target.body}`);
    pokeTime = simTime;
    pokeWindowMaxSpeed = 0;
    verdicts.poke = 'pending';
    console.info(`[GATE poke] shoved body ${target.body} at y=${target.position[1].toFixed(2)}`);
  };

  const drop = (): void => {
    if (ragdollsSpawned >= GATE_RAGDOLLS + COMPRESSION_RAGDOLLS) return;
    compressionBaselineMeanY = metrics?.bottomMeanY ?? null;
    const baseY = (metrics?.pileHeight ?? 4) + 4.0;
    for (let i = 0; i < COMPRESSION_RAGDOLLS; i++) spawnRagdoll(GATE_RAGDOLLS + i, baseY, i);
    setPhase('compressing', 'wave dropped');
    settleTimerStart = null;
    settledHistory.length = 0;
    verdicts.compression = 'pending';
    console.info(`[GATE compression] dropped ${COMPRESSION_RAGDOLLS} ragdolls from y~${baseY.toFixed(1)}`);
  };

  const updatePhase = (): void => {
    const m = metrics;
    if (!m) return;
    // Rain is over once nothing remains above the spawn floor; the settle verdict judges speed.
    if (phase === 'raining' && m.pileHeight < SPAWN_BASE_Y + 2) {
      setPhase('settling', `pile top ${m.pileHeight.toFixed(2)} m`);
      settleTimerStart = simTime;
    }
    if (phase === 'settling' || phase === 'compressing') {
      settledHistory.push([simTime, m.settledFraction]);
      const windowStart = simTime - PLATEAU_WINDOW_S;
      while ((settledHistory[0]?.[0] ?? simTime) < windowStart) settledHistory.shift();
      const fractions = settledHistory.map(([, f]) => f);
      const plateaued = settledHistory.length > 1 && Math.max(...fractions) - Math.min(...fractions) <= PLATEAU_TOLERANCE;
      if (settleTimerStart === null) {
        settleTimerStart = simTime;
      } else if (simTime - settleTimerStart >= SETTLE_MIN_S && plateaued) {
        if (phase === 'settling') {
          verdicts.settle = evaluateSettle(m, 'settle');
          setPhase('settled', 'settle verdict recorded');
        } else {
          let note = 'bottom cohort unavailable';
          if (compressionBaselineMeanY !== null && m.bottomMeanY !== null) {
            note = `bottom-50 mean y ${compressionBaselineMeanY.toFixed(3)} -> ${m.bottomMeanY.toFixed(3)}`;
          }
          note += ` | wave woke at most ${(peakFirstWaveAwake * 100).toFixed(1)}% of the settled pile`;
          verdicts.compression = `${evaluateSettle(m, 'compression')} | ${note}`;
          console.info(`[GATE compression] ${note}`);
          setPhase('compression-evaluated', 'compression verdict recorded');
        }
      }
    }
    if (phase === 'poked' && simTime - pokeTime >= POKE_WINDOW_S) {
      const pass = pokeWindowMaxSpeed < EXPLOSION_SPEED && m.settledFraction >= 0.8;
      verdicts.poke = `${pass ? 'PASS' : 'FAIL'} (windowMax ${pokeWindowMaxSpeed.toFixed(2)} m/s, resettled ${(m.settledFraction * 100).toFixed(1)}%)`;
      console.info(`[GATE poke] ${verdicts.poke}`);
      setPhase('poke-evaluated', 'poke window closed');
    }
  };

  const snapshot = (): Snapshot => ({ t: +simTime.toFixed(2), phase, metrics });

  const verdictClass = (v: string): string => (v.startsWith('PASS') ? 'pass' : v.startsWith('FAIL') ? 'fail' : 'pending');
  let lastFrameMs = 0;
  const renderHud = (): void => {
    const m = metrics;
    const s = solver.stats;
    hud.innerHTML = [
      `<strong>BODYCOUNT pile gate</strong>  phase=${phase}`,
      `ragdolls ${ragdollsSpawned}  bodies ${solver.bodyCount}  t=${simTime.toFixed(1)}s`,
      `frame ${lastFrameMs.toFixed(1)} ms  solver ${s.solverMs.toFixed(1)} ms  broadphase ${s.broadPhaseMs.toFixed(1)} ms`,
      m ? `speed mean ${m.meanSpeed.toFixed(3)} max ${m.maxSpeed.toFixed(2)} m/s  settled ${(m.settledFraction * 100).toFixed(1)}%  asleep ${(m.asleepFraction * 100).toFixed(1)}%${sleepOn ? '' : ' (sleep OFF)'}` : 'sampling...',
      m ? `pile ${m.pileHeight.toFixed(2)} m  spread r90 ${m.spreadRadius.toFixed(2)} m  repose ~${m.angleOfReposeDeg.toFixed(1)} deg` : '',
      `settle:   <span class="${verdictClass(verdicts.settle)}">${verdicts.settle}</span>`,
      `poke:     <span class="${verdictClass(verdicts.poke)}">${verdicts.poke}</span>`,
      `compress: <span class="${verdictClass(verdicts.compression)}">${verdicts.compression}</span>`,
    ].filter((l) => l !== '').join('\n');
  };

  const stepSim = (): void => {
    solver.step(renderer);
    simTime += solver.deltaTime;
  };
  const syncVisuals = (): void => {
    for (const set of ragdolls.trackedVisualSets) set.syncVisuals(solver.engine);
  };

  const addButton = (label: string, onClick: () => void): void => {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', onClick);
    controls.appendChild(b);
  };
  let paused = false;
  addButton('Poke bottom (P)', () => void poke());
  addButton('Drop +100 (D)', drop);
  addButton('Pause (Space)', () => { paused = !paused; });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP') void poke();
    if (e.code === 'KeyD') drop();
    if (e.code === 'Space') { e.preventDefault(); paused = !paused; }
  });

  window.__gate = {
    step: async (n: number) => {
      for (let i = 0; i < n; i++) {
        stepSim();
        if ((i + 1) % 30 === 0 || i === n - 1) { await sampleMetrics(); updatePhase(); }
      }
      renderHud();
      return snapshot();
    },
    stepChecked: async (n: number) => {
      device.pushErrorScope('validation');
      for (let i = 0; i < n; i++) stepSim();
      const err = await device.popErrorScope();
      return err ? err.message : null;
    },
    sleepStats: async () => {
      // Hold the autorun so positions and anchors come from the same instant.
      const wasPaused = paused;
      paused = true;
      const states = await readStates();
      const raw = await solver.readSleepData(renderer);
      paused = wasPaused;
      if (!states || !raw) return null;
      const dyn = states.filter((st) => st.inverseMass > 0);
      const quietBuckets = [0, 0.05, 0.1, 0.25, 0.5];
      const quietHist = quietBuckets.map(() => 0);
      const driftBuckets = [0, 0.005, 0.01, 0.02, 0.05];
      const driftHist = driftBuckets.map(() => 0);
      let waking = 0;
      let asleep = 0;
      for (const st of dyn) {
        const o = st.body * 12;
        const quiet = raw[o + 3] ?? 0;
        const drift = Math.hypot(st.position[0] - (raw[o] ?? 0), st.position[1] - (raw[o + 1] ?? 0), st.position[2] - (raw[o + 2] ?? 0));
        if ((raw[o + 8] ?? 0) > 0) waking++;
        if ((raw[o + 9] ?? 0) > 0.5) asleep++;
        quietHist[quietBuckets.filter((b) => quiet >= b).length - 1]! += 1;
        driftHist[driftBuckets.filter((b) => drift >= b).length - 1]! += 1;
      }
      const label = (bs: number[]) => bs.map((b, i) => `>=${b}${i === bs.length - 1 ? '' : `<${bs[i + 1]}`}`);
      return {
        bodies: dyn.length,
        asleep,
        wakeLevelAboveZero: waking,
        quietSeconds: Object.fromEntries(label(quietBuckets).map((l, i) => [l, quietHist[i]])),
        driftFromAnchorM: Object.fromEntries(label(driftBuckets).map((l, i) => [l, driftHist[i]])),
      };
    },
    outliers: async (count = 10) => {
      const states = await readStates();
      if (!states) return null;
      return states
        .filter((st) => st.inverseMass > 0)
        .sort((a, b) => speedOf(b) - speedOf(a))
        .slice(0, count)
        .map((st) => ({
          body: st.body,
          ragdoll: Math.floor((st.body - 1) / BODIES_PER_RAGDOLL),
          part: (st.body - 1) % BODIES_PER_RAGDOLL,
          speed: +speedOf(st).toFixed(2),
          spin: +Math.hypot(...st.angularVelocity).toFixed(2),
          position: st.position.map((v) => +v.toFixed(2)),
          asleep: sleepFlags?.[st.body] === 1,
        }));
    },
    poke,
    drop,
    state: () => ({ ...snapshot(), verdicts: { ...verdicts }, ragdolls: ragdollsSpawned }),
    tune: (t) => solver.tune(t),
  };

  // Pipelines compile lazily on the first step; trap their validation errors
  // here so a shader failure is never lost to console-buffer eviction.
  device.pushErrorScope('validation');
  stepSim();
  const bootError = await device.popErrorScope();
  if (bootError) {
    window.__gateBootError = bootError.message;
    console.error('[GATE] GPU validation error on first step:', bootError.message);
  }

  if (new URLSearchParams(location.search).get('auto') === '1') {
    const pump = new MessageChannel();
    const log: Snapshot[] = [];
    let steps = 0;
    let pokeIssued = false;
    let dropIssued = false;
    const finish = (timedOut: boolean): void => {
      window.__gateReport = { done: true, timedOut, simTime: +simTime.toFixed(1), verdicts: { ...verdicts }, log };
      console.info('[GATE] AUTORUN COMPLETE', JSON.stringify({ timedOut, verdicts }));
    };
    const tick = async (): Promise<void> => {
      if (phase === 'compression-evaluated') return finish(false);
      if (simTime > SETTLE_TIMEOUT_S && (phase === 'raining' || phase === 'settling')) {
        verdicts.settle = `FAIL (not settled by t=${SETTLE_TIMEOUT_S}s)`;
        console.info(`[GATE settle] ${verdicts.settle}`);
        return finish(true);
      }
      if (simTime > COMPRESS_TIMEOUT_S) return finish(true);
      if (paused) {
        setTimeout(() => pump.port2.postMessage(0), 100);
        return;
      }
      for (let i = 0; i < 30; i++) stepSim();
      steps += 30;
      await sampleMetrics();
      updatePhase();
      renderHud();
      if (steps % 300 === 0) log.push(snapshot());
      if (phase === 'settled' && !pokeIssued) { pokeIssued = true; await poke(); }
      if (phase === 'poke-evaluated' && !dropIssued) { dropIssued = true; drop(); }
      pump.port2.postMessage(0);
    };
    pump.port1.onmessage = () => void tick();
    pump.port2.postMessage(0);
    console.info('[GATE] autorun engaged');
  }

  let lastTime = performance.now();
  let frame = 0;
  const animate = (): void => {
    requestAnimationFrame(animate);
    syncViewport(renderer, camera);
    const now = performance.now();
    lastFrameMs = now - lastTime;
    lastTime = now;
    if (!paused && !window.__gateReport && new URLSearchParams(location.search).get('auto') !== '1') {
      stepSim();
      if (++frame % 30 === 0) void sampleMetrics().then(updatePhase);
    }
    syncVisuals();
    renderHud();
    if (ink) ink.render();
    else renderer.render(scene, camera);
  };
  animate();
}

main().catch((err: unknown) => {
  const hud = document.getElementById('gate-hud');
  if (hud) hud.textContent = `BOOT FAILED: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
