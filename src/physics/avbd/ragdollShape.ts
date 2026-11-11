// The gray-box ragdoll's geometry, apart from the solver (D-019, D-021): part shapes,
// upright part offsets and joint anchors. No imports, so the pure pile code
// (src/physics/pile/) and its node tests read the same numbers ragdoll.ts builds from.
// Sizes and masses are the webphysics factory's, so gate numbers stay comparable.

export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export const TRUNK_HALF: V3 = [0.38, 0.64, 0.16];
export const ARM_HALF: V3 = [0.1, 0.28, 0.1];
export const LEG_HALF: V3 = [0.14, 0.38, 0.14];
export const HEAD_RADIUS = 0.22;
/** kg per part (the webphysics factory's): 8.15 kg in all. */
export const MASS = { trunk: 2.85, head: 0.6, upperArm: 0.45, forearm: 0.38, thigh: 0.82, shin: 0.7 } as const;
export const BODIES_PER_RAGDOLL = 10;
/** Part order in `Ragdoll.bodies` and in a frozen record's poses. */
export const RAGDOLL_PARTS = [
  'trunk', 'head',
  'leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm',
  'leftThigh', 'leftShin', 'rightThigh', 'rightShin',
] as const;

export type PartShape = { kind: 'box'; half: V3 } | { kind: 'sphere'; radius: number };

const ARM: PartShape = { kind: 'box', half: ARM_HALF };
const LEG: PartShape = { kind: 'box', half: LEG_HALF };
/** Collision shape of each part, in RAGDOLL_PARTS order. */
export const PART_SHAPES: readonly PartShape[] = [
  { kind: 'box', half: TRUNK_HALF }, { kind: 'sphere', radius: HEAD_RADIUS },
  ARM, ARM, ARM, ARM,
  LEG, LEG, LEG, LEG,
];

/** Bounding-sphere radius of a part (a box's half-diagonal, as three-avbd measures it). */
export const partRadius = (s: PartShape): number => (s.kind === 'sphere' ? s.radius : Math.hypot(s.half[0], s.half[1], s.half[2]));

const SHOULDER_Y = TRUNK_HALF[1] * 0.58;
const SHOULDER_X = TRUNK_HALF[0] + 0.06;
const HIP_Y = -TRUNK_HALF[1] + 0.22;
const HIP_X = 0.17;

/** Part centres in the upright pose, relative to the trunk centre, in RAGDOLL_PARTS order. */
export const PART_OFFSETS: readonly V3[] = [
  [0, 0, 0],
  [0, TRUNK_HALF[1] + HEAD_RADIUS, 0],
  [-SHOULDER_X, SHOULDER_Y - ARM_HALF[1], 0],
  [-SHOULDER_X, SHOULDER_Y - 3 * ARM_HALF[1], 0],
  [SHOULDER_X, SHOULDER_Y - ARM_HALF[1], 0],
  [SHOULDER_X, SHOULDER_Y - 3 * ARM_HALF[1], 0],
  [-HIP_X, HIP_Y - LEG_HALF[1], 0],
  [-HIP_X, HIP_Y - 3 * LEG_HALF[1], 0],
  [HIP_X, HIP_Y - LEG_HALF[1], 0],
  [HIP_X, HIP_Y - 3 * LEG_HALF[1], 0],
];

/** A joint between parts `a` and `b` (RAGDOLL_PARTS indices), anchors in each part's own frame. */
export interface JointSpec {
  a: number;
  b: number;
  anchorA: V3;
  anchorB: V3;
}

/** The neck: rigid, never yields. */
export const NECK_JOINT: JointSpec = { a: 0, b: 1, anchorA: [0, TRUNK_HALF[1], 0], anchorB: [0, -HEAD_RADIUS, 0] };

/** The 8 limb joints (shoulders, elbows, hips, knees), in `Ragdoll.limbJoints` order. */
export const LIMB_JOINTS: readonly JointSpec[] = [
  { a: 0, b: 2, anchorA: [-SHOULDER_X, SHOULDER_Y, 0], anchorB: [0, ARM_HALF[1], 0] },
  { a: 2, b: 3, anchorA: [0, -ARM_HALF[1], 0], anchorB: [0, ARM_HALF[1], 0] },
  { a: 0, b: 4, anchorA: [SHOULDER_X, SHOULDER_Y, 0], anchorB: [0, ARM_HALF[1], 0] },
  { a: 4, b: 5, anchorA: [0, -ARM_HALF[1], 0], anchorB: [0, ARM_HALF[1], 0] },
  { a: 0, b: 6, anchorA: [-HIP_X, HIP_Y, 0], anchorB: [0, LEG_HALF[1], 0] },
  { a: 6, b: 7, anchorA: [0, -LEG_HALF[1], 0], anchorB: [0, LEG_HALF[1], 0] },
  { a: 0, b: 8, anchorA: [HIP_X, HIP_Y, 0], anchorB: [0, LEG_HALF[1], 0] },
  { a: 8, b: 9, anchorA: [0, -LEG_HALF[1], 0], anchorB: [0, LEG_HALF[1], 0] },
];

/**
 * The turn a fixed joint must hold to keep two parts as they are: b's rotation in
 * a's frame, a⁻¹·b (x, y, z, w; unit quaternions in). three-avbd 0.3.0's fixed
 * joints hold the two rotations *equal* unless given this `rest`, so a ragdoll
 * rebuilt from a bent pose needs it or its limbs pull back toward straight.
 */
export function restBetween(a: ArrayLike<number>, b: ArrayLike<number>): Q4 {
  const ax = -(a[0] ?? 0), ay = -(a[1] ?? 0), az = -(a[2] ?? 0), aw = a[3] ?? 1;
  const bx = b[0] ?? 0, by = b[1] ?? 0, bz = b[2] ?? 0, bw = b[3] ?? 1;
  const q: Q4 = [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
