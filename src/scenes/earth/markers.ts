// Tombstones and accomplice markers, rendered (todo M1.4, D-011, D-012, D-013).
// Placement is in placement.ts. Accomplices are built and drawn with their
// primaries, never apart (D-011); the arcs between them go through lines.ts.
//
// - Instances are written relative to the eye every frame, in doubles, then
//   handed to the GPU as small f32 offsets. That keeps one draw per marker
//   kind exact at any altitude. Instanced geometry cannot use r186's CPU
//   `highPrecision` modelView, and in-shader f32 at ECEF scale jitters by
//   metres.
// - Pulse rate encodes magnitude on a log scale. Size does not, so the source
//   card carries the honest number.
// - Pulse, quiver and the reduced-motion switch are pure (markerMotion.ts):
//   with motion off nothing moves, and uncounted stones (D-020) take a static
//   mark instead of the quiver (provisional, pending a user ruling).

import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Shape,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import { instanceIndex } from 'three/tsl';
import type { EventRecord } from '../../data/parse.ts';
import { setInkId } from '../../render/ink.ts';
import { createToonMaterial, createToonRamp } from '../../render/toon.ts';
import { markerPose } from './markerMotion.ts';
import { eventCount, MARKER_KINDS, placeMarkers, pulseHz, type Marker, type MarkerKind } from './placement.ts';

export const MARKER_PALETTE: Record<MarkerKind, number> = {
  primary: 0xd8d2c4, // bone
  state: 0x9aa0ac, // slate: the legislature
  corp: 0xc9a24a, // branded placard, logo in M2
  harm: 0x8a2f2a, // the harm site
};

/** On-screen height targets (px). Accomplices are subordinate (D-011 hierarchy). */
// Below ~22 px a form is mostly ink (outline + creases), so nothing goes smaller.
const SCREEN_HEIGHT: Record<MarkerKind, number> = { primary: 34, state: 24, corp: 24, harm: 22 };
/**
 * Markers keep the toon banding but never drop to the globe's 0.2 night band,
 * where a stone with hero ink reads as a black blob. Same N·L edges as the globe.
 */
const MARKER_BANDS: readonly number[] = [0.62, 0.62, 0.86, 1.0];
/** How far a stone's face turns from the horizon toward the camera (0 upright, 1 full billboard). */
const LEAN = 0.7;
const AXIS_Z = new Vector3(0, 0, 1);
/** Smallest world height (m): a real headstone, once the camera is close. */
const MIN_HEIGHT: Record<MarkerKind, number> = { primary: 1.2, state: 1.0, corp: 1.0, harm: 0.6 };
const INK_BASE: Record<MarkerKind, number> = { primary: 5000, state: 6200, corp: 6800, harm: 7400 };
function tombstoneGeometry(): BufferGeometry {
  // Rounded-top slab, base at the origin, +Y up, front facing +Z.
  const w = 0.3;
  const shape = new Shape();
  shape.moveTo(-w, 0);
  shape.lineTo(w, 0);
  shape.lineTo(w, 0.72);
  shape.absarc(0, 0.72, w, 0, Math.PI, false);
  shape.lineTo(-w, 0);
  const g = new ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -0.08);
  return g;
}

function geometryFor(kind: MarkerKind): BufferGeometry {
  switch (kind) {
    case 'primary':
      return tombstoneGeometry();
    // Few, broad faces: every crease is an ink line at marker scale.
    case 'state':
      return new CylinderGeometry(0.22, 0.26, 1, 16).translate(0, 0.5, 0);
    case 'corp':
      return new BoxGeometry(0.7, 0.8, 0.3).translate(0, 0.4, 0);
    case 'harm':
      return new CylinderGeometry(0.5, 0.5, 0.3, 20).translate(0, 0.15, 0);
  }
}

export interface MarkerLayer {
  readonly markers: readonly Marker[];
  /** Add to the main scene root (not the floating-origin world: instances are eye-relative). */
  readonly meshes: readonly InstancedMesh[];
  /**
   * Per frame. `time` in seconds; `eye` in world metres. `motion` is the motion
   * budget's `markerMotion` (default true): false stops pulse and quiver, and
   * uncounted stones show their static mark instead (markerMotion.ts).
   */
  update: (camera: PerspectiveCamera, eye: Vector3, viewportHeight: number, time: number, motion?: boolean) => void;
  /** Lights one event's markers (null clears). */
  select: (event: number | null) => void;
  readonly selected: number | null;
}

export function createMarkerLayer(events: readonly EventRecord[]): MarkerLayer {
  const markers = placeMarkers(events);
  const ramp = createToonRamp(MARKER_BANDS);
  const byKind = new Map<MarkerKind, Marker[]>(MARKER_KINDS.map((k) => [k, markers.filter((m) => m.kind === k)]));
  const hz = events.map((e) => pulseHz(eventCount(e)));
  // Stagger phases so the field breathes rather than beating in unison.
  const phase = events.map((_, i) => (i * 0.618034) % 1);

  const meshes = MARKER_KINDS.map((kind) => {
    const list = byKind.get(kind)!;
    const material = createToonMaterial(MARKER_PALETTE[kind], ramp);
    // One ink ID per marker, so a fanned cluster draws as separate stones.
    setInkId(material, instanceIndex.toFloat().add(INK_BASE[kind]), { hero: true });
    const mesh = new InstancedMesh(geometryFor(kind), material, Math.max(1, list.length));
    mesh.count = list.length;
    mesh.name = `markers-${kind}`;
    mesh.frustumCulled = false; // instances span the planet; per-instance work happens on the CPU
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const white = new Color(1, 1, 1);
    for (let i = 0; i < list.length; i++) mesh.setColorAt(i, white);
    return { kind, mesh, list };
  });

  const m4 = new Matrix4();
  const q = new Quaternion();
  const pos = new Vector3();
  const scl = new Vector3();
  const up = new Vector3();
  const toEye = new Vector3();
  const fwd = new Vector3();
  const right = new Vector3();
  const tremor = new Quaternion();
  const standUp = new Vector3();
  const basis = new Matrix4();
  const hidden = new Matrix4().makeScale(0, 0, 0);
  let selected: number | null = null;
  const lit = new Color(1.7, 1.7, 1.7);
  const normal = new Color(1, 1, 1);
  const pose = { scale: 1, roll: 0 };

  return {
    markers,
    meshes: meshes.map((m) => m.mesh),
    get selected() {
      return selected;
    },
    select: (event) => {
      selected = event;
      for (const { mesh, list } of meshes) {
        list.forEach((m, i) => mesh.setColorAt(i, m.event === event ? lit : normal));
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    update: (camera, eye, viewportHeight, time, motion = true) => {
      const pxToWorld = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewportHeight);
      for (const { kind, mesh, list } of meshes) {
        for (let i = 0; i < list.length; i++) {
          const m = list[i]!;
          // Eye-relative position in doubles; only the small difference reaches f32.
          pos.set(m.world[0] - eye.x, m.world[1] - eye.y, m.world[2] - eye.z);
          up.set(m.up[0], m.up[1], m.up[2]);
          // Beyond the horizon: the camera is under this point's tangent plane.
          toEye.copy(pos).negate();
          if (toEye.dot(up) <= 0) {
            mesh.setMatrixAt(i, hidden);
            continue;
          }
          const distance = pos.length();
          const height = Math.max(MIN_HEIGHT[kind], SCREEN_HEIGHT[kind] * distance * pxToWorld);
          markerPose(hz[m.event]!, phase[m.event]!, time, motion, pose);
          const s = height * pose.scale;
          // Stand on the surface, turn toward the camera about the local up, then
          // lean back toward a steep camera so the silhouette reads from above (an
          // upright slab seen from orbit is just a bar). From near the ground the
          // camera is low, so the lean all but vanishes.
          fwd.copy(toEye).addScaledVector(up, -toEye.dot(up));
          if (fwd.lengthSq() < 1e-12 * toEye.lengthSq()) fwd.set(0, 0, 1).addScaledVector(up, -up.z);
          fwd.normalize().multiplyScalar(1 - LEAN).addScaledVector(toEye.normalize(), LEAN).normalize();
          right.crossVectors(up, fwd).normalize();
          standUp.crossVectors(fwd, right);
          basis.makeBasis(right, standUp, fwd);
          q.setFromRotationMatrix(basis);
          // D-020: no established count, so the stone quivers (or, with motion
          // off, holds its static mark). Counted stones have no roll.
          if (pose.roll !== 0) q.multiply(tremor.setFromAxisAngle(AXIS_Z, pose.roll));
          scl.set(s, s, s);
          m4.compose(pos, q, scl);
          mesh.setMatrixAt(i, m4);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

/** Screen-space positions (canvas px) for picking and labels; null when hidden. */
export function projectMarkers(
  markers: readonly Marker[],
  camera: PerspectiveCamera,
  eye: Vector3,
  width: number,
  height: number,
): ({ x: number; y: number; distance: number } | null)[] {
  const v = new Vector3();
  // Judged in view space: NDC z conventions differ under reversed depth.
  const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  return markers.map((m) => {
    v.set(m.world[0] - eye.x, m.world[1] - eye.y, m.world[2] - eye.z);
    const facing = -(v.x * m.up[0] + v.y * m.up[1] + v.z * m.up[2]);
    if (facing <= 0 || v.dot(forward) <= camera.near) return null;
    const distance = v.length();
    v.project(camera);
    if (Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null;
    return { x: (v.x * 0.5 + 0.5) * width, y: (0.5 - v.y * 0.5) * height, distance };
  });
}

