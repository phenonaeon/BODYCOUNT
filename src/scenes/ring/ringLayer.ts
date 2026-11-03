// The orbital ring, drawn (todo M1.6). Minimal and unverified: gray-box human
// proxies (never points or sprites, §16.2), cel-shaded and inked like the
// pile, placed by ring.ts's closed-form flow.
//
// - Positions are computed in doubles and written eye-relative every frame,
//   as markers.ts does (D-015): instanced geometry cannot use the CPU
//   high-precision modelView, and ECEF in f32 jitters by metres.
// - Level of detail: a window of the ring around the camera (the whole ring
//   from far away) is drawn one figure per 10ⁿ deaths, the smallest n that
//   keeps the draw under the cap and keeps figures from overlapping on
//   screen (ring.ts figureUnit). Figures never shrink below `minFigurePx`.
//   The nearest figures (≤ NEAR_DISTANCE) go to a capped near tier with hero
//   ink; the rest are the instanced mid tier with pile ink. Far-field
//   silhouette impostors are not built yet.
// - Bodies on their way up (flights) are drawn from their transfer and
//   phasing, in the near tier, whatever their distance.
// - CPU cost is linear in drawn figures; the flow is written to move to a
//   TSL compute pass (see ring.ts, "GPU precision").

import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { instanceIndex } from 'three/tsl';
import type { Vec3d } from '../../camera/geodesy.ts';
import { setInkId } from '../../render/ink.ts';
import { createToonMaterial, createToonRamp } from '../../render/toon.ts';
import { worldToRing } from './orbit.ts';
import { BODY_LENGTH, bodyPose, bodyPosition, bodyTumble, figureUnit, RING_FIELDS, slotsNear, type Entry, type RingLayout } from './ring.ts';

/** Gray-box proportions: the pile ragdoll's (src/physics/avbd/ragdoll.ts), copied so the ring does not pull in the solver. */
const TRUNK_HALF = [0.38, 0.64, 0.16] as const;
const ARM_HALF = [0.1, 0.28, 0.1] as const;
const LEG_HALF = [0.14, 0.38, 0.14] as const;
const HEAD_RADIUS = 0.22;
/** Upright head-top to sole of that ragdoll (m); scaled to BODY_LENGTH. */
const PROXY_HEIGHT = TRUNK_HALF[1] + 2 * HEAD_RADIUS + (TRUNK_HALF[1] - 0.22) + 4 * LEG_HALF[1];

/** Space-frozen poses, as joint angles (rad): [x, z] per shoulder, elbow, hip, knee (z mirrored per side). */
const POSES = {
  spread: { shoulder: [0.2, 2.0], elbow: [-0.3, 0], hip: [0.1, 0.35], knee: [0.25, 0] },
  fold: { shoulder: [-1.2, 0.3], elbow: [-0.9, 0], hip: [-1.3, 0.15], knee: [1.6, 0] },
} as const;
type PoseName = keyof typeof POSES;
const POSE_NAMES: readonly PoseName[] = ['spread', 'fold'];

export const RING_PALETTE = 0xcfc8b8; // gray-box bone, until the M2 body and event palettes
/** Night-side bodies keep a floor so they read as forms, not black blobs (as markers do). */
const RING_BANDS: readonly number[] = [0.45, 0.45, 0.8, 1.0];
const NEAR_INK_BASE = 20_000;
const MID_INK_BASE = 30_000;
/** Within this distance (m) a figure is near tier. */
export const NEAR_DISTANCE = 400;

function poseGeometry(pose: PoseName, headSegments: number): BufferGeometry {
  const p = POSES[pose];
  const parts: BufferGeometry[] = [];
  const box = (half: readonly number[], m: Matrix4): void => {
    parts.push(new BoxGeometry(2 * half[0]!, 2 * half[1]!, 2 * half[2]!).applyMatrix4(m));
  };
  const one = new Vector3(1, 1, 1);
  const limb = (half: readonly number[], pivot: Vector3, side: number, a: readonly number[], b: readonly number[]): void => {
    // Hangs along -Y from its pivot; +z swings a right limb outward, -x swings it forward (+Z).
    const q1 = new Quaternion().setFromEuler(new Euler(a[0]!, 0, side * a[1]!));
    const down = new Vector3(0, -half[1]!, 0);
    box(half, new Matrix4().compose(pivot.clone().add(down.clone().applyQuaternion(q1)), q1, one));
    const joint = pivot.clone().add(down.clone().multiplyScalar(2).applyQuaternion(q1));
    const q2 = q1.clone().multiply(new Quaternion().setFromEuler(new Euler(b[0]!, 0, side * b[1]!)));
    box(half, new Matrix4().compose(joint.add(down.clone().applyQuaternion(q2)), q2, one));
  };
  box(TRUNK_HALF, new Matrix4());
  parts.push(new SphereGeometry(HEAD_RADIUS, headSegments, Math.max(4, headSegments - 2)).translate(0, TRUNK_HALF[1] + HEAD_RADIUS, 0));
  for (const side of [-1, 1]) {
    limb(ARM_HALF, new Vector3(side * (TRUNK_HALF[0] + 0.06), TRUNK_HALF[1] * 0.58, 0), side, p.shoulder, p.elbow);
    limb(LEG_HALF, new Vector3(side * 0.17, -TRUNK_HALF[1] + 0.22, 0), side, p.hip, p.knee);
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('ring proxy: geometry merge failed');
  merged.center(); // tumble about the middle of the form
  merged.scale(BODY_LENGTH / PROXY_HEIGHT, BODY_LENGTH / PROXY_HEIGHT, BODY_LENGTH / PROXY_HEIGHT);
  return merged;
}

/** A body on its way up: its slot and its plan (ring.ts planEntry). */
export interface Flight {
  readonly index: number;
  readonly entry: Entry;
}

export interface RingLayerOptions {
  /** Figures in the near tier (hero ink). Default 256. */
  nearCap?: number;
  /** Figures in the mid tier. Default 16,384. */
  midCap?: number;
  /** Smallest on-screen height of a figure (px). Default 12. */
  minFigurePx?: number;
}

export interface RingLayer {
  /** Add to the scene root, not the floating-origin world: instances are eye-relative. */
  readonly meshes: readonly InstancedMesh[];
  /** Slots drawn as settled in the ring: [0, total). */
  setTotal: (total: number) => void;
  /** Bodies drawn on their transfer or phasing instead of in their slot. */
  setFlights: (flights: readonly Flight[]) => void;
  /** Per frame. `t` is ring time (s); `eye` is in world metres. */
  update: (camera: PerspectiveCamera, eye: Vector3, viewportHeight: number, t: number) => void;
  /** Deaths per drawn figure in the last frame (for the legend), and figures drawn. */
  readonly unit: number;
  readonly drawn: number;
}

export function createRingLayer(layout: RingLayout, options: RingLayerOptions = {}): RingLayer {
  const nearCap = options.nearCap ?? 256;
  const midCap = options.midCap ?? 16_384;
  const minFigurePx = options.minFigurePx ?? 12;
  const ramp = createToonRamp(RING_BANDS);

  const tier = (cap: number, inkBase: number, hero: boolean, headSegments: number, name: string): InstancedMesh[] =>
    POSE_NAMES.map((pose, p) => {
      const material = createToonMaterial(RING_PALETTE, ramp);
      // One ink ID per figure: touching bodies still separate (ink.ts).
      setInkId(material, instanceIndex.toFloat().add(inkBase + p * cap), { hero });
      const mesh = new InstancedMesh(poseGeometry(pose, headSegments), material, cap);
      mesh.name = `ring-${name}-${pose}`;
      mesh.count = 0;
      mesh.frustumCulled = false; // instances span the planet; culling is the window's job
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      const white = new Color(1, 1, 1);
      for (let k = 0; k < cap; k++) mesh.setColorAt(k, white);
      return mesh;
    });
  const near = tier(nearCap, NEAR_INK_BASE, true, 12, 'near');
  const mid = tier(midCap, MID_INK_BASE, false, 6, 'mid');

  let total = 0;
  let flights: readonly Flight[] = [];
  let flying = new Set<number>();
  let unit = 1;
  let drawn = 0;

  const m4 = new Matrix4();
  const q = new Quaternion();
  const pos = new Vector3();
  const scl = new Vector3();
  const world: Vec3d = [0, 0, 0];
  const quat: [number, number, number, number] = [0, 0, 0, 1];
  const nearCount = [0, 0];
  const midCount = [0, 0];

  const place = (i: number, t: number, eye: Vector3, pxToWorld: number, forceNear: boolean): void => {
    pos.set(world[0] - eye.x, world[1] - eye.y, world[2] - eye.z);
    const distance = pos.length();
    const isNear = forceNear || distance < NEAR_DISTANCE;
    const p = bodyPose(i, POSE_NAMES.length);
    const counts = isNear ? nearCount : midCount;
    const slot = counts[p]!;
    if (slot >= (isNear ? nearCap : midCap)) return;
    const s = Math.max(1, (minFigurePx * distance * pxToWorld) / BODY_LENGTH);
    bodyTumble(i, t, quat);
    q.set(quat[0], quat[1], quat[2], quat[3]);
    scl.set(s, s, s);
    m4.compose(pos, q, scl);
    (isNear ? near : mid)[p]!.setMatrixAt(slot, m4);
    counts[p] = slot + 1;
  };

  return {
    meshes: [...near, ...mid],
    get unit() {
      return unit;
    },
    get drawn() {
      return drawn;
    },
    setTotal: (n) => {
      total = Math.max(0, Math.floor(n));
    },
    setFlights: (list) => {
      flights = list;
      flying = new Set(list.map((f) => f.index));
    },
    update: (camera, eye, viewportHeight, t) => {
      nearCount.fill(0);
      midCount.fill(0);
      const pxToWorld = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewportHeight);
      const orbit = layout.orbit;

      // Flights first: they are few and they are the story.
      for (const f of flights) {
        if (t < f.entry.plan.t0 || t >= f.entry.settled) continue;
        bodyPosition(layout, f.index, t, f.entry, world);
        place(f.index, t, eye, pxToWorld, true);
      }

      if (total > 0) {
        // The camera's place relative to the ring: nearest ring angle and distance to the tube.
        const c = worldToRing(orbit, [eye.x, eye.y, eye.z]);
        const d = Math.max(1, Math.hypot(c.r * Math.cos(c.beta) - orbit.radius, c.r * Math.sin(c.beta)));
        // Draw a window a few camera-distances wide; past a third of the radius, the whole ring.
        const half = d > orbit.radius / 3 ? Math.PI : Math.min(Math.PI, Math.max(100, 6 * d) / orbit.radius);
        const ranges = slotsNear(layout, total, c.phi, half, t);
        const slotsInView = ranges.reduce((n, r) => n + r.end - r.start, 0);
        const figureMetres = Math.max(BODY_LENGTH, minFigurePx * d * pxToWorld);
        // Laps share screen space only once a figure is taller than the gap between them.
        const laps = Math.ceil(total / layout.slotsPerLap);
        unit = figureUnit({
          slotsInView,
          cap: midCap,
          figureMetres,
          lapsInView: Math.min(laps, Math.max(1, figureMetres / RING_FIELDS.lapGap)),
        });
        for (const r of ranges) {
          for (let m = Math.ceil(r.start / unit); m * unit < r.end; m++) {
            const i = m * unit;
            if (flying.has(i)) continue;
            bodyPosition(layout, i, t, null, world);
            place(i, t, eye, pxToWorld, false);
          }
        }
      }

      drawn = 0;
      [...near, ...mid].forEach((mesh, k) => {
        const n = k < near.length ? nearCount[k]! : midCount[k - near.length]!;
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        drawn += n;
      });
    },
  };
}
