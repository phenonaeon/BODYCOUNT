// Ring bench (todo M1.6): the stylized Earth with the orbital ring of bodies
// and its log-compressed legend. Bodies of the latest event visited fly up
// from its site, hand off onto the ring and phase into their slots.
// Dev-only page (/src/dev/ring/index.html).
//   ?ring=site|equator   ring plane: over the first site (default) or equatorial
//   ?schedule=1          launch each body when its slot comes round (little phasing)
//   ?visited=k           events visited at start (default 1, Bhopal)
//   ?lon=&lat=&alt=(m)&tilt=(rad)  initial view
//   ?view=final|edges|normal|depth|id  ink debug views (keys 1-5)
//   ?motion=auto|animated|still|number  initial presentation choice (M2)
// Journalism controls (content note, Pause, Show as number, Exit to globe) and
// reduced motion are wired in (src/ui). Pause and the still and number modes
// hold ring time: no orbit, no time scaling, no flights; still draws the ring
// as one frame plus the count, number draws no bodies. The bench has no
// animated camera moves: the view buttons cut. Keyboard: with the canvas or
// nothing focused, arrows pan, +/- zoom, 1-5 switch ink views.
// window.__ring exposes the state for scripted checks.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { FloatingOrigin } from '../../camera/floatingOrigin.ts';
import { worldToGeodetic } from '../../camera/geodesy.ts';
import { GeodeticOrbitController, type OrbitState } from '../../camera/orbitController.ts';
import { globeOwnsKey } from '../../camera/orbitKeys.ts';
import { loadEarthData } from '../../data/earth/load.ts';
import { inlinePlainText } from '../../data/inline.ts';
import { loadCorpus } from '../../data/load.ts';
import { cumulativeNumber, eventNumber } from '../../data/numberMode.ts';
import { createInkPipeline, type InkView } from '../../render/ink.ts';
import { syncViewport } from '../../render/viewport.ts';
import { createAtmosphere } from '../../scenes/earth/atmosphere.ts';
import { createGlobe } from '../../scenes/earth/globe.ts';
import { createSurfaceLines, SURFACE_LINE_TOLERANCE } from '../../scenes/earth/lines.ts';
import { buildLegend, type Legend } from '../../scenes/ring/legend.ts';
import { equatorialRing, ringOverSite } from '../../scenes/ring/orbit.ts';
import { allocate, bodyPosition, createRingLayout, launchForSlot, planEntry, visitEvents, type RingAllocation } from '../../scenes/ring/ring.ts';
import { createRingLayer, type Flight } from '../../scenes/ring/ringLayer.ts';
import { mountJournalismControls } from '../../ui/controls.ts';
import { dualText, el, ensureUiStyles } from '../../ui/dom.ts';
import { motionBudget, parsePresentationChoice, type PresentationChoice, type PresentationMode } from '../../ui/motion.ts';
import { createNumberView } from '../../ui/numberView.ts';
import { legendText, type LegendText, type Said } from './legendText.ts';

declare global {
  interface Window {
    __ring?: {
      state: OrbitState;
      /** Visits the first k events (Bhopal first); `fly` launches the last one's bodies. */
      setVisited: (k: number, fly?: boolean) => void;
      /** Rides with slot i (null stops). */
      follow: (i: number | null) => void;
      legend: () => Legend;
      /** The legend panel's lines, as displayed and as read aloud. */
      legendText: () => LegendText;
      allocation: () => RingAllocation;
      time: () => number;
      layer: ReturnType<typeof createRingLayer>;
      frames: number;
      /** Presentation (M2): in-app choice, OS reduced motion, effective mode, pause, what moves. */
      presentation: () => {
        choice: PresentationChoice;
        prefersReducedMotion: boolean;
        mode: PresentationMode;
        paused: boolean;
        /** Ring time advances (orbit, time scaling, flights). */
        ringMoves: boolean;
        bodiesDrawn: boolean;
        numberShown: boolean;
      };
      setPresentation: (choice: PresentationChoice) => void;
      setPaused: (paused: boolean) => void;
      /** Ids of the visited events, in visit order. */
      visited: () => string[];
      /** Applies a camera key (arrows, +/-) as if pressed with the canvas focused; true if used. */
      key: (key: string) => boolean;
    };
    __ringBootError?: string;
  }
}

const SUN_DIRECTION = new THREE.Vector3(0.35, 0.45, 0.82).normalize();
const FLIGHTS = 64;
/** Exit goes back to the globe; a link until a router exists. */
const GLOBE_PAGE = '/src/dev/earth/index.html';

async function main(): Promise<void> {
  const hud = document.getElementById('ring-hud')!;
  const legendEl = document.getElementById('ring-legend')!;
  const visitedInput = document.getElementById('visited') as HTMLInputElement;
  const visitedN = document.getElementById('visited-n')!;
  const speedInput = document.getElementById('speed') as HTMLInputElement;
  const speedN = document.getElementById('speed-n')!;
  const params = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => {
    const v = Number.parseFloat(params.get(k) ?? '');
    return Number.isFinite(v) ? v : d;
  };
  ensureUiStyles(document);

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
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.copy(SUN_DIRECTION);
  scene.add(sun, sun.target, new THREE.AmbientLight(0xffffff, 0.35));
  const globe = createGlobe(data.coastSdf);
  origin.world.add(globe.group);
  const overlay = new THREE.Scene();
  const lines = createSurfaceLines(data);
  overlay.add(origin.createRoot('overlay-world').add(lines.group));

  // Visit order: Bhopal first (the M1 thread), then the corpus in order.
  const { events } = loadCorpus();
  const first = Math.max(0, events.findIndex((e) => e.id === 'bhopal-1984'));
  const order = [first, ...events.map((_, i) => i).filter((i) => i !== first)];
  const site0 = events[first]!.gps;
  const orbit = params.get('ring') === 'equator' ? equatorialRing() : ringOverSite(site0.lon, site0.lat);
  const layout = createRingLayout(orbit);
  const layer = createRingLayer(layout);
  scene.add(...layer.meshes);
  const schedule = params.get('schedule') === '1';

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 1e8);
  const controller = new GeodeticOrbitController(camera, origin, renderer.domElement, {
    lon: num('lon', site0.lon),
    lat: num('lat', site0.lat),
    altitude: num('alt', 25_000_000),
    tilt: num('tilt', 0),
  });
  const ink = createInkPipeline(renderer, scene, camera, { fullWidthDistance: 1e9, width: 1.0, overlay, overlayTolerance: SURFACE_LINE_TOLERANCE });
  const initialView = params.get('view') as InkView | null;
  if (initialView) ink.setView(initialView);

  // The canvas is a tab stop (SC 2.1.1), as on the earth bench. Its keys fire
  // only with the canvas or nothing focused (globeOwnsKey): the sliders, the
  // buttons and the legend keep their own keys, and number keys typed into a
  // control never switch the ink view.
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-roledescription', 'globe and ring');
  canvas.setAttribute('aria-label', 'Globe with the ring of the dead. Arrow keys pan, plus and minus zoom, 1 to 5 switch ink views. The legend gives the ring in words.');
  const VIEWS: InkView[] = ['final', 'edges', 'normal', 'depth', 'id'];
  window.addEventListener('keydown', (e) => {
    if (!globeOwnsKey(e, canvas, [document.body, document.documentElement])) return;
    if (controller.key(e.key)) {
      e.preventDefault();
      return;
    }
    const i = Number.parseInt(e.key, 10) - 1;
    if (VIEWS[i]) ink.setView(VIEWS[i]);
  });

  let t = 0; // ring time (s)
  let visited = 0;
  let alloc = allocate([]);
  let flights: Flight[] = [];
  let handoff = 0; // the ring shows the newest event's slots once its flights have handed off
  let legendUnit = -1;
  let legend = buildLegend(alloc, layout);
  let text = legendText(legend);
  let budget = motionBudget('animated');
  const visitedIds = (): string[] => order.slice(0, visited).map((i) => events[i]!.id);

  // Show as number / still mode (M2): the latest event visited and the cumulative figures.
  const numberView = createNumberView(document.body);
  const refreshNumber = (): void => {
    document.body.classList.toggle('ring-number-open', budget.showNumber);
    if (!budget.showNumber) {
      numberView.hide();
      return;
    }
    const latest = visited > 0 ? events[order[visited - 1]!]! : null;
    numberView.show(latest === null ? null : eventNumber(latest), cumulativeNumber(events, visitedIds()));
  };

  // Every line of the legend is text with a spoken twin (legendText.ts); the bar is its picture.
  const said = <K extends keyof HTMLElementTagNameMap>(tag: K, s: Said, cls?: string): HTMLElementTagNameMap[K] => {
    if (s.visual === s.spoken) return el(tag, s.visual, cls);
    const node = el(tag, undefined, cls);
    dualText(node, s.visual, s.spoken);
    return node;
  };
  const renderLegend = (): void => {
    legend = buildLegend(alloc, layout, layer.unit);
    legendUnit = layer.unit;
    text = legendText(legend, budget.drawBodies);
    const bar = el('div', undefined, 'bar');
    bar.setAttribute('aria-hidden', 'true');
    legend.rows.forEach((r, k) => {
      const s = el('span');
      s.style.left = `${(r.from * 100).toFixed(2)}%`;
      s.style.width = `${Math.max(0.2, (r.to - r.from) * 100).toFixed(2)}%`;
      s.title = text.rows[k]!.line.visual;
      bar.appendChild(s);
    });
    // Every decade gets a tick; at most 4 evenly spaced labels, counted down from the top one,
    // so they never overlap (the caption names the range).
    const every = Math.ceil(legend.ticks.length / 4);
    const top = legend.ticks.length - 1;
    legend.ticks.forEach((tk, k) => {
      const i = el('i', (top - k) % every === 0 ? tk.label : '');
      i.style.left = `${(tk.at * 100).toFixed(2)}%`;
      bar.appendChild(i);
    });
    const title = el('h2', 'The ring');
    title.id = 'ring-legend-title';
    const rows = el('ol');
    for (const r of text.rows) rows.appendChild(said('li', r.line));
    const unknown = el('ul', undefined, 'unknown');
    for (const u of text.unknown) unknown.appendChild(said('li', u));
    legendEl.replaceChildren(
      title,
      said('p', text.headline, 'headline'),
      said('p', text.unit),
      said('p', text.scale),
      bar,
      ...(text.rows.length ? [el('h3', 'In the ring'), rows] : []),
      ...(text.unknown.length ? [el('h3', 'Visited, count not established'), unknown] : []),
    );
  };

  const setVisited = (k: number, fly = true): void => {
    k = Math.max(0, Math.min(order.length, Math.round(k)));
    const grew = k === visited + 1;
    visited = k;
    alloc = allocate(visitEvents(events, order.slice(0, k)));
    flights = [];
    handoff = 0;
    const last = alloc.contributions.at(-1);
    // Still and number modes draw no flights: the ring takes the new bodies at once.
    if (fly && budget.simulate && grew && last && last.event === order[k - 1]) {
      const site = events[last.event]!.gps;
      const n = Math.min(FLIGHTS, last.count);
      for (let q = 0; q < n; q++) {
        const index = last.start + Math.floor(((q + 0.5) * last.count) / n);
        const launch = schedule ? launchForSlot(layout, index, site, t + 1) : t + 1 + q * 2;
        const entry = planEntry(layout, index, site, launch);
        flights.push({ index, entry });
        handoff = Math.max(handoff, entry.plan.t1);
      }
    }
    layer.setFlights(flights);
    layer.setTotal(handoff > t ? (last?.start ?? alloc.total) : alloc.total);
    visitedInput.value = k.toString();
    visitedN.textContent = `${k.toString()} / ${order.length.toString()}`;
    const latest = k > 0 ? `; latest ${inlinePlainText(events[order[k - 1]!]!.name)}` : '';
    visitedInput.setAttribute('aria-valuetext', `${k.toString()} of ${order.length.toString()} events visited${latest}`);
    renderLegend();
    refreshNumber();
  };
  visitedInput.max = order.length.toString();
  visitedInput.addEventListener('input', () => setVisited(Number(visitedInput.value)));
  const speed = (): number => 10 ** Number(speedInput.value);
  const paintSpeed = (): void => {
    // Time scaling applies only while the ring moves; still and number hold it.
    speedInput.disabled = !budget.simulate;
    const value = budget.simulate ? `${speed().toFixed(0)} times real time` : 'held: the ring does not move in this mode';
    speedN.textContent = budget.simulate ? speed().toFixed(0) : 'held';
    speedInput.setAttribute('aria-valuetext', value);
  };
  speedInput.addEventListener('input', paintSpeed);

  // Ride with a slot: the camera keeps its height above the body as both orbit.
  let follow: number | null = null;
  let followRel = 30;
  let followH = 0;
  const followSlot = (i: number | null): void => {
    follow = i;
    if (i === null) return;
    followRel = 30;
    followH = worldToGeodetic(bodyPosition(layout, i, t))[2];
    controller.state.altitude = followH + followRel;
    controller.state.tilt = 0; // straight down the river, the Earth 500 km beyond
  };
  document.getElementById('view-orbit')!.addEventListener('click', () => {
    follow = null;
    Object.assign(controller.state, { lon: site0.lon, lat: site0.lat, altitude: 25_000_000, tilt: 0 });
  });
  document.getElementById('view-follow')!.addEventListener('click', () => {
    followSlot(flights[0]?.index ?? alloc.contributions[0]?.start ?? null);
  });

  // Content note + Pause / Show as number / Exit to globe (M2, Q3). The mode
  // follows the OS prefers-reduced-motion unless the viewer chooses (motion.ts).
  // Mounted after everything it calls: it reports the initial mode at once.
  const applyBudget = (): void => {
    if (!budget.simulate && flights.length > 0) {
      // Bodies in flight land in their slots: a still ring, not a frozen launch.
      flights = [];
      handoff = 0;
      layer.setFlights(flights);
      layer.setTotal(alloc.total);
    }
    for (const mesh of layer.meshes) mesh.visible = budget.drawBodies;
    paintSpeed();
    renderLegend();
    refreshNumber();
  };
  const controls = mountJournalismControls(document.body, {
    onPauseChange: () => undefined, // the frame loop reads controls.state.paused
    onExit: () => {
      const url = new URL(GLOBE_PAGE, location.href);
      if (controls.state.choice !== 'auto') url.searchParams.set('motion', controls.state.choice);
      location.assign(url);
    },
    onPresentationChange: (mode) => {
      budget = motionBudget(mode);
      applyBudget();
    },
    initialChoice: parsePresentationChoice(params.get('motion')),
    exitLabel: 'Exit to globe',
  });
  const ringMoves = (): boolean => budget.simulate && !controls.state.paused;

  window.__ring = {
    state: controller.state,
    setVisited,
    follow: followSlot,
    legend: () => legend,
    legendText: () => text,
    allocation: () => alloc,
    time: () => t,
    layer,
    frames: 0,
    presentation: () => ({
      choice: controls.state.choice,
      prefersReducedMotion: controls.state.prefersReducedMotion,
      mode: controls.state.mode,
      paused: controls.state.paused,
      ringMoves: ringMoves(),
      bodiesDrawn: budget.drawBodies,
      numberShown: !numberView.element.hidden,
    }),
    setPresentation: (choice) => controls.setChoice(choice),
    setPaused: (paused) => controls.setPaused(paused),
    visited: visitedIds,
    key: (key) => controller.key(key),
  };

  const frameTimes: number[] = [];
  let lastTime = performance.now();
  const frame = (): void => {
    requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    frameTimes.push(now - lastTime);
    lastTime = now;
    if (frameTimes.length > 60) frameTimes.shift();
    if (ringMoves()) t += dt * speed();
    if (handoff > 0 && t >= handoff) {
      layer.setTotal(alloc.total);
      handoff = 0;
    }
    if (follow !== null) {
      followRel = controller.state.altitude - followH; // the wheel moves the camera relative to the body
      const [lon, lat, h] = worldToGeodetic(bodyPosition(layout, follow, t, flights.find((f) => f.index === follow)?.entry ?? null));
      followH = h;
      Object.assign(controller.state, { lon, lat, altitude: h + followRel });
    }
    syncViewport(renderer, camera);
    controller.update();
    if (follow !== null && camera.near !== 0.5) {
      // The controller scales near with altitude above the ground (5 km up here); the body is 30 m away.
      camera.near = 0.5;
      camera.updateProjectionMatrix();
    }
    atmosphere.update(origin.eye, SUN_DIRECTION);
    lines.update(controller.state.altitude, origin.eye);
    globe.update(origin.eye);
    if (budget.drawBodies) layer.update(camera, origin.eye, renderer.domElement.height, t);
    if (layer.unit !== legendUnit) renderLegend();
    renderer.info.autoReset = false;
    renderer.info.reset();
    ink.render();
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    const p95 = [...frameTimes].sort((a, b) => a - b)[Math.floor(frameTimes.length * 0.95)] ?? 0;
    const alt = controller.state.altitude;
    const motion = `${controls.state.mode}${controls.state.paused ? ', paused' : ''}`;
    hud.textContent = `ring bench  alt ${alt >= 10_000 ? `${(alt / 1000).toFixed(0)} km` : `${alt.toFixed(0)} m`}  ring t ${(t / 60).toFixed(1)} min  ` +
      `inclination ${((orbit.inclination * 180) / Math.PI).toFixed(1)}°  motion ${motion}\n` +
      `${avg.toFixed(1)} ms avg  ${p95.toFixed(1)} ms p95  draws ${renderer.info.render.drawCalls.toString()}  figures ${(budget.drawBodies ? layer.drawn : 0).toString()}  1 figure = ${layer.unit.toLocaleString('en-US')}\n` +
      `flights ${flights.filter((f) => t >= f.entry.plan.t0 && t < f.entry.settled).length.toString()}  drag pan · wheel zoom · shift-drag tilt\n` +
      'keys (canvas or nothing focused): arrows pan · +/- zoom · 1-5 views';
    window.__ring!.frames++;
  };
  setVisited(Number(params.get('visited') ?? 1));
  frame();
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  window.__ringBootError = message;
  const hud = document.getElementById('ring-hud');
  if (hud) hud.textContent = `ring bench failed: ${message}`;
  console.error(err);
});
