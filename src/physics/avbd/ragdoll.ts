// Gray-box 10-part ragdoll for the pile until the M2 hero body (D-019, D-021).
// Sizes and masses are the webphysics factory's, so gate numbers stay comparable.
// Every part starts at the root's rotation, so a fixed joint's rest (rotations
// held equal) is this upright pose: plastic joints bend away from it for good.

import * as THREE from 'three';
import { PILE_DEFAULTS, type Body, type Joint, type PileSolver, type Quat, type Vec3 } from './solver';

export const TRUNK_HALF: Vec3 = [0.38, 0.64, 0.16];
export const ARM_HALF: Vec3 = [0.1, 0.28, 0.1];
export const LEG_HALF: Vec3 = [0.14, 0.38, 0.14];
export const HEAD_RADIUS = 0.22;
export const BODIES_PER_RAGDOLL = 10;
/** Part order in `Ragdoll.bodies`. */
export const RAGDOLL_PARTS = [
  'trunk', 'head',
  'leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm',
  'leftThigh', 'leftShin', 'rightThigh', 'rightShin',
] as const;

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

export function addRagdoll(solver: PileSolver, options: RagdollOptions): Ragdoll {
  const rotation = options.rotation ?? [0, 0, 0, 1];
  _q.set(rotation[0], rotation[1], rotation[2], rotation[3]);
  const [rx, ry, rz] = options.root;
  // Local (upright) offset → world position.
  const at = (local: Vec3): Vec3 => {
    _v.set(local[0], local[1], local[2]).applyQuaternion(_q);
    return [rx + _v.x, ry + _v.y, rz + _v.z];
  };
  const base = { rotation, ...(options.velocity ? { velocity: options.velocity } : {}) };
  const box = (half: Vec3, local: Vec3, density: number): Body => solver.addBox({ halfExtents: half, position: at(local), density, ...base });

  const shoulderY = TRUNK_HALF[1] * 0.58;
  const shoulderX = TRUNK_HALF[0] + 0.06;
  const hipY = -TRUNK_HALF[1] + 0.22;
  const hipX = 0.17;

  const trunk = box(TRUNK_HALF, [0, 0, 0], DENSITY.trunk);
  const head = solver.addSphere({ radius: HEAD_RADIUS, position: at([0, TRUNK_HALF[1] + HEAD_RADIUS, 0]), density: DENSITY.head, ...base });
  const arm = (side: number): [Body, Body] => [
    box(ARM_HALF, [side * shoulderX, shoulderY - ARM_HALF[1], 0], DENSITY.upperArm),
    box(ARM_HALF, [side * shoulderX, shoulderY - 3 * ARM_HALF[1], 0], DENSITY.forearm),
  ];
  const leg = (side: number): [Body, Body] => [
    box(LEG_HALF, [side * hipX, hipY - LEG_HALF[1], 0], DENSITY.thigh),
    box(LEG_HALF, [side * hipX, hipY - 3 * LEG_HALF[1], 0], DENSITY.shin),
  ];
  const [lUpper, lFore] = arm(-1);
  const [rUpper, rFore] = arm(1);
  const [lThigh, lShin] = leg(-1);
  const [rThigh, rShin] = leg(1);

  solver.addJoint(trunk, head, { kind: 'fixed', anchorA: [0, TRUNK_HALF[1], 0], anchorB: [0, -HEAD_RADIUS, 0] });
  const plastic = (options.joints ?? 'plastic') === 'plastic';
  const yieldForce = options.yieldForce ?? PILE_DEFAULTS.yieldForce;
  const limb = (a: Body, b: Body, anchorA: Vec3, anchorB: Vec3): Joint =>
    solver.addJoint(a, b, plastic ? { kind: 'fixed', anchorA, anchorB, yieldForce } : { kind: 'ball', anchorA, anchorB });
  const limbJoints = [
    limb(trunk, lUpper, [-shoulderX, shoulderY, 0], [0, ARM_HALF[1], 0]),
    limb(lUpper, lFore, [0, -ARM_HALF[1], 0], [0, ARM_HALF[1], 0]),
    limb(trunk, rUpper, [shoulderX, shoulderY, 0], [0, ARM_HALF[1], 0]),
    limb(rUpper, rFore, [0, -ARM_HALF[1], 0], [0, ARM_HALF[1], 0]),
    limb(trunk, lThigh, [-hipX, hipY, 0], [0, LEG_HALF[1], 0]),
    limb(lThigh, lShin, [0, -LEG_HALF[1], 0], [0, LEG_HALF[1], 0]),
    limb(trunk, rThigh, [hipX, hipY, 0], [0, LEG_HALF[1], 0]),
    limb(rThigh, rShin, [0, -LEG_HALF[1], 0], [0, LEG_HALF[1], 0]),
  ];
  return { bodies: [trunk, head, lUpper, lFore, rUpper, rFore, lThigh, lShin, rThigh, rShin], limbJoints };
}
