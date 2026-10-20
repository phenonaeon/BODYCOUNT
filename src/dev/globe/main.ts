// Globe bench — acceptance scene for the M1.3 Earth core (D-013, D-015).
// Dev-only page (/src/dev/globe/index.html): the toon globe with mask, inked
// coastlines/borders, atmosphere rim, reversed-Z and the floating origin.
// The orbit controller here is a bench stand-in, not the M1.3 camera spike.
// ?lon=&lat=&alt=(km) set the start view; ?view= as on the ink bench.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { FloatingOrigin } from '../../camera/floatingOrigin';
import { createInkPipeline, type InkView } from '../../render/ink';
import { createToonRamp } from '../../render/toon';
import { syncViewport } from '../../render/viewport';
import { EARTH_RADIUS, lonLatToScene, lonLatToUnit } from '../../scenes/earth/geo';
import { createGlobe, loadEarthData } from '../../scenes/earth/globe';

declare global {
  interface Window {
    __globe?: { ready: boolean; frames: number; set: (lon: number, lat: number, altKm: number) => void };
  }
}

const params = new URLSearchParams(location.search);
const num = (key: string, fallback: number): number => {
  const v = Number(params.get(key));
  return params.has(key) && Number.isFinite(v) ? v : fallback;
};

async function main(): Promise<void> {
  const renderer = new WebGPURenderer({ antialias: false, reversedDepthBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  const world = new THREE.Group();
  scene.add(world);

  // Sun fixed in the Earth frame; the light sits in `world` so it moves with it.
  const sunEarth = lonLatToUnit(num('sunlon', 20), num('sunlat', 8));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.copy(sunEarth).multiplyScalar(EARTH_RADIUS * 4);
  world.add(sun, sun.target, new THREE.AmbientLight(0xffffff, 0.35));

  // Reversed float depth keeps a 100 m near plane usable out to lunar range.
  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 100, 1e9);
  const origin = new FloatingOrigin(world, camera);

  const globe = createGlobe(await loadEarthData(), { ramp: createToonRamp(), inkId: 1 });
  world.add(globe.group);
  scene.backgroundNode = globe.background;

  const ink = createInkPipeline(renderer, scene, camera, { fullWidthDistance: 1e9 });
  const initial = params.get('view') as InkView | null;
  if (initial) ink.setView(initial);

  const view = { lon: num('lon', 77.4), lat: num('lat', 23.3), alt: num('alt', 22000) * 1000 };
  const eye = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const sunView = new THREE.Vector3();
  const place = (): void => {
    view.lat = Math.min(Math.max(view.lat, -85), 85);
    view.alt = Math.min(Math.max(view.alt, 200e3), 80_000e3);
    origin.set(lonLatToScene(view.lon, view.lat, view.alt, eye), centre.set(0, 0, 0));
    globe.setTier(view.alt < EARTH_RADIUS * 1.2 ? '50m' : '110m');
  };
  place();

  const canvas = renderer.domElement;
  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointerup', () => (drag = null));
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    // Degrees per pixel scale with altitude so the ground tracks the cursor.
    const k = (0.12 * view.alt) / EARTH_RADIUS;
    view.lon -= (e.clientX - drag.x) * k;
    view.lat += (e.clientY - drag.y) * k;
    drag = { x: e.clientX, y: e.clientY };
    place();
  });
  canvas.addEventListener('wheel', (e) => {
    view.alt *= Math.exp(e.deltaY * 0.001);
    place();
  });

  const views: Record<string, InkView> = { Digit1: 'final', Digit2: 'edges', Digit3: 'normal', Digit4: 'depth', Digit5: 'id' };
  window.addEventListener('keydown', (e) => {
    const v = views[e.code];
    if (v) ink.setView(v);
  });

  window.__globe = {
    ready: false,
    frames: 0,
    set: (lon, lat, altKm) => {
      Object.assign(view, { lon, lat, alt: altKm * 1000 });
      place();
    },
  };
  void renderer.setAnimationLoop(() => {
    syncViewport(renderer, camera);
    centre.copy(world.position).applyMatrix4(camera.matrixWorldInverse);
    sunView.copy(sunEarth).transformDirection(camera.matrixWorldInverse);
    globe.updateAtmosphere(centre, sunView);
    ink.render();
    if (window.__globe) {
      window.__globe.frames++;
      window.__globe.ready = true;
    }
  });
}

main().catch((err: unknown) => {
  const hud = document.getElementById('globe-hud');
  if (hud) hud.textContent = `BOOT FAILED: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
