// The gray-box ragdoll as plain data, shared by the Rapier hero world and the
// pile's posed constructor (todo M1.5). Pure doubles: no three.js, no Rapier,
// no three-avbd, so tools/witness/handoff.mts tests it in node.
//
// SOURCE. Sizes, masses, part order, offsets and joint anchors come from
// src/physics/avbd/ragdollShape.ts (pure, the table ragdoll.ts builds from);
// this module only adds the per-part records and the maths around them.
//
// FRAME. Stage-local metres (scenes/witness/stage.ts), +Y up. Quaternions are
// [x, y, z, w] (three.js, Rapier and three-avbd all agree). Offsets and anchors
// are in the ragdoll's upright rest frame, trunk centre at the origin.
//
// JOINT REST. A three-avbd fixed joint with no `rest` holds the two bodies'
// rotations *equal* (PileSolver.JointDesc.rest exists since M1.1e; this
// handoff does not pass it yet, pending the Q8 ruling). So the rest pose is
// "every part turned like the trunk", and a hero that flies with Rapier fixed
// joints (the default) keeps that pose: its handoff into the pile is pop free.
// A hero flown with ball joints (`?joints=ball`) bends in the air, and its
// plastic pile joints then pull it back toward upright up to their yield
// force: `poseStrain` measures how far, so the bench can report it.

import type { HeroSample, Quat, Vec3 } from '../promotion.ts';

import {
  ARM_HALF, HEAD_RADIUS, LEG_HALF, LIMB_JOINTS, MASS, NECK_JOINT, PART_OFFSETS, RAGDOLL_PARTS, TRUNK_HALF,
} from '../avbd/ragdollShape.ts';

export { ARM_HALF, HEAD_RADIUS, LEG_HALF, MASS, TRUNK_HALF };

/** Part order everywhere: ragdoll.ts's RAGDOLL_PARTS and Ragdoll.bodies. */
export const PART_NAMES = RAGDOLL_PARTS;
export type PartName = (typeof PART_NAMES)[number];

export interface PartLayout {
  readonly name: PartName;
  readonly shape: 'box' | 'sphere';
  /** Box half extents; a sphere's are [r, r, r]. */
  readonly half: Vec3;
  /** Sphere radius; 0 for a box. */
  readonly radius: number;
  readonly mass: number;
  /** kg/m^3: what PileSolver.addBox/addSphere take. */
  readonly density: number;
  /** Part centre in the upright rest frame, trunk centre at the origin. */
  readonly offset: Vec3;
  /** Radius of the sphere that bounds the part about its centre. */
  readonly bound: number;
}

export interface JointLayout {
  /** Part indices into PARTS. */
  readonly a: number;
  readonly b: number;
  /** Anchors in each part's own frame. */
  readonly anchorA: Vec3;
  readonly anchorB: Vec3;
  /** Shoulders, elbows, hips, knees. The neck is not a limb: always rigid. */
  readonly limb: boolean;
}

const box = (name: PartName, half: Vec3, mass: number, offset: Vec3): PartLayout => ({
  name, shape: 'box', half, radius: 0, mass, density: mass / (8 * half[0] * half[1] * half[2]), offset, bound: Math.hypot(...half),
});

const offset = (i: number): Vec3 => {
  const o = PART_OFFSETS[i]!;
  return [o[0], o[1], o[2]];
};

export const PARTS: readonly PartLayout[] = [
  box('trunk', TRUNK_HALF, MASS.trunk, offset(0)),
  {
    name: 'head', shape: 'sphere', half: [HEAD_RADIUS, HEAD_RADIUS, HEAD_RADIUS], radius: HEAD_RADIUS, mass: MASS.head,
    density: MASS.head / ((4 / 3) * Math.PI * HEAD_RADIUS ** 3), offset: offset(1), bound: HEAD_RADIUS,
  },
  box('leftUpperArm', ARM_HALF, MASS.upperArm, offset(2)),
  box('leftForearm', ARM_HALF, MASS.forearm, offset(3)),
  box('rightUpperArm', ARM_HALF, MASS.upperArm, offset(4)),
  box('rightForearm', ARM_HALF, MASS.forearm, offset(5)),
  box('leftThigh', LEG_HALF, MASS.thigh, offset(6)),
  box('leftShin', LEG_HALF, MASS.shin, offset(7)),
  box('rightThigh', LEG_HALF, MASS.thigh, offset(8)),
  box('rightShin', LEG_HALF, MASS.shin, offset(9)),
];

/** ragdoll.ts's joints in its order: the neck, then its `limbJoints`. */
export const JOINTS: readonly JointLayout[] = [NECK_JOINT, ...LIMB_JOINTS].map((j, i) => ({
  a: j.a, b: j.b, anchorA: [j.anchorA[0], j.anchorA[1], j.anchorA[2]], anchorB: [j.anchorB[0], j.anchorB[1], j.anchorB[2]], limb: i > 0,
}));

/** One part's rigid-body state, stage-local. */
export interface PartState {
  position: Vec3;
  rotation: Quat;
  velocity: Vec3;
  angularVelocity: Vec3;
}

// ---------------------------------------------------------------------------
// Small vector and quaternion maths (doubles).

export const IDENTITY: Quat = [0, 0, 0, 1];
const cross = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Readonly<Vec3>): number => Math.hypot(a[0], a[1], a[2]);

/** Unit quaternion; a zero or non-finite one is an error, never silently the identity. */
export function normalizeQuat(q: Readonly<Quat>): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(n > 0 && Number.isFinite(n))) throw new Error(`bad quaternion [${q.join(', ')}]`);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** a · b (apply b, then a). */
export function mulQuat(a: Readonly<Quat>, b: Readonly<Quat>): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export const conjQuat = (q: Readonly<Quat>): Quat => [-q[0], -q[1], -q[2], q[3]];

/** v rotated by unit quaternion q. */
export function rotateVec(q: Readonly<Quat>, v: Readonly<Vec3>): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = cross(u, v).map((c) => 2 * c) as Vec3;
  return add(add(v, t.map((c) => c * q[3]) as Vec3), cross(u, t));
}

/** Angle (rad, 0..π) of the turn from a to b. */
export function turnAngle(a: Readonly<Quat>, b: Readonly<Quat>): number {
  const r = mulQuat(conjQuat(a), b);
  return 2 * Math.atan2(Math.hypot(r[0], r[1], r[2]), Math.abs(r[3]));
}

/** Turn of `angle` rad about +Y. */
export const yawQuat = (angle: number): Quat => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];

/** The yaw that turns the body's front (+Z) toward the stage origin from `from`: launches face the pile. */
export const facingYaw = (from: Readonly<Vec3>): number => Math.atan2(-from[0], -from[2]);

// ---------------------------------------------------------------------------

/**
 * Every part of a ragdoll in its rest pose at trunk pose (root, rotation),
 * moving as one rigid body: part velocity = v + ω × r. A launch built this way
 * starts with no joint strain, so Rapier's joints have nothing to correct.
 */
export function rigidParts(root: Readonly<Vec3>, rotation: Readonly<Quat>, velocity: Readonly<Vec3> = [0, 0, 0], angularVelocity: Readonly<Vec3> = [0, 0, 0]): PartState[] {
  const q = normalizeQuat(rotation);
  return PARTS.map((p) => {
    const r = rotateVec(q, p.offset);
    return {
      position: add(root, r),
      rotation: [q[0], q[1], q[2], q[3]],
      velocity: add(velocity, cross(angularVelocity, r)),
      angularVelocity: [angularVelocity[0], angularVelocity[1], angularVelocity[2]],
    };
  });
}

interface XYZ { readonly x: number; readonly y: number; readonly z: number }
interface XYZW extends XYZ { readonly w: number }

/**
 * Rapier's {x, y, z(, w)} readouts → a PartState. Same frame, same units and
 * the same quaternion order, so this only copies, normalizes the rotation and
 * refuses non-finite values (a NaN must never reach the pile).
 */
export function partFromRapier(translation: XYZ, rotation: XYZW, linvel: XYZ, angvel: XYZ): PartState {
  const values = [translation.x, translation.y, translation.z, linvel.x, linvel.y, linvel.z, angvel.x, angvel.y, angvel.z];
  if (!values.every(Number.isFinite)) throw new Error('non-finite Rapier hero state');
  return {
    position: [translation.x, translation.y, translation.z],
    rotation: normalizeQuat([rotation.x, rotation.y, rotation.z, rotation.w]),
    velocity: [linvel.x, linvel.y, linvel.z],
    angularVelocity: [angvel.x, angvel.y, angvel.z],
  };
}

/** The trunk's state as promotion.ts's HeroSample. */
export function heroSample(parts: readonly PartState[], timeS: number, contact: boolean): HeroSample {
  const trunk = parts[0];
  if (trunk === undefined || parts.length !== PARTS.length) throw new Error(`hero has ${parts.length} parts, not ${PARTS.length}`);
  return { timeS, position: trunk.position, rotation: trunk.rotation, velocity: trunk.velocity, angularVelocity: trunk.angularVelocity, contact };
}

/** A joint's anchor on each side, in stage-local metres. */
export function jointAnchors(parts: readonly PartState[], joint: JointLayout): [Vec3, Vec3] {
  const a = parts[joint.a];
  const b = parts[joint.b];
  if (a === undefined || b === undefined) throw new Error('joint part missing');
  return [add(a.position, rotateVec(a.rotation, joint.anchorA)), add(b.position, rotateVec(b.rotation, joint.anchorB))];
}

/** The two sides' anchor-point velocities differ by this (m/s): what a joint must absorb at its first step. */
export function anchorSlip(parts: readonly PartState[], joint: JointLayout): number {
  const a = parts[joint.a];
  const b = parts[joint.b];
  if (a === undefined || b === undefined) throw new Error('joint part missing');
  const [pa, pb] = jointAnchors(parts, joint);
  const va = add(a.velocity, cross(a.angularVelocity, sub(pa, a.position)));
  const vb = add(b.velocity, cross(b.angularVelocity, sub(pb, b.position)));
  return len(sub(va, vb));
}

export interface PoseStrain {
  /** Largest anchor separation over the 9 joints (m). */
  maxGap: number;
  /** Largest turn between joined parts (rad): what an identity-rest fixed joint would pull back. */
  maxTurn: number;
  /** Largest anchor velocity mismatch (m/s). */
  maxSlip: number;
}

/** How far a pose is from what the pile's joints hold (anchors together, rotations equal). */
export function poseStrain(parts: readonly PartState[]): PoseStrain {
  let maxGap = 0;
  let maxTurn = 0;
  let maxSlip = 0;
  for (const j of JOINTS) {
    const [pa, pb] = jointAnchors(parts, j);
    maxGap = Math.max(maxGap, len(sub(pa, pb)));
    maxTurn = Math.max(maxTurn, turnAngle(parts[j.a]!.rotation, parts[j.b]!.rotation));
    maxSlip = Math.max(maxSlip, anchorSlip(parts, j));
  }
  return { maxGap, maxTurn, maxSlip };
}

/** Fastest part (m/s): the impact speed the pile sees at handoff. */
export const maxPartSpeed = (parts: readonly PartState[]): number => Math.max(...parts.map((p) => len(p.velocity)));

// ---------------------------------------------------------------------------
// The posed constructor's plan: what to add to the pile, in what order.

export type PileBodyPlan = { readonly part: PartLayout } & PartState;

export interface PileJointPlan {
  readonly a: number;
  readonly b: number;
  readonly anchorA: Vec3;
  readonly anchorB: Vec3;
  readonly kind: 'fixed' | 'ball';
  /** Plastic limb joints only (D-019/D-021). Undefined: rigid (the neck) or free (ball). */
  readonly yieldForce?: number;
}

export interface PosedRagdollPlan {
  /** In PART_NAMES order: 9 boxes and the head sphere, added contiguously (the gate's ink-ID mapping relies on it). */
  readonly bodies: readonly PileBodyPlan[];
  readonly joints: readonly PileJointPlan[];
}

/**
 * A pile ragdoll at the given part states, joints as addRagdoll makes them:
 * a rigid neck, then 8 limbs that are plastic fixed joints (or ball joints).
 * Unlike addRagdoll, every part keeps its own pose, velocity and spin.
 */
export function posedRagdollPlan(parts: readonly PartState[], joints: 'plastic' | 'ball', yieldForce: number): PosedRagdollPlan {
  if (parts.length !== PARTS.length) throw new Error(`posed ragdoll needs ${PARTS.length} parts, got ${parts.length}`);
  const bodies = PARTS.map((part, i): PileBodyPlan => {
    const s = parts[i]!;
    return { part, position: [...s.position], rotation: normalizeQuat(s.rotation), velocity: [...s.velocity], angularVelocity: [...s.angularVelocity] };
  });
  const plan = JOINTS.map((j): PileJointPlan => {
    const base = { a: j.a, b: j.b, anchorA: j.anchorA, anchorB: j.anchorB };
    if (!j.limb) return { ...base, kind: 'fixed' };
    return joints === 'plastic' ? { ...base, kind: 'fixed', yieldForce } : { ...base, kind: 'ball' };
  });
  return { bodies, joints: plan };
}
