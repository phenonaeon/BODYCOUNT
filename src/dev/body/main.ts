// Hero body bench (M2 draft): the procedural body under the ink pipeline, off the
// pile, the witness and the app. Dev-only page (/src/dev/body/index.html).
//   - a line-up of 8 varied people in the ragdoll's rest pose (upright)
//   - 4 people in key poses on the ground, with D-019 over-flexion
//   - a standing crowd of 48 drawn by seed from the 16 variants (?crowd=N)
// One instanced draw per variant, so the HUD's body draws stay at 16 or fewer.
// Every body is skinned to 10 part poses in a buffer laid out as three-avbd's
// body records, so this is the path the solver's buffer will drive.
// ?view=lineup|posed|close|threequarter|silhouette|crowd  ?ink=pile (pile line colour)
// ?inkwidth=px (line half-width)
// ?inkview=final|edges|normal|depth|id   keys 1-5 switch the ink view.
// window.__body: view(name) resolves once frames of that view have rendered.

import * as THREE from 'three';
import { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createInkPipeline, setInkId, type InkView } from '../../render/ink';
import { createToonMaterial, createToonRamp } from '../../render/toon';
import { syncViewport } from '../../render/viewport';
import { advanceNodeFrame, readCanvasPixels, type PixelRect } from '../capture';
import { BODIES_PER_RAGDOLL, type V3 } from '../../physics/avbd/ragdollShape.ts';
import { buildBodyGeometry, type BodyGeometryData } from '../../render/body/bodyGeometry.ts';
import { HeroBodyMesh, PoseBuffer } from '../../render/body/bodyMesh.ts';
import { IDENTITY, KEY_POSES, euler, lowestY, posePerson, skinPositions, type PartPoses } from '../../render/body/bodyPose.ts';
import { ZONE_COUNT, hash, personFromSeed, personWithVariant, rng, variantShape, type Person } from '../../render/body/bodyVariation.ts';

type ViewName = 'lineup' | 'posed' | 'close' | 'threequarter' | 'silhouette' | 'crowd';
const VIEW_NAMES: readonly ViewName[] = ['lineup', 'posed', 'close', 'threequarter', 'silhouette', 'crowd'];

declare global {
  interface Window {
    __body?: {
      ready: boolean;
      views: readonly ViewName[];
      /** Switches the camera (and silhouette paint) and resolves after `frames` frames. */
      view: (name: ViewName, frames?: number) => Promise<string>;
      /** A free camera for inspecting one spot; resolves like view(). */
      look: (eye: [number, number, number], target: [number, number, number], frames?: number) => Promise<string>;
      setInkView: (view: InkView) => void;
      stats: () => BenchStats;
      capture: (rect: PixelRect) => Promise<Uint8Array>;
      project: (p: [number, number, number]) => [number, number];
    };
    __bodyBootError?: string;
  }
}

interface BenchStats {
  bodies: number;
  draws: number;
  trianglesPerBody: { min: number; max: number; mean: number };
  vertices: { min: number; max: number };
  frame: number;
  drawCalls: number;
  /** The line-up and the posed row (the crowd is left out). */
  people: { seed: number; variant: number; top: string; bottom: string; hair: string; scale: number; tris: number }[];
}

const PAPER = 0xe9e2d0;
const GROUND = 0xcfc5ab;
const LINEUP = 8;
const SPACING = 1.32;
/** The posed row stands apart from the line-up, so each view frames one group. */
const POSED_X = 20;
const POSED_Z = 0;
/** A standing crowd drawn from all 16 variants (instanced: one draw per variant). ?crowd=0 drops it. */
const CROWD_X = -30;
const CROWD_COLUMNS = 8;
const CROWD_DEFAULT = 48;

interface Placed {
  person: Person;
  data: BodyGeometryData;
  poses: PartPoses;
  mesh: HeroBodyMesh;
  /** This person's instance in `mesh`. */
  instance: number;
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const renderer = new WebGPURenderer({ antialias: false });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 8, 6);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.1, 200);
  const orbit = new OrbitControls(camera, renderer.domElement);

  const ramp = createToonRamp();
  const hero = params.get('ink') !== 'pile';
  // ink.ts picks a line's colour from the pixel it lands on, so the outer half of a
  // hero outline takes its neighbour's ink. With hero lines, the ground and a paper
  // backdrop are tagged hero too, so the whole contour is one black line.
  const groundMaterial = createToonMaterial(GROUND, ramp);
  setInkId(groundMaterial, 4000, { hero });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), groundMaterial));
  const backdropMaterial = new MeshBasicNodeMaterial({ color: PAPER, side: THREE.BackSide });
  setInkId(backdropMaterial, 4001, { hero });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(95, 24, 12), backdropMaterial));

  // People: the line-up wears variants 0..7 and the posed row 8..11, so those two
  // groups show 12 of the 16 shapes; the crowd draws its variants by seed. Seeds
  // pick height and palette. One mesh per variant, one instance per person.
  const crowdParam = Number.parseInt(params.get('crowd') ?? '', 10);
  const crowdCount = Number.isFinite(crowdParam) ? Math.max(0, crowdParam) : CROWD_DEFAULT;
  const people: Person[] = [];
  for (let i = 0; i < LINEUP + KEY_POSES.length; i++) people.push(personWithVariant(101 + i * 7, i));
  for (let i = 0; i < crowdCount; i++) people.push(personFromSeed(1000 + i));
  const pose = new PoseBuffer(people.length * BODIES_PER_RAGDOLL);
  const perVariant = new Map<number, number>();
  for (const p of people) perVariant.set(p.variant, (perVariant.get(p.variant) ?? 0) + 1);
  const variants = new Map<number, { data: BodyGeometryData; mesh: HeroBodyMesh }>();
  for (const [variant, count] of perVariant) {
    const data = buildBodyGeometry(variantShape(variant));
    const mesh = new HeroBodyMesh(data, pose.layout, { capacity: count, ramp, hero });
    variants.set(variant, { data, mesh });
    scene.add(mesh);
  }
  const placed: Placed[] = people.map((person, i) => {
    const drawn = variants.get(person.variant);
    if (!drawn) throw new Error('bench: variant has no mesh');
    const { data, mesh } = drawn;
    let poses: PartPoses;
    if (i < LINEUP) {
      // Upright: the soles (-1.94 m below the trunk centre at unit scale) on the ground.
      const x = (i - (LINEUP - 1) / 2) * SPACING;
      poses = posePerson([x, 1.94 * person.scale, 0], IDENTITY, [], person.scale);
    } else if (i < LINEUP + KEY_POSES.length) {
      const key = KEY_POSES[i - LINEUP];
      if (!key) throw new Error('bench: missing key pose');
      const x = POSED_X + (i - LINEUP - (KEY_POSES.length - 1) / 2) * 3.1;
      const trial = posePerson([x, 0, POSED_Z], key.rotation, key.turns, person.scale);
      const drop = lowestY(skinPositions(data, trial, person.scale));
      poses = posePerson([x, -drop, POSED_Z], key.rotation, key.turns, person.scale);
    } else {
      // The crowd: rest pose, each turned a little (orientation masks repeats, research §3).
      const c = i - LINEUP - KEY_POSES.length;
      const r = rng(hash(0xc0de, person.seed));
      const x = CROWD_X + ((c % CROWD_COLUMNS) - (CROWD_COLUMNS - 1) / 2) * 1.3 + (r() - 0.5) * 0.3;
      const z = -Math.floor(c / CROWD_COLUMNS) * 1.5 + (r() - 0.5) * 0.4;
      poses = posePerson([x, 1.94 * person.scale, z], euler(0, (r() - 0.5) * 70), [], person.scale);
    }
    pose.setPerson(i * BODIES_PER_RAGDOLL, poses);
    const instance = mesh.instances;
    mesh.setInstance(instance, {
      records: Array.from({ length: BODIES_PER_RAGDOLL }, (_, k) => i * BODIES_PER_RAGDOLL + k),
      scale: person.scale,
      inkId: i + 1,
      palette: person.palette,
    });
    return { person, data, poses, mesh, instance };
  });

  // ?inkwidth= overrides the line half-width in pixels (ink.ts default 1.25, the gate's).
  const inkWidth = Number.parseFloat(params.get('inkwidth') ?? '');
  const ink = createInkPipeline(renderer, scene, camera, { fullWidthDistance: 30, ...(Number.isFinite(inkWidth) ? { width: inkWidth } : {}) });
  const initialInk = params.get('inkview') as InkView | null;
  if (initialInk) ink.setView(initialInk);
  const inkKeys: Record<string, InkView> = { Digit1: 'final', Digit2: 'edges', Digit3: 'normal', Digit4: 'depth', Digit5: 'id' };
  window.addEventListener('keydown', (e) => {
    const v = inkKeys[e.code];
    if (v) ink.setView(v);
  });

  const centreOf = (i: number): V3 => {
    const p = placed[i]?.poses.position[0];
    return p ? [p[0], p[1], p[2]] : [0, 0, 0];
  };
  const cameraFor = (name: ViewName): { eye: V3; target: V3 } => {
    switch (name) {
      case 'posed':
        return { eye: [POSED_X, 6.6, POSED_Z + 9.6], target: [POSED_X, 0.4, POSED_Z] };
      case 'close': {
        const c = centreOf(2);
        return { eye: [c[0], 3.0, 4.6], target: [c[0], 2.55, 0] };
      }
      case 'threequarter':
        return { eye: [8.2, 3.0, 9.2], target: [0, 1.5, 0] };
      case 'crowd':
        return { eye: [CROWD_X, 5.2, 11.5], target: [CROWD_X, 1.2, -3] };
      case 'lineup':
      case 'silhouette':
        return { eye: [0, 2.1, 10.6], target: [0, 1.6, 0] };
    }
  };
  const black = Array.from({ length: ZONE_COUNT }, () => 0x000000);
  let frame = 0;
  let fps = 0;
  let current: ViewName | 'free' = 'lineup';
  const hud = document.getElementById('body-hud');
  const triangles = placed.map((p) => p.data.triangleCount);
  const writeHud = (): void => {
    if (!hud) return;
    hud.textContent = `hero body bench — ${current}\n${placed.length} bodies · ${Math.min(...triangles)}–${Math.max(...triangles)} tris/body · ${variants.size} body draws (${renderer.info.render.drawCalls} draw calls) · ${fps.toFixed(1)} fps`;
  };
  const applyView = (name: ViewName): void => {
    current = name;
    const { eye, target } = cameraFor(name);
    camera.position.set(...eye);
    orbit.target.set(...target);
    orbit.update();
    for (const p of placed) p.mesh.paint(p.instance, name === 'silhouette' ? black : p.person.palette);
    writeHud();
  };
  const requested = params.get('view') as ViewName | null;
  applyView(requested && VIEW_NAMES.includes(requested) ? requested : 'lineup');
  const stats = (): BenchStats => ({
    bodies: placed.length,
    draws: variants.size,
    trianglesPerBody: {
      min: Math.min(...triangles),
      max: Math.max(...triangles),
      mean: Math.round(triangles.reduce((a, b) => a + b, 0) / triangles.length),
    },
    vertices: { min: Math.min(...placed.map((p) => p.data.vertexCount)), max: Math.max(...placed.map((p) => p.data.vertexCount)) },
    frame,
    drawCalls: renderer.info.render.drawCalls,
    people: placed.slice(0, LINEUP + KEY_POSES.length).map((p) => ({
      seed: p.person.seed,
      variant: p.person.variant,
      top: p.person.shape.top,
      bottom: p.person.shape.top === 'dress' ? '(dress)' : p.person.shape.bottom,
      hair: p.person.shape.hair,
      scale: Math.round(p.person.scale * 1000) / 1000,
      tris: p.data.triangleCount,
    })),
  });

  const waiters: { until: number; resolve: (v: string) => void }[] = [];
  let lastHud = performance.now();
  window.__body = {
    ready: false,
    views: VIEW_NAMES,
    view: (name, frames = 3) => {
      applyView(name);
      return new Promise((resolve) => waiters.push({ until: frame + frames, resolve }));
    },
    look: (eye, target, frames = 3) => {
      current = 'free';
      writeHud();
      camera.position.set(...eye);
      orbit.target.set(...target);
      orbit.update();
      return new Promise((resolve) => waiters.push({ until: frame + frames, resolve }));
    },
    setInkView: ink.setView,
    stats,
    capture: (rect) => {
      advanceNodeFrame(renderer);
      syncViewport(renderer, camera);
      ink.render();
      return readCanvasPixels(renderer, rect);
    },
    project: (p) => {
      const v = new THREE.Vector3(...p).project(camera);
      return [Math.round((v.x * 0.5 + 0.5) * renderer.domElement.width), Math.round((0.5 - v.y * 0.5) * renderer.domElement.height)];
    },
  };

  void renderer.setAnimationLoop(() => {
    syncViewport(renderer, camera);
    orbit.update();
    ink.render();
    frame++;
    const now = performance.now();
    fps = fps * 0.8 + (1000 / Math.max(1, now - lastHud)) * 0.2;
    lastHud = now;
    if (frame % 10 === 1) writeHud();
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (w && frame >= w.until) {
        waiters.splice(i, 1);
        w.resolve(current);
      }
    }
    if (window.__body) window.__body.ready = true;
  });
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  window.__bodyBootError = message;
  const hud = document.getElementById('body-hud');
  if (hud) hud.textContent = `BOOT FAILED: ${message}`;
  console.error(err);
});
