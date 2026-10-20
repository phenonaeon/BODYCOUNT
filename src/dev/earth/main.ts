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
import { GeodeticOrbitController, type OrbitState } from '../../camera/orbitController.ts';
import { loadEarthData } from '../../data/earth/load.ts';
import { createInkPipeline, type InkView } from '../../render/ink.ts';
import { syncViewport } from '../../render/viewport.ts';
import { createGlobe } from '../../scenes/earth/globe.ts';

declare global {
  interface Window {
    __earth?: {
      state: OrbitState;
      goto: (s: Partial<OrbitState>) => void;
      setView: (v: InkView) => void;
      frames: number;
    };
    __earthBootError?: string;
  }
}

const SPACE = 0x07080c;
// Sun from the upper left of the default view: a terminator across the Indian Ocean.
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
  scene.background = new THREE.Color(SPACE);
  const origin = new FloatingOrigin();
  scene.add(origin.world);

  // Directional light direction is position - target; both stay in camera space.
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.copy(SUN_DIRECTION);
  scene.add(sun, sun.target, new THREE.AmbientLight(0xffffff, 0.35));

  const globe = createGlobe(data.coastSdf);
  origin.world.add(globe.group);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 1e8);
  const controller = new GeodeticOrbitController(camera, origin, renderer.domElement, {
    lon: num('lon', 77.41),
    lat: num('lat', 23.26),
    altitude: num('alt', 20_000_000),
    tilt: num('tilt', 0),
  });

  // Hero ink at planetary distances: full-strength lines at any range.
  const ink = createInkPipeline(renderer, scene, camera, { fullWidthDistance: 1e9, width: 1.5 });
  const initialView = params.get('view') as InkView | null;
  if (initialView) ink.setView(initialView);
  const VIEWS: InkView[] = ['final', 'edges', 'normal', 'depth', 'id'];
  window.addEventListener('keydown', (e) => {
    const i = Number.parseInt(e.key, 10) - 1;
    if (VIEWS[i]) ink.setView(VIEWS[i]);
  });

  window.__earth = {
    state: controller.state,
    goto: (s) => Object.assign(controller.state, s),
    setView: (v) => ink.setView(v),
    frames: 0,
  };

  const fmtAlt = (m: number): string => (m >= 10_000 ? `${(m / 1000).toFixed(0)} km` : `${m.toFixed(0)} m`);
  const frame = (): void => {
    requestAnimationFrame(frame);
    syncViewport(renderer, camera);
    controller.update();
    ink.render();
    const s = controller.state;
    hud.textContent = `earth bench  lon ${s.lon.toFixed(3)}  lat ${s.lat.toFixed(3)}  alt ${fmtAlt(s.altitude)}  tilt ${s.tilt.toFixed(2)}\n` +
      `draws ${renderer.info.render.drawCalls.toString()}  tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k  · drag pan · wheel zoom · shift-drag tilt · 1-5 views`;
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
