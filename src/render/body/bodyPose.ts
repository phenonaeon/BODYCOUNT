// Part poses for the hero body (pure): forward kinematics over the ragdoll's
// joints, so a bench (or a key-pose library, research §3) can bend a body the way
// the solver would, and a CPU skin that mirrors the shader for tests.
// The solver gives part poses directly; this is for everything that is not the
// solver: key poses, tests, the bench.

import { BODIES_PER_RAGDOLL, LIMB_JOINTS, NECK_JOINT, PART_OFFSETS, type JointSpec, type Q4, type V3 } from '../../physics/avbd/ragdollShape.ts';
import type { BodyGeometryData } from './bodyGeometry.ts';

export interface PartPoses {
  /** Part centres (world), RAGDOLL_PARTS order. */
  position: V3[];
  /** Part rotations (world, x y z w). Rest is identity. */
  rotation: Q4[];
}

/**
 * Joint turns: the rotation of each part relative to its parent, in the parent's
 * frame, about the joint anchor. Index = child part (1..9); index 0 is unused.
 */
export type JointTurns = readonly (Q4 | null | undefined)[];

/** Parent part of each part (the trunk is the root). */
export const PART_PARENT: readonly number[] = [-1, 0, 0, 2, 0, 4, 0, 6, 0, 8];

const JOINT_OF: readonly (JointSpec | null)[] = [
  null, NECK_JOINT,
  LIMB_JOINTS[0] ?? null, LIMB_JOINTS[1] ?? null, LIMB_JOINTS[2] ?? null, LIMB_JOINTS[3] ?? null,
  LIMB_JOINTS[4] ?? null, LIMB_JOINTS[5] ?? null, LIMB_JOINTS[6] ?? null, LIMB_JOINTS[7] ?? null,
];

export const IDENTITY: Q4 = [0, 0, 0, 1];

export function qmul(a: Q4, b: Q4): Q4 {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** v turned by unit quaternion q: v + 2w(u × v) + 2u × (u × v), as the shader does. */
export function qrotate(q: Q4, v: V3): V3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

export function axisAngle(axis: V3, degrees: number): Q4 {
  const l = Math.hypot(axis[0], axis[1], axis[2]) || 1;
  const h = (degrees * Math.PI) / 360;
  const s = Math.sin(h) / l;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
}

/** Turns about x, then y, then z (degrees), composed as qz·qy·qx. */
export function euler(x: number, y = 0, z = 0): Q4 {
  return qmul(axisAngle([0, 0, 1], z), qmul(axisAngle([0, 1, 0], y), axisAngle([1, 0, 0], x)));
}

/**
 * World part poses for a body whose trunk sits at `root` with `rotation`, scaled
 * by `scale` (a ragdoll built at that scale has every offset and anchor scaled).
 */
export function posePerson(root: V3, rotation: Q4, turns: JointTurns, scale = 1): PartPoses {
  const position: V3[] = [];
  const rot: Q4[] = [];
  for (let k = 0; k < BODIES_PER_RAGDOLL; k++) {
    const parent = PART_PARENT[k] ?? -1;
    const spec = JOINT_OF[k] ?? null;
    if (parent < 0 || !spec) {
      position.push([root[0], root[1], root[2]]);
      rot.push(rotation);
      continue;
    }
    const pr = rot[parent] ?? IDENTITY;
    const pp = position[parent] ?? root;
    const q = qmul(pr, turns[k] ?? IDENTITY);
    const a = qrotate(pr, [spec.anchorA[0] * scale, spec.anchorA[1] * scale, spec.anchorA[2] * scale]);
    const bAnchor = qrotate(q, [spec.anchorB[0] * scale, spec.anchorB[1] * scale, spec.anchorB[2] * scale]);
    position.push([pp[0] + a[0] - bAnchor[0], pp[1] + a[1] - bAnchor[1], pp[2] + a[2] - bAnchor[2]]);
    rot.push(q);
  }
  return { position, rotation: rot };
}

/** The ragdoll's upright pose at `root` (PART_OFFSETS scaled), as the solver starts it. */
export function restPoses(root: V3, scale = 1): PartPoses {
  return {
    position: PART_OFFSETS.map((o): V3 => [root[0] + o[0] * scale, root[1] + o[1] * scale, root[2] + o[2] * scale]),
    rotation: PART_OFFSETS.map(() => IDENTITY),
  };
}

/** CPU skin, the shader's maths: world positions of every vertex (xyz per vertex). */
export function skinPositions(g: BodyGeometryData, poses: PartPoses, scale = 1): Float32Array {
  const out = new Float32Array(g.vertexCount * 3);
  for (let i = 0; i < g.vertexCount; i++) {
    const a = g.skinPart[2 * i] ?? 0;
    const b = g.skinPart[2 * i + 1] ?? 0;
    const w = g.skinWeight[i] ?? 1;
    const la: V3 = [(g.skinLocalA[3 * i] ?? 0) * scale, (g.skinLocalA[3 * i + 1] ?? 0) * scale, (g.skinLocalA[3 * i + 2] ?? 0) * scale];
    const lb: V3 = [(g.skinLocalB[3 * i] ?? 0) * scale, (g.skinLocalB[3 * i + 1] ?? 0) * scale, (g.skinLocalB[3 * i + 2] ?? 0) * scale];
    const pa = poses.position[a] ?? [0, 0, 0];
    const pb = poses.position[b] ?? [0, 0, 0];
    const ra = qrotate(poses.rotation[a] ?? IDENTITY, la);
    const rb = qrotate(poses.rotation[b] ?? IDENTITY, lb);
    for (let k = 0; k < 3; k++) out[3 * i + k] = w * ((pa[k] ?? 0) + (ra[k] ?? 0)) + (1 - w) * ((pb[k] ?? 0) + (rb[k] ?? 0));
  }
  return out;
}

/** Lowest skinned y: the bench drops posed bodies onto the ground with it. */
export function lowestY(positions: Float32Array): number {
  let min = Infinity;
  for (let i = 1; i < positions.length; i += 3) min = Math.min(min, positions[i] ?? Infinity);
  return min;
}

// ---------------------------------------------------------------------------
// A few key poses (research §3 wants 24–32; these are the bench's first four).
// Conventions, in the parent's frame (body faces +z, y up, left = -x):
//   hip / shoulder flexion (limb forward)  = rotation about x, negative angle
//   knee flexion (shin back)                = about x, positive
//   elbow flexion (forearm forward)         = about x, negative
//   abduction (limb out to its side)        = about z: negative for left, positive for right

export interface KeyPose {
  name: string;
  /** Trunk rotation in the world. */
  rotation: Q4;
  turns: JointTurns;
  note: string;
}

const turns = (t: Partial<Record<number, Q4>>): JointTurns => Array.from({ length: BODIES_PER_RAGDOLL }, (_, k) => t[k] ?? null);

export const KEY_POSES: readonly KeyPose[] = [
  {
    name: 'slump',
    note: 'sat against nothing, folded forward: hips and knees past 90°, arms hanging into the lap',
    rotation: euler(28),
    turns: turns({
      6: euler(-118, 0, -6), 7: euler(96), 8: euler(-112, 0, 8), 9: euler(88),
      2: euler(-40, 0, -6), 3: euler(-34), 4: euler(-36, 0, 10), 5: euler(-48),
    }),
  },
  {
    name: 'fetal',
    note: 'on its side, curled; elbows and knees folded beyond anatomical range (D-019)',
    rotation: qmul(euler(0, 0, 90), euler(12)),
    turns: turns({
      6: euler(-112), 7: euler(166), 8: euler(-96), 9: euler(158),
      2: euler(-82, 0, 8), 3: euler(-162), 4: euler(-70, 0, -10), 5: euler(-158),
    }),
  },
  {
    name: 'overflex',
    note: 'on its back; one knee and one elbow bent the wrong way, an arm wrenched behind (D-019)',
    rotation: euler(-90),
    turns: turns({
      6: euler(14, 0, -24), 7: euler(-34), 8: euler(-24, 0, 12), 9: euler(40),
      2: euler(0, 0, -96), 3: euler(38), 4: euler(52, 0, 30), 5: euler(-150),
    }),
  },
  {
    name: 'sprawl',
    note: 'face down, arms thrown out, one leg drawn up',
    rotation: qmul(euler(90), euler(0, 18)),
    turns: turns({
      6: euler(-8, 0, -14), 7: euler(18), 8: euler(-62, 0, 26), 9: euler(84),
      2: euler(0, 0, -112), 3: euler(-28), 4: euler(-20, 0, 124), 5: euler(-12),
    }),
  },
];
