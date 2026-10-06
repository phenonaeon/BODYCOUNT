// D-019 joint character: "a visceral play on how flexible the morals were
// that led there." Every range is the anatomical one widened by UNCANNY_EXCESS,
// so limbs fold a little further than a body should, then meet a soft stop.
//
// Angles are radians relative to the gray-box ragdoll's standing spawn pose
// (upstream ragdollFactory), measured in the child segment's local frame:
// u = local X (flex/extend), v = local Z (sideways), twist about local Y (the
// limb axis). Hinge joints get offset centres so the excess shows up as
// hyperextension, not as sideways bending.

import type { JointLimits } from './upstream/physics/types';

/** D-019: +15-30 degrees past anatomical. 0.35 rad is ~20 degrees. */
export const UNCANNY_EXCESS = 0.35;

const widen = (halfU: number, halfV: number, twistHalf: number, centerU = 0): JointLimits => ({
  swingCenter: [centerU, 0],
  swingHalf: [halfU + UNCANNY_EXCESS, halfV + UNCANNY_EXCESS],
  twistHalf: twistHalf + UNCANNY_EXCESS,
});

export interface RagdollJointLimits {
  shoulder: JointLimits;
  elbow: JointLimits;
  hip: JointLimits;
  knee: JointLimits;
}

export const D019_RAGDOLL_LIMITS: RagdollJointLimits = {
  // Ball joint with a wide cone.
  shoulder: widen(1.6, 1.6, 1.0),
  // Spawn rest is bent -0.46 rad; anatomical 0 (straight) to -2.5 flexed.
  elbow: widen(1.25, 0.1, 0.6, -0.79),
  // Spawn rest -0.14; anatomical +0.35 extension to -2.1 flexion; ±0.8 abduction.
  hip: widen(1.225, 0.8, 0.6, -0.735),
  // Spawn rest +0.38; anatomical 0 (straight) to +2.4 flexed.
  knee: widen(1.2, 0.1, 0.3, 0.82),
};
