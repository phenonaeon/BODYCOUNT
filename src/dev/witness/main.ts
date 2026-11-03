// Witness bench (todo M1.5): the Bhopal ground stage, the corpus emission
// schedule, Rapier heroes in flight and their handoff to the three-avbd pile.
// Dev-only page (/src/dev/witness/index.html); never part of the production bundle.
//
// Everything runs in the stage's local frame (scenes/witness/stage.ts): metres,
// +X east, +Y up, +Z south, origin at the event's GPS, ground at y = 0. No globe
// here: the stage frame is what a globe-anchored scene would parent under
// FloatingOrigin.world (stage.origin + stageQuaternion), and the HUD shows it.
//
// One step (1/60 s), in this order:
//   1. admit due bodies in emission order while promotion.ts's ledger allows
//      (hero cap, pile budget); each launches standing on the ground with its
//      ballistic.ts plan (velocity + tumble, rigid, facing the pile);
//   2. Rapier steps the heroes, the pile solver steps the pile (both to t + dt);
//   3. each hero's trunk is tested against the surface under it (the higher of
//      ballistic.ts's cone and the PileSurface grid of the real pile); a hero
//      that triggers becomes a posed pile ragdoll (rapier/handoff.ts) and
//      leaves Rapier. Its colour carries over; its ink ID becomes a pile one.
// Every 30 steps the pile is read back: freeze tier (on by default, as
// FreezeTracker/PileSolver.freeze in the gate), the surface grid, pile speeds.
//
// URL params:
//   ?auto=1          unattended run through a MessageChannel pump (keeps
//                    stepping in hidden tabs); report on window.__witnessReport
//   ?event=<id>      default bhopal-1984
//   ?seed=           emission + launch seed (default 0)
//   ?cap=            simulated bodies (default 500, M1's)
//   ?budget= ?heroes=  promotion ledger: pile budget, hero cap
//   ?freeze=0        freeze tier off; ?freezeSpeed= freezeSpin= freezeHold= freezeAge= as the gate
//   ?joints=ball     free limbs in both worlds (default: Rapier fixed + pile plastic)
//   ?yield=          plastic joint yield force
//   ?sound=1|0       this visit's sound choice, not saved (default: the stored
//                    one, else off). With ?auto=1, silent unless ?sound=1.
//   ?landings=auto|contacts|predict  how pile landings are heard (below)
// window.__witness drives it from the console (step, timedSteps, state, report, heroes, pause).
//
// SOUND (M2, D-016; src/audio, landings.ts). Off until the Sound button (or,
// for a stored "on", the first click or key). Positions are stage-local, and
// the listener follows the bench camera every frame. Impacts:
//   - a hero promoted on its Rapier ground contact strikes the ground then
//     (trunk speed from the step before, a person's mass);
//   - a hero handed off above the pile: if its trunk is watched (three-avbd
//     contact events, at most LANDING_DEFAULTS.maxWatched at once, each for
//     its landing + 1.5 s), at its first trunk contact, and again for each
//     strong contact after (tumbling); otherwise at its ballistic landing on
//     the surface estimate. ?landings=contacts watches even with sound off
//     (to time its cost), predict never watches; auto watches while sound is on.
//   While trunks are watched, contact events are polled every POLL_EVERY
//   steps (rAF runs; the autorun gets them with each 30-step readback).
// beginEvent() at the first step; aftermath() once every body has landed.
//
// UNVERIFIED (no GPU in the session that wrote this): all of it at runtime.
// The pure parts are node-tested (tools/witness/*.mts); the Rapier calls,
// the posed pile ragdolls, the instanced hero draws and the ink IDs need a run.

import * as THREE from 'three';
import { WebGPURenderer, type Node, type NodeMaterial } from 'three/webgpu';
import { float, instanceIndex } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createInkPipeline, setInkId } from '../../render/ink.ts';
import { createToonMaterial, createToonRamp } from '../../render/toon.ts';
import { syncViewport } from '../../render/viewport.ts';
import { loadCorpus } from '../../data/load.ts';
import { PILE_DEFAULTS, PileSolver, type Body, type BodyReadback } from '../../physics/avbd/solver.ts';
import { FreezeTracker, freezeRecord, recordPosition, type FreezeRule, type FrozenRecord } from '../../physics/avbd/freeze.ts';
import {
  EMPTY_LEDGER, PROMOTION_DEFAULTS, admitHero, freeze as freezeSlots, stepHero,
  type HeroPhase, type Ledger, type PromotionConfig, type PromotionReason,
} from '../../physics/promotion.ts';
import { HeroWorld } from '../../physics/rapier/heroWorld.ts';
import { addPosedRagdoll } from '../../physics/rapier/handoff.ts';
import { PARTS, facingYaw, heroSample, maxPartSpeed, poseStrain, rigidParts, yawQuat, type PartState } from '../../physics/rapier/ragdollLayout.ts';
import { stageFromEvent, type Stage } from '../../scenes/witness/stage.ts';
import { planEmission } from '../../scenes/witness/emission.ts';
import { pileHeightAt, planLaunches } from '../../scenes/witness/ballistic.ts';
import { PileSurface } from '../../scenes/witness/pileSurface.ts';
import { createAudio, createSoundSwitch, hashSeed, initialSoundChoice } from '../../audio/index.ts';
import { LandingTracker, predictLanding, type LandingImpact, type LandingStats } from './landings.ts';

// The gate's gray-box tones; colour carries no meaning yet.
const INK_PALETTE = [0xc9765b, 0xb5654d, 0xd08c6a, 0x9d5a47, 0xc27f66, 0xa86b55];
const PAPER = 0xe9e2d0;
const GROUND_COLOR = 0xb9ad94;
const GROUND_INK_ID = 65535;
/** Hero ink IDs start here (pile ragdolls are 1..N): a person's lines change when they land, by design. */
const HERO_INK_BASE = 30000;
const BOXES_PER_RAGDOLL = PARTS.length - 1;
/** Box instance of part i within its ragdoll (the head is the one sphere). */
const boxSlot = (part: number): number => (part === 0 ? 0 : part - 1);

const SAMPLE_EVERY = 30;
/** A pile body counts as a resident (not an arrival) this long after its handoff. */
const RESIDENT_AFTER_S = 1.5;
const SETTLE_SPEED = 0.15;
const SETTLE_HOLD_S = 5;
/** Autorun gives up this long after the last release. */
const TIMEOUT_AFTER_S = 120;
/** Steps between contact-event polls while trunks are watched (rAF runs): up to ~67 ms late, plus the readback. */
const POLL_EVERY = 4;
/** Contact watch sizing: at most 32 trunks and their neighbours, and the events between two polls. */
const CONTACT_PAIRS = 1024;
const CONTACT_EVENTS = 512;

interface Snapshot {
  t: number;
  released: number;
  inFlight: number;
  promoted: number;
  frozen: number;
  queued: number;
  activeBodies: number;
  /** Fastest active pile body at the last readback (arrivals included). */
  maxPileSpeed: number;
  /** Fastest pile body that landed more than RESIDENT_AFTER_S ago: the disturbance, not the arrival. */
  maxResidentSpeed: number;
  /** GPU-complete ms per sim step (Rapier + pile + handoffs) over the last autorun batch; null outside it. */
  stepMs: number | null;
  /** CPU ms per Rapier step, mean over the last batch. */
  rapierMs: number;
}

interface WitnessReport {
  done: boolean;
  timedOut: boolean;
  simTime: number;
  wallS: number;
  event: string;
  count: number;
  bodies: number;
  deathsPerBody: number;
  ratio: string;
  joints: string;
  freeze: Readonly<FreezeRule> | null;
  /** released = launched; notLaunched counts bodies not yet due as well as those waiting on capacity. */
  counts: { released: number; promoted: number; frozen: number; inFlight: number; notLaunched: number; reasons: Record<PromotionReason, number> };
  handoff: {
    /** Fastest part at any handoff (m/s): the impact speed the pile solver saw. */
    maxImpactSpeed: number;
    maxTrunkSpeed: number;
    /** Lowest trunk clearance over the surface at handoff (m). */
    minClearance: number;
    /** Largest joint turn / anchor gap handed to the pile (identity-rest joints pull these back). */
    maxPoseTurnDeg: number;
    maxAnchorGap: number;
    maxGroundWaitS: number;
    peakInFlight: number;
  };
  pile: { maxSpeed: number; maxResidentSpeed: number; finalMaxSpeed: number; activeBodies: number };
  timing: { stepMsAvg: number | null; stepMsMax: number | null; rapierMsAvg: number; rapierMsMax: number; batches: number };
  /** Sound (M2): how landings were heard (counted whether or not sound runs), and the bus's counters when it ran. */
  sound: {
    choice: string;
    state: string;
    landingMode: string;
    landings: LandingStats;
    impactsSent: number;
    droppedContactEvents: number;
    /** Sim time every body had landed (aftermath), or null. */
    concludedS: number | null;
    bus: { voices: number; steals: number; folded: number; dropped: number; silent: number; activeVoices: number; bedDb: number } | null;
  };
  log: Snapshot[];
}

interface WitnessDriver {
  step: (n: number) => Promise<Snapshot>;
  /** n steps, then waits for the GPU: CPU and total ms per step. */
  timedSteps: (n: number) => Promise<{ n: number; cpuMsPerStep: number; totalMsPerStep: number }>;
  state: () => Snapshot;
  report: () => WitnessReport;
  /** Heroes in flight: emission index, trunk position and speed. */
  heroes: () => { id: number; position: number[]; speed: number }[];
  pause: (p?: boolean) => void;
  stage: Stage;
}

declare global {
  interface Window {
    __witness?: WitnessDriver;
    __witnessReport?: WitnessReport;
    __witnessBootError?: string;
  }
}

const fmt = (n: number): string => n.toLocaleString('en-US');
const round = (n: number, d = 2): number => +n.toFixed(d);

async function main(): Promise<void> {
  const hud = document.getElementById('witness-hud');
  const controls = document.getElementById('witness-controls');
  if (!hud || !controls) throw new Error('witness DOM missing');
  const params = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => {
    const v = Number.parseFloat(params.get(k) ?? '');
    return Number.isFinite(v) ? v : d;
  };
  const auto = params.get('auto') === '1';

  // --- Data: the event, its emission plan and launches (all from the corpus) ---
  const corpus = loadCorpus();
  const eventId = params.get('event') ?? 'bhopal-1984';
  const event = corpus.events.find((e) => e.id === eventId);
  if (!event) throw new Error(`no event ${eventId} in the corpus`);
  const stage = stageFromEvent(event);
  const seed = num('seed', 0);
  const plan = planEmission(event, corpus.rows, { cap: num('cap', 500), seed });
  const stageLine = `stage ${event.gps.lat.toFixed(4)}°N ${event.gps.lon.toFixed(4)}°E  local frame +X east +Y up +Z south (m)`;
  if (plan.kind === 'uncounted') {
    hud.innerHTML = `<strong>BODYCOUNT witness bench</strong>  ${event.name}\n${stageLine}\n${plan.note}: no bodies are emitted (D-020).`;
    return;
  }
  const bodies = plan.bodies;
  const launches = planLaunches(bodies.length, { seed });
  const ratio = `1 body = ${fmt(plan.deathsPerBody)} death${plan.deathsPerBody === 1 ? '' : 's'}`;
  const range = plan.low !== null || plan.high !== null ? ` (range ${plan.low === null ? '?' : fmt(plan.low)}–${plan.high === null ? '?' : fmt(plan.high)})` : '';

  // --- Renderer, stage ground, camera ---
  const renderer = new WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(PAPER);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER);
  // Bhopal is at 23°N: the sun stands to the south, behind a viewer looking north.
  const sun = new THREE.DirectionalLight(0xffffff, 2.8);
  sun.position.set(8, 14, 10);
  scene.add(sun, new THREE.HemisphereLight(0xc7dcff, 0x425160, 1.35));

  // Design spec §3: the approach lands at ground level, horizon-looking. Eye
  // height, south of the pile, looking north across it; the launch ring
  // (15-27 m) and the arcs' apex (13-19 m) stay in frame.
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.25, 4000);
  camera.position.set(0, 1.7, 48);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 1.7, 0);
  orbit.maxPolarAngle = Math.PI / 2; // never below eye level
  orbit.update();

  const ramp = createToonRamp();
  const groundMaterial = createToonMaterial(GROUND_COLOR, ramp);
  setInkId(groundMaterial, GROUND_INK_ID);
  // A flat disc out to a far horizon: the stage frame is flat (3 mm sag at 200 m; stage.ts).
  scene.add(new THREE.Mesh(new THREE.CircleGeometry(1500, 128).rotateX(-Math.PI / 2), groundMaterial));

  // --- Pile solver (as the gate) ---
  const jointMode = params.get('joints') === 'ball' ? 'ball' : 'plastic';
  const yieldForce = num('yield', PILE_DEFAULTS.yieldForce);
  const promo: Partial<PromotionConfig> = {
    avbdBudget: num('budget', PROMOTION_DEFAULTS.avbdBudget),
    heroCap: num('heroes', PROMOTION_DEFAULTS.heroCap),
  };
  const heroCap = promo.heroCap ?? PROMOTION_DEFAULTS.heroCap;
  const solver = await PileSolver.create(renderer, {
    maxBodies: Math.max(8192, bodies.length * PARTS.length + 64),
    maxContactPairs: CONTACT_PAIRS,
    maxContactEvents: CONTACT_EVENTS,
  });
  const device = solver.device;
  const groundBody = solver.addBox({ halfExtents: [80, 1, 80], position: [0, -1, 0], fixed: true });
  const freezeRule: Partial<FreezeRule> = {};
  for (const [param, key] of [['freezeSpeed', 'speed'], ['freezeSpin', 'spin'], ['freezeHold', 'hold'], ['freezeAge', 'ageCap']] as const) {
    const v = Number.parseFloat(params.get(param) ?? '');
    if (!Number.isNaN(v)) freezeRule[key] = v;
  }
  const freezer = params.get('freeze') === '0' ? null : new FreezeTracker<number>(freezeRule);

  // Pile draws: zero-copy from the solver's buffer, one ink ID per pile ragdoll (gate mapping).
  const pileMaterial = (inkId: Node<'uint'>): NodeMaterial => {
    const m = createToonMaterial(INK_PALETTE[0]!, ramp);
    setInkId(m, float(inkId).add(1));
    return m;
  };
  const pileBoxes = solver.createMesh({ bodies: (b) => b.shape === 'box' && b !== groundBody, material: pileMaterial(instanceIndex.div(BOXES_PER_RAGDOLL)) });
  const pileHeads = solver.createMesh({ bodies: 'sphere', material: pileMaterial(instanceIndex) });
  scene.add(pileBoxes, pileHeads);

  // Hero draws: instanced from Rapier poses, a fixed slot per hero in flight,
  // hero ink (black lines, style bible: heroes vs the desaturated pile).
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
    scene.add(mesh);
  }
  const ink = createInkPipeline(renderer, scene, camera, { fullWidthDistance: 50 });

  const heroes = await HeroWorld.create({ joints: jointMode === 'ball' ? 'ball' : 'fixed' });

  // --- Sound: nothing is built until the viewer's gesture (src/audio/consent.ts) ---
  const audio = createAudio();
  const initialSound = initialSoundChoice(params);
  const sound = createSoundSwitch(audio, { initial: initialSound.choice, gestureTarget: window });
  if (initialSound.autostart) void audio.resume(); // ?auto=1&sound=1 only (a headless run with an autoplay policy)
  const landingParam = params.get('landings');
  const landingMode = landingParam === 'contacts' || landingParam === 'predict' ? landingParam : 'auto';
  const watchContacts = (): boolean => landingMode === 'contacts' || (landingMode === 'auto' && sound.choice === 'on');
  // The autorun reads contacts only with its 30-step batches: no lateness rule there.
  const landings = new LandingTracker(auto ? { maxLateS: Infinity } : {});
  let impactsSent = 0;
  let concludedS: number | null = null;
  let silentInS: number | null = null;
  console.info(`[WITNESS] ${event.id}: ${bodies.length} bodies, ${ratio}; joints ${jointMode}${jointMode === 'plastic' ? ` (yield ${yieldForce})` : ''}; freeze ${freezer ? JSON.stringify(freezer.rule) : 'off'}`);

  // --- State ---
  const phases: HeroPhase[] = bodies.map((b) => ({ kind: 'queued', dueS: b.releaseS }));
  let ledger: Ledger = EMPTY_LEDGER;
  let nextAdmit = 0;
  let simTime = 0;
  const freeSlots = Array.from({ length: heroCap }, (_, i) => heroCap - 1 - i);
  const slotOf = new Map<number, number>();
  /** Pile ragdolls in pile order (which is promotion order, not emission order). */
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
  let rapierMsSum = 0;
  let rapierSteps = 0;
  let lastRapierMs = 0;
  let lastStepMs: number | null = null;
  const batchStepMs: number[] = [];
  const batchRapierMs: number[] = [];

  const colorOf = (emission: number): number => INK_PALETTE[emission % INK_PALETTE.length]!;
  /** Trunk speed of each hero after the previous step: the closing speed of a Rapier ground contact. */
  const lastTrunkSpeed = new Map<number, number>();

  const play = (hit: LandingImpact): void => {
    const emission = pile[hit.ragdoll]?.emission ?? hit.ragdoll;
    audio.impact({ mass: hit.mass, speed: hit.speed, position: hit.position, surface: hit.surface, seed: hashSeed(`${event.id}#${hit.ordinal.toString()}`, emission) });
    impactsSent++;
  };

  // Contact events of watched trunks, delivered with readbacks (polls and samples).
  solver.onContact((e) => {
    if (e.type !== 'begin') return;
    for (const [self, other] of [[e.a, e.b], [e.b, e.a]] as const) {
      const info = bodyInfo.get(self);
      if (info?.part !== 0 || !landings.isWatched(info.pile)) continue;
      const hit = landings.contact(info.pile, e.step * solver.deltaTime, simTime, e.impulse, e.point, other === groundBody ? 'ground' : 'pile');
      if (hit) play(hit);
    }
  });

  // The surface a hero must clear: the plan's cone at the current pile size, or the real pile, whichever is higher.
  const surfaceUnder = (p: readonly number[]): number => {
    const x = p[0] ?? 0, z = p[2] ?? 0;
    return Math.max(pileHeightAt(Math.hypot(x, z), pile.length), surface.heightNear(x, z));
  };

  const launch = (id: number): void => {
    const l = launches[id]!;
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
    // Its sound: now (Rapier ground contact), or at its landing in the pile.
    const watch = watchContacts();
    if (phase.reason === 'contact') {
      const trunk = parts[0]!;
      const speed = Math.max(lastTrunkSpeed.get(id) ?? 0, Math.hypot(...trunk.velocity));
      play(landings.landedNow(index, simTime, speed, trunk.position, watch));
    } else {
      const { root, velocity } = phase.handoff;
      landings.add(index, simTime, velocity, predictLanding(root, velocity, (x, z) => surfaceUnder([x, 0, z])), watch);
    }
    if (landings.isWatched(index)) solver.reportContacts([ragdoll.bodies[0]!], true);
    lastTrunkSpeed.delete(id);
    heroes.remove(id);
    const slot = slotOf.get(id);
    if (slot !== undefined) {
      slotOf.delete(id);
      freeSlots.push(slot);
      hideSlot(slot);
    }
    reasons[phase.reason]++;
    deathsLanded += bodies[id]!.deaths;
    const strain = poseStrain(parts);
    handoff.maxImpactSpeed = Math.max(handoff.maxImpactSpeed, maxPartSpeed(parts));
    handoff.maxTrunkSpeed = Math.max(handoff.maxTrunkSpeed, Math.hypot(...phase.handoff.velocity));
    handoff.minClearance = Math.min(handoff.minClearance, phase.clearance);
    handoff.maxPoseTurn = Math.max(handoff.maxPoseTurn, strain.maxTurn);
    handoff.maxAnchorGap = Math.max(handoff.maxAnchorGap, strain.maxGap);
  };

  const stepSim = (): void => {
    // 1. Admit in emission order; a blocked body holds the line behind it.
    while (nextAdmit < phases.length) {
      const phase = phases[nextAdmit]!;
      if (phase.kind !== 'queued' || phase.dueS > simTime) break;
      const next = admitHero(phase, ledger, simTime, launches[nextAdmit]!.flightS, promo);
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
    rapierMsSum += lastRapierMs;
    rapierSteps++;
    solver.step();
    simTime += solver.deltaTime;
    // 3. Handoffs: state after this step becomes the pile's for its next one.
    for (const id of heroes.ids()) {
      const phase = phases[id]!;
      const parts = heroes.read(id);
      const sample = heroSample(parts, simTime, heroes.contact(id));
      const next = stepHero(phase, ledger, sample, surfaceUnder(sample.position), promo);
      ledger = next.ledger;
      phases[id] = next.phase;
      if (next.phase.kind === 'promoted') promote(id, parts, next.phase);
      else lastTrunkSpeed.set(id, Math.hypot(...sample.velocity));
    }
    // 4. Landings due by prediction; trunks whose watch is over stop reporting.
    const due = landings.update(simTime);
    for (const hit of due.impacts) play(hit);
    for (const r of due.unwatch) {
      const trunk = pile[r]?.bodies[0];
      if (trunk) solver.reportContacts([trunk], false);
    }
    // The run concludes when every body has landed: the event's aftermath.
    if (concludedS === null && pile.length === bodies.length && landings.pending === 0) {
      concludedS = simTime;
      silentInS = audio.aftermath();
    }
  };

  // Straight after a read, before any step: PileSolver.freeze pins at the last-read pose
  // (off the autorun, rAF keeps stepping while a read is in flight, as in the gate).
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
      const r = pile[d.group]!;
      frozen.set(d.group, freezeRecord(d, simTime, samples.get(d.group)!));
      if (landings.drop(d.group)) solver.reportContacts([r.bodies[0]!], false);
      solver.freeze(r.bodies);
      for (const b of r.bodies) frozenBodies.add(b);
    }
    if (decisions.length > 0) ledger = freezeSlots(ledger, decisions.length);
  };

  const sample = async (): Promise<void> => {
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
      if (simTime - pile[info.pile]!.promotedS > RESIDENT_AFTER_S) maxResidentSpeed = Math.max(maxResidentSpeed, speed);
      surface.add(s.position[0], s.position[1], s.position[2], PARTS[info.part]!.bound);
    }
    for (const r of frozen.values()) {
      for (let i = 0; i < PARTS.length; i++) {
        const [x, y, z] = recordPosition(r, i);
        surface.add(x, y, z, PARTS[i]!.bound);
      }
    }
    maxPileSpeedEver = Math.max(maxPileSpeedEver, maxPileSpeed);
    maxResidentSpeedEver = Math.max(maxResidentSpeedEver, maxResidentSpeed);
  };

  const released = (): number => nextAdmit;
  const snapshot = (): Snapshot => ({
    t: round(simTime),
    released: released(),
    inFlight: heroes.count,
    promoted: pile.length,
    frozen: frozen.size,
    queued: phases.filter((p) => p.kind === 'queued' && p.dueS <= simTime).length,
    activeBodies,
    maxPileSpeed: round(maxPileSpeed),
    maxResidentSpeed: round(maxResidentSpeed),
    stepMs: lastStepMs === null ? null : round(lastStepMs),
    rapierMs: round(rapierSteps > 0 ? rapierMsSum / rapierSteps : 0, 3),
  });

  const startWall = performance.now();
  const avg = (xs: number[]): number | null => (xs.length > 0 ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const log: Snapshot[] = [];
  const report = (done: boolean, timedOut: boolean): WitnessReport => ({
    done,
    timedOut,
    simTime: round(simTime, 1),
    wallS: round((performance.now() - startWall) / 1000, 1),
    event: event.id,
    count: plan.count,
    bodies: bodies.length,
    deathsPerBody: plan.deathsPerBody,
    ratio,
    joints: jointMode === 'plastic' ? `plastic (yield ${yieldForce}); Rapier fixed` : 'ball (both worlds)',
    freeze: freezer?.rule ?? null,
    counts: { released: released(), promoted: pile.length, frozen: frozen.size, inFlight: heroes.count, notLaunched: phases.length - released(), reasons: { ...reasons } },
    handoff: {
      maxImpactSpeed: round(handoff.maxImpactSpeed),
      maxTrunkSpeed: round(handoff.maxTrunkSpeed),
      minClearance: round(handoff.minClearance),
      maxPoseTurnDeg: round((handoff.maxPoseTurn * 180) / Math.PI),
      maxAnchorGap: round(handoff.maxAnchorGap, 4),
      maxGroundWaitS: round(handoff.maxGroundWaitS),
      peakInFlight: handoff.peakInFlight,
    },
    pile: { maxSpeed: round(maxPileSpeedEver), maxResidentSpeed: round(maxResidentSpeedEver), finalMaxSpeed: round(maxPileSpeed), activeBodies },
    timing: {
      stepMsAvg: avg(batchStepMs),
      stepMsMax: batchStepMs.length > 0 ? round(Math.max(...batchStepMs)) : null,
      rapierMsAvg: round(rapierSteps > 0 ? rapierMsSum / rapierSteps : 0, 3),
      rapierMsMax: batchRapierMs.length > 0 ? round(Math.max(...batchRapierMs), 3) : 0,
      batches: batchStepMs.length,
    },
    sound: {
      choice: sound.choice,
      state: audio.state,
      landingMode,
      landings: { ...landings.stats },
      impactsSent,
      droppedContactEvents: solver.droppedContactEvents,
      concludedS: concludedS === null ? null : round(concludedS, 1),
      bus: audio.stats(),
    },
    log,
  });

  // --- Hero draws from Rapier poses ---
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const drawHeroes = (): void => {
    for (const [id, slot] of slotOf) {
      heroes.read(id).forEach((p, i) => {
        const part = PARTS[i]!;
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

  const soundHud = (): string[] => {
    if (sound.choice !== 'on') return ['sound off (Sound button)'];
    const st = audio.stats();
    const l = landings.stats;
    const end = concludedS === null ? '' : `  aftermath at t=${concludedS.toFixed(1)} s${silentInS === null ? '' : ` (silent ${silentInS.toFixed(1)} s later)`}`;
    return [
      `sound ${audio.state}${sound.audible ? '' : ' (held silent)'}` + (st === null ? '  (starts on the next click or key)' :
        `  voices ${st.activeVoices.toString()} now, ${st.voices.toString()} played, ${st.steals.toString()} stolen  folded ${st.folded.toString()}  ` +
        `bed ${Number.isFinite(st.bedDb) ? `${st.bedDb.toFixed(1)} dB` : 'silent'}  dropped ${st.dropped.toString()}  quiet ${st.silent.toString()}`),
      `landings (${landingMode}): contact ${l.contact.toString()} predicted ${l.predicted.toString()} fallback ${l.fallback.toString()} rapier ${l.rapier.toString()} ` +
        `secondary ${l.secondary.toString()} late ${l.late.toString()}  watching ${landings.watched.toString()}/${landings.config.maxWatched.toString()}` +
        `  lost events ${solver.droppedContactEvents.toString()}${end}`,
    ];
  };

  let lastFrameMs = 0;
  const renderHud = (): void => {
    const s = snapshot();
    hud.innerHTML = [
      `<strong>BODYCOUNT witness bench</strong>  ${event.name} (${event.id})`,
      stageLine,
      `<span class="ratio">${ratio}</span>  count ${fmt(plan.count)}${range}  bodies ${bodies.length}`,
      `deaths landed ${fmt(deathsLanded)} / ${fmt(plan.count)}   identified life: ${plan.individual.status} (body 0)`,
      `t=${simTime.toFixed(1)} s  released ${s.released}/${bodies.length}  in flight ${s.inFlight}  promoted ${s.promoted}  frozen ${s.frozen}  waiting ${s.queued}`,
      `pile: ${s.activeBodies} bodies active  max ${s.maxPileSpeed.toFixed(2)} m/s (residents ${s.maxResidentSpeed.toFixed(2)})`,
      `ms: ${s.stepMs === null ? `frame ${lastFrameMs.toFixed(1)}` : `step ${s.stepMs.toFixed(1)} (GPU-complete)`}  rapier ${lastRapierMs.toFixed(2)} (CPU)`,
      `handoff: max impact ${handoff.maxImpactSpeed.toFixed(1)} m/s  min clearance ${Number.isFinite(handoff.minClearance) ? handoff.minClearance.toFixed(2) : '-'} m  ` +
        `pose turn ${((handoff.maxPoseTurn * 180) / Math.PI).toFixed(1)}°  near-pile ${reasons['near-pile']} contact ${reasons.contact} timeout ${reasons.timeout}`,
      `joints ${jointMode}${jointMode === 'plastic' ? ` (yield ${yieldForce})` : ''}  freeze ${freezer ? 'on' : 'off'}`,
      ...soundHud(),
    ].join('\n');
  };

  let paused = false;
  const setPaused = (p: boolean): void => {
    paused = p;
    sound.hold('paused', p);
  };
  const addButton = (label: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', onClick);
    controls.appendChild(b);
    return b;
  };
  addButton('Pause (Space)', () => setPaused(!paused));
  // A toggle: its name stays, aria-pressed carries the state. The click is the gesture that starts audio.
  const paintSound = (): void => soundButton.setAttribute('aria-pressed', sound.choice === 'on' ? 'true' : 'false');
  const soundButton = addButton('Sound', () => {
    sound.set(sound.choice !== 'on');
    paintSound();
  });
  paintSound();
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); setPaused(!paused); }
  });

  window.__witness = {
    step: async (n: number) => {
      for (let i = 0; i < n; i++) {
        stepSim();
        if ((i + 1) % SAMPLE_EVERY === 0 || i === n - 1) await sample();
      }
      renderHud();
      return snapshot();
    },
    timedSteps: async (n: number) => {
      await device.queue.onSubmittedWorkDone();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) stepSim();
      const t1 = performance.now();
      await device.queue.onSubmittedWorkDone();
      const t2 = performance.now();
      return { n, cpuMsPerStep: round((t1 - t0) / n), totalMsPerStep: round((t2 - t0) / n) };
    },
    state: snapshot,
    report: () => report(false, false),
    heroes: () => heroes.ids().map((id) => {
      const trunk = heroes.read(id)[0]!;
      return { id, position: trunk.position.map((v) => round(v)), speed: round(Math.hypot(...trunk.velocity)) };
    }),
    pause: (p = true) => setPaused(p),
    stage,
  };

  // The sequence starts: a new event for the audio bus (lifts any aftermath duck).
  audio.beginEvent();
  // Pipelines compile lazily on the first step; trap their validation errors here.
  device.pushErrorScope('validation');
  stepSim();
  const bootError = await device.popErrorScope();
  if (bootError) {
    window.__witnessBootError = bootError.message;
    console.error('[WITNESS] GPU validation error on first step:', bootError.message);
  }

  const lastRelease = bodies.reduce((m, b) => Math.max(m, b.releaseS), 0);
  let calmSince: number | null = null;
  const finished = (): boolean => {
    if (pile.length < bodies.length) return false;
    if (freezer) return frozen.size === pile.length;
    calmSince = maxPileSpeed < SETTLE_SPEED ? (calmSince ?? simTime) : null;
    return calmSince !== null && simTime - calmSince >= SETTLE_HOLD_S;
  };

  if (auto) {
    const pump = new MessageChannel();
    let steps = 0;
    const finish = (timedOut: boolean): void => {
      const r = report(true, timedOut);
      window.__witnessReport = r;
      console.info('[WITNESS] AUTORUN COMPLETE', JSON.stringify({ ...r, log: `${r.log.length} snapshots` }));
    };
    const tick = async (): Promise<void> => {
      if (finished()) return finish(false);
      if (simTime > lastRelease + TIMEOUT_AFTER_S) return finish(true);
      if (paused) {
        setTimeout(() => pump.port2.postMessage(0), 100);
        return;
      }
      await device.queue.onSubmittedWorkDone();
      const rapierBefore = rapierMsSum;
      const t0 = performance.now();
      for (let i = 0; i < SAMPLE_EVERY; i++) stepSim();
      await device.queue.onSubmittedWorkDone();
      lastStepMs = (performance.now() - t0) / SAMPLE_EVERY;
      batchStepMs.push(lastStepMs);
      batchRapierMs.push((rapierMsSum - rapierBefore) / SAMPLE_EVERY);
      steps += SAMPLE_EVERY;
      await sample();
      if (steps % 300 === 0) log.push(snapshot());
      renderHud();
      pump.port2.postMessage(0);
    };
    pump.port1.onmessage = () => void tick();
    pump.port2.postMessage(0);
    console.info('[WITNESS] autorun engaged');
  }

  // The listener is the bench camera, stage-local like every impact.
  const forward = new THREE.Vector3();
  const up = new THREE.Vector3();
  const followListener = (): void => {
    camera.getWorldDirection(forward);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    audio.setListener({
      position: [camera.position.x, camera.position.y, camera.position.z],
      forward: [forward.x, forward.y, forward.z],
      up: [up.x, up.y, up.z],
    });
  };

  let lastTime = performance.now();
  let frame = 0;
  const animate = (): void => {
    requestAnimationFrame(animate);
    syncViewport(renderer, camera);
    const now = performance.now();
    lastFrameMs = now - lastTime;
    lastTime = now;
    if (!paused && !auto) {
      stepSim();
      if (++frame % SAMPLE_EVERY === 0) void sample();
      else if (landings.watched > 0 && frame % POLL_EVERY === 0) void solver.pollContacts();
    }
    followListener();
    drawHeroes();
    renderHud();
    ink.render();
  };
  animate();
}

main().catch((err: unknown) => {
  const hud = document.getElementById('witness-hud');
  if (hud) hud.textContent = `BOOT FAILED: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
