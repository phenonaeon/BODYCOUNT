// Ring bench (todo M1.6): the stylized Earth with the orbital ring of bodies
// and its log-compressed legend. Bodies of the latest event visited fly up
// from its site, hand off onto the ring and phase into their slots.
// Dev-only page (/src/dev/ring/index.html).
//   ?ring=site|equator   ring plane: over the first site (default) or equatorial
//   ?schedule=1          launch each body when its slot comes round (little phasing)
//   ?lon=&lat=&alt=(m)&tilt=(rad)  initial view
//   ?view=final|edges|normal|depth|id  ink debug views (keys 1-5)
//   ?sound=1|0           this visit's sound choice, not saved (default: the stored one, else off)
// Sound (M2, D-016): the ring's sub-bass follows the deaths the ring shows
// (log scale, src/audio/ring.ts): the newest event's share joins when its
// flights hand off, as the figures do. Off until the Sound button (a gesture).
// window.__ring exposes the state for scripted checks.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { FloatingOrigin } from '../../camera/floatingOrigin.ts';
import { worldToGeodetic } from '../../camera/geodesy.ts';
import { GeodeticOrbitController, type OrbitState } from '../../camera/orbitController.ts';
import { loadEarthData } from '../../data/earth/load.ts';
import { loadCorpus } from '../../data/load.ts';
import { createInkPipeline, type InkView } from '../../render/ink.ts';
import { syncViewport } from '../../render/viewport.ts';
import { createAtmosphere } from '../../scenes/earth/atmosphere.ts';
import { createGlobe } from '../../scenes/earth/globe.ts';
import { createSurfaceLines, SURFACE_LINE_TOLERANCE } from '../../scenes/earth/lines.ts';
import { buildLegend, type Legend } from '../../scenes/ring/legend.ts';
import { equatorialRing, ringOverSite } from '../../scenes/ring/orbit.ts';
import { allocate, bodyPosition, createRingLayout, launchForSlot, planEntry, visitEvents, type RingAllocation } from '../../scenes/ring/ring.ts';
import { createRingLayer, type Flight } from '../../scenes/ring/ringLayer.ts';
import { createAudio, createSoundSwitch, initialSoundChoice } from '../../audio/index.ts';

declare global {
  interface Window {
    __ring?: {
      state: OrbitState;
      /** Visits the first k events (Bhopal first); `fly` launches the last one's bodies. */
      setVisited: (k: number, fly?: boolean) => void;
      /** Rides with slot i (null stops). */
      follow: (i: number | null) => void;
      legend: () => Legend;
      allocation: () => RingAllocation;
      time: () => number;
      layer: ReturnType<typeof createRingLayer>;
      frames: number;
      /** Deaths the ring sub-bass is set to (what the ring shows). */
      ringLevel: () => number;
    };
    __ringBootError?: string;
  }
}

const SUN_DIRECTION = new THREE.Vector3(0.35, 0.45, 0.82).normalize();
const FLIGHTS = 64;

async function main(): Promise<void> {
  const hud = document.getElementById('ring-hud')!;
  const legendEl = document.getElementById('ring-legend')!;
  const visitedInput = document.getElementById('visited') as HTMLInputElement;
  const visitedN = document.getElementById('visited-n')!;
  const speedInput = document.getElementById('speed') as HTMLInputElement;
  const speedN = document.getElementById('speed-n')!;
  const soundButton = document.getElementById('sound') as HTMLButtonElement;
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
  const VIEWS: InkView[] = ['final', 'edges', 'normal', 'depth', 'id'];
  window.addEventListener('keydown', (e) => {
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

  // Sound: nothing is built until the button (a gesture) or, for a stored "on", the first click or key.
  const audio = createAudio();
  const paintSound = (on: boolean): void => soundButton.setAttribute('aria-pressed', on ? 'true' : 'false');
  const sound = createSoundSwitch(audio, { initial: initialSoundChoice(params).choice, gestureTarget: window, onChange: (c) => paintSound(c === 'on') });
  paintSound(sound.choice === 'on');
  soundButton.addEventListener('click', () => sound.set(sound.choice !== 'on'));
  let ringLevel = 0;
  /** The ring's figures and its sub-bass: the deaths it shows. */
  const showTotal = (total: number): void => {
    layer.setTotal(total);
    ringLevel = total;
    audio.setRingLevel(total);
  };

  const renderLegend = (): void => {
    legend = buildLegend(alloc, layout, layer.unit);
    legendUnit = layer.unit;
    const el = (tag: string, text = '', cls = ''): HTMLElement => {
      const e = document.createElement(tag);
      e.textContent = text;
      if (cls) e.className = cls;
      return e;
    };
    const bar = el('div', '', 'bar');
    for (const r of legend.rows) {
      const s = el('span');
      s.style.left = `${(r.from * 100).toFixed(2)}%`;
      s.style.width = `${Math.max(0.2, (r.to - r.from) * 100).toFixed(2)}%`;
      s.title = `${r.name}: ${r.countText}`;
      bar.appendChild(s);
    }
    for (const tk of legend.ticks) {
      const i = el('i', tk.label);
      i.style.left = `${(tk.at * 100).toFixed(2)}%`;
      bar.appendChild(i);
    }
    const rows = el('ol');
    for (const r of legend.rows) rows.appendChild(el('li', `${r.name}: ${r.countText} (${r.arcText})`));
    const unknown = el('ul', '', 'unknown');
    for (const u of legend.unknown) unknown.appendChild(el('li', `${u.name}: ${u.text}`));
    legendEl.replaceChildren(
      el('h2', legend.headline),
      el('p', `${legend.unitText} at this zoom · ${legend.figures.toLocaleString('en-US')} figures`),
      el('p', 'Log scale of deaths in the ring, each event a segment:'),
      bar,
      ...(legend.rows.length ? [el('h3', 'In the ring'), rows] : []),
      ...(legend.unknown.length ? [el('h3', 'Visited, count not established'), unknown] : []),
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
    if (fly && grew && last && last.event === order[k - 1]) {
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
    showTotal(handoff > t ? (last?.start ?? alloc.total) : alloc.total);
    visitedInput.value = k.toString();
    visitedN.textContent = `${k.toString()} / ${order.length.toString()}`;
    renderLegend();
  };
  visitedInput.max = order.length.toString();
  visitedInput.addEventListener('input', () => setVisited(Number(visitedInput.value)));
  const speed = (): number => 10 ** Number(speedInput.value);
  speedInput.addEventListener('input', () => {
    speedN.textContent = speed().toFixed(0);
  });
  speedN.textContent = speed().toFixed(0);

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

  window.__ring = {
    state: controller.state,
    setVisited,
    follow: followSlot,
    legend: () => legend,
    allocation: () => alloc,
    time: () => t,
    layer,
    frames: 0,
    ringLevel: () => ringLevel,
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
    t += dt * speed();
    if (handoff > 0 && t >= handoff) {
      showTotal(alloc.total);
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
    layer.update(camera, origin.eye, renderer.domElement.height, t);
    if (layer.unit !== legendUnit) renderLegend();
    renderer.info.autoReset = false;
    renderer.info.reset();
    ink.render();
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    const p95 = [...frameTimes].sort((a, b) => a - b)[Math.floor(frameTimes.length * 0.95)] ?? 0;
    const alt = controller.state.altitude;
    hud.textContent = `ring bench  alt ${alt >= 10_000 ? `${(alt / 1000).toFixed(0)} km` : `${alt.toFixed(0)} m`}  ring t ${(t / 60).toFixed(1)} min  ` +
      `inclination ${((orbit.inclination * 180) / Math.PI).toFixed(1)}°\n` +
      `${avg.toFixed(1)} ms avg  ${p95.toFixed(1)} ms p95  draws ${renderer.info.render.drawCalls.toString()}  figures ${layer.drawn.toString()}  1 figure = ${layer.unit.toLocaleString('en-US')}\n` +
      `flights ${flights.filter((f) => t >= f.entry.plan.t0 && t < f.entry.settled).length.toString()}  drag pan · wheel zoom · shift-drag tilt · 1-5 views\n` +
      `sound ${sound.choice === 'on' ? audio.state : 'off'}  ring sub-bass: ${ringLevel.toLocaleString('en-US')} deaths`;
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
