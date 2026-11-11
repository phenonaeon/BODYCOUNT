// Pile gate — regression harness for every physics change (todo 1.E.8–1.E.10, M1.1).
// Dev-only page (/src/dev/gate/index.html); never part of the production bundle.
// Rains 500 ten-part ragdolls onto a plane and instruments settle quality,
// then pokes a bottom body and drops 100 more. `?auto=1` runs the whole
// protocol unattended through a MessageChannel pump, which keeps stepping in
// hidden tabs where requestAnimationFrame is throttled; verdicts go to the
// console and to window.__gateReport.
// Solver: three-avbd behind PileSolver (D-021). `?joints=ball` swaps the D-019
// plastic joints for free ones; `?yield=` sets their yield force.
// `?freeze=1` turns on the freeze tier (M1.1d): calm or old ragdolls are pinned
// as fixed colliders and leave the iterative solve. `?freezeSpeed=`, `freezeSpin=`,
// `freezeHold=`, `freezeAge=` override FREEZE_DEFAULTS (`freezeAge=Infinity`: no cap).
// `?ragdolls=` / `?wave=` resize the protocol; `?render=0` skips drawing during
// the autorun. Every autorun snapshot carries GPU ms/step and the frozen count, so the log is
// the cost-vs-frozen curve.
// `?shell=1` (implies freeze; M1.1e, UNVERIFIED on a GPU) takes frozen ragdolls out of
// the solver entirely: active bodies collide with slab colliders over a heightfield of
// the frozen records, frozen ragdolls draw instanced from their records, and impacts or
// over-steep slopes re-promote the top ones (see shell.ts). `shellCell=`, `shellExtent=`,
// `repose=` (deg), `shellCap=`, `shellSlack=`; `slabs=1` draws the slab colliders.

import * as THREE from 'three';
import { MeshStandardNodeMaterial, WebGPURenderer, type Node, type NodeMaterial } from 'three/webgpu';
import { float, instanceIndex } from 'three/tsl';
import { createInkPipeline, setInkId } from '../../render/ink';
import { createToonMaterial, createToonRamp } from '../../render/toon';
import { syncViewport } from '../../render/viewport';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PILE_DEFAULTS, PileSolver, type Body, type BodyReadback, type Joint, type StepProfile } from '../../physics/avbd/solver';
import { BODIES_PER_RAGDOLL, RAGDOLL_PARTS, addRagdoll, type Ragdoll } from '../../physics/avbd/ragdoll';
import { FreezeTracker, freezeRecord, recordPosition, type FreezeRule, type FrozenRecord } from '../../physics/avbd/freeze';
import { centredGrid } from '../../physics/pile/heightfield.ts';
import { FrozenDraw, GateShell, type ShellStats } from './shell.ts';

// Muted gray-box flesh/cloth tones for the inked look; colour carries no meaning yet.
const INK_PALETTE = [0xc9765b, 0xb5654d, 0xd08c6a, 0x9d5a47, 0xc27f66, 0xa86b55];
const PAPER = 0xe9e2d0;
/** Boxes per ragdoll: every part but the head sphere. */
const BOXES_PER_RAGDOLL = BODIES_PER_RAGDOLL - 1;

/** A positive integer URL parameter, clamped; the default when absent or bad. */
const intParam = (key: string, fallback: number, max: number): number => {
  const v = Number.parseInt(new URLSearchParams(location.search).get(key) ?? '', 10);
  return Number.isFinite(v) && v > 0 ? Math.min(v, max) : fallback;
};
// `?ragdolls=` / `?wave=` shrink the protocol for slow devices (the cloud
// SwiftShader harness runs 100 + 20). Verdicts at other sizes are not the
// 500 + 100 gate's verdicts; record the size with any result.
const GATE_RAGDOLLS = intParam('ragdolls', 500, 650);
const COMPRESSION_RAGDOLLS = intParam('wave', 100, 150);
const MAX_BODIES = 8192;
/** Shell mode: active ragdolls draw in list order, so their ink IDs start past every ragdoll index. */
const ACTIVE_INK_BASE = 1024;

const SPAWN_PER_LAYER = 25; // 5x5
const SPAWN_GRID_SPACING = 2.3;
const SPAWN_LAYER_HEIGHT = 2.4;
const SPAWN_BASE_Y = 4.0;

const SETTLE_SPEED = 0.15; // m/s: a body counts as settled below this
const SETTLE_FRACTION_PASS = 0.9;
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
  /** Share of the first wave's bodies still moving; null before the compression wave. */
  firstWaveMoving: number | null;
  /** Freeze tier: frozen bodies count in every figure above at speed 0. */
  frozenRagdolls: number;
  activeBodies: number;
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
  /** null: freeze tier off. */
  freeze: Readonly<FreezeRule> | null;
  log: Snapshot[];
}

interface Snapshot {
  t: number;
  phase: GatePhase;
  metrics: Metrics | null;
  /** GPU-complete ms per step over the last autorun batch; null outside the autorun. */
  msPerStep: number | null;
  frozenRagdolls: number;
  /** Shell mode only. */
  shell?: ShellStats;
}

interface GateDriver {
  step: (n: number) => Promise<Snapshot>;
  /** Steps inside a WebGPU validation scope; resolves to the first error message, or null. */
  stepChecked: (n: number) => Promise<string | null>;
  /** n steps, then waits for the GPU: CPU and total ms per step. */
  timedSteps: (n: number) => Promise<{ n: number; cpuMsPerStep: number; totalMsPerStep: number }>;
  /** The fastest dynamic bodies, with ragdoll and part. */
  outliers: (count?: number) => Promise<Record<string, unknown>[]>;
  /** How far the plastic limb joints have bent for good (degrees). */
  bends: () => Promise<Record<string, number>>;
  poke: () => Promise<void>;
  drop: () => void;
  pause: (p?: boolean) => void;
  state: () => Snapshot & { verdicts: Verdicts; ragdolls: number };
  /** Freeze tier counts; null when `?freeze=1` is off. */
  freezeStats: () => { rule: Readonly<FreezeRule>; frozenRagdolls: number; still: number; age: number; activeRagdolls: number } | null;
  /** Active-shell counts; null when `?shell=1` is off. */
  shellStats: () => ShellStats | null;
  /** GPU ms by phase for the next step, with the solver state behind it. */
  profile: () => Promise<StepProfile>;
  tune: PileSolver['tune'];
}

declare global {
  interface Window {
    __gate?: GateDriver;
    __gateReport?: GateReport;
    __gateBootError?: string;
    /** Set once the first step's GPU validation check has finished. */
    __gateBooted?: boolean;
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

const speedOf = (s: BodyReadback): number => Math.hypot(...s.velocity);

async function main(): Promise<void> {
  const hud = document.getElementById('gate-hud');
  const controls = document.getElementById('gate-controls');
  if (!hud || !controls) throw new Error('gate DOM missing');

  const renderer = new WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  const params = new URLSearchParams(location.search);
  const look = params.get('look') ?? 'ink';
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

  const jointMode = params.get('joints') === 'ball' ? 'ball' : 'plastic';
  const yieldParam = Number.parseFloat(params.get('yield') ?? '');
  const yieldForce = Number.isFinite(yieldParam) && yieldParam > 0 ? yieldParam : PILE_DEFAULTS.yieldForce;
  const solver = await PileSolver.create(renderer, { maxBodies: MAX_BODIES });
  const device = solver.device;
  console.info(`[GATE] three-avbd, joints ${jointMode}${jointMode === 'plastic' ? ` (yield ${yieldForce})` : ''}, dt ${solver.deltaTime.toFixed(4)}`);
  const freezeRule: Partial<FreezeRule> = {};
  for (const [param, key] of [['freezeSpeed', 'speed'], ['freezeSpin', 'spin'], ['freezeHold', 'hold'], ['freezeAge', 'ageCap']] as const) {
    const v = Number.parseFloat(params.get(param) ?? '');
    if (!Number.isNaN(v)) freezeRule[key] = v;
  }
  const shellOn = params.get('shell') === '1';
  const freezer = params.get('freeze') === '1' || shellOn ? new FreezeTracker<number>(freezeRule) : null;
  if (freezer) console.info(`[GATE] freeze tier on ${JSON.stringify(freezer.rule)}`);
  const numParam = (name: string): number | undefined => {
    const v = Number.parseFloat(params.get(name) ?? '');
    return Number.isFinite(v) ? v : undefined;
  };
  // Static ground slab; its top face sits at y = 0 under the visual plane.
  const groundBody = solver.addBox({ halfExtents: [50, 1, 50], position: [0, -1, 0], fixed: true });

  // Zero-copy instanced draws from the solver's body buffer. Instances run in
  // slot order and ragdolls are added whole, so instance i of the boxes is
  // ragdoll floor(i / 9) and instance i of the heads is ragdoll i: one ink ID
  // per person, so people separate but joints stay seamless. The box filter
  // excludes the ground by identity, not `fixed`: BodyMesh re-filters when bodies
  // are added, and frozen (fixed) ragdolls must keep drawing and keep their index.
  // `color` and `inkBase` serve the shell's draws; the default draw passes neither.
  const bodyMaterial = (inkId: Node<'uint'>, color?: number, inkBase = 0): NodeMaterial => {
    const m = look === 'ink'
      ? createToonMaterial(color ?? INK_PALETTE[0]!, ramp)
      : new MeshStandardNodeMaterial({ roughness: 0.8, ...(color !== undefined ? { color } : {}) });
    if (look === 'ink') setInkId(m, float(inkId).add(1 + inkBase));
    return m;
  };
  // Shell mode draws active ragdolls from lists kept ragdoll by ragdoll (bodies are
  // removed and re-added, so slot order no longer groups a person's parts), with ink
  // IDs past every ragdoll index; frozen ones draw from their records with ID r + 1.
  const boxList: Body[] = [];
  const headList: Body[] = [];
  const boxes = shellOn
    ? solver.createMesh({ bodies: boxList, material: bodyMaterial(instanceIndex.div(BOXES_PER_RAGDOLL), undefined, ACTIVE_INK_BASE) })
    : solver.createMesh({ bodies: (b) => b.shape === 'box' && b !== groundBody, material: bodyMaterial(instanceIndex.div(BOXES_PER_RAGDOLL)) });
  const heads = shellOn
    ? solver.createMesh({ bodies: headList, material: bodyMaterial(instanceIndex, undefined, ACTIVE_INK_BASE) })
    : solver.createMesh({ bodies: 'sphere', material: bodyMaterial(instanceIndex) });
  scene.add(boxes, heads);
  const ink = look === 'ink' ? createInkPipeline(renderer, scene, camera, { fullWidthDistance: 30 }) : null;

  const partOf = new Map<Body, { ragdoll: number; part: string }>();
  /** Limb joints of ragdoll i (replaced when the shell rebuilds it). */
  const limbJointsOf: Joint[][] = [];
  const firstWave = new Set<Body>();
  /** Bodies of ragdoll i, in RAGDOLL_PARTS order. */
  const ragdollBodies: Body[][] = [];
  const frozen = new Map<number, FrozenRecord<number>>();
  const frozenBodies = new Set<Body>();
  let ragdollsSpawned = 0;
  let simTime = 0;
  const colorOf = (index: number): number => INK_PALETTE[index % INK_PALETTE.length]!;
  /** Bookkeeping for ragdoll `index`'s (new) bodies: parts, colour, cohort, joints, shell draw lists. */
  const adopt = (index: number, ragdoll: Ragdoll): void => {
    const color = colorOf(index);
    ragdoll.bodies.forEach((body, i) => {
      partOf.set(body, { ragdoll: index, part: RAGDOLL_PARTS[i]! });
      (body.shape === 'sphere' ? heads : boxes).setColor(body, color);
      if (index < GATE_RAGDOLLS) firstWave.add(body);
      if (shellOn) (body.shape === 'sphere' ? headList : boxList).push(body);
    });
    limbJointsOf[index] = ragdoll.limbJoints;
    ragdollBodies[index] = ragdoll.bodies;
  };
  // `local` positions the ragdoll within its wave; `index` keeps jitter and colour unique.
  const spawnRagdoll = (index: number, baseY: number, local = index): void => {
    const slot = local % SPAWN_PER_LAYER;
    const layer = Math.floor(local / SPAWN_PER_LAYER);
    const x = ((slot % 5) - 2) * SPAWN_GRID_SPACING + (hash01(index * 13.1 + 0.7) - 0.5) * 0.9;
    const z = (Math.floor(slot / 5) - 2) * SPAWN_GRID_SPACING + (hash01(index * 17.3 + 2.1) - 0.5) * 0.9;
    const y = baseY + layer * SPAWN_LAYER_HEIGHT + hash01(index * 23.7 + 4.9) * 0.8;
    const ragdoll = addRagdoll(solver, {
      root: [x, y, z],
      rotation: quatFromEuler(
        (hash01(index * 31.1 + 9.0) - 0.5) * 0.6,
        (hash01(index * 29.9 + 7.0) - 0.5) * Math.PI,
        (hash01(index * 37.7 + 11.0) - 0.5) * 0.6,
      ),
      joints: jointMode,
      yieldForce,
    });
    adopt(index, ragdoll);
    freezer?.register(index, simTime);
    ragdollsSpawned++;
  };
  const shellCell = numParam('shellCell');
  const reposeDeg = numParam('repose');
  const shellCap = numParam('shellCap');
  const shell = shellOn
    ? new GateShell(
      {
        solver,
        joints: jointMode,
        yieldForce,
        colorOf,
        bodiesOf: (r) => ragdollBodies[r] ?? [],
        shelled: (r) => {
          for (const list of [boxList, headList]) list.splice(0, list.length, ...list.filter((b) => b.alive));
          for (const b of ragdollBodies[r] ?? []) frozenBodies.delete(b);
        },
        rebuilt: (r, ragdoll) => {
          adopt(r, ragdoll);
          frozen.delete(r);
          freezer?.register(r, simTime);
        },
      },
      new FrozenDraw(GATE_RAGDOLLS + COMPRESSION_RAGDOLLS, (inkId) => bodyMaterial(inkId, 0xffffff)),
      {
        grid: centredGrid(numParam('shellExtent') ?? 40, shellCell !== undefined ? { cell: shellCell } : {}),
        repose: {
          horizon: 30 * solver.deltaTime,
          ...(reposeDeg !== undefined ? { reposeDeg } : {}),
          ...(shellCap !== undefined ? { cap: shellCap } : {}),
        },
        slack: numParam('shellSlack') ?? 0,
      },
    )
    : null;
  if (shell) {
    scene.add(shell.draw.boxes, shell.draw.heads);
    if (params.get('slabs') === '1') {
      scene.add(solver.createMesh({ bodies: shell.slabBodies, material: new MeshStandardNodeMaterial({ color: 0x3b6cff, transparent: true, opacity: 0.35 }) }));
    }
    console.info(`[GATE] active shell on: grid ${JSON.stringify(shell.hf.spec)}, slabs ${JSON.stringify(shell.columns.rule)}, repose ${JSON.stringify(shell.relaxer.rule)}`);
  }
  for (let i = 0; i < GATE_RAGDOLLS; i++) spawnRagdoll(i, SPAWN_BASE_Y);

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
  let peakFirstWaveMoving = 0;
  let bottomCohort: Body[] = [];
  let metrics: Metrics | null = null;
  /** Active bodies from the last read plus every frozen body at its record pose, speed 0. */
  interface Sample { body: Body; position: readonly [number, number, number]; speed: number }
  let lastSamples: Sample[] = [];
  let lastMsPerStep: number | null = null;

  // Runs straight after a read, before any step: PileSolver.freeze pins at the
  // last-read pose. (Off the autorun, rAF keeps stepping while a read is in
  // flight, so a body can be pinned a few frames stale; calm bodies move < 1 mm.)
  const freezeSettled = (dyn: BodyReadback[]): void => {
    if (!freezer) return;
    const readOf = new Map(dyn.map((s) => [s.body, s]));
    const samples = new Map<number, BodyReadback[]>();
    ragdollBodies.forEach((bodies, r) => {
      if (frozen.has(r)) return;
      const parts = bodies.map((b) => readOf.get(b));
      if (parts.every((p) => p !== undefined)) samples.set(r, parts);
    });
    for (const d of freezer.update(simTime, samples)) {
      const bodies = ragdollBodies[d.group]!;
      const record = freezeRecord(d, simTime, samples.get(d.group)!);
      frozen.set(d.group, record);
      solver.freeze(bodies);
      for (const b of bodies) frozenBodies.add(b);
      shell?.pin(record);
    }
  };

  const sampleMetrics = async (): Promise<void> => {
    const dyn = await solver.read();
    freezeSettled(dyn);
    const samples: Sample[] = [];
    for (const s of dyn) if (!frozenBodies.has(s.body)) samples.push({ body: s.body, position: s.position, speed: speedOf(s) });
    const activeBodies = samples.length;
    for (const r of frozen.values()) ragdollBodies[r.group]!.forEach((body, i) => samples.push({ body, position: recordPosition(r, i), speed: 0 }));
    if (samples.length === 0) return;
    lastSamples = samples;
    let meanSpeed = 0;
    let maxSpeed = 0;
    let settled = 0;
    let pileHeight = 0;
    let cx = 0;
    let cz = 0;
    let firstWaveCount = 0;
    let firstWaveMoving = 0;
    for (const s of samples) {
      const speed = s.speed;
      meanSpeed += speed;
      maxSpeed = Math.max(maxSpeed, speed);
      if (speed < SETTLE_SPEED) settled++;
      pileHeight = Math.max(pileHeight, s.position[1]);
      cx += s.position[0];
      cz += s.position[2];
      if (firstWave.has(s.body)) {
        firstWaveCount++;
        if (speed >= SETTLE_SPEED) firstWaveMoving++;
      }
    }
    meanSpeed /= samples.length;
    cx /= samples.length;
    cz /= samples.length;
    const radii = samples.map((s) => Math.hypot(s.position[0] - cx, s.position[2] - cz)).sort((a, b) => a - b);
    const spreadRadius = radii[Math.floor(radii.length * 0.9)] ?? 0;
    let bottomMeanY: number | null = null;
    if (bottomCohort.length > 0) {
      const cohort = new Set(bottomCohort);
      const ys = samples.filter((s) => cohort.has(s.body)).map((s) => s.position[1]);
      bottomMeanY = ys.length > 0 ? ys.reduce((a, b) => a + b, 0) / ys.length : null;
    }
    metrics = {
      firstWaveMoving: ragdollsSpawned > GATE_RAGDOLLS && firstWaveCount > 0 ? firstWaveMoving / firstWaveCount : null,
      dynamicCount: samples.length,
      meanSpeed,
      maxSpeed,
      settledFraction: settled / samples.length,
      pileHeight,
      spreadRadius,
      angleOfReposeDeg: spreadRadius > 0 ? (Math.atan2(pileHeight, spreadRadius) * 180) / Math.PI : 0,
      bottomMeanY,
      frozenRagdolls: frozen.size,
      activeBodies,
    };
    if (phase === 'poked') pokeWindowMaxSpeed = Math.max(pokeWindowMaxSpeed, maxSpeed);
    if (phase === 'compressing' && metrics.firstWaveMoving !== null) peakFirstWaveMoving = Math.max(peakFirstWaveMoving, metrics.firstWaveMoving);
    // Shell pass last, still before any step: these metrics count re-promoted ragdolls
    // as frozen (as read); the next sample sees them active.
    shell?.update(dyn.filter((s) => !frozenBodies.has(s.body)));
  };

  const evaluateSettle = (m: Metrics, label: string): string => {
    const checks: [string, boolean][] = [
      [`settled ${(m.settledFraction * 100).toFixed(1)}% >= ${SETTLE_FRACTION_PASS * 100}%`, m.settledFraction >= SETTLE_FRACTION_PASS],
      [`maxSpeed ${m.maxSpeed.toFixed(2)} <= ${SETTLE_MAX_SPEED_PASS}`, m.maxSpeed <= SETTLE_MAX_SPEED_PASS],
      [`pileHeight ${m.pileHeight.toFixed(2)}m >= ${MIN_PILE_HEIGHT_PASS}m`, m.pileHeight >= MIN_PILE_HEIGHT_PASS],
    ];
    const pass = checks.every(([, ok]) => ok);
    const detail = checks.map(([txt, ok]) => `${ok ? 'OK' : 'X'} ${txt}`).join(' | ');
    console.info(`[GATE ${label}] ${pass ? 'PASS' : 'FAIL'} -- ${detail}`);
    return `${pass ? 'PASS' : 'FAIL'} (${detail})`;
  };

  const poke = async (): Promise<void> => {
    const dyn = await solver.read();
    if (dyn.length === 0) {
      // Freeze/shell mode can leave nothing active: there is no body to shove. Say so
      // rather than hang the autorun; the compression wave then tests re-promotion.
      verdicts.poke = 'SKIPPED (no active bodies: every ragdoll is frozen)';
      console.info(`[GATE poke] ${verdicts.poke}`);
      setPhase('poke-evaluated', 'nothing to poke');
      return;
    }
    const cx = dyn.reduce((a, s) => a + s.position[0], 0) / dyn.length;
    const cz = dyn.reduce((a, s) => a + s.position[2], 0) / dyn.length;
    const target = dyn
      .filter((s) => Math.hypot(s.position[0] - cx, s.position[2] - cz) < 3.0)
      .sort((a, b) => a.position[1] - b.position[1])[0];
    if (!target) {
      verdicts.poke = 'SKIPPED (no active body within 3 m of the pile centre)';
      console.info(`[GATE poke] ${verdicts.poke}`);
      setPhase('poke-evaluated', 'nothing to poke');
      return;
    }
    solver.setBodyState(target.body, { velocity: [5.0, 2.0, 0.0], angularVelocity: [3.0, 0.0, 0.0] });
    const who = partOf.get(target.body);
    setPhase('poked', `shoved ragdoll ${who?.ragdoll ?? '?'} ${who?.part ?? ''}`);
    pokeTime = simTime;
    pokeWindowMaxSpeed = 0;
    verdicts.poke = 'pending';
    console.info(`[GATE poke] shoved ragdoll ${who?.ragdoll ?? '?'} ${who?.part ?? ''} at y=${target.position[1].toFixed(2)}`);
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
          // The 50 lowest bodies, taken at the verdict: the autorun pokes in the
          // same tick, so a later 'settled' sample never happens.
          bottomCohort = [...lastSamples].sort((a, b) => a.position[1] - b.position[1]).slice(0, 50).map((s) => s.body);
          setPhase('settled', 'settle verdict recorded');
        } else {
          let note = 'bottom cohort unavailable';
          if (compressionBaselineMeanY !== null && m.bottomMeanY !== null) {
            note = `bottom-50 mean y ${compressionBaselineMeanY.toFixed(3)} -> ${m.bottomMeanY.toFixed(3)}`;
          }
          note += ` | wave set at most ${(peakFirstWaveMoving * 100).toFixed(1)}% of the settled pile moving`;
          if (freezer && !shell) note += ` | freeze on: ${frozen.size} ragdolls frozen, and frozen bodies do not compress (re-promotion is M1.1e)`;
          if (shell) note += ` | shell on: ${frozen.size} ragdolls frozen (frozen bodies do not compress) ${JSON.stringify(shell.stats())}`;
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

  const snapshot = (): Snapshot => ({
    t: +simTime.toFixed(2),
    phase,
    metrics,
    msPerStep: lastMsPerStep === null ? null : +lastMsPerStep.toFixed(2),
    frozenRagdolls: frozen.size,
    ...(shell ? { shell: shell.stats() } : {}),
  });

  const shellLine = (st: ShellStats): string =>
    `shell: ${st.shelled} shelled  ${st.pinned} pinned (${st.waitingOnBury} wait, ${st.offGrid} off grid)  ${st.slabs} slabs  ${st.promoted} re-promoted (max lift ${st.maxLift} m)  queue ${st.queued}`;
  const verdictClass = (v: string): string => (v.startsWith('PASS') ? 'pass' : v.startsWith('FAIL') ? 'fail' : 'pending');
  let lastFrameMs = 0;
  const renderHud = (): void => {
    const m = metrics;
    hud.innerHTML = [
      `<strong>BODYCOUNT pile gate</strong>  three-avbd  joints ${jointMode}${jointMode === 'plastic' ? ` (yield ${yieldForce})` : ''}  phase=${phase}`,
      `ragdolls ${ragdollsSpawned}  bodies ${solver.bodyCount}  t=${simTime.toFixed(1)}s  frame ${lastFrameMs.toFixed(1)} ms`,
      m ? `speed mean ${m.meanSpeed.toFixed(3)} max ${m.maxSpeed.toFixed(2)} m/s  settled ${(m.settledFraction * 100).toFixed(1)}%` : 'sampling...',
      m ? `pile ${m.pileHeight.toFixed(2)} m  spread r90 ${m.spreadRadius.toFixed(2)} m  repose ~${m.angleOfReposeDeg.toFixed(1)} deg` : '',
      freezer ? `freeze: ${frozen.size} ragdolls frozen  ${m ? m.activeBodies : '?'} bodies active${lastMsPerStep === null ? '' : `  step ${lastMsPerStep.toFixed(1)} ms`}` : '',
      shell ? shellLine(shell.stats()) : '',
      `settle:   <span class="${verdictClass(verdicts.settle)}">${verdicts.settle}</span>`,
      `poke:     <span class="${verdictClass(verdicts.poke)}">${verdicts.poke}</span>`,
      `compress: <span class="${verdictClass(verdicts.compression)}">${verdicts.compression}</span>`,
    ].filter((l) => l !== '').join('\n');
  };

  const stepSim = (): void => {
    solver.step();
    simTime += solver.deltaTime;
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
    timedSteps: async (n: number) => {
      await device.queue.onSubmittedWorkDone();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) stepSim();
      const t1 = performance.now();
      await device.queue.onSubmittedWorkDone();
      const t2 = performance.now();
      return { n, cpuMsPerStep: +((t1 - t0) / n).toFixed(2), totalMsPerStep: +((t2 - t0) / n).toFixed(2) };
    },
    outliers: async (count = 10) => {
      const dyn = await solver.read();
      return dyn
        .sort((a, b) => speedOf(b) - speedOf(a))
        .slice(0, count)
        .map((s) => ({
          ...partOf.get(s.body),
          speed: +speedOf(s).toFixed(2),
          spin: +Math.hypot(...s.angularVelocity).toFixed(2),
          position: s.position.map((v) => +v.toFixed(2)),
        }));
    },
    bends: async () => {
      await solver.readJoints();
      const deg = limbJointsOf.flat().map((j) => (j.bend * 180) / Math.PI).sort((a, b) => a - b);
      const at = (p: number): number => +(deg[Math.floor((deg.length - 1) * p)] ?? 0).toFixed(1);
      return { joints: deg.length, median: at(0.5), p90: at(0.9), max: at(1), over30: deg.filter((d) => d > 30).length };
    },
    poke,
    drop,
    pause: (p = true) => { paused = p; },
    state: () => ({ ...snapshot(), verdicts: { ...verdicts }, ragdolls: ragdollsSpawned }),
    tune: (t) => solver.tune(t),
    shellStats: () => shell?.stats() ?? null,
    profile: () => solver.profileStep(),
    freezeStats: () => {
      if (!freezer) return null;
      const records = [...frozen.values()];
      return {
        rule: freezer.rule,
        frozenRagdolls: records.length,
        still: records.filter((r) => r.reason === 'still').length,
        age: records.filter((r) => r.reason === 'age').length,
        activeRagdolls: freezer.active,
      };
    },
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
  window.__gateBooted = true;

  if (params.get('auto') === '1') {
    const pump = new MessageChannel();
    const log: Snapshot[] = [];
    let steps = 0;
    let loggedPhase: GatePhase = phase;
    let pokeIssued = false;
    let dropIssued = false;
    const finish = (timedOut: boolean): void => {
      window.__gateReport = { done: true, timedOut, simTime: +simTime.toFixed(1), verdicts: { ...verdicts }, freeze: freezer?.rule ?? null, log };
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
      // GPU-complete time per step for this batch: the cost-vs-frozen curve.
      await device.queue.onSubmittedWorkDone();
      const t0 = performance.now();
      for (let i = 0; i < 30; i++) stepSim();
      await device.queue.onSubmittedWorkDone();
      lastMsPerStep = (performance.now() - t0) / 30;
      steps += 30;
      await sampleMetrics();
      updatePhase();
      renderHud();
      if (steps % 300 === 0 || phase !== loggedPhase) {
        log.push(snapshot());
        loggedPhase = phase;
      }
      if (phase === 'settled' && !pokeIssued) { pokeIssued = true; await poke(); }
      if (phase === 'poke-evaluated' && !dropIssued) { dropIssued = true; drop(); }
      pump.port2.postMessage(0);
    };
    pump.port1.onmessage = () => void tick();
    pump.port2.postMessage(0);
    console.info('[GATE] autorun engaged');
  }

  const noRender = params.get('render') === '0';
  let lastTime = performance.now();
  let frame = 0;
  const animate = (): void => {
    requestAnimationFrame(animate);
    syncViewport(renderer, camera);
    const now = performance.now();
    lastFrameMs = now - lastTime;
    lastTime = now;
    if (!paused && !window.__gateReport && params.get('auto') !== '1') {
      stepSim();
      if (++frame % 30 === 0) void sampleMetrics().then(updatePhase);
    }
    renderHud();
    // `?render=0`: no drawing while the autorun steps, so msPerStep is physics
    // only. The finished pile is drawn once the report exists.
    if (noRender && !window.__gateReport) return;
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
