// Earth bench (todo M1.3): the stylized Earth on its own, reversed-Z and
// floating origin, to be judged against style bible §16 at every altitude.
// Dev-only page (/src/dev/earth/index.html).
//   ?lon=&lat=&alt=(m)&tilt=(rad)  initial view (default: over Bhopal)
//   ?view=final|edges|normal|depth|id  ink debug views (keys 1-5)
// Drag pans, wheel zooms, right/shift-drag tilts. window.__earth exposes the
// controller state and a goto() for scripted checks.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { FloatingOrigin } from '../../camera/floatingOrigin.ts';
import { geodeticToWorld } from '../../camera/geodesy.ts';
import { GeodeticOrbitController, type OrbitState } from '../../camera/orbitController.ts';
import { loadEarthData } from '../../data/earth/load.ts';
import { createInkPipeline, type InkView } from '../../render/ink.ts';
import { syncViewport } from '../../render/viewport.ts';
import { advanceNodeFrame, readCanvasPixels, type PixelRect } from '../capture.ts';
import { createAtmosphere } from '../../scenes/earth/atmosphere.ts';
import { createGlobe } from '../../scenes/earth/globe.ts';
import { createSurfaceLines, SURFACE_LINE_TOLERANCE } from '../../scenes/earth/lines.ts';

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
      frames: number;
    };
    __earthBootError?: string;
  }
}

// Sun from the upper left of the default view: a terminator across the Indian Ocean.
const NO_CULL = { x: 0, y: 0, z: 0 };
const SUN_DIRECTION = new THREE.Vector3(0.35, 0.45, 0.82).normalize();

async function main(): Promise<void> {
  const hud = document.getElementById('earth-hud')!;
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
  overlay.add(origin.createRoot('overlay-world').add(lines.group));
  console.info(`[EARTH] lines: ${JSON.stringify(lines.stats)}, globe chord sag ${globe.chordSag.toFixed(0)} m`);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 1e8);
  const controller = new GeodeticOrbitController(camera, origin, renderer.domElement, {
    lon: num('lon', 77.41),
    lat: num('lat', 23.26),
    altitude: num('alt', 20_000_000),
    tilt: num('tilt', 0),
  });

  // Hero ink at planetary distances: full-strength lines at any range.
  const ink = createInkPipeline(renderer, scene, camera, {
    fullWidthDistance: 1e9,
    width: 1.5,
    overlay,
    overlayTolerance: SURFACE_LINE_TOLERANCE,
  });
  const initialView = params.get('view') as InkView | null;
  if (initialView) ink.setView(initialView);
  const VIEWS: InkView[] = ['final', 'edges', 'normal', 'depth', 'id'];
  window.addEventListener('keydown', (e) => {
    const i = Number.parseInt(e.key, 10) - 1;
    if (VIEWS[i]) ink.setView(VIEWS[i]);
  });

  // renderer.info resets per render() call, and the ink pipeline renders
  // several passes, so totals are accumulated over one draw().
  const lastStats = { drawCalls: 0, triangles: 0 };
  const draw = (): void => {
    syncViewport(renderer, camera);
    controller.update();
    atmosphere.update(origin.eye, SUN_DIRECTION);
    // An eye at the planet's centre disables horizon culling (A/B checks).
    const cullEye = window.__earth?.noCull ? NO_CULL : origin.eye;
    lines.update(controller.state.altitude, cullEye);
    globe.update(cullEye);
    renderer.info.autoReset = false;
    renderer.info.reset();
    ink.render();
    lastStats.drawCalls = renderer.info.render.drawCalls;
    lastStats.triangles = renderer.info.render.triangles;
  };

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
    frames: 0,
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
    hud.textContent = `earth bench  lon ${s.lon.toFixed(3)}  lat ${s.lat.toFixed(3)}  alt ${fmtAlt(s.altitude)}  tilt ${s.tilt.toFixed(2)}\n` +
      `${avg.toFixed(1)} ms avg  ${p95.toFixed(1)} ms p95  draws ${lastStats.drawCalls.toString()}  tris ${(lastStats.triangles / 1000).toFixed(0)}k\n` +
      'drag pan · wheel zoom · shift-drag tilt · 1-5 views';
    window.__earth!.frames++;
  };
  frame();
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  window.__earthBootError = message;
  const hud = document.getElementById('earth-hud');
  if (hud) hud.textContent = `earth bench failed: ${message}`;
  console.error(err);
});
