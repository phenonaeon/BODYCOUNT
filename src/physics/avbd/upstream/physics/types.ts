export type AvbdBodySolveMode =
  | 'colored'
  | 'serial';

export type JointType =
  | 'spherical'
  | 'fixed';

export type RigidShapeType =
  | 'box'
  | 'sphere';

export interface SpringDesc {
  bodyA: number | null; // null = anchored to world-space anchorA
  bodyB: number;
  anchorA: [number, number, number];
  anchorB: [number, number, number];
  stiffness?: number | undefined;
  restLength?: number | undefined;
  disableCollision?: boolean | undefined;
}

export interface PhysicsConfig {
  maxBodies: number;
  gravity: [number, number, number];
  substeps: number;
  deltaTime: number;
  pairManifoldSlots?: number;
  solverIterations?: number;
  pairSolveColorCount?: number;
  avbdPairSweeps?: number;
  avbdDualUpdateBeta?: number;
  avbdRegularizationAlpha?: number;
  avbdPenaltyDecayGamma?: number;
  avbdBodySolveMode?: AvbdBodySolveMode;
  avbdFriction?: number;
  maxFixedStepsPerFrame?: number;
  maxPairsPerBodyBroadphase?: number;
  maxContactsPerBodySolver?: number;
  haltOnBroadphaseFallbackOverflow?: boolean;
  enableBvhBuild?: boolean;
  bvhBuildOnce?: boolean;
  bvhRebuildIntervalFrames?: number;
  bvhWaitForGpuCompletion?: boolean;
  /** BODYCOUNT island sleep (gpu/sleep.ts). */
  enableSleep?: boolean | undefined;
  sleepRadius?: number | undefined;
  sleepAngle?: number | undefined;
  sleepTime?: number | undefined;
  sleepWakeSpeed?: number | undefined;
  sleepWakeHops?: number | undefined;
  /** BODYCOUNT D-019 exponential velocity damping, per second. */
  linearDamping?: number | undefined;
  angularDamping?: number | undefined;
}

type CommonRigidBodyDesc = {
  position: [number, number, number];
  quaternion?: [number, number, number, number] | undefined;
  linearVelocity?: [number, number, number] | undefined;
  angularVelocity?: [number, number, number] | undefined;
  lockRotation?: boolean;
  mass: number; // 0 = static
  friction?: number; // default 1.0; pair friction mixes as sqrt(fA * fB)
  collisionGroup?: number; // 8-bit group bitfield, default 0x01
  collisionMask?: number; // 8-bit mask bitfield, default 0xff
};

export type BoxBodyDesc = CommonRigidBodyDesc & {
  shapeType?: 'box';
  halfExtents: [number, number, number];
};

export type SphereBodyDesc = CommonRigidBodyDesc & {
  shapeType: 'sphere';
  radius: number;
};

export type RigidBodyDesc =
  | BoxBodyDesc
  | SphereBodyDesc;

/**
 * BODYCOUNT D-019 joint limits, in radians, relative to the rest pose at joint
 * creation. Swing is measured in body B's local X (u) and Z (v) about its
 * local Y limb axis; twist is rotation about that axis. Beyond the limit a
 * one-sided penalty of `stiffness` pushes back (a soft stop, not a wall).
 */
export interface JointLimits {
  swingCenter?: [number, number] | undefined;
  swingHalf: [number, number];
  twistCenter?: number | undefined;
  twistHalf: number;
  stiffness?: number | undefined;
}

export interface JointDesc {
  type: JointType;
  bodyA: number | null; // null = anchored to world-space anchorA
  bodyB: number;
  anchorA: [number, number, number];
  anchorB: [number, number, number];
  stiffness?: number;
  disableCollision?: boolean;
  limits?: JointLimits | undefined;
}

export interface PhysicsStats {
  bodyCount: number;
  frameCount: number;
  totalMs: number;
  integrationMs: number;
  broadPhaseMs: number;
  solverMs: number;
  velocityUpdateMs: number;
  broadPhaseReady: boolean;
  candidatePairsEnabled: boolean;
  pairDispatchTruncated: boolean;
}
