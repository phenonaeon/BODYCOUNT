// Rapier world for hero ragdolls in flight (todo M1.5; D-017 item 3, which
// D-021 keeps; ARCHITECTURE physics/). The only module that talks to
// @dimforge/rapier3d-compat, so an API change breaks one small file.
//
// FRAME. The witness stage's local frame (scenes/witness/stage.ts): metres,
// +Y up, gravity along -Y, ground plane at y = 0. The pile solver uses the
// same frame, so a handoff copies state across with no transform.
//
// WHAT RAPIER SEES. The ground and the heroes in flight, nothing else. The
// pile lives in the GPU solver and Rapier never sees it (promotion.ts hands a
// hero off before it reaches the pile). Collision groups let a hero touch only
// the ground: not itself (the gray-box arms overlap the trunk by 4 cm, as in
// the pile, where joined bodies skip collision) and not other heroes (rare in
// flight, and a mid-air pile-up would be a second, invisible physics).
//
// THE HERO RAGDOLL. Ten bodies with ragdoll.ts's sizes and masses
// (ragdollLayout.ts mirrors them), joined at ragdoll.ts's anchors.
// - 'fixed' (default): Rapier fixed joints with identity frames hold every
//   part turned like the trunk, which is exactly the rest a three-avbd fixed
//   joint holds. The hero flies near-rigid and hands off with no pose pop.
// - 'ball': spherical limb joints (the neck stays fixed). Limbs swing in the
//   air; see ragdollLayout.ts on what the pile's joints do with that pose.
// Zero damping (ballistic.ts: D-019's damping is a pile property), no sleep,
// and CCD on (launches reach 20 m/s, 0.33 m per step).
//
// CONTACT. A hero's colliders report collision events. A contact counts once
// the hero has flown `contactGraceS`: it launches standing, feet on the
// ground, so its first steps may still touch it.
//
// API notes (rapier.js 0.19 source read for this; the package is 0.20.0):
// World(gravity), world.timestep, RigidBodyDesc.dynamic()/fixed() with
// setTranslation(x, y, z), setRotation({x,y,z,w}), setLinvel(x, y, z),
// setAngvel({x,y,z}), setCanSleep, setCcdEnabled; ColliderDesc.cuboid/ball,
// setMass, setFriction, setCollisionGroups (16-bit memberships << 16 | filter),
// setActiveEvents; JointData.fixed(a1, frame1, a2, frame2) /
// spherical(a1, a2); createImpulseJoint(data, b1, b2, wakeUp);
// EventQueue(autoDrain).drainCollisionEvents((h1, h2, started) => ...);
// removeRigidBody also removes its colliders and joints.

import RAPIER from '@dimforge/rapier3d-compat';
import type { EventQueue, RigidBody, World } from '@dimforge/rapier3d-compat';
import { JOINTS, PARTS, partFromRapier, type PartState } from './ragdollLayout.ts';

export const HERO_WORLD_DEFAULTS = {
  dt: 1 / 60,
  gravity: 9.81,
  /** As the pile's (PILE_DEFAULTS.friction). */
  friction: 0.62,
  /** Seconds after launch before a ground contact counts. */
  contactGraceS: 0.25,
  joints: 'fixed' as 'fixed' | 'ball',
};

export type HeroWorldOptions = Partial<typeof HERO_WORLD_DEFAULTS>;

const GROUND_GROUP = 0x0001;
const HERO_GROUP = 0x0002;
const groups = (member: number, filter: number): number => ((member & 0xffff) << 16) | (filter & 0xffff);
const GROUND_GROUPS = groups(GROUND_GROUP, HERO_GROUP);
const HERO_GROUPS = groups(HERO_GROUP, GROUND_GROUP);
const FRAME = { x: 0, y: 0, z: 0, w: 1 };
const vec = (v: readonly number[]): { x: number; y: number; z: number } => ({ x: v[0] ?? 0, y: v[1] ?? 0, z: v[2] ?? 0 });

interface Hero {
  readonly bodies: RigidBody[];
  readonly colliders: number[];
  readonly spawnedS: number;
  /** Collider pairs touching the ground right now. */
  touching: number;
}

export class HeroWorld {
  private readonly heroes = new Map<number, Hero>();
  /** Collider handle → hero id. */
  private readonly owner = new Map<number, number>();
  private time = 0;

  private constructor(
    private readonly world: World,
    private readonly events: EventQueue,
    readonly options: Readonly<typeof HERO_WORLD_DEFAULTS>,
  ) {}

  static async create(options: HeroWorldOptions = {}): Promise<HeroWorld> {
    const o = { ...HERO_WORLD_DEFAULTS, ...options };
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -o.gravity, z: 0 });
    world.timestep = o.dt;
    // Ground: a slab whose top face is y = 0, wider than any launch ring.
    const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 1, 200).setFriction(o.friction).setCollisionGroups(GROUND_GROUPS), ground);
    return new HeroWorld(world, new RAPIER.EventQueue(true), o);
  }

  /** Sim time (s): steps × dt. */
  get timeS(): number {
    return this.time;
  }

  get count(): number {
    return this.heroes.size;
  }

  ids(): number[] {
    return [...this.heroes.keys()];
  }

  has(id: number): boolean {
    return this.heroes.has(id);
  }

  /** A hero from ten part states in PARTS order (ragdollLayout.rigidParts builds a launch). */
  spawn(id: number, parts: readonly PartState[]): void {
    if (this.heroes.has(id)) throw new Error(`hero ${id} already in flight`);
    if (parts.length !== PARTS.length) throw new Error(`hero needs ${PARTS.length} parts, got ${parts.length}`);
    const colliders: number[] = [];
    const bodies = PARTS.map((part, i) => {
      const s = parts[i]!;
      const [qx, qy, qz, qw] = s.rotation;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(s.position[0], s.position[1], s.position[2])
          .setRotation({ x: qx, y: qy, z: qz, w: qw })
          .setLinvel(s.velocity[0], s.velocity[1], s.velocity[2])
          .setAngvel(vec(s.angularVelocity))
          .setCanSleep(false)
          .setCcdEnabled(true),
      );
      const shape = part.shape === 'sphere' ? RAPIER.ColliderDesc.ball(part.radius) : RAPIER.ColliderDesc.cuboid(part.half[0], part.half[1], part.half[2]);
      const collider = this.world.createCollider(
        shape.setMass(part.mass).setFriction(this.options.friction).setCollisionGroups(HERO_GROUPS).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        body,
      );
      colliders.push(collider.handle);
      this.owner.set(collider.handle, id);
      return body;
    });
    for (const j of JOINTS) {
      const data = this.options.joints === 'ball' && j.limb
        ? RAPIER.JointData.spherical(vec(j.anchorA), vec(j.anchorB))
        : RAPIER.JointData.fixed(vec(j.anchorA), FRAME, vec(j.anchorB), FRAME);
      this.world.createImpulseJoint(data, bodies[j.a]!, bodies[j.b]!, true);
    }
    this.heroes.set(id, { bodies, colliders, spawnedS: this.time, touching: 0 });
  }

  /** One fixed step of dt. */
  step(): void {
    this.world.step(this.events);
    this.time += this.options.dt;
    this.events.drainCollisionEvents((h1, h2, started) => {
      for (const h of [h1, h2]) {
        const id = this.owner.get(h);
        const hero = id === undefined ? undefined : this.heroes.get(id);
        if (hero) hero.touching = Math.max(0, hero.touching + (started ? 1 : -1));
      }
    });
  }

  /** Part states in PARTS order, as of the last step. */
  read(id: number): PartState[] {
    const hero = this.heroes.get(id);
    if (!hero) throw new Error(`no hero ${id}`);
    return hero.bodies.map((b) => partFromRapier(b.translation(), b.rotation(), b.linvel(), b.angvel()));
  }

  /** Touching the ground, past the launch grace. */
  contact(id: number): boolean {
    const hero = this.heroes.get(id);
    return hero !== undefined && hero.touching > 0 && this.time - hero.spawnedS >= this.options.contactGraceS;
  }

  /** Takes a hero out of Rapier (its handoff to the pile, or a reset). */
  remove(id: number): void {
    const hero = this.heroes.get(id);
    if (!hero) return;
    for (const h of hero.colliders) this.owner.delete(h);
    for (const b of hero.bodies) this.world.removeRigidBody(b);
    this.heroes.delete(id);
  }

  destroy(): void {
    this.heroes.clear();
    this.owner.clear();
    this.events.free();
    this.world.free();
  }
}
