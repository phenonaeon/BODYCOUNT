// Earth bench (todo M1.3, M1.4): the stylized Earth with the corpus's
// tombstones, accomplices, harm extents and source cards. Reversed-Z and
// floating origin, to be judged against style bible §16 at every altitude.
// Dev-only page (/src/dev/earth/index.html).
//   ?lon=&lat=&alt=(m)&tilt=(rad)  initial view (default: over Bhopal)
//   ?view=final|edges|normal|depth|id  ink debug views (keys 1-5)
// Drag pans, wheel zooms, right/shift-drag tilts, click a marker for its card.
// Keyboard (M2): with the globe (canvas) focused, arrows pan, Shift+arrows
// tilt and turn, +/- zoom, Home faces north; the Sites index opens any card and
// takes the camera to the site (a flight, or a cut under reduced motion).
// Journalism controls (content note, Pause, Show as number, Exit) and reduced
// motion are wired in (src/ui). Audit: tasks/earth-a11y-audit-2026-11-03.md.
//   ?motion=auto|animated|still|number  initial presentation choice
// window.__earth exposes the controller state and a goto() for scripted checks.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { FloatingOrigin } from '../../camera/floatingOrigin.ts';
import { geodeticToWorld } from '../../camera/geodesy.ts';
import { flightPose, planFlight, siteView, type OrbitFlight } from '../../camera/orbitFlight.ts';
import { GeodeticOrbitController, type OrbitState } from '../../camera/orbitController.ts';
import { globeOwnsKey } from '../../camera/orbitKeys.ts';
import { loadEarthData } from '../../data/earth/load.ts';
import { createInkPipeline, type InkView } from '../../render/ink.ts';
import { syncViewport } from '../../render/viewport.ts';
import { advanceNodeFrame, readCanvasPixels, type PixelRect } from '../capture.ts';
import { createAtmosphere } from '../../scenes/earth/atmosphere.ts';
import { createGlobe } from '../../scenes/earth/globe.ts';
import { createLineLayer, createSurfaceLines, lineMaterial, SURFACE_LINE_TOLERANCE, type LineLayer } from '../../scenes/earth/lines.ts';
import { createMarkerLayer, projectMarkers } from '../../scenes/earth/markers.ts';
import { tickMarkerClock, type MarkerClock } from '../../scenes/earth/markerMotion.ts';
import { accompliceArcs, approachedEvent } from '../../scenes/earth/placement.ts';
import { createExtentLayer, type ExtentLayer } from '../../scenes/earth/extentLayer.ts';
import { buildExtents, type Extent } from '../../scenes/earth/extents.ts';
import { inlinePlainText } from '../../data/inline.ts';
import { loadCorpus } from '../../data/load.ts';
import { cumulativeNumber, eventNumber } from '../../data/numberMode.ts';
import { mountJournalismControls } from '../../ui/controls.ts';
import { motionBudget, parsePresentationChoice, type PresentationChoice, type PresentationMode } from '../../ui/motion.ts';
import { createNumberView } from '../../ui/numberView.ts';
import { createSiteIndex } from '../../ui/siteIndex.ts';
import { createSourceCard } from '../../ui/sourceCard.ts';

declare global {
  interface Window {
    __earth?: {
      state: OrbitState;
      goto: (s: Partial<OrbitState>) => void;
      setView: (v: InkView) => void;
      /** Draws one frame now: hidden panes stop requestAnimationFrame entirely. */
      render: () => Promise<void>;
      /** Draws one frame and reads back RGBA pixels (works in hidden panes). */
      capture: (rect: PixelRect) => Promise<Uint8Array>;
      size: () => { width: number; height: number };
      /** Canvas pixel of a geodetic point for the current view (after a render). */
      project: (lon: number, lat: number, height?: number) => [number, number];
      /** Disable horizon culling, for verifying it hides nothing visible. */
      noCull?: boolean;
      /** Draw calls and triangles of the last draw, all passes. */
      stats: () => { drawCalls: number; triangles: number };
      /** Debug handles: the line group and the overlay scene. */
      lines: THREE.Group;
      overlay: THREE.Scene;
      globe: ReturnType<typeof createGlobe>;
      lights: { sun: THREE.DirectionalLight; ambient: THREE.AmbientLight };
      /** Selects an event by id (opens its card, lights its accomplices); null closes. */
      select: (eventId: string | null) => void;
      /** The event lit by approach (D-011), by id; null when none. */
      approached: () => string | null;
      /** Clicks at a canvas pixel, as a user would. Returns the picked event id. */
      clickAt: (x: number, y: number) => string | null;
      markers: ReturnType<typeof createMarkerLayer>;
      /** Harm extents: geometry (with reading notes in `issues`) and line counts. */
      extents: { data: readonly Extent[]; stats: ExtentLayer['stats'] };
      events: ReturnType<typeof loadCorpus>['events'];
      frames: number;
      /** Presentation (M2): in-app choice, OS reduced motion, effective mode, pause, what moves. */
      presentation: () => {
        choice: PresentationChoice;
        prefersReducedMotion: boolean;
        mode: PresentationMode;
        paused: boolean;
        markerMotion: boolean;
        numberShown: boolean;
      };
      setPresentation: (choice: PresentationChoice) => void;
      setPaused: (paused: boolean) => void;
      /** Ids of events whose source card has been opened, in first-open order. */
      visited: () => string[];
      /** Whether the site index list is expanded. */
      siteIndexOpen: () => boolean;
      setSiteIndexOpen: (open: boolean) => void;
      /** Applies a globe key (arrows, +/-, Home; shift for tilt/turn) as if pressed with the globe focused; true if used. */
      key: (key: string, shift?: boolean) => boolean;
      /** Whether a site-index camera flight is under way. */
      flying: () => boolean;
    };
    __earthBootError?: string;
  }
}

// Sun from the upper left of the default view: a terminator across the Indian Ocean.
const NO_CULL = { x: 0, y: 0, z: 0 };
/** Exit returns to this altitude (m), straight down, over the current ground point. */
const EXIT_ALTITUDE = 20_000_000;
/** Quiet time after the last globe key before the view is announced (ms). */
const VIEW_ANNOUNCE_DELAY = 500;
const SUN_DIRECTION = new THREE.Vector3(0.35, 0.45, 0.82).normalize();

async function main(): Promise<void> {
  const hud = document.getElementById('earth-hud')!;
  const top = document.getElementById('earth-top')!;
  const params = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => {
    const v = Number.parseFloat(params.get(k) ?? '');
    return Number.isFinite(v) ? v : d;
  };

  const renderer = new WebGPURenderer({ antialias: false, reversedDepthBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const data = await loadEarthData();

  const scene = new THREE.Scene();
  const atmosphere = createAtmosphere();
  scene.backgroundNode = atmosphere.node;
  const origin = new FloatingOrigin();
  scene.add(origin.world);

  // Directional light direction is position - target; both stay in camera space.
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.copy(SUN_DIRECTION);
  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  scene.add(sun, sun.target, ambient);

  const globe = createGlobe(data.coastSdf);
  origin.world.add(globe.group);

  // Map lines are already ink: they render in the overlay, never outlined again.
  const overlay = new THREE.Scene();
  const lines = createSurfaceLines(data);
  const overlayWorld = origin.createRoot('overlay-world');
  overlay.add(overlayWorld.add(lines.group));
  console.info(`[EARTH] lines: ${JSON.stringify(lines.stats)}, globe chord sag ${globe.chordSag.toFixed(0)} m`);

  // Tombstones and accomplices (M1.4). Eye-relative instances: scene root, not the world.
  const { events } = loadCorpus();
  const markers = createMarkerLayer(events);
  scene.add(...markers.meshes);
  // Harm extents (polygons and polylines) are always drawn, like the arcs: faint
  // everywhere, bright for the lit event. Added before the arcs so arcs win ties.
  const extentData = buildExtents(events);
  const extents = createExtentLayer(extentData);
  overlayWorld.add(extents.group);
  const extentErrors = extentData.flatMap((x) => x.issues.filter((i) => i.level === 'error').map((i) => `${x.id}: ${i.message}`));
  if (extentErrors.length > 0) console.warn(`[EARTH] extent errors:\n${extentErrors.join('\n')}`);
  console.info(`[EARTH] extents: ${JSON.stringify(extents.stats)}`);
  // Every accomplice is tied to its primary (D-011): faint arcs always, bright for the selection.
  // Faint by design (D-011): present everywhere, never a flight-path graphic.
  // Faint by colour, not width: a sub-pixel line drops pixels and turns into dashes.
  const arcMaterial = lineMaterial({ color: 0x4a2622, width: 1.0 });
  const arcSet = [{ lines: accompliceArcs(markers.markers), material: arcMaterial }];
  const arcs = createLineLayer({ coarse: arcSet, fine: arcSet }, { name: 'accomplice-arcs' });
  overlayWorld.add(arcs.group);
  const litArcMaterial = lineMaterial({ color: 0xe0473c, width: 2.2 });
  let litArcs: LineLayer | null = null;
  console.info(`[EARTH] markers: ${markers.markers.length.toString()} (${events.length.toString()} events)`);

  const card = createSourceCard(document.body, () => select(null));
  // Show as number / still mode (M2): the selected event and the visited ones.
  // "Visited" = events whose card has been opened; revisits count once.
  const numberView = createNumberView(document.body);
  const visited = new Set<string>();
  let budget = motionBudget('animated');
  const refreshNumber = (): void => {
    document.body.classList.toggle('earth-number-open', budget.showNumber);
    if (!budget.showNumber) {
      numberView.hide();
      return;
    }
    numberView.show(clicked === null ? null : eventNumber(events[clicked]!), cumulativeNumber(events, visited));
  };
  // What is lit: the clicked event, else the approached one (D-011: approaching a
  // primary lights all its accomplices; no card opens on approach).
  let clicked: number | null = null;
  let approached: number | null = null;
  let litEvent: number | null = null;
  const light = (event: number | null): void => {
    if (event === litEvent) return;
    litEvent = event;
    markers.select(event);
    extents.light(event);
    if (litArcs) {
      overlayWorld.remove(litArcs.group);
      litArcs.dispose();
    }
    litArcs = null;
    if (event === null) return;
    const lines = accompliceArcs(markers.markers, (m) => m.event === event);
    if (lines.lineCount > 0) {
      const set = [{ lines, material: litArcMaterial }];
      litArcs = createLineLayer({ coarse: set, fine: set }, { name: 'lit-arcs' });
      overlayWorld.add(litArcs.group);
    }
  };
  const select = (event: number | null): void => {
    clicked = event;
    light(event ?? approached);
    if (event === null) card.hide();
    else {
      visited.add(events[event]!.id);
      card.show(events[event]!);
    }
    refreshNumber();
  };
  // Keyboard and screen-reader route to every card: the same select as a click,
  // then the camera goes to the site (goToSite), which a click never needs.
  const siteIndex = createSiteIndex(top, events, (i) => {
    select(i);
    goToSite(i);
  });

  // Cluster counts: primaries that overlap on screen get one shared count label.
  const labels = document.createElement('div');
  labels.className = 'cluster-labels';
  document.body.appendChild(labels);
  const pickRadius = 16 * window.devicePixelRatio;

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 1e8);
  const controller = new GeodeticOrbitController(camera, origin, renderer.domElement, {
    lon: num('lon', 77.41),
    lat: num('lat', 23.26),
    altitude: num('alt', 20_000_000),
    tilt: num('tilt', 0),
  });

  // Content note + Pause / Show as number / Exit (M2, Q3). The mode follows the
  // OS prefers-reduced-motion unless the viewer chooses (motion.ts). On the
  // globe, Pause holds the marker clock; still and number stop pulse and quiver.
  const markerClock: MarkerClock = { time: 0, last: null };
  // A site-index pick takes the camera to the site. A flight only while camera
  // flights are allowed and nothing is paused; otherwise a cut. Pausing or
  // reducing motion mid-flight lands at once; any pointer or key input on the
  // globe cancels it where it is.
  let flight: { plan: OrbitFlight; start: number } | null = null;
  const land = (): void => {
    if (flight) Object.assign(controller.state, flight.plan.to);
    flight = null;
  };
  const goToSite = (event: number): void => {
    const stone = markers.markers.find((m) => m.kind === 'primary' && m.event === event)!;
    const target = siteView(controller.state, stone);
    flight = { plan: planFlight({ ...controller.state }, target), start: performance.now() / 1000 };
    if (!budget.cameraFlights || controls.state.paused) land();
  };
  const controls = mountJournalismControls(document.body, {
    onPauseChange: (paused) => {
      // The marker clock reads controls.state.paused.
      if (paused) land();
    },
    onExit: () => {
      flight = null;
      select(null);
      siteIndex.setExpanded(false);
      // A cut in every mode: exit is immediate.
      Object.assign(controller.state, { altitude: EXIT_ALTITUDE, tilt: 0 });
    },
    onPresentationChange: (mode) => {
      budget = motionBudget(mode);
      if (!budget.cameraFlights) land();
      refreshNumber();
    },
    initialChoice: parsePresentationChoice(params.get('motion')),
    exitLabel: 'Exit to orbit',
  });

  // The top-left column (HUD, help, site index) ends above the content note and
  // controls whatever their height, which changes with wrapping and dismissal.
  const reserveBottom = (): void => {
    const free = document.documentElement.clientHeight - controls.element.getBoundingClientRect().top;
    document.documentElement.style.setProperty('--earth-bottom', `${Math.ceil(free + 8).toString()}px`);
  };
  new ResizeObserver(reserveBottom).observe(controls.element);
  window.addEventListener('resize', reserveBottom);
  reserveBottom();

  // The globe is a tab stop (SC 2.1.1); clicking it focuses it too. Its keys
  // fire only while it has focus (globeOwnsKey): +, - and 1-5 are character
  // keys, and SC 2.1.4 allows them only when active on focus. Buttons, the card
  // and the site index keep their own keys. Its focus ring is a two-tone frame
  // drawn over the page edge (index.html), since an outline on the canvas
  // alone sinks into the land it draws.
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', 'globe');
  canvas.setAttribute(
    'aria-label',
    "Globe. Arrow keys pan, Shift with the arrows tilts and turns, plus and minus zoom, Home faces north. The Sites list opens each site's sources.",
  );
  const focusFrame = document.createElement('div');
  focusFrame.className = 'earth-globe-focus';
  canvas.after(focusFrame);
  canvas.addEventListener('pointerdown', () => {
    flight = null;
  });
  canvas.addEventListener('wheel', () => {
    flight = null;
  });

  // The globe is silent to a screen reader, so keyboard moves are announced
  // once the keys stop: where the view is, and the site lit by approach (D-011).
  const viewStatus = document.createElement('div');
  viewStatus.className = 'bc-sr-only';
  viewStatus.setAttribute('role', 'status');
  document.body.appendChild(viewStatus);
  let viewTimer = 0;
  const describeView = (): string => {
    const s = controller.state;
    const deg = (r: number): number => Math.round((r * 180) / Math.PI);
    const lat = `${Math.abs(s.lat).toFixed(1)}° ${s.lat >= 0 ? 'north' : 'south'}`;
    const lon = `${Math.abs(s.lon).toFixed(1)}° ${s.lon >= 0 ? 'east' : 'west'}`;
    const alt = s.altitude >= 10_000 ? `${Math.round(s.altitude / 1000).toLocaleString('en')} kilometres` : `${Math.round(s.altitude).toLocaleString('en')} metres`;
    const lit = approached === null ? '' : ` Lit: ${inlinePlainText(events[approached]!.name)} and its accomplices.`;
    return `Over ${lat}, ${lon}, ${alt} up. Heading ${(((deg(s.heading) % 360) + 360) % 360).toString()}°, tilt ${deg(s.tilt).toString()}°.${lit}`;
  };
  const announceView = (): void => {
    window.clearTimeout(viewTimer);
    viewTimer = window.setTimeout(() => {
      viewStatus.textContent = describeView();
    }, VIEW_ANNOUNCE_DELAY);
  };

  // Hero ink at planetary distances: full-strength lines at any range.
  const ink = createInkPipeline(renderer, scene, camera, {
    fullWidthDistance: 1e9,
    width: 1.0,
    overlay,
    overlayTolerance: SURFACE_LINE_TOLERANCE,
  });
  const initialView = params.get('view') as InkView | null;
  if (initialView) ink.setView(initialView);
  const VIEWS: InkView[] = ['final', 'edges', 'normal', 'depth', 'id'];
  window.addEventListener('keydown', (e) => {
    if (!globeOwnsKey(e, canvas)) return;
    if (controller.key(e.key, e.shiftKey)) {
      flight = null;
      e.preventDefault();
      announceView();
      return;
    }
    const i = Number.parseInt(e.key, 10) - 1;
    if (VIEWS[i]) ink.setView(VIEWS[i]);
  });

  // renderer.info resets per render() call, and the ink pipeline renders
  // several passes, so totals are accumulated over one draw().
  const lastStats = { drawCalls: 0, triangles: 0 };
  const draw = (): void => {
    syncViewport(renderer, camera);
    if (flight) {
      const { pose, done } = flightPose(flight.plan, performance.now() / 1000 - flight.start);
      Object.assign(controller.state, pose);
      if (done) flight = null;
    }
    controller.update();
    atmosphere.update(origin.eye, SUN_DIRECTION);
    // An eye at the planet's centre disables horizon culling (A/B checks).
    const cullEye = window.__earth?.noCull ? NO_CULL : origin.eye;
    lines.update(controller.state.altitude, cullEye);
    arcs.update(controller.state.altitude, cullEye);
    extents.update(controller.state.altitude, cullEye);
    litArcs?.update(controller.state.altitude, cullEye);
    globe.update(cullEye);
    approached = approachedEvent(markers.markers, [origin.eye.x, origin.eye.y, origin.eye.z], approached);
    light(clicked ?? approached);
    // Pause holds the clock; reduced motion stops pulse and quiver (static mark for D-020 stones).
    const markerTime = tickMarkerClock(markerClock, performance.now() / 1000, budget.markerMotion && !controls.state.paused);
    markers.update(camera, origin.eye, renderer.domElement.height, markerTime, budget.markerMotion);
    renderer.info.autoReset = false;
    renderer.info.reset();
    ink.render();
    lastStats.drawCalls = renderer.info.render.drawCalls;
    lastStats.triangles = renderer.info.render.triangles;
    updateClusterLabels();
  };

  // Screen positions in canvas px, from the frame just drawn.
  const screen = (): ReturnType<typeof projectMarkers> =>
    projectMarkers(markers.markers, camera, origin.eye, renderer.domElement.width, renderer.domElement.height);

  /** Nearest visible marker within the pick radius; its event index, or null. */
  const pick = (x: number, y: number): number | null => {
    let best: number | null = null;
    let bestD = pickRadius;
    screen().forEach((p, i) => {
      if (!p) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = markers.markers[i]!.event;
      }
    });
    return best;
  };

  // A click is a press and release within a few pixels; anything longer is a drag.
  let pressAt: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pressAt = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pressAt || Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 4 || e.button !== 0) return;
    const r = window.devicePixelRatio;
    select(pick(e.clientX * r, e.clientY * r));
  });

  function updateClusterLabels(): void {
    const pts = screen();
    const r = window.devicePixelRatio;
    const groups: { x: number; y: number; n: number }[] = [];
    markers.markers.forEach((m, i) => {
      const p = pts[i];
      if (m.kind !== 'primary' || !p) return;
      const g = groups.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14 * r);
      if (g) g.n++;
      else groups.push({ x: p.x, y: p.y, n: 1 });
    });
    labels.replaceChildren(...groups.filter((g) => g.n > 1).map((g) => {
      const tag = document.createElement('span');
      tag.textContent = g.n.toString();
      tag.style.left = `${(g.x / r + 12).toFixed(0)}px`;
      tag.style.top = `${(g.y / r - 30).toFixed(0)}px`;
      return tag;
    }));
  }

  window.__earth = {
    state: controller.state,
    goto: (s) => Object.assign(controller.state, s),
    setView: (v) => ink.setView(v),
    render: async () => {
      advanceNodeFrame(renderer);
      draw();
      await device.queue.onSubmittedWorkDone();
    },
    capture: (rect) => {
      advanceNodeFrame(renderer);
      draw();
      return readCanvasPixels(renderer, rect);
    },
    size: () => ({ width: renderer.domElement.width, height: renderer.domElement.height }),
    stats: () => ({ ...lastStats }),
    project: (lon, lat, height = 0) => {
      const p = geodeticToWorld(lon, lat, height);
      const v = new THREE.Vector3(p[0] - origin.eye.x, p[1] - origin.eye.y, p[2] - origin.eye.z).project(camera);
      return [Math.round((v.x * 0.5 + 0.5) * renderer.domElement.width), Math.round((0.5 - v.y * 0.5) * renderer.domElement.height)];
    },
    lines: lines.group,
    overlay,
    globe,
    lights: { sun, ambient },
    select: (id) => {
      const i = id === null ? -1 : events.findIndex((e) => e.id === id);
      if (id !== null && i < 0) throw new Error(`no event with id ${id}`);
      select(i < 0 ? null : i);
    },
    approached: () => (approached === null ? null : events[approached]!.id),
    clickAt: (x, y) => {
      const event = pick(x, y);
      select(event);
      return event === null ? null : events[event]!.id;
    },
    markers,
    extents: { data: extentData, stats: extents.stats },
    events,
    frames: 0,
    presentation: () => ({
      choice: controls.state.choice,
      prefersReducedMotion: controls.state.prefersReducedMotion,
      mode: controls.state.mode,
      paused: controls.state.paused,
      markerMotion: budget.markerMotion,
      numberShown: !numberView.element.hidden,
    }),
    setPresentation: (choice) => controls.setChoice(choice),
    setPaused: (paused) => controls.setPaused(paused),
    visited: () => [...visited],
    siteIndexOpen: () => siteIndex.expanded,
    setSiteIndexOpen: (open) => siteIndex.setExpanded(open),
    key: (key, shift = false) => controller.key(key, shift),
    flying: () => flight !== null,
  };
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;

  const fmtAlt = (m: number): string => (m >= 10_000 ? `${(m / 1000).toFixed(0)} km` : `${m.toFixed(0)} m`);
  // Frame time over the last 60 frames: meaningful only in a visible tab.
  const frameTimes: number[] = [];
  let lastTime = performance.now();
  const frame = (): void => {
    requestAnimationFrame(frame);
    const now = performance.now();
    frameTimes.push(now - lastTime);
    lastTime = now;
    if (frameTimes.length > 60) frameTimes.shift();
    draw();
    const s = controller.state;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    const p95 = [...frameTimes].sort((a, b) => a - b)[Math.floor(frameTimes.length * 0.95)] ?? 0;
    const motion = `${controls.state.mode}${controls.state.paused ? ', paused' : ''}`;
    // Telemetry only (aria-hidden); the help for people is #earth-help.
    hud.textContent = `earth bench  lon ${s.lon.toFixed(3)}  lat ${s.lat.toFixed(3)}  alt ${fmtAlt(s.altitude)}  tilt ${s.tilt.toFixed(2)}  heading ${s.heading.toFixed(2)}\n` +
      `${avg.toFixed(1)} ms avg  ${p95.toFixed(1)} ms p95  draws ${lastStats.drawCalls.toString()}  tris ${(lastStats.triangles / 1000).toFixed(0)}k  motion ${motion}`;
    window.__earth!.frames++;
  };
  frame();
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  window.__earthBootError = message;
  const hud = document.getElementById('earth-hud');
  if (hud) {
    hud.removeAttribute('aria-hidden');
    hud.textContent = `earth bench failed: ${message}`;
  }
  console.error(err);
});
