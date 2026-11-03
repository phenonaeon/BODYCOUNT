// BODYCOUNT app: the M1 thread in the real app (todo M1 exit). One renderer,
// one ink pipeline, one floating origin, three layers:
//   earth   globe, atmosphere, coast/border ink, tombstones, accomplices,
//           harm extents, arcs (scenes/earth/earthScene.ts);
//   stage   the witness ground, Rapier heroes and the three-avbd pile for the
//           selected event, created on select and disposed on the way up
//           (scenes/witness/witnessScene.ts);
//   ring    the orbital ring of the visited dead (app/ringAdapter.ts).
// The journey (app/journey.ts, pure) decides what happens; this file feeds it
// inputs (user actions, clock ticks, scene signals) and carries out its
// effects. The camera is the orbit controller's state, written by the user at
// orbit and by camera/descent.ts flights in between (camera/flightRig.ts).
//
// Journalism surface (Q3), as the earth bench: content note, Pause/Play,
// Show as number, Exit; the site index; the source card; the number view.
// Escape is Exit (the card keeps Escape for itself while focused).
//
// UNVERIFIED: this file has never run (no GPU or browser in the session that
// wrote it). Its logic lives in the node-tested pure modules
// (tools/app/journey.mts, tools/app/descent.mts); the glue here is not tested.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { GROUND_NEAR, smootherstep } from '../camera/descent.ts';
import { FlightRig, syncFov } from '../camera/flightRig.ts';
import { FloatingOrigin } from '../camera/floatingOrigin.ts';
import { GeodeticOrbitController } from '../camera/orbitController.ts';
import { globeOwnsKey } from '../camera/orbitKeys.ts';
import { loadEarthData } from '../data/earth/load.ts';
import { loadCorpus } from '../data/load.ts';
import { cumulativeNumber, eventNumber } from '../data/numberMode.ts';
import type { EventRecord } from '../data/parse.ts';
import { createInkPipeline } from '../render/ink.ts';
import { PerfHud } from '../render/perf-hud.ts';
import { syncViewport } from '../render/viewport.ts';
import { createEarthScene } from '../scenes/earth/earthScene.ts';
import { GLOBE_PALETTE } from '../scenes/earth/globe.ts';
import { SURFACE_LINE_TOLERANCE } from '../scenes/earth/lines.ts';
import { tickMarkerClock, type MarkerClock } from '../scenes/earth/markerMotion.ts';
import { eventCount } from '../scenes/earth/placement.ts';
import { planEmission } from '../scenes/witness/emission.ts';
import { localDirToWorld } from '../scenes/witness/stage.ts';
import { createWitnessScene, ratioText, type WitnessReport, type WitnessScene } from '../scenes/witness/witnessScene.ts';
import { mountJournalismControls } from '../ui/controls.ts';
import { motionBudget, type PresentationChoice } from '../ui/motion.ts';
import { createNumberView } from '../ui/numberView.ts';
import { createSiteIndex } from '../ui/siteIndex.ts';
import { createSourceCard } from '../ui/sourceCard.ts';
import {
  bodiesDrawn, cameraLeg, groundLook, initialJourney, journeyStep, numberShown, simulating, userCamera,
  type JourneyEffect, type JourneyInput, type JourneyModel, type Phase,
} from './journey.ts';
import type { AppParams } from './params.ts';
import { createPerfLog, type PhaseStats } from './perfLog.ts';
import { createRingAdapter } from './ringAdapter.ts';
import { cutPose, legTarget } from './views.ts';

/** The earth bench's sun: upper left of the default view. */
const SUN_DIRECTION = new THREE.Vector3(0.35, 0.45, 0.82).normalize();
/** The witness bench's sun, in stage-local axes (south of a viewer looking north at 23°N). */
const STAGE_SUN_LOCAL: [number, number, number] = [8, 14, 10];
/** Below this eye altitude the stage is drawn and the tombstones are not (m). */
const STAGE_VISIBLE_ALT = 30_000;
/** Stage lighting blends in between these altitudes (m), in log space. */
const STAGE_LIGHT_FROM = 50_000;
const STAGE_LIGHT_TO = 2_000;
/** Pile readback cadence (steps), as the witness bench. */
const SAMPLE_EVERY = 30;
/** Ground look-around limits (rad of tilt around the horizon). */
const LOOK_DOWN = 0.5;
const LOOK_UP = 0.6;

export interface AppState {
  phase: Phase;
  event: string | null;
  t: number;
  paused: boolean;
  mode: JourneyModel['mode'];
  visited: readonly string[];
  ringed: readonly string[];
  camera: { lon: number; lat: number; altitude: number; tilt: number; heading: number };
  stage: ReturnType<WitnessScene['snapshot']> | null;
  stageReady: boolean;
  ring: { total: number; flights: number; transferring: boolean };
  frames: number;
}

export interface AppReport {
  /** The unattended run (?auto=1) is back in orbit with its event in the ring. */
  done: boolean;
  params: AppParams;
  gpu: string;
  wallS: number;
  frames: number;
  timeline: { phase: Phase; event: string | null; wallS: number; frame: number }[];
  journey: { phase: Phase; visited: readonly string[]; ringed: readonly string[] };
  /** The last witness run (taken when its stage is disposed, or live). */
  witness: WitnessReport | null;
  ring: ReturnType<ReturnType<typeof createRingAdapter>['stats']> & { headline: string | null };
  perf: PhaseStats[];
  camera: { minAltitude: number; maxAltitude: number };
  errors: string[];
}

export interface AppDriver {
  state: () => AppState;
  journey: () => JourneyModel;
  /** Selects an event by id, as a click on its stone would. False if no such event. */
  go: (eventId: string) => boolean;
  play: () => void;
  pause: () => void;
  skip: () => void;
  exit: () => void;
  setPresentation: (choice: PresentationChoice) => void;
  report: () => AppReport;
  /** Draws n frames now on the fixed clock (1/60 s each), waiting for the GPU: works in hidden tabs. */
  frames: (n: number) => Promise<void>;
}

export interface AppHost {
  canvas: HTMLCanvasElement;
  status: HTMLElement;
  perf: HTMLElement;
  gpu: string;
}

declare global {
  interface Window {
    __app?: AppDriver;
    __appReport?: AppReport;
    __appBootError?: string;
  }
}

const round = (n: number, d = 2): number => +n.toFixed(d);

/** three's node frame advances in its own rAF loop; a pumped or scripted frame must advance it (dev/capture.ts). */
function advanceNodeFrame(renderer: WebGPURenderer): void {
  (renderer as unknown as { _nodes: { nodeFrame: { update: () => void } } })._nodes.nodeFrame.update();
}

export async function startApp(host: AppHost, params: AppParams): Promise<AppDriver> {
  const { canvas } = host;
  const setStatus = (text: string): void => {
    host.status.textContent = text;
  };
  setStatus('loading the earth…');

  // --- Renderer, scenes, camera (D-015: reversed-Z, floating origin) ---
  const renderer = new WebGPURenderer({ canvas, antialias: false, reversedDepthBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  await renderer.init();
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;

  const data = await loadEarthData();
  const corpus = loadCorpus();
  const events = corpus.events;
  const indexOf = new Map(events.map((e, i) => [e.id, i]));
  const byId = (id: string | null): EventRecord | null => (id === null ? null : (events[indexOf.get(id) ?? -1] ?? null));

  const scene = new THREE.Scene();
  const origin = new FloatingOrigin();
  scene.add(origin.world);
  const overlay = new THREE.Scene();
  const overlayWorld = origin.createRoot('overlay-world');
  overlay.add(overlayWorld);

  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.copy(SUN_DIRECTION);
  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  const sky = new THREE.HemisphereLight(0xc7dcff, 0x425160, 0);
  scene.add(sun, sun.target, ambient, sky);

  const earth = createEarthScene(data, events, scene, origin, overlayWorld);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 1e8);
  const controller = new GeodeticOrbitController(camera, origin, canvas, { lon: 77.41, lat: 23.26, altitude: 20_000_000, tilt: 0 });
  controller.minNear = GROUND_NEAR;
  const rig = new FlightRig();

  const ink = createInkPipeline(renderer, scene, camera, {
    fullWidthDistance: 1e9,
    width: 1.0,
    overlay,
    overlayTolerance: SURFACE_LINE_TOLERANCE,
  });

  // --- DOM: ring legend, site panel, journalism surface ---
  const ringPanel = document.createElement('section');
  ringPanel.className = 'app-ring-legend';
  ringPanel.setAttribute('aria-label', 'The ring');
  ringPanel.hidden = true;
  document.body.appendChild(ringPanel);
  const ring = createRingAdapter(scene, events, ringPanel, params.ring, { flights: params.flights });

  const sitePanel = document.createElement('section');
  sitePanel.className = 'app-site';
  sitePanel.setAttribute('aria-label', 'Site');
  sitePanel.hidden = true;
  document.body.appendChild(sitePanel);

  let model: JourneyModel = initialJourney();
  const errors: string[] = [];
  const timeline: AppReport['timeline'] = [];
  const startWall = performance.now();
  let frameCount = 0;
  let syncingControls = false;
  let witness: WitnessScene | null = null;
  /** A disposed stage still drawn (never stepped) while the ascent climbs out of its view. */
  let retiring: WitnessScene | null = null;
  let stageToken = 0;
  let lastWitnessReport: WitnessReport | null = null;
  let stepCount = 0;
  let autoDone = false;
  let mounted = false;
  const plans = new Map<string, ReturnType<typeof planEmission>>();
  const planFor = (e: EventRecord): ReturnType<typeof planEmission> => {
    let p = plans.get(e.id);
    if (!p) {
      p = planEmission(e, corpus.rows, { cap: params.witness.cap, seed: params.witness.seed });
      plans.set(e.id, p);
    }
    return p;
  };

  const card = createSourceCard(document.body, () => {
    if (model.phase === 'orbit') dispatch({ type: 'deselect' });
    else card.hide();
  });
  const numberView = createNumberView(document.body);
  const siteIndex = createSiteIndex(document.body, events, (i) => {
    const e = events[i];
    if (e) dispatch({ type: 'select', event: e.id, counted: eventCount(e) !== null });
  });
  const controls = mountJournalismControls(document.body, {
    onPauseChange: (paused) => {
      if (!syncingControls) dispatch({ type: paused ? 'pause' : 'play' });
    },
    onExit: () => {
      siteIndex.setExpanded(false);
      dispatch({ type: 'exit' });
    },
    onPresentationChange: (mode) => {
      // Also called once during mount, before the journey runs: that is read below.
      if (mounted) dispatch({ type: 'mode', mode });
    },
    initialChoice: params.motion,
    exitLabel: 'Exit to orbit',
  });
  model = initialJourney(controls.state.mode);
  mounted = true;

  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', 'globe');
  canvas.setAttribute('aria-label', "Globe. Arrow keys pan, plus and minus zoom. The Sites list opens each site's sources; Escape exits to orbit.");

  // --- Perf HUD (?perf=1) and per-phase log ---
  const perfLog = createPerfLog();
  const lastStats = { drawCalls: 0, triangles: 0, simMs: 0 };
  const hud = new PerfHud(host.perf);
  hud.registerCounter({ label: 'draws', format: 'int', read: () => lastStats.drawCalls });
  hud.registerCounter({ label: 'tris k', format: 'float1', read: () => lastStats.triangles / 1000 });
  hud.registerCounter({ label: 'sim', format: 'ms', read: () => lastStats.simMs });
  hud.registerCounter({ label: 'alt km', format: 'float1', read: () => controller.state.altitude / 1000 });
  hud.registerCounter({ label: 'promoted', format: 'int', read: () => witness?.snapshot().promoted ?? 0 });
  hud.registerCounter({ label: 'frozen', format: 'int', read: () => witness?.snapshot().frozen ?? 0 });
  hud.registerCounter({ label: 'ring figs', format: 'int', read: () => ring.stats().drawn });
  if (params.perf) hud.enable();

  // --- The journey: inputs in, effects out ---
  function dispatch(input: JourneyInput): void {
    const t = journeyStep(model, input, params.journey);
    model = t.model;
    for (const fx of t.effects) apply(fx);
  }

  function apply(fx: JourneyEffect): void {
    switch (fx.kind) {
      case 'card': {
        const e = byId(fx.event);
        if (e) card.show(e);
        else card.hide();
        break;
      }
      case 'flight': {
        const e = byId(fx.event);
        if (e) rig.start(controller.state, legTarget(fx.leg, e.gps), fx.duration);
        break;
      }
      case 'cut': {
        rig.clear();
        Object.assign(controller.state, cutPose(fx.to, byId(fx.event)?.gps ?? null, controller.state));
        break;
      }
      case 'stage': {
        if (fx.op === 'create') createStage(fx.event);
        else disposeStage();
        break;
      }
      case 'witness': {
        if (fx.op === 'start') witness?.start();
        else witness?.endEmission();
        break;
      }
      case 'transfer':
        ring.commit(model.ringed, true);
        // Nothing to fly (?flights=0): the bodies are in the ring already.
        if (!ring.transferring) dispatch({ type: 'transferDone' });
        break;
      case 'ring':
        ring.commit(model.ringed, false);
        break;
      case 'paused':
        syncingControls = true;
        try {
          controls.setPaused(fx.paused);
        } finally {
          syncingControls = false;
        }
        break;
      case 'visited':
        break; // the number view reads model.visited
      case 'phase': {
        timeline.push({ phase: fx.to, event: model.event, wallS: round((performance.now() - startWall) / 1000), frame: frameCount });
        console.info(`[APP] ${fx.from} → ${fx.to}${model.event ? ` (${model.event})` : ''}`);
        if (fx.to === 'orbit') rig.clear();
        break;
      }
    }
  }

  function createStage(eventId: string): void {
    const e = byId(eventId);
    const token = ++stageToken;
    if (!e) {
      dispatch({ type: 'stageFailed', reason: `no event ${eventId}` });
      return;
    }
    const w = params.witness;
    createWitnessScene(renderer, e, corpus.rows, {
      cap: w.cap,
      seed: w.seed,
      freeze: w.freeze,
      joints: w.joints,
      ...(w.yieldForce !== null ? { yieldForce: w.yieldForce } : {}),
      groundColor: GLOBE_PALETTE.land,
    }).then((ws) => {
      if (token !== stageToken) {
        ws.dispose(); // left before it finished loading
        return;
      }
      witness = ws;
      stepCount = 0;
      origin.world.add(ws.anchor);
      const warm = ws.report().warmupError;
      if (warm !== null) errors.push(`witness warm-up: ${warm}`);
      dispatch({ type: 'stageReady' });
    }).catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : String(err);
      errors.push(`stage ${eventId}: ${reason}`);
      console.error('[APP] stage failed', err);
      if (token === stageToken) dispatch({ type: 'stageFailed', reason });
    });
  }

  function disposeStage(): void {
    stageToken++;
    if (!witness) return;
    lastWitnessReport = witness.report();
    const ws = witness;
    witness = null;
    retiring?.dispose();
    retiring = null;
    // Leaving from eye height: keep drawing the ground (no simulation) until the
    // ascent is above the stage's visibility, so it does not vanish underfoot.
    if (model.phase === 'ascend' && controller.state.altitude < STAGE_VISIBLE_ALT) retiring = ws;
    else ws.dispose();
  }

  // --- Input: picking, ground look-around, keys ---
  const pickRadius = 16 * window.devicePixelRatio;
  let press: { x: number; y: number } | null = null;
  let look: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    press = { x: e.clientX, y: e.clientY };
    if (groundLook(model)) look = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!look || !groundLook(model)) return;
    const s = controller.state;
    s.heading += (e.clientX - look.x) * 0.004;
    s.tilt = Math.min(Math.PI / 2 + LOOK_UP, Math.max(Math.PI / 2 - LOOK_DOWN, s.tilt - (e.clientY - look.y) * 0.004));
    look = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    look = null;
    const p = press;
    press = null;
    if (!p || e.button !== 0 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 4 || !userCamera(model, params.journey)) return;
    const r = window.devicePixelRatio;
    const picked = earth.pick(e.clientX * r, e.clientY * r, pickRadius, camera, origin.eye, canvas.width, canvas.height);
    const ev = picked === null ? null : events[picked];
    if (ev) dispatch({ type: 'select', event: ev.id, counted: eventCount(ev) !== null });
    else if (model.phase === 'orbit') dispatch({ type: 'deselect' });
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      // An open site list closes first; otherwise Escape is Exit (the card handles its own).
      if (siteIndex.expanded) siteIndex.setExpanded(false);
      else dispatch({ type: 'exit' });
      return;
    }
    if (!globeOwnsKey(e, canvas, [document.body, document.documentElement])) return;
    if (groundLook(model)) {
      // On the ground the arrows turn the view (the drag's keyboard twin); the eye stays put.
      const turn: Record<string, [number, number]> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] };
      const d = turn[e.key];
      if (!d) return;
      e.preventDefault();
      const s = controller.state;
      s.heading += d[0];
      s.tilt = Math.min(Math.PI / 2 + LOOK_UP, Math.max(Math.PI / 2 - LOOK_DOWN, s.tilt + d[1]));
      return;
    }
    if (userCamera(model, params.journey) && controller.key(e.key)) e.preventDefault();
  });

  // --- Per-frame views of the model ---
  let numberKey = '';
  const refreshNumber = (): void => {
    const shown = numberShown(model);
    const key = `${shown ? 1 : 0}|${model.event ?? ''}|${model.visited.join(',')}`;
    if (key === numberKey) return;
    numberKey = key;
    document.body.classList.toggle('app-number-open', shown);
    if (!shown) {
      numberView.hide();
      return;
    }
    const e = byId(model.event);
    numberView.show(e ? eventNumber(e) : null, cumulativeNumber(events, model.visited));
  };

  let siteKey = '';
  const refreshSite = (): void => {
    const e = byId(model.event);
    const snap = witness?.snapshot() ?? null;
    const lines: string[] = [];
    if (e && model.phase !== 'orbit') {
      const num = eventNumber(e);
      lines.push(`${num.name}, ${num.years}`, num.headline);
      if (!model.counted) {
        lines.push('No witness sequence: a number the sources do not give is not drawn (D-020).');
      } else {
        const plan = planFor(e);
        if (plan.kind === 'counted') lines.push(`${ratioText(plan.deathsPerBody)} (${plan.bodies.length.toLocaleString('en-US')} bodies)`);
        if (snap) lines.push(`Deaths landed ${snap.deathsLanded.toLocaleString('en-US')} of ${(plan.kind === 'counted' ? plan.count : 0).toLocaleString('en-US')}`);
        if (plan.kind === 'counted' && plan.individual.status === 'unsourced') lines.push('Identified life: not yet sourced.');
      }
      const hint: Partial<Record<Phase, string>> = {
        approach: 'Approaching the site.',
        descend: model.stageReady ? 'Descending.' : 'Descending. Preparing the ground…',
        ground: 'Press Play to witness the count.',
        witness: model.paused ? 'Paused.' : '',
        aftermath: 'Aftermath.',
        transfer: 'The dead leave for the ring.',
        ascend: '',
        number: model.failure ? `The ground could not be prepared (${model.failure}); shown as a number.` : '',
      };
      const h = hint[model.phase];
      if (h) lines.push(h);
    }
    const key = lines.join('\n');
    if (key === siteKey) return;
    siteKey = key;
    sitePanel.replaceChildren(...lines.map((l, i) => {
      const p = document.createElement(i === 0 ? 'h2' : 'p');
      p.textContent = l;
      return p;
    }));
    sitePanel.hidden = lines.length === 0;
  };

  // --- Lighting: the globe's sun in orbit, the stage's sun on the ground ---
  const sunDir = new THREE.Vector3().copy(SUN_DIRECTION);
  const stageSun = new THREE.Vector3();
  /** Blends from the globe's light to the witness bench's (sun + sky) as the eye nears the stage. */
  const updateLighting = (altitude: number, stage: WitnessScene | null): void => {
    const lo = Math.log(STAGE_LIGHT_TO);
    const hi = Math.log(STAGE_LIGHT_FROM);
    const g = stage ? 1 - smootherstep((Math.log(Math.max(1, altitude)) - lo) / (hi - lo)) : 0;
    sunDir.copy(SUN_DIRECTION);
    if (stage && g > 0) {
      const l = Math.hypot(...STAGE_SUN_LOCAL);
      const w = localDirToWorld(stage.stage, [STAGE_SUN_LOCAL[0] / l, STAGE_SUN_LOCAL[1] / l, STAGE_SUN_LOCAL[2] / l]);
      stageSun.set(w[0], w[1], w[2]);
      sunDir.lerp(stageSun, g).normalize();
      sky.position.set(stage.up[0], stage.up[1], stage.up[2]);
    }
    sun.position.copy(sunDir);
    sun.intensity = 2.4 + 0.4 * g;
    ambient.intensity = 0.35 * (1 - g);
    sky.intensity = 1.35 * g;
  };

  // --- The frame ---
  const markerClock: MarkerClock = { time: 0, last: null };
  let lastTime = performance.now();
  let statusText = '';
  /** One frame. `measured`: a real loop frame (its wall time goes into the perf log); scripted frames are not. */
  const frame = (wallDt: number, measured: boolean): void => {
    frameCount++;
    const dt = params.fixedClock ? 1 / 60 : Math.min(0.1, Math.max(0, wallDt));
    dispatch({ type: 'tick', dt });

    // Simulation: one 1/60 s step per frame, as the witness bench (slow motion if frames are slow).
    let simMs = 0;
    if (witness && simulating(model)) {
      const t0 = performance.now();
      witness.step();
      simMs = performance.now() - t0;
      if (++stepCount % SAMPLE_EVERY === 0) {
        // A readback still in flight when the stage is disposed rejects: log it, never throw.
        witness.sample().catch((err: unknown) => {
          errors.push(`pile readback: ${err instanceof Error ? err.message : String(err)}`);
        });
      }
      if (model.phase === 'witness' && witness.completion().done) dispatch({ type: 'witnessDone' });
    }
    if (params.auto && model.phase === 'ground' && model.stageReady) dispatch({ type: 'play' });

    // Camera: a flight, the user's globe camera, or held (the ground view turns only).
    const leg = cameraLeg(model, params.journey);
    if (leg) rig.apply(controller.state, leg.progress);
    controller.enabled = userCamera(model, params.journey);
    syncViewport(renderer, camera);
    syncFov(camera, controller.state.altitude);
    controller.update();
    const altitude = controller.state.altitude;

    if (retiring && (altitude >= STAGE_VISIBLE_ALT || model.phase !== 'ascend')) {
      retiring.dispose();
      retiring = null;
    }
    const stage = witness ?? retiring;
    updateLighting(altitude, stage);
    const budget = motionBudget(model.mode);
    const stageShown = stage !== null && altitude < STAGE_VISIBLE_ALT;
    if (stage) {
      stage.anchor.visible = stageShown;
      stage.setBodiesVisible(bodiesDrawn(model));
      stage.drawHeroes();
    }
    earth.setMarkersVisible(!stageShown);
    ring.setVisible(bodiesDrawn(model));

    // Lit event: the journey's, else the approached one (D-011), at orbit only.
    const approached = userCamera(model, params.journey) ? earth.approach(origin.eye) : null;
    const lit = model.event !== null ? (indexOf.get(model.event) ?? null) : approached;
    earth.light(lit);
    const markerTime = tickMarkerClock(markerClock, performance.now() / 1000, budget.markerMotion && !model.paused);
    earth.update({
      camera,
      eye: origin.eye,
      altitude,
      sunDirection: sunDir,
      viewportHeight: canvas.height,
      markerTime,
      markerMotion: budget.markerMotion,
    });
    if (ring.update(camera, origin.eye, canvas.height, model.paused ? 0 : dt)) dispatch({ type: 'transferDone' });

    renderer.info.autoReset = false;
    renderer.info.reset();
    ink.render();
    lastStats.drawCalls = renderer.info.render.drawCalls;
    lastStats.triangles = renderer.info.render.triangles;
    lastStats.simMs = simMs;
    if (measured) perfLog.push({ phase: model.phase, frameMs: wallDt * 1000, draws: lastStats.drawCalls, triangles: lastStats.triangles, simMs, altitude });
    hud.tick();
    refreshNumber();
    refreshSite();
    // The boot status is a polite live region: write it only when the phase line changes.
    const status = `${model.phase}${model.event ? ` · ${model.event}` : ''}${model.paused ? ' · paused' : ''}`;
    if (status !== statusText) {
      statusText = status;
      setStatus(status);
    }

    // The unattended run is done when it is back in orbit with its event in the ring.
    if (params.auto && !autoDone && params.event !== null && model.phase === 'orbit' && model.ringed.includes(params.event) && !ring.transferring) {
      autoDone = true;
      const r = report();
      window.__appReport = r;
      console.info('[APP] M1 THREAD COMPLETE', JSON.stringify({ ...r, timeline: `${r.timeline.length} entries` }));
    }
  };

  function report(): AppReport {
    const perf = perfLog.summary();
    const stats = ring.stats();
    return {
      done: autoDone,
      params,
      gpu: host.gpu,
      wallS: round((performance.now() - startWall) / 1000, 1),
      frames: frameCount,
      timeline: [...timeline],
      journey: { phase: model.phase, visited: [...model.visited], ringed: [...model.ringed] },
      witness: witness?.report() ?? lastWitnessReport,
      ring: { ...stats, headline: ring.legend()?.headline ?? null },
      perf,
      camera: {
        minAltitude: perf.reduce((m, p) => Math.min(m, p.minAltitude), Number.MAX_VALUE),
        maxAltitude: perf.reduce((m, p) => Math.max(m, p.maxAltitude), 0),
      },
      errors: [...errors],
    };
  }

  window.addEventListener('error', (e) => {
    errors.push(e.message);
  });

  // --- Loops: requestAnimationFrame, or a MessageChannel pump (?pump=1) for hidden tabs ---
  const runFrame = (): void => {
    const now = performance.now();
    const wallDt = (now - lastTime) / 1000;
    lastTime = now;
    if (params.pump) advanceNodeFrame(renderer);
    frame(wallDt, true);
  };
  if (params.pump) {
    const pump = new MessageChannel();
    pump.port1.onmessage = () => {
      runFrame();
      // Throttle to the GPU: one frame in flight.
      device.queue.onSubmittedWorkDone().then(() => pump.port2.postMessage(0), (err: unknown) => {
        errors.push(`pump: ${String(err)}`);
      });
    };
    pump.port2.postMessage(0);
  } else {
    const raf = (): void => {
      requestAnimationFrame(raf);
      runFrame();
    };
    requestAnimationFrame(raf);
  }

  const driver: AppDriver = {
    state: () => ({
      phase: model.phase,
      event: model.event,
      t: round(model.t, 3),
      paused: model.paused,
      mode: model.mode,
      visited: [...model.visited],
      ringed: [...model.ringed],
      camera: { ...controller.state },
      stage: witness?.snapshot() ?? null,
      stageReady: model.stageReady,
      ring: { total: ring.stats().total, flights: ring.stats().flights, transferring: ring.transferring },
      frames: frameCount,
    }),
    journey: () => model,
    go: (id) => {
      const e = byId(id);
      if (!e) return false;
      dispatch({ type: 'select', event: e.id, counted: eventCount(e) !== null });
      return true;
    },
    play: () => dispatch({ type: 'play' }),
    pause: () => dispatch({ type: 'pause' }),
    skip: () => dispatch({ type: 'skip' }),
    exit: () => dispatch({ type: 'exit' }),
    setPresentation: (choice) => controls.setChoice(choice),
    report,
    frames: async (n) => {
      for (let i = 0; i < n; i++) {
        advanceNodeFrame(renderer);
        frame(1 / 60, false);
        await device.queue.onSubmittedWorkDone();
      }
    },
  };

  setStatus('ready');
  if (params.event !== null && !driver.go(params.event)) {
    errors.push(`?event=${params.event}: not in the corpus`);
    console.warn(`[APP] ?event=${params.event} is not in the corpus`);
  }
  return driver;
}
