// Tombstones (todo M1.4): one instanced, inked headstone per cluster. Pulse
// rate encodes the cluster's peak count on a log scale (design spec §2); an
// event with no figure at all does not pulse.
//
// Orientation blends by each stone's own view angle: seen from overhead it
// faces the camera (an upright slab seen from above is a sliver); seen at a
// grazing angle (near the limb, or from a horizon-looking ground camera) it
// stands on the surface, turned toward the viewer. Stones keep a constant screen height so
// they read at every zoom. All of this is per-frame CPU work on ~100
// instances; the shader only flashes the colour.

import {
  ExtrudeGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Quaternion,
  Shape,
  Vector3,
  type DataTexture,
  type PerspectiveCamera,
} from 'three';
import { color, float, instanceIndex, instancedBufferAttribute, max, mix, pow, sin, time } from 'three/tsl';
import type { TombstoneCluster } from '../../data/cluster';
import { setInkId } from '../../render/ink';
import { createToonMaterial } from '../../render/toon';
import { EARTH_RADIUS, lonLatToUnit } from './geo';

export const TOMBSTONE_PALETTE = { stone: 0xd9d4c7, blood: 0xc0181e };

export interface TombstoneOptions {
  ramp: DataTexture;
  /** First ink ID; stone i gets inkIdBase + i, so touching stones still separate. */
  inkIdBase: number;
  /** On-screen height in CSS pixels. */
  pixelHeight?: number;
}

export interface Tombstones {
  mesh: InstancedMesh;
  clusters: readonly TombstoneCluster[];
  /** Per frame, after the floating origin has placed the camera. */
  update: (eye: Vector3, camera: PerspectiveCamera, viewportHeight: number) => void;
  /** Cluster under a CSS-pixel position, or null. */
  pick: (x: number, y: number, viewportWidth: number, viewportHeight: number) => TombstoneCluster | null;
}

/** Pulses per second for a count: 100 -> 0.24 Hz, 10M -> 0.84 Hz. */
export function pulseRate(count: number | null): number {
  return count === null || count < 1 ? 0 : 0.12 * Math.log10(count);
}

function headstoneGeometry(): ExtrudeGeometry {
  // Unit height, base at y = 0, centred in x and z.
  const w = 0.62;
  const shape = new Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, 1 - w / 2);
  shape.absarc(0, 1 - w / 2, w / 2, 0, Math.PI, false);
  shape.lineTo(-w / 2, 0);
  const geometry = new ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 12 });
  geometry.translate(0, 0, -0.08);
  return geometry;
}

export function createTombstones(clusters: readonly TombstoneCluster[], options: TombstoneOptions): Tombstones {
  const count = clusters.length;
  const pulse = new Float32Array(count * 2);
  clusters.forEach((c, i) => {
    pulse[i * 2] = pulseRate(c.peak);
    pulse[i * 2 + 1] = (i * 2.399) % (Math.PI * 2); // golden-angle phases: no lockstep
  });
  const pulseNode = instancedBufferAttribute(new InstancedBufferAttribute(pulse, 2), 'vec2' as const);
  const wave = sin(time.mul(pulseNode.x).mul(Math.PI * 2).add(pulseNode.y));
  // A sharp flash, not a sine glow: mostly stone, briefly blood.
  const flash = pow(max(wave, 0), 6).mul(pulseNode.x.greaterThan(0).select(float(1), float(0)));

  const material = createToonMaterial(TOMBSTONE_PALETTE.stone, options.ramp);
  material.colorNode = mix(color(TOMBSTONE_PALETTE.stone), color(TOMBSTONE_PALETTE.blood), flash);
  setInkId(material, float(instanceIndex).add(options.inkIdBase), { hero: true });

  const mesh = new InstancedMesh(headstoneGeometry(), material, count);
  mesh.name = 'tombstones';
  // Instances span the globe; the per-instance hemisphere test below does the culling.
  mesh.frustumCulled = false;

  const normals = clusters.map((c) => lonLatToUnit(c.gps.lon, c.gps.lat));
  const anchors = normals.map((n) => n.clone().multiplyScalar(EARTH_RADIUS));
  // Stacked culpability reads heavier: a cluster of 21 stands ~1.9x taller.
  const sizes = clusters.map((c) => 1 + 0.2 * Math.log2(c.events.length));
  const heights = new Float32Array(count);
  /** Mid-height of each stone, Earth-centred, as last drawn (for picking). */
  const centres = clusters.map(() => new Vector3());

  const m = new Matrix4();
  const basis = new Matrix4();
  const qBill = new Quaternion();
  const qGround = new Quaternion();
  const q = new Quaternion();
  const scale = new Vector3();
  const toEye = new Vector3();
  const base = new Vector3();
  const camUp = new Vector3();
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const north = new Vector3(0, 1, 0);

  const lastEye = new Vector3();
  let lastCamera: PerspectiveCamera | null = null;

  const update = (eye: Vector3, camera: PerspectiveCamera, viewportHeight: number): void => {
    lastEye.copy(eye);
    lastCamera = camera;
    const pxToWorld = (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, viewportHeight);
    camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    for (let i = 0; i < count; i++) {
      const n = normals[i]!;
      const p = anchors[i]!;
      toEye.subVectors(eye, p);
      const dist = toEye.length();
      // Far hemisphere: hidden (the globe would occlude it anyway; this keeps picking honest).
      if (toEye.dot(n) <= 0) {
        heights[i] = 0;
        mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        continue;
      }
      z.copy(toEye).divideScalar(dist);
      // 0 = seen from overhead (billboard), 1 = seen edge-on (upright).
      const grounded = 1 - MathUtils.smoothstep(z.dot(n), 0.35, 0.85);
      y.copy(camUp).addScaledVector(z, -camUp.dot(z)).normalize();
      x.crossVectors(y, z);
      qBill.setFromRotationMatrix(basis.makeBasis(x, y, z));

      y.copy(n);
      z.copy(toEye).addScaledVector(n, -toEye.dot(n));
      if (z.lengthSq() < 1e-6) z.copy(north).addScaledVector(n, -n.y);
      z.normalize();
      x.crossVectors(y, z);
      qGround.setFromRotationMatrix(basis.makeBasis(x, y, z));

      q.slerpQuaternions(qBill, qGround, grounded);
      const h = (options.pixelHeight ?? 26) * sizes[i]! * dist * pxToWorld;
      heights[i] = h;
      // A camera-facing slab planted at p cuts into the curving surface away
      // from the disk centre. Sliding it toward the eye along its own view ray
      // clears the surface without moving it on screen.
      base.copy(p).addScaledVector(toEye, (h * (1 - grounded)) / dist);
      mesh.setMatrixAt(i, m.compose(base, q, scale.setScalar(h)));
      centres[i]!.set(0, h / 2, 0).applyQuaternion(q).add(base);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const probe = new Vector3();
  const pick = (px: number, py: number, viewportWidth: number, viewportHeight: number): TombstoneCluster | null => {
    if (!lastCamera) return null;
    let best: TombstoneCluster | null = null;
    let bestD = 18; // px
    for (let i = 0; i < count; i++) {
      if (heights[i] === 0) continue;
      // Camera-relative (floating origin: the world is translated by -eye, never rotated).
      probe.copy(centres[i]!).sub(lastEye);
      if (probe.clone().applyMatrix4(lastCamera.matrixWorldInverse).z >= 0) continue;
      probe.project(lastCamera);
      const d = Math.hypot(((probe.x + 1) / 2) * viewportWidth - px, ((1 - probe.y) / 2) * viewportHeight - py);
      if (d < bestD) {
        bestD = d;
        best = clusters[i]!;
      }
    }
    return best;
  };

  return { mesh, clusters, update, pick };
}
