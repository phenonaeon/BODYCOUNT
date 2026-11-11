// BODYCOUNT pile solver — the only door into three-avbd (D-021).
// Everything outside src/physics/avbd talks to this module, never to three-avbd.

import type { WebGPURenderer } from 'three/webgpu';
import { BodyMesh, World, type Body, type BodyMeshOptions, type ContactEvent, type Joint } from 'three-avbd';

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type { Body, Joint };

/**
 * Pile defaults (D-021 spike, 2026-11-02): one step per 1/60 s settles a
 * 5k-body heap on three-avbd; the fork needed 4 substeps.
 */
export const PILE_DEFAULTS = {
  deltaTime: 1 / 60,
  iterations: 10,
  friction: 0.62,
  /**
   * D-019 flex as plastic joints: a limb holds its pose until this angular
   * force, then bends for good. 40 settled fully in the spike; 15 bends about
   * three times as far but leaves a restless tail. The look pass (M1.1c) sets it.
   */
  yieldForce: 40,
} as const;

export interface SolverOptions {
  maxBodies: number;
  gravity?: Vec3;
  deltaTime?: number;
  iterations?: number;
  /**
   * Contact events (`onContact`): pairs touching at once with a reporting body
   * (three-avbd default 8192). Sizes the GPU pair sets the per-step pass clears.
   */
  maxContactPairs?: number;
  /** Contact events kept between readbacks, more are dropped (default 4096); every readback copies all of them (48 B each). */
  maxContactEvents?: number;
}

/**
 * Two pile bodies starting ('begin') or stopping ('end') touching, one of them
 * reporting contacts (`reportContacts`). A begin carries where (the contact
 * points' average), the normal (b towards a) and the normal impulse of the step
 * they met in (N·s, about mass × closing speed). `step` is the solver step it
 * happened in: `step × deltaTime` is its sim time.
 */
export type PileContact = ContactEvent;

export interface SolverTuning {
  iterations?: number;
  deltaTime?: number;
}

/** One body as of the last readback. */
export interface BodyReadback {
  body: Body;
  position: Vec3;
  rotation: Quat;
  velocity: Vec3;
  angularVelocity: Vec3;
}

export interface BoxDesc {
  halfExtents: Vec3;
  position: Vec3;
  rotation?: Quat;
  velocity?: Vec3;
  /** kg/m³; ignored when fixed. */
  density?: number;
  friction?: number;
  fixed?: boolean;
}

export interface SphereDesc extends Omit<BoxDesc, 'halfExtents'> {
  radius: number;
}

export interface JointDesc {
  anchorA: Vec3;
  anchorB: Vec3;
  /** 'ball' turns freely; 'fixed' holds the turn the bodies were made with. */
  kind: 'ball' | 'fixed';
  /** Fixed joints only: bend for good past this angular force (D-019). */
  yieldForce?: number;
  /**
   * Fixed joints only: the turn to hold, b's rotation in a's frame (a⁻¹·b). None:
   * the two rotations are held equal. A ragdoll rebuilt from a bent pose needs it.
   */
  rest?: Quat;
}

/** One step's GPU cost by phase and the solver state behind it (`PileSolver.profileStep`). */
export interface StepProfile {
  /** GPU ms: total, collision, adjacency, coloring, solve; null without timestamp-query. */
  phases: Record<string, number> | null;
  bodies: number;
  joints: number;
  colorCap: number;
  cellSize: number;
  largeBodies: number;
  pairCapacity: number;
  /** The last step's counts: colours in use, colouring clashes, pairs, manifolds, contacts. */
  counters: StepCounters;
}

export interface StepCounters {
  colors: number;
  clashes: number;
  pairs: number;
  manifolds: number;
  contacts: number;
  overflow: number;
}

interface GpuSolverInternals {
  timing: unknown;
  profileNextStep(callback: (profile: Record<string, number>) => void): void;
  bodyCount: number;
  jointCount: number;
  colorCap: number;
  cellSize: number;
  largeCount: number;
  pairCapacity: number;
  readCounters(): Promise<StepCounters>;
}

export class PileSolver {
  /** A contact poll in flight (pollContacts). */
  private polling: Promise<void> | null = null;

  private constructor(private readonly world: World) {}

  static async create(renderer: WebGPURenderer, options: SolverOptions): Promise<PileSolver> {
    const world = await World.create({
      renderer,
      maxBodies: options.maxBodies,
      gravity: options.gravity ?? [0, -9.81, 0],
      dt: options.deltaTime ?? PILE_DEFAULTS.deltaTime,
      iterations: options.iterations ?? PILE_DEFAULTS.iterations,
      ...(options.maxContactPairs !== undefined ? { maxContactPairs: options.maxContactPairs } : {}),
      ...(options.maxContactEvents !== undefined ? { maxContactEvents: options.maxContactEvents } : {}),
    });
    return new PileSolver(world);
  }

  get device(): GPUDevice {
    return this.world.device;
  }

  get bodyCount(): number {
    return this.world.bodies.length;
  }

  get bodies(): Body[] {
    return this.world.bodies;
  }

  get deltaTime(): number {
    return this.world.dt;
  }

  addBox(desc: BoxDesc): Body {
    const body = this.world.addBox({
      size: [desc.halfExtents[0] * 2, desc.halfExtents[1] * 2, desc.halfExtents[2] * 2],
      position: desc.position,
      ...(desc.rotation ? { rotation: desc.rotation } : {}),
      ...(desc.velocity ? { velocity: desc.velocity } : {}),
      ...(desc.density !== undefined ? { density: desc.density } : {}),
      friction: desc.friction ?? PILE_DEFAULTS.friction,
      fixed: desc.fixed ?? false,
    });
    if (!body) throw new Error(`pile solver full (${this.world.maxBodies} bodies)`);
    return body;
  }

  addSphere(desc: SphereDesc): Body {
    const body = this.world.addSphere({
      radius: desc.radius,
      position: desc.position,
      ...(desc.rotation ? { rotation: desc.rotation } : {}),
      ...(desc.velocity ? { velocity: desc.velocity } : {}),
      ...(desc.density !== undefined ? { density: desc.density } : {}),
      friction: desc.friction ?? PILE_DEFAULTS.friction,
      fixed: desc.fixed ?? false,
    });
    if (!body) throw new Error(`pile solver full (${this.world.maxBodies} bodies)`);
    return body;
  }

  /** Joined bodies never collide with each other. */
  addJoint(a: Body, b: Body, desc: JointDesc): Joint {
    return this.world.addJoint(a, b, {
      anchorA: desc.anchorA,
      anchorB: desc.anchorB,
      type: desc.kind,
      ...(desc.kind === 'fixed' && desc.yieldForce !== undefined ? { yieldForce: desc.yieldForce } : {}),
      ...(desc.kind === 'fixed' && desc.rest ? { rest: desc.rest } : {}),
    });
  }

  /** Advances one fixed step of `deltaTime`. */
  step(): void {
    this.world.step();
  }

  /** Sets a body moving (or moves it) from the next step. */
  setBodyState(body: Body, state: { position?: Vec3; velocity?: Vec3; angularVelocity?: Vec3 }): void {
    body.set(state);
  }

  /**
   * Freeze tier (M1.1d): pins bodies where they are, with zero velocity. Fixed
   * bodies leave three-avbd's graph colouring, so they cost nothing in the
   * iterative solve, but they stay colliders for what lands on them. Broadphase
   * still sees them (M1.1e's heightfield takes them out of the solver entirely).
   * 0.3.0 pins at the *last-read* pose: call this straight after `read()`, before
   * any step, or a body jumps back by what it moved since. Never use 0.4's
   * `setEnabled(false)` for this; it keeps dispatch at the slot high-water mark.
   */
  freeze(bodies: readonly Body[]): void {
    for (const b of bodies) b.setFixed(true);
  }

  /**
   * Active shell (M1.1e): takes bodies out of the world, with their joints. Their
   * slots go on three-avbd's free list and later adds reuse them (newest first),
   * so dispatch tracks the peak number of bodies alive at once.
   */
  remove(bodies: readonly Body[]): void {
    for (const b of bodies) b.remove();
  }

  /** Teleports a fixed body (a shell slab) to `position`, unturned and at rest; its contacts start afresh. */
  place(body: Body, position: Vec3): void {
    body.set({ position, rotation: [0, 0, 0, 1], velocity: [0, 0, 0], angularVelocity: [0, 0, 0] });
  }

  /**
   * Contact events (M2 audio: the witness bench's landings). `bodies` report
   * their begins and ends from the next step, until turned off. Cost, from
   * three-avbd 0.3.0's contacts.ts: while any body reports, every step adds a
   * compute pass over the step's contact pairs (most exit on two flag reads)
   * and one over the pair sets, plus a small submit; nothing while none does.
   * Events reach `onContact` only when a readback lands (`read` or
   * `pollContacts`). Keep the reporting set small: its touching pairs must fit
   * maxContactPairs, and events between readbacks maxContactEvents.
   */
  reportContacts(bodies: readonly Body[], on: boolean): void {
    for (const b of bodies) if (b.alive) b.reportContacts = on;
  }

  /** Called with each contact event, in step order, as readbacks land. Returns an unsubscribe. */
  onContact(listener: (event: PileContact) => void): () => void {
    return this.world.onContact(listener);
  }

  /** Contact events lost for want of room between readbacks (maxContactEvents). */
  get droppedContactEvents(): number {
    return this.world.droppedContactEvents;
  }

  /** Steps taken so far (a contact event's `step` counts the same way). */
  get stepCount(): number {
    return this.world.stepCount;
  }

  /**
   * Delivers pending contact events without reading any body. It still copies
   * the whole event buffer (maxContactEvents × 48 B) and, when any joint can
   * yield or break (the pile's plastic joints), every joint record (160 B
   * each): three-avbd reads joints with every readback. Never overlaps `read`:
   * a full read waits for a poll in flight, and a poll during a full read
   * shares it.
   */
  pollContacts(): Promise<void> {
    const poll = this.polling ?? this.world.read([]).finally(() => {
      this.polling = null;
    });
    this.polling = poll;
    return poll;
  }

  /** GPU→CPU readback of every non-fixed body; slow, for instrumentation only. */
  async read(): Promise<BodyReadback[]> {
    // A contact poll in flight is a read of no bodies: three-avbd would hand
    // this call its promise, and the poses would be stale (freeze pins at them).
    while (this.polling) await this.polling;
    await this.world.read();
    return this.world.bodies.filter((b) => !b.fixed).map((body) => ({
      body,
      position: body.position,
      rotation: body.rotation,
      velocity: body.velocity,
      angularVelocity: body.angularVelocity,
    }));
  }

  /**
   * GPU ms per phase of the next step (needs `timestamp-query`; null without it), with
   * the broadphase and colouring state that set that step's cost. Instrumentation only.
   */
  async profileStep(): Promise<StepProfile> {
    // three-avbd 0.3.0 keeps these on its internal GPU solver; no public API.
    const gpu = (this.world as unknown as { solver: GpuSolverInternals }).solver;
    const phases = await new Promise<Record<string, number> | null>((resolve) => {
      if (!gpu.timing) return resolve(null);
      gpu.profileNextStep(resolve);
      this.world.step();
    });
    return {
      phases,
      bodies: gpu.bodyCount,
      joints: gpu.jointCount,
      colorCap: gpu.colorCap,
      cellSize: gpu.cellSize,
      largeBodies: gpu.largeCount,
      pairCapacity: gpu.pairCapacity,
      counters: await gpu.readCounters(),
    };
  }

  /** Reads the joints (Joint.bend and Joint.force become fresh). Instrumentation only. */
  readJoints(): Promise<void> {
    return this.world.readJoints();
  }

  /** Instanced mesh drawn straight from the solver's body buffer (zero copy). */
  createMesh(options: BodyMeshOptions): BodyMesh {
    return new BodyMesh(this.world, options);
  }

  tune(t: SolverTuning): Required<SolverTuning> {
    if (t.iterations !== undefined) this.world.iterations = t.iterations;
    if (t.deltaTime !== undefined) this.world.dt = t.deltaTime;
    return { iterations: this.world.iterations, deltaTime: this.world.dt };
  }

  destroy(): void {
    this.world.destroy();
  }
}
