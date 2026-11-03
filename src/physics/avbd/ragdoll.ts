// Gray-box 10-part ragdoll for the pile until the M2 hero body (D-019, D-021).
// Geometry lives in ragdollShape.ts (pure, shared with the pile shell).
// Every part starts at the root's rotation, so a fixed joint's rest (rotations
// held equal) is this upright pose: plastic joints bend away from it for good.

import * as THREE from 'three';
import { PILE_DEFAULTS, type Body, type Joint, type PileSolver, type Quat, type Vec3 } from './solver';
import {
  ARM_HALF, HEAD_RADIUS, LEG_HALF, LIMB_JOINTS, NECK_JOINT, PART_OFFSETS, PART_SHAPES, TRUNK_HALF,
  restBetween, type JointSpec,
} from './ragdollShape.ts';
import { POSE_STRIDE } from './freeze.ts';

export { ARM_HALF, BODIES_PER_RAGDOLL, HEAD_RADIUS, LEG_HALF, RAGDOLL_PARTS, TRUNK_HALF } from './ragdollShape.ts';

const boxVolume = (h: Vec3): number => 8 * h[0] * h[1] * h[2];
const MASS = { trunk: 2.85, head: 0.6, upperArm: 0.45, forearm: 0.38, thigh: 0.82, shin: 0.7 };
const DENSITY = {
  trunk: MASS.trunk / boxVolume(TRUNK_HALF),
  head: MASS.head / ((4 / 3) * Math.PI * HEAD_RADIUS ** 3),
  upperArm: MASS.upperArm / boxVolume(ARM_HALF),
  forearm: MASS.forearm / boxVolume(ARM_HALF),
  thigh: MASS.thigh / boxVolume(LEG_HALF),
  shin: MASS.shin / boxVolume(LEG_HALF),
};
/** Density of each part, in RAGDOLL_PARTS order. */
const PART_DENSITY = [
  DENSITY.trunk, DENSITY.head,
  DENSITY.upperArm, DENSITY.forearm, DENSITY.upperArm, DENSITY.forearm,
  DENSITY.thigh, DENSITY.shin, DENSITY.thigh, DENSITY.shin,
];

export interface RagdollOptions {
  root: Vec3;
  rotation?: Quat;
  velocity?: Vec3;
  /** 'plastic' (D-019): fixed joints that yield. 'ball': free, for A/B runs. */
  joints?: 'plastic' | 'ball';
  yieldForce?: number;
}

export interface Ragdoll {
  bodies: Body[];
  /** The 8 limb joints (shoulders, elbows, hips, knees); the neck is rigid. */
  limbJoints: Joint[];
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/** One part at a pose, in RAGDOLL_PARTS order (`k`). */
function addPart(solver: PileSolver, k: number, position: Vec3, rotation: Quat, velocity?: Vec3): Body {
  const shape = PART_SHAPES[k]!;
  const base = { position, rotation, density: PART_DENSITY[k]!, ...(velocity ? { velocity } : {}) };
  return shape.kind === 'box' ? solver.addBox({ halfExtents: shape.half, ...base }) : solver.addSphere({ radius: shape.radius, ...base });
}

/** Neck (rigid) and limb joints; `rest` is the turn each fixed joint holds (none: rotations equal). */
function addJoints(solver: PileSolver, bodies: Body[], options: { joints?: 'plastic' | 'ball'; yieldForce?: number }, rest?: (j: JointSpec) => Quat): Joint[] {
  const pair = (j: JointSpec): [Body, Body] => [bodies[j.a]!, bodies[j.b]!];
  const fixedRest = (j: JointSpec): { rest?: Quat } => (rest ? { rest: rest(j) } : {});
  solver.addJoint(...pair(NECK_JOINT), { kind: 'fixed', anchorA: NECK_JOINT.anchorA, anchorB: NECK_JOINT.anchorB, ...fixedRest(NECK_JOINT) });
  const plastic = (options.joints ?? 'plastic') === 'plastic';
  const yieldForce = options.yieldForce ?? PILE_DEFAULTS.yieldForce;
  return LIMB_JOINTS.map((j) =>
    solver.addJoint(...pair(j), plastic
      ? { kind: 'fixed', anchorA: j.anchorA, anchorB: j.anchorB, yieldForce, ...fixedRest(j) }
      : { kind: 'ball', anchorA: j.anchorA, anchorB: j.anchorB }));
}

export function addRagdoll(solver: PileSolver, options: RagdollOptions): Ragdoll {
  const rotation = options.rotation ?? [0, 0, 0, 1];
  _q.set(rotation[0], rotation[1], rotation[2], rotation[3]);
  const [rx, ry, rz] = options.root;
  // Local (upright) offset → world position.
  const at = (local: Vec3): Vec3 => {
    _v.set(local[0], local[1], local[2]).applyQuaternion(_q);
    return [rx + _v.x, ry + _v.y, rz + _v.z];
  };
  const bodies = PART_OFFSETS.map((offset, k) => addPart(solver, k, at(offset), rotation, options.velocity));
  return { bodies, limbJoints: addJoints(solver, bodies, options) };
}

export interface RebuildOptions {
  /** Raise every part by this (m): the shell's lift, clearing the columns left under it. */
  lift?: number;
  joints?: 'plastic' | 'ball';
  yieldForce?: number;
}

/**
 * M1.1e re-promotion: a ragdoll rebuilt at its frozen part poses (POSE_STRIDE
 * floats per part, RAGDOLL_PARTS order), at rest. three-avbd 0.3.0's fixed joints
 * hold the two rotations *equal* by default, which would pull a bent limb back
 * toward straight, so each fixed joint gets an explicit rest from the recorded
 * poses: the bend it had when it froze is its new straight. `Joint.bend` then
 * counts only bending after the rebuild.
 */
export function addRagdollAtPoses(solver: PileSolver, poses: Float32Array, options: RebuildOptions = {}): Ragdoll {
  if (poses.length !== PART_SHAPES.length * POSE_STRIDE) throw new Error(`addRagdollAtPoses: ${poses.length} floats for ${PART_SHAPES.length} parts`);
  const lift = options.lift ?? 0;
  const rotations: Quat[] = PART_SHAPES.map((_, k) => {
    const o = k * POSE_STRIDE + 3;
    const q = [poses[o]!, poses[o + 1]!, poses[o + 2]!, poses[o + 3]!];
    const l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1;
    return [q[0]! / l, q[1]! / l, q[2]! / l, q[3]! / l];
  });
  const bodies = PART_SHAPES.map((_, k) => {
    const o = k * POSE_STRIDE;
    return addPart(solver, k, [poses[o]!, poses[o + 1]! + lift, poses[o + 2]!], rotations[k]!);
  });
  return { bodies, limbJoints: addJoints(solver, bodies, options, (j) => restBetween(rotations[j.a]!, rotations[j.b]!)) };
}
