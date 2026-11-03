// Rapier hero → pile ragdoll (todo M1.5; physics/promotion.ts decides *when*,
// this module does the *how*). The posed constructor: the pile ragdoll is
// built at the hero's last Rapier part poses, each part with its own linear
// and angular velocity, then the caller removes the hero from Rapier.
//
// Why not addRagdoll: it rebuilds the upright pose from a root and gives every
// part the root's velocity, so a tumbling hero would lose its spin and its
// limbs' swing at the handoff. This builds the same bodies and joints (sizes,
// densities, anchors, the rigid neck, plastic limbs at yieldForce) from
// ragdollLayout.ts's plan. CONSOLIDATE LATER into avbd/ragdoll.ts as
// `addPosedRagdoll` (avbd/* was owned by another agent when this was written).
//
// Order matters: bodies are added trunk, head, then limbs, ten in a row, so a
// pile BodyMesh's box instances 9k..9k+8 and head instance k are pile ragdoll
// k (the gate's one-ink-ID-per-person mapping).

import { PILE_DEFAULTS, type Body, type Joint, type PileSolver } from '../avbd/solver.ts';
import { posedRagdollPlan, type PartState, type PosedRagdollPlan } from './ragdollLayout.ts';

export interface PosedRagdollOptions {
  /** 'plastic' (D-019): fixed joints that yield. 'ball': free, for A/B runs. */
  joints?: 'plastic' | 'ball';
  yieldForce?: number;
}

export interface PosedRagdoll {
  /** In RAGDOLL_PARTS order. */
  bodies: Body[];
  /** The 8 limb joints; the neck is rigid. */
  limbJoints: Joint[];
  plan: PosedRagdollPlan;
}

export function addPosedRagdoll(solver: PileSolver, parts: readonly PartState[], options: PosedRagdollOptions = {}): PosedRagdoll {
  const plan = posedRagdollPlan(parts, options.joints ?? 'plastic', options.yieldForce ?? PILE_DEFAULTS.yieldForce);
  const bodies = plan.bodies.map(({ part, position, rotation, velocity }) =>
    part.shape === 'sphere'
      ? solver.addSphere({ radius: part.radius, position, rotation, velocity, density: part.density })
      : solver.addBox({ halfExtents: part.half, position, rotation, velocity, density: part.density }),
  );
  // BoxDesc carries no spin; set it before the body's first step.
  plan.bodies.forEach((b, i) => solver.setBodyState(bodies[i]!, { angularVelocity: b.angularVelocity }));
  const joints = plan.joints.map((j) =>
    solver.addJoint(bodies[j.a]!, bodies[j.b]!, {
      kind: j.kind,
      anchorA: j.anchorA,
      anchorB: j.anchorB,
      ...(j.yieldForce !== undefined ? { yieldForce: j.yieldForce } : {}),
    }),
  );
  return { bodies, limbJoints: joints.slice(1), plan };
}
