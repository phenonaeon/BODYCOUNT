// Ink bench — acceptance scene for the cel + ink pipeline (todo M1.2, D-018).
// Dev-only page (/src/dev/ink/index.html). Static geometry chosen to hit the
// cases screen-space outlines must get right:
//   - an arm driven *through* a torso (intersection line, no silhouette there)
//   - two same-colour boxes overlapping flat (the case an ID buffer exists for)
//   - a sphere (smooth silhouette, no creases)
// ?view=final|edges|normal|depth picks the initial view; keys 1-4 switch.

import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createInkPipeline, setInkId, type InkView } from '../../render/ink';
import { createToonMaterial, createToonRamp } from '../../render/toon';
import { syncViewport } from '../../render/viewport';
import { advanceNodeFrame, readCanvasPixels, type PixelRect } from '../capture';

declare global {
  interface Window {
    __ink?: {
      setView: (view: InkView) => void;
      ready: boolean;
      /** Renders one frame and reads back RGBA pixels (works in hidden panes). */
      capture: (rect: PixelRect) => Promise<Uint8Array>;
      size: () => { width: number; height: number };
      /** Projects a world point to canvas pixels, for locating features. */
      project: (p: [number, number, number]) => [number, number];
    };
  }
}

const PALETTE = {
  paper: 0xe9e2d0,
  ground: 0xb9ad94,
  body: 0xc9765b,
  box: 0x6f8fa8,
  sphere: 0xd8b14a,
};

async function main(): Promise<void> {
  const renderer = new WebGPURenderer({ antialias: false });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.paper);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 8, 6);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(5.5, 3.2, 7.5);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 1.1, 0);
  orbit.update();

  const ramp = createToonRamp();
  // One ink ID per person/thing: the figure's parts share one (no joint seams).
  // ID 1 is the hero figure: black lines. Everything else gets pile ink.
  const mat = (c: number, inkId: number) => {
    const m = createToonMaterial(c, ramp);
    setInkId(m, inkId, { hero: inkId === 1 });
    return m;
  };
  const box = (w: number, h: number, d: number, c: number, inkId: number) =>
    new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, inkId));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), mat(PALETTE.ground, 5));
  scene.add(ground);

  // T-pose box ragdoll; the right arm is swung down into the torso.
  const figure = new THREE.Group();
  const torso = box(0.76, 1.28, 0.32, PALETTE.body, 1);
  torso.position.set(0, 1.9, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 16), mat(PALETTE.body, 1));
  head.position.set(0, 2.78, 0);
  const leftArm = box(1.1, 0.2, 0.2, PALETTE.body, 1);
  leftArm.position.set(-0.98, 2.3, 0);
  const rightArm = box(1.1, 0.2, 0.2, PALETTE.body, 1);
  rightArm.position.set(0.25, 2.0, 0.05);
  rightArm.rotation.z = -0.9;
  const leftLeg = box(0.28, 1.4, 0.28, PALETTE.body, 1);
  leftLeg.position.set(-0.2, 0.7, 0);
  const rightLeg = box(0.28, 1.4, 0.28, PALETTE.body, 1);
  rightLeg.position.set(0.2, 0.7, 0.02);
  figure.add(torso, head, leftArm, rightArm, leftLeg, rightLeg);
  scene.add(figure);

  // Same-colour boxes touching flush (front faces coplanar), then a pair offset
  // 5 mm in depth: no silhouette or crease separates either pair; only the ID can.
  // (Interpenetrating coplanar faces z-fight, and the ID channel inks the flicker.)
  const boxA = box(1, 1, 1, PALETTE.box, 2);
  boxA.position.set(2.4, 0.5, -0.6);
  const boxB = box(1, 1, 1, PALETTE.box, 3);
  boxB.position.set(3.4, 0.5, -0.6);
  const boxC = box(1, 0.6, 1, PALETTE.box, 6);
  boxC.position.set(2.9, 1.3, -0.595);
  scene.add(boxA, boxB, boxC);

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.6, 48, 24), mat(PALETTE.sphere, 4));
  sphere.position.set(-2.4, 0.6, 0.4);
  scene.add(sphere);

  const ink = createInkPipeline(renderer, scene, camera);
  const initial = new URLSearchParams(location.search).get('view') as InkView | null;
  if (initial) ink.setView(initial);

  const views: Record<string, InkView> = { Digit1: 'final', Digit2: 'edges', Digit3: 'normal', Digit4: 'depth', Digit5: 'id' };
  window.addEventListener('keydown', (e) => {
    const view = views[e.code];
    if (view) ink.setView(view);
  });

  window.__ink = {
    setView: ink.setView,
    ready: false,
    capture: (rect) => {
      advanceNodeFrame(renderer);
      syncViewport(renderer, camera);
      ink.render();
      return readCanvasPixels(renderer, rect);
    },
    size: () => ({ width: renderer.domElement.width, height: renderer.domElement.height }),
    project: (p) => {
      const v = new THREE.Vector3(...p).project(camera);
      return [Math.round((v.x * 0.5 + 0.5) * renderer.domElement.width), Math.round((0.5 - v.y * 0.5) * renderer.domElement.height)];
    },
  };
  void renderer.setAnimationLoop(() => {
    syncViewport(renderer, camera);
    orbit.update();
    ink.render();
    if (window.__ink) window.__ink.ready = true;
  });
}

main().catch((err: unknown) => {
  const hud = document.getElementById('ink-hud');
  if (hud) hud.textContent = `BOOT FAILED: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
