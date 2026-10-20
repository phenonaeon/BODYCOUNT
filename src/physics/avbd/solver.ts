// BODYCOUNT pile solver — the only door into the vendored AVBD engine.
// Everything outside src/physics/avbd talks to this module, never to upstream/.

import type { StorageBufferAttribute, WebGPURenderer } from 'three/webgpu';
import { REQUESTED_MAX_STORAGE_BUFFERS_PER_SHADER_STAGE } from './upstream/gpuLimits';
import { AVBD_FRICTION_STATIC } from './upstream/physics/avbdParams';
import { PhysicsEngine, type RigidBodyReadbackState } from './upstream/physics/PhysicsEngine';
import type { PhysicsStats, RigidBodyDesc } from './upstream/physics/types';

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type { RigidBodyDesc, RigidBodyReadbackState, PhysicsStats };
/** Gray-box 10-part box/sphere ragdolls until the M2 hero body model lands. */
export { createRagdollFactory } from './upstream/scene/ragdollFactory';
export { D019_RAGDOLL_LIMITS, UNCANNY_EXCESS, type RagdollJointLimits } from './ragdollLimits';
export type { JointLimits } from './upstream/physics/types';

/**
 * Pile defaults. The first three are D-014 gate findings: the upstream
 * reference (substeps 1, budgets 24/40) never converges a 5k-body heap.
 * The AVBD constants are the paper-reference values upstream shipped.
 */
export const PILE_DEFAULTS = {
  substeps: 4,
  maxPairsPerBodyBroadphase: 64,
  maxContactsPerBodySolver: 96,
  solverIterations: 10,
  pairManifoldSlots: 8,
  avbdPairSweeps: 1,
  avbdDualUpdateBeta: 10000,
  avbdRegularizationAlpha: 0.95,
  avbdPenaltyDecayGamma: 0.99,
  avbdPenaltyFloor: 1.0,
  deltaTime: 1 / 60,
  // Island sleep (D-017, gpu/sleep.ts): displacement-judged, ripple wake.
  sleep: true,
  sleepRadius: 0.02,
  sleepAngle: 0.05,
  sleepTime: 0.5,
  sleepWakeSpeed: 1.0,
  sleepWakeHops: 3,
  // D-019 weight: exponential damping per second, applied when velocities are
  // finalized. Angular is heavy (half-life ~0.23 s) so limbs stop swinging;
  // linear stays light because it also brakes free fall (terminal speed is
  // g / linearDamping), and a floaty fall reads as anything but mass arriving.
  linearDamping: 0.3,
  angularDamping: 3.0,
} as const;

export interface SolverOptions {
  maxBodies: number;
  gravity?: Vec3;
  substeps?: number;
  solverIterations?: number;
  maxPairsPerBodyBroadphase?: number;
  maxContactsPerBodySolver?: number;
  friction?: number;
  sleep?: boolean;
  linearDamping?: number;
  angularDamping?: number;
}

export interface SolverTuning {
  substeps?: number;
  solverIterations?: number;
  pairSweeps?: number;
  friction?: number;
  sleep?: boolean;
  linearDamping?: number;
  angularDamping?: number;
}

/**
 * The solver's compute passes bind more storage buffers per stage than the
 * WebGPU default (8). The renderer must be built on a device from here.
 */
export async function requestSolverDevice(): Promise<GPUDevice> {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('WebGPU adapter unavailable');
  const available = adapter.limits.maxStorageBuffersPerShaderStage;
  if (available < REQUESTED_MAX_STORAGE_BUFFERS_PER_SHADER_STAGE) {
    throw new Error(
      `Pile solver needs ${REQUESTED_MAX_STORAGE_BUFFERS_PER_SHADER_STAGE} storage buffers per shader stage; adapter offers ${available}.`,
    );
  }
  const requiredFeatures: GPUFeatureName[] = [];
  if (adapter.features.has('timestamp-query')) requiredFeatures.push('timestamp-query');
  // The LBVH builder's radix sort has a much faster subgroup path.
  if (adapter.features.has('subgroups')) requiredFeatures.push('subgroups');
  return adapter.requestDevice({
    requiredFeatures,
    requiredLimits: {
      maxBufferSize: adapter.limits.maxBufferSize,
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxStorageBuffersPerShaderStage: REQUESTED_MAX_STORAGE_BUFFERS_PER_SHADER_STAGE,
    },
  });
}

export class PileSolver {
  /** Escape hatch for dev harnesses and upstream scene helpers. App code must not use it. */
  readonly engine: PhysicsEngine;
  private sleeping: boolean;

  constructor(device: GPUDevice, options: SolverOptions) {
    const friction = options.friction ?? AVBD_FRICTION_STATIC;
    this.engine = new PhysicsEngine(device, {
      maxBodies: options.maxBodies,
      gravity: options.gravity ?? [0, -9.81, 0],
      substeps: options.substeps ?? PILE_DEFAULTS.substeps,
      deltaTime: PILE_DEFAULTS.deltaTime,
      pairManifoldSlots: PILE_DEFAULTS.pairManifoldSlots,
      solverIterations: options.solverIterations ?? PILE_DEFAULTS.solverIterations,
      maxPairsPerBodyBroadphase: options.maxPairsPerBodyBroadphase ?? PILE_DEFAULTS.maxPairsPerBodyBroadphase,
      maxContactsPerBodySolver: options.maxContactsPerBodySolver ?? PILE_DEFAULTS.maxContactsPerBodySolver,
      avbdPairSweeps: PILE_DEFAULTS.avbdPairSweeps,
      avbdDualUpdateBeta: PILE_DEFAULTS.avbdDualUpdateBeta,
      avbdRegularizationAlpha: PILE_DEFAULTS.avbdRegularizationAlpha,
      avbdPenaltyDecayGamma: PILE_DEFAULTS.avbdPenaltyDecayGamma,
      avbdBodySolveMode: 'colored',
      avbdFriction: friction,
      maxFixedStepsPerFrame: 1,
      enableBvhBuild: true,
      bvhBuildOnce: false,
      bvhRebuildIntervalFrames: 1,
      bvhWaitForGpuCompletion: false,
      enableSleep: options.sleep ?? PILE_DEFAULTS.sleep,
      sleepRadius: PILE_DEFAULTS.sleepRadius,
      sleepAngle: PILE_DEFAULTS.sleepAngle,
      sleepTime: PILE_DEFAULTS.sleepTime,
      sleepWakeSpeed: PILE_DEFAULTS.sleepWakeSpeed,
      sleepWakeHops: PILE_DEFAULTS.sleepWakeHops,
      linearDamping: options.linearDamping ?? PILE_DEFAULTS.linearDamping,
      angularDamping: options.angularDamping ?? PILE_DEFAULTS.angularDamping,
    });
    this.sleeping = options.sleep ?? PILE_DEFAULTS.sleep;
    this.engine.setAvbdPenaltyFloor(PILE_DEFAULTS.avbdPenaltyFloor);
    // D-014 hazard: enabling this destabilises settled piles.
    this.engine.setAvbdPreventPenetratingNormalDropout(false);
  }

  get bodyCount(): number {
    return this.engine.getBodyCount();
  }

  get stats(): Readonly<PhysicsStats> {
    return this.engine.stats;
  }

  get deltaTime(): number {
    return this.engine.config.deltaTime;
  }

  addBody(desc: RigidBodyDesc): number {
    return this.engine.addBody(desc);
  }

  /** Hard joints by default; D-019 joint limits arrive in M1.1. */
  addJoint(
    kind: 'spherical' | 'fixed',
    bodyA: number | null,
    bodyB: number,
    anchorA: Vec3,
    anchorB: Vec3,
    stiffness = Number.POSITIVE_INFINITY,
  ): number {
    return kind === 'spherical'
      ? this.engine.addSphericalJoint(bodyA, bodyB, anchorA, anchorB, stiffness, true)
      : this.engine.addFixedJoint(bodyA, bodyB, anchorA, anchorB, stiffness, true);
  }

  /** Advances one fixed step of `deltaTime`. */
  step(renderer: WebGPURenderer): void {
    this.engine.step(this.engine.config.deltaTime, renderer);
  }

  setBodyState(body: number, position: Vec3, linearVelocity?: Vec3, angularVelocity?: Vec3): void {
    this.engine.setBodyPose(body, position, undefined, linearVelocity, angularVelocity);
  }

  /** Zero-copy GPU buffers (vec4 per body) for instanced rendering. Null until first step. */
  getRenderBuffers(): { positions: StorageBufferAttribute; quaternions: StorageBufferAttribute } | null {
    return this.engine.getRenderBuffers();
  }

  /** GPU→CPU readback; slow, for instrumentation only. */
  readStates(renderer: WebGPURenderer): Promise<RigidBodyReadbackState[] | null> {
    return this.engine.readRigidBodyStatesAsync(renderer);
  }

  /** Per-body asleep flags (1 = asleep) from a GPU readback. Instrumentation only. */
  readSleepFlags(renderer: WebGPURenderer): Promise<Uint8Array | null> {
    return this.engine.readSleepFlagsAsync(renderer);
  }

  /** Raw sleep buffer, 12 floats per body: anchor xyz + quiet time, anchor quat, wake + asleep. */
  readSleepData(renderer: WebGPURenderer): Promise<Float32Array | null> {
    return this.engine.readSleepDataAsync(renderer);
  }

  tune(t: SolverTuning): Required<SolverTuning> {
    if (t.sleep !== undefined) {
      this.sleeping = t.sleep;
      this.engine.setSleepEnabled(t.sleep);
    }
    if (t.substeps !== undefined) this.engine.setSubsteps(t.substeps);
    if (t.solverIterations !== undefined) this.engine.setSolverIterations(t.solverIterations);
    if (t.pairSweeps !== undefined) this.engine.setAvbdPairSweeps(t.pairSweeps);
    if (t.friction !== undefined) this.engine.setAvbdFriction(t.friction);
    if (t.linearDamping !== undefined || t.angularDamping !== undefined) {
      const d = this.engine.getDamping();
      this.engine.setDamping(t.linearDamping ?? d.linear, t.angularDamping ?? d.angular);
    }
    const damping = this.engine.getDamping();
    return {
      substeps: this.engine.getSubsteps(),
      solverIterations: this.engine.getSolverIterations(),
      pairSweeps: this.engine.getAvbdPairSweeps(),
      friction: this.engine.getAvbdFriction(),
      sleep: this.sleeping,
      linearDamping: damping.linear,
      angularDamping: damping.angular,
    };
  }
}
