// The witness stage as a scene module (todo M1.5, M1 exit): the witness
// bench's setup and step loop (src/dev/witness/main.ts, which stays as the
// regression bench) packaged for the app. Created when the journey picks a
// counted event, disposed on the way up.
//
// Everything is in the stage's local frame (stage.ts): metres, +X east, +Y up,
// +Z south, origin at the event's GPS, ground at y = 0. `anchor` carries that
// frame: add it under FloatingOrigin.world and three composes stage - eye in
// doubles on the CPU (D-015), so a pile 48 m from the eye is exact while the
// planet is 6,378 km away.
//
// One step (1/60 s), as the bench:
//   1. admit due bodies in emission order while promotion.ts's ledger allows;
//   2. Rapier steps the heroes, the pile solver steps the pile;
//   3. heroes that reach the surface under them become posed pile ragdolls.
// `sample()` reads the pile back (every 30 steps in the app): freeze tier,
// the surface grid, pile speeds. `completion()` is the journey's witnessDone
// signal (completion.ts).
//
// Differences from the bench, all deliberate:
//   - Emission starts on `start()` (the design's Play), not on boot. Before
//     that the worlds exist and one warm-up step compiles the solver's
//     pipelines, so pressing Play does not hitch.
//   - `endEmission()` (the journey's skip) stops admitting; what was released
//     is the run.
//   - Lights, camera and ink are the app's: one renderer, one ink pipeline.
//   - The ground disc's colour is a parameter (the app matches the globe's land).
//
// UNVERIFIED (no GPU in the session that wrote this): all of it at runtime, as
// the bench. In particular, whether three-avbd's BodyMesh honours a parent
// transform (the anchor) is untested: the bench draws it at the scene root.

import * as THREE from 'three';
import type { Node, NodeMaterial, WebGPURenderer } from 'three/webgpu';
import { float, instanceIndex } from 'three/tsl';
import { setInkId } from '../../render/ink.ts';
import { createToonMaterial, createToonRamp } from '../../render/toon.ts';
import type { EventRecord, TimelineRow } from '../../data/parse.ts';
import { PILE_DEFAULTS, PileSolver, type Body, type BodyReadback } from '../../physics/avbd/solver.ts';
import { FreezeTracker, freezeRecord, recordPosition, type FreezeRule, type FrozenRecord } from '../../physics/avbd/freeze.ts';
import {
  EMPTY_LEDGER, PROMOTION_DEFAULTS, admitHero, freeze as freezeSlots, stepHero,
  type HeroPhase, type Ledger, type PromotionConfig, type PromotionReason,
} from '../../physics/promotion.ts';
import { HeroWorld } from '../../physics/rapier/heroWorld.ts';
import { addPosedRagdoll } from '../../physics/rapier/handoff.ts';
import { PARTS, facingYaw, heroSample, maxPartSpeed, poseStrain, rigidParts, yawQuat, type PartState } from '../../physics/rapier/ragdollLayout.ts';
import { stageFromEvent, stageQuaternion, type Stage } from './stage.ts';
import { planEmission, type CountedEmission } from './emission.ts';
import { pileHeightAt, planLaunches, type Launch } from './ballistic.ts';
import { PileSurface } from './pileSurface.ts';
import { INITIAL_COMPLETION, witnessCompletion, type CompletionConfig, type CompletionState, type CompletionVerdict } from './completion.ts';

// The gate's gray-box tones; colour carries no meaning yet.
const INK_PALETTE = [0xc9765b, 0xb5654d, 0xd08c6a, 0x9d5a47, 0xc27f66, 0xa86b55];
export const WITNESS_GROUND_COLOR = 0xb9ad94;
const GROUND_INK_ID = 65535;
/** Hero ink IDs start here (pile ragdolls are 1..N): a person's lines change when they land, by design. */
const HERO_INK_BASE = 30000;
const BOXES_PER_RAGDOLL = PARTS.length - 1;
/** Box instance of part i within its ragdoll (the head is the one sphere). */
const boxSlot = (part: number): number => (part === 0 ? 0 : part - 1);
/** A pile body counts as a resident (not an arrival) this long after its handoff. */
const RESIDENT_AFTER_S = 1.5;

export interface WitnessOptions {
  /** Simulated bodies (default 500, M1's). */
  cap?: number;
  seed?: number;
  /** Freeze tier (default on, as the bench). */
  freeze?: boolean;
  freezeRule?: Partial<FreezeRule>;
  joints?: 'plastic' | 'ball';
  yieldForce?: number;
  promotion?: Partial<PromotionConfig>;
  completion?: Partial<CompletionConfig>;
  groundColor?: number;
  /** Ground disc radius (m): a flat stage to a far horizon (3 mm sag at 200 m; stage.ts). */
  groundRadius?: number;
}

export interface WitnessSnapshot {
  t: number;
  released: number;
  inFlight: number;
  promoted: number;
  frozen: number;
  queued: number;
  activeBodies: number;
  maxPileSpeed: number;
  maxResidentSpeed: number;
  /** CPU ms of the last step (Rapier + pile submit + handoffs). */
  stepMs: number;
  rapierMs: number;
  deathsLanded: number;
}

export interface WitnessReport {
  event: string;
  count: number;
  bodies: number;
  deathsPerBody: number;
  ratio: string;
  joints: string;
  freeze: Readonly<FreezeRule> | null;
  emission: { started: boolean; ended: boolean; startedAtS: number | null };
  simTime: number;
  completion: { done: boolean; timedOut: boolean };
  counts: { released: number; promoted: number; frozen: number; inFlight: number; notLaunched: number; reasons: Record<PromotionReason, number> };
  deathsLanded: number;
  handoff: {
    maxImpactSpeed: number;
    maxTrunkSpeed: number;
    minClearance: number;
    maxPoseTurnDeg: number;
    maxAnchorGap: number;
    maxGroundWaitS: number;
    peakInFlight: number;
  };
  pile: { maxSpeed: number; maxResidentSpeed: number; finalMaxSpeed: number; activeBodies: number };
  timing: { stepMsAvg: number; stepMsMax: number; rapierMsAvg: number; rapierMsMax: number; steps: number };
  identifiedLife: string;
  warmupError: string | null;
}

export interface WitnessScene {
  readonly event: EventRecord;
  readonly stage: Stage;
  readonly plan: CountedEmission;
  /** "1 body = 41 deaths": the disclosed scale (emission.ts). */
  readonly ratio: string;
  /** The stage frame: add under FloatingOrigin.world. */
  readonly anchor: THREE.Group;
  /** Stage-local up in world axes (for the app's sky light). */
  readonly up: readonly [number, number, number];
  readonly started: boolean;
  /** Seconds of simulated time since creation. */
  readonly simTime: number;
  readonly deltaTime: number;
  /** Starts the emission clock (Play). Idempotent. */
  start: () => void;
  /** Stops admitting new bodies; what was released is the run. */
  endEmission: () => void;
  step: () => void;
  /** Pile readback, freeze tier and surface grid. Overlapping calls are dropped. */
  sample: () => Promise<void>;
  drawHeroes: () => void;
  snapshot: () => WitnessSnapshot;
  completion: () => CompletionVerdict;
  report: () => WitnessReport;
  setBodiesVisible: (visible: boolean) => void;
  dispose: () => void;
}

const round = (n: number, d = 2): number => +n.toFixed(d);
const fmt = (n: number): string => n.toLocaleString('en-US');

export function ratioText(deathsPerBody: number): string {
  return `1 body = ${fmt(deathsPerBody)} death${deathsPerBody === 1 ? '' : 's'}`;
}

export async function createWitnessScene(
  renderer: WebGPURenderer,
  event: EventRecord,
  rows: readonly TimelineRow[],
  options: WitnessOptions = {},
): Promise<WitnessScene> {
  const seed = options.seed ?? 0;
  const plan = planEmission(event, rows, { cap: options.cap ?? 500, seed });
  if (plan.kind === 'uncounted') throw new Error(`${event.id}: count not established in the sources; no witness sequence (D-020)`);
  const stage = stageFromEvent(event);
  const bodies = plan.bodies;
  const launches: Launch[] = planLaunches(bodies.length, { seed });
  const ratio = ratioText(plan.deathsPerBody);
  const jointMode = options.joints ?? 'plastic';
  const yieldForce = options.yieldForce ?? PILE_DEFAULTS.yieldForce;
  const promo: Partial<PromotionConfig> = { ...options.promotion };
  const heroCap = promo.heroCap ?? PROMOTION_DEFAULTS.heroCap;

  // --- Stage frame and ground ---
  const anchor = new THREE.Group();
  anchor.name = `witness-stage-${event.id}`;
  anchor.position.set(stage.origin[0], stage.origin[1], stage.origin[2]);
  const q = stageQuaternion(stage);
  anchor.quaternion.set(q[0], q[1], q[2], q[3]);
  const group = new THREE.Group();
  anchor.add(group);

  const ramp = createToonRamp();
  const groundMaterial = createToonMaterial(options.groundColor ?? WITNESS_GROUND_COLOR, ramp);
  setInkId(groundMaterial, GROUND_INK_ID);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(options.groundRadius ?? 1500, 128).rotateX(-Math.PI / 2), groundMaterial);
  ground.name = 'witness-ground';
  group.add(ground);

  // --- Pile solver (as the gate and the bench) ---
  const solver = await PileSolver.create(renderer, { maxBodies: Math.max(8192, bodies.length * PARTS.length + 64) });
  const device = solver.device;
  const groundBody = solver.addBox({ halfExtents: [80, 1, 80], position: [0, -1, 0], fixed: true });
  const freezer = options.freeze === false ? null : new FreezeTracker<number>(options.freezeRule ?? {});

  const pileMaterial = (inkId: Node<'uint'>): NodeMaterial => {
    const m = createToonMaterial(INK_PALETTE[0] ?? 0xc9765b, ramp);
    setInkId(m, float(inkId).add(1));
    return m;
  };
  const pileBoxes = solver.createMesh({ bodies: (b) => b.shape === 'box' && b !== groundBody, material: pileMaterial(instanceIndex.div(BOXES_PER_RAGDOLL)) });
  const pileHeads = solver.createMesh({ bodies: 'sphere', material: pileMaterial(instanceIndex) });
  group.add(pileBoxes, pileHeads);

  const heroMaterial = (inkId: Node<'uint'>): NodeMaterial => {
    const m = createToonMaterial(0xffffff, ramp); // instance colour carries the tone
    setInkId(m, float(inkId).add(HERO_INK_BASE), { hero: true });
    return m;
  };
  const heroBoxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), heroMaterial(instanceIndex.div(BOXES_PER_RAGDOLL)), heroCap * BOXES_PER_RAGDOLL);
  const heroHeads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), heroMaterial(instanceIndex), heroCap);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const white = new THREE.Color(0xffffff);
  for (const mesh of [heroBoxes, heroHeads]) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.setMatrixAt(i, hidden);
      mesh.setColorAt(i, white); // instanceColor must exist before the first compile
    }
    mesh.frustumCulled = false; // instances move; the cached bounds would cull them
    group.add(mesh);
  }

  const heroes = await HeroWorld.create({ joints: jointMode === 'ball' ? 'ball' : 'fixed' });

  // --- State ---
  let phases: HeroPhase[] = [];
  let startedAt: number | null = null;
  let endedAt: number | null = null;
  let ledger: Ledger = EMPTY_LEDGER;
  let nextAdmit = 0;
  let simTime = 0;
  const freeSlots = Array.from({ length: heroCap }, (_, i) => heroCap - 1 - i);
  const slotOf = new Map<number, number>();
  const pile: { emission: number; bodies: Body[]; promotedS: number }[] = [];
  const bodyInfo = new Map<Body, { pile: number; part: number }>();
  const frozen = new Map<number, FrozenRecord<number>>();
  const frozenBodies = new Set<Body>();
  const surface = new PileSurface();
  const reasons: Record<PromotionReason, number> = { 'near-pile': 0, contact: 0, timeout: 0 };
  const handoff = { maxImpactSpeed: 0, maxTrunkSpeed: 0, minClearance: Infinity, maxPoseTurn: 0, maxAnchorGap: 0, maxGroundWaitS: 0, peakInFlight: 0 };
  let deathsLanded = 0;
  let maxPileSpeed = 0;
  let maxPileSpeedEver = 0;
  let maxResidentSpeed = 0;
  let maxResidentSpeedEver = 0;
  let activeBodies = 0;
  let lastStepMs = 0;
  let lastRapierMs = 0;
  let stepMsSum = 0;
  let stepMsMax = 0;
  let rapierMsSum = 0;
  let rapierMsMax = 0;
  let steps = 0;
  let reading = false;
  let completionState: CompletionState = INITIAL_COMPLETION;
  let verdict: CompletionVerdict = { done: false, timedOut: false, state: INITIAL_COMPLETION };
  const lastReleaseOffset = bodies.reduce((m, b) => Math.max(m, b.releaseS), 0);

  const colorOf = (emission: number): number => INK_PALETTE[emission % INK_PALETTE.length] ?? 0xc9765b;

  const surfaceUnder = (p: readonly number[]): number => {
    const x = p[0] ?? 0;
    const z = p[2] ?? 0;
    return Math.max(pileHeightAt(Math.hypot(x, z), pile.length), surface.heightNear(x, z));
  };

  const launch = (id: number): void => {
    const l = launches[id];
    if (!l) throw new Error(`no launch for body ${id}`);
    heroes.spawn(id, rigidParts(l.from, yawQuat(facingYaw(l.from)), l.velocity, l.angularVelocity));
    const slot = freeSlots.pop();
    if (slot === undefined) throw new Error('hero slots exhausted (ledger and hero cap disagree)');
    slotOf.set(id, slot);
    const c = new THREE.Color(colorOf(id));
    for (let k = 0; k < BOXES_PER_RAGDOLL; k++) heroBoxes.setColorAt(slot * BOXES_PER_RAGDOLL + k, c);
    heroHeads.setColorAt(slot, c);
    if (heroBoxes.instanceColor) heroBoxes.instanceColor.needsUpdate = true;
    if (heroHeads.instanceColor) heroHeads.instanceColor.needsUpdate = true;
  };

  const hideSlot = (slot: number): void => {
    for (let k = 0; k < BOXES_PER_RAGDOLL; k++) heroBoxes.setMatrixAt(slot * BOXES_PER_RAGDOLL + k, hidden);
    heroHeads.setMatrixAt(slot, hidden);
    heroBoxes.instanceMatrix.needsUpdate = true;
    heroHeads.instanceMatrix.needsUpdate = true;
  };

  const promote = (id: number, parts: readonly PartState[], phase: Extract<HeroPhase, { kind: 'promoted' }>): void => {
    const ragdoll = addPosedRagdoll(solver, parts, { joints: jointMode, yieldForce });
    const index = pile.length;
    pile.push({ emission: id, bodies: ragdoll.bodies, promotedS: simTime });
    const color = colorOf(id);
    ragdoll.bodies.forEach((body, part) => {
      bodyInfo.set(body, { pile: index, part });
      (body.shape === 'sphere' ? pileHeads : pileBoxes).setColor(body, color);
    });
    freezer?.register(index, simTime);
    heroes.remove(id);
    const slot = slotOf.get(id);
    if (slot !== undefined) {
      slotOf.delete(id);
      freeSlots.push(slot);
      hideSlot(slot);
    }
    reasons[phase.reason]++;
    deathsLanded += bodies[id]?.deaths ?? 0;
    const strain = poseStrain(parts);
    handoff.maxImpactSpeed = Math.max(handoff.maxImpactSpeed, maxPartSpeed(parts));
    handoff.maxTrunkSpeed = Math.max(handoff.maxTrunkSpeed, Math.hypot(...phase.handoff.velocity));
    handoff.minClearance = Math.min(handoff.minClearance, phase.clearance);
    handoff.maxPoseTurn = Math.max(handoff.maxPoseTurn, strain.maxTurn);
    handoff.maxAnchorGap = Math.max(handoff.maxAnchorGap, strain.maxGap);
  };

  const step = (): void => {
    const t0 = performance.now();
    // 1. Admit in emission order; a blocked body holds the line behind it.
    while (endedAt === null && nextAdmit < phases.length) {
      const phase = phases[nextAdmit];
      const l = launches[nextAdmit];
      if (!phase || !l || phase.kind !== 'queued' || phase.dueS > simTime) break;
      const next = admitHero(phase, ledger, simTime, l.flightS, promo);
      if (next.phase.kind !== 'flight') break;
      phases[nextAdmit] = next.phase;
      ledger = next.ledger;
      handoff.maxGroundWaitS = Math.max(handoff.maxGroundWaitS, simTime - phase.dueS);
      launch(nextAdmit);
      nextAdmit++;
    }
    handoff.peakInFlight = Math.max(handoff.peakInFlight, ledger.inFlight);
    // 2. Both worlds to t + dt.
    const r0 = performance.now();
    heroes.step();
    lastRapierMs = performance.now() - r0;
    solver.step();
    simTime += solver.deltaTime;
    // 3. Handoffs: state after this step becomes the pile's for its next one.
    for (const id of heroes.ids()) {
      const phase = phases[id];
      if (!phase) continue;
      const parts = heroes.read(id);
      const s = heroSample(parts, simTime, heroes.contact(id));
      const next = stepHero(phase, ledger, s, surfaceUnder(s.position), promo);
      ledger = next.ledger;
      phases[id] = next.phase;
      if (next.phase.kind === 'promoted') promote(id, parts, next.phase);
    }
    lastStepMs = performance.now() - t0;
    steps++;
    stepMsSum += lastStepMs;
    stepMsMax = Math.max(stepMsMax, lastStepMs);
    rapierMsSum += lastRapierMs;
    rapierMsMax = Math.max(rapierMsMax, lastRapierMs);
  };

  // Straight after a read, before any step: PileSolver.freeze pins at the last-read pose.
  const freezeSettled = (dyn: BodyReadback[]): void => {
    if (!freezer) return;
    const readOf = new Map(dyn.map((s) => [s.body, s]));
    const samples = new Map<number, BodyReadback[]>();
    pile.forEach((r, i) => {
      if (frozen.has(i)) return;
      const parts = r.bodies.map((b) => readOf.get(b));
      if (parts.every((p) => p !== undefined)) samples.set(i, parts);
    });
    const decisions = freezer.update(simTime, samples);
    for (const d of decisions) {
      const r = pile[d.group];
      const parts = samples.get(d.group);
      if (!r || !parts) continue;
      frozen.set(d.group, freezeRecord(d, simTime, parts));
      solver.freeze(r.bodies);
      for (const b of r.bodies) frozenBodies.add(b);
    }
    if (decisions.length > 0) ledger = freezeSlots(ledger, decisions.length);
  };

  const evaluate = (): void => {
    const lastReleaseS = endedAt ?? (startedAt === null ? Infinity : startedAt + lastReleaseOffset);
    verdict = witnessCompletion({
      simTime,
      bodies: endedAt !== null ? nextAdmit : bodies.length,
      released: nextAdmit,
      promoted: pile.length,
      frozen: frozen.size,
      freezeOn: freezer !== null,
      maxPileSpeed,
      lastReleaseS,
    }, completionState, options.completion ?? {});
    completionState = verdict.state;
  };

  const sample = async (): Promise<void> => {
    if (reading) return;
    reading = true;
    try {
      const dyn = await solver.read();
      freezeSettled(dyn);
      surface.clear();
      maxPileSpeed = 0;
      maxResidentSpeed = 0;
      activeBodies = 0;
      for (const s of dyn) {
        const info = bodyInfo.get(s.body);
        if (!info || frozenBodies.has(s.body)) continue;
        activeBodies++;
        const speed = Math.hypot(...s.velocity);
        maxPileSpeed = Math.max(maxPileSpeed, speed);
        const owner = pile[info.pile];
        if (owner && simTime - owner.promotedS > RESIDENT_AFTER_S) maxResidentSpeed = Math.max(maxResidentSpeed, speed);
        surface.add(s.position[0], s.position[1], s.position[2], PARTS[info.part]?.bound ?? 0.5);
      }
      for (const r of frozen.values()) {
        for (let i = 0; i < PARTS.length; i++) {
          const [x, y, z] = recordPosition(r, i);
          surface.add(x, y, z, PARTS[i]?.bound ?? 0.5);
        }
      }
      maxPileSpeedEver = Math.max(maxPileSpeedEver, maxPileSpeed);
      maxResidentSpeedEver = Math.max(maxResidentSpeedEver, maxResidentSpeed);
      if (startedAt !== null) evaluate();
    } finally {
      reading = false;
    }
  };

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const drawHeroes = (): void => {
    for (const [id, slot] of slotOf) {
      heroes.read(id).forEach((p, i) => {
        const part = PARTS[i];
        if (!part) return;
        pos.set(p.position[0], p.position[1], p.position[2]);
        quat.set(p.rotation[0], p.rotation[1], p.rotation[2], p.rotation[3]);
        if (part.shape === 'sphere') {
          scale.setScalar(part.radius);
          heroHeads.setMatrixAt(slot, m4.compose(pos, quat, scale));
        } else {
          scale.set(2 * part.half[0], 2 * part.half[1], 2 * part.half[2]);
          heroBoxes.setMatrixAt(slot * BOXES_PER_RAGDOLL + boxSlot(i), m4.compose(pos, quat, scale));
        }
      });
    }
    heroBoxes.instanceMatrix.needsUpdate = true;
    heroHeads.instanceMatrix.needsUpdate = true;
  };

  const snapshot = (): WitnessSnapshot => ({
    t: round(simTime),
    released: nextAdmit,
    inFlight: heroes.count,
    promoted: pile.length,
    frozen: frozen.size,
    queued: phases.filter((p) => p.kind === 'queued' && p.dueS <= simTime).length,
    activeBodies,
    maxPileSpeed: round(maxPileSpeed),
    maxResidentSpeed: round(maxResidentSpeed),
    stepMs: round(lastStepMs),
    rapierMs: round(lastRapierMs, 3),
    deathsLanded,
  });

  // Compile the solver's pipelines now (no bodies admitted), and trap validation errors as the bench does.
  device.pushErrorScope('validation');
  heroes.step();
  solver.step();
  simTime += solver.deltaTime;
  const warm = await device.popErrorScope();
  const warmupError = warm ? warm.message : null;
  if (warmupError) console.error('[WITNESS] GPU validation error on the warm-up step:', warmupError);

  const report = (): WitnessReport => ({
    event: event.id,
    count: plan.count,
    bodies: bodies.length,
    deathsPerBody: plan.deathsPerBody,
    ratio,
    joints: jointMode === 'plastic' ? `plastic (yield ${yieldForce}); Rapier fixed` : 'ball (both worlds)',
    freeze: freezer?.rule ?? null,
    emission: { started: startedAt !== null, ended: endedAt !== null, startedAtS: startedAt === null ? null : round(startedAt) },
    simTime: round(simTime, 1),
    completion: { done: verdict.done, timedOut: verdict.timedOut },
    counts: { released: nextAdmit, promoted: pile.length, frozen: frozen.size, inFlight: heroes.count, notLaunched: bodies.length - nextAdmit, reasons: { ...reasons } },
    deathsLanded,
    handoff: {
      maxImpactSpeed: round(handoff.maxImpactSpeed),
      maxTrunkSpeed: round(handoff.maxTrunkSpeed),
      minClearance: Number.isFinite(handoff.minClearance) ? round(handoff.minClearance) : -1,
      maxPoseTurnDeg: round((handoff.maxPoseTurn * 180) / Math.PI),
      maxAnchorGap: round(handoff.maxAnchorGap, 4),
      maxGroundWaitS: round(handoff.maxGroundWaitS),
      peakInFlight: handoff.peakInFlight,
    },
    pile: { maxSpeed: round(maxPileSpeedEver), maxResidentSpeed: round(maxResidentSpeedEver), finalMaxSpeed: round(maxPileSpeed), activeBodies },
    timing: {
      stepMsAvg: round(steps > 0 ? stepMsSum / steps : 0),
      stepMsMax: round(stepMsMax),
      rapierMsAvg: round(steps > 0 ? rapierMsSum / steps : 0, 3),
      rapierMsMax: round(rapierMsMax, 3),
      steps,
    },
    identifiedLife: plan.individual.status,
    warmupError,
  });

  let disposed = false;
  return {
    event,
    stage,
    plan,
    ratio,
    anchor,
    up: stage.up,
    get started() {
      return startedAt !== null;
    },
    get simTime() {
      return simTime;
    },
    get deltaTime() {
      return solver.deltaTime;
    },
    start: () => {
      if (startedAt !== null) return;
      startedAt = simTime;
      const t0 = simTime;
      phases = bodies.map((b) => ({ kind: 'queued', dueS: t0 + b.releaseS }));
    },
    endEmission: () => {
      if (endedAt !== null) return;
      endedAt = simTime;
    },
    step,
    sample,
    drawHeroes,
    snapshot,
    completion: () => verdict,
    report,
    setBodiesVisible: (visible) => {
      for (const o of [pileBoxes, pileHeads, heroBoxes, heroHeads]) o.visible = visible;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      anchor.removeFromParent();
      anchor.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        // instanceof narrows to Mesh<any, any>; name the real types for the type-aware lint.
        const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
        mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.dispose();
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      ramp.dispose();
      heroes.destroy();
      solver.destroy();
    },
  };
}
