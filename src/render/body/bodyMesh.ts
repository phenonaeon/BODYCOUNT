// Instanced hero bodies (M2 draft): one draw per body variant, one instance per
// person. Each instance names the pose record of each of its 10 parts (a solver
// body slot, or a slot in a PoseBuffer), its scale, ink ID and zone colours.
// Nothing is swapped into the pile, witness or app yet: the bench is the only user.

import { Color, type DataTexture } from 'three';
import {
  BufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type MeshToonNodeMaterial,
  StorageBufferAttribute,
  StorageInstancedBufferAttribute,
} from 'three/webgpu';
import { BODIES_PER_RAGDOLL, type Q4, type V3 } from '../../physics/avbd/ragdollShape.ts';
import type { BodyGeometryData } from './bodyGeometry.ts';
import { AVBD_RECORD, createBodyMaterial, type PoseLayout } from './bodyMaterial.ts';
import type { PartPoses } from './bodyPose.ts';
import { ZONE_COUNT } from './bodyVariation.ts';

/** The body arrays as an (instanced) three geometry. */
export function createBodyGeometry(data: BodyGeometryData): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setIndex(new BufferAttribute(data.index, 1));
  g.setAttribute('position', new BufferAttribute(data.position, 3));
  g.setAttribute('normal', new BufferAttribute(data.normal, 3));
  g.setAttribute('skinPart', new BufferAttribute(data.skinPart, 2));
  g.setAttribute('skinWeight', new BufferAttribute(data.skinWeight, 1));
  g.setAttribute('skinLocalA', new BufferAttribute(data.skinLocalA, 3));
  g.setAttribute('skinLocalB', new BufferAttribute(data.skinLocalB, 3));
  g.setAttribute('skinArm', new BufferAttribute(data.skinArm, 3));
  g.setAttribute('zone', new BufferAttribute(data.zone, 1));
  g.instanceCount = 0;
  return g;
}

/**
 * Part poses in three-avbd's body-record layout, for drawing without a solver
 * (the bench, key-pose previews). A solver's buffer replaces it one for one.
 */
export class PoseBuffer {
  readonly attribute: StorageBufferAttribute;
  readonly layout: PoseLayout;
  private readonly array: Float32Array;

  constructor(bodies: number) {
    this.array = new Float32Array(bodies * AVBD_RECORD.stride * 4);
    this.attribute = new StorageBufferAttribute(this.array, 4);
    this.layout = { attribute: this.attribute, bodies, ...AVBD_RECORD };
    // Identity rotations, so an unwritten record is harmless.
    for (let b = 0; b < bodies; b++) this.set(b, [0, 0, 0], [0, 0, 0, 1]);
  }

  set(body: number, position: V3, rotation: Q4): void {
    const base = body * AVBD_RECORD.stride * 4;
    this.array.set(position, base + AVBD_RECORD.position * 4);
    this.array.set(rotation, base + AVBD_RECORD.rotation * 4);
    this.attribute.needsUpdate = true;
  }

  /** Writes a person's 10 part poses to records `first .. first + 9`. */
  setPerson(first: number, poses: PartPoses): void {
    for (let k = 0; k < BODIES_PER_RAGDOLL; k++) {
      const p = poses.position[k];
      const q = poses.rotation[k];
      if (p && q) this.set(first + k, p, q);
    }
  }
}

export interface BodyInstance {
  /** Pose record of each part, RAGDOLL_PARTS order. */
  records: readonly number[];
  scale: number;
  inkId: number;
  /** sRGB hex per zone (Person.palette). */
  palette: readonly number[];
}

export interface HeroBodyMeshOptions {
  capacity: number;
  ramp: DataTexture;
  hero?: boolean;
}

const _color = new Color();

export class HeroBodyMesh extends Mesh<InstancedBufferGeometry, MeshToonNodeMaterial> {
  readonly capacity: number;
  private readonly slots: StorageInstancedBufferAttribute;
  private readonly persons: StorageInstancedBufferAttribute;
  private readonly colors: StorageInstancedBufferAttribute;
  private readonly slotArray: Uint32Array;
  private readonly personArray: Float32Array;
  private readonly colorArray: Float32Array;

  constructor(data: BodyGeometryData, pose: PoseLayout, options: HeroBodyMeshOptions) {
    const capacity = options.capacity;
    const slotArray = new Uint32Array(capacity * BODIES_PER_RAGDOLL);
    const personArray = new Float32Array(capacity * 4);
    const colorArray = new Float32Array(capacity * ZONE_COUNT * 4);
    const slots = new StorageInstancedBufferAttribute(slotArray, 1);
    const persons = new StorageInstancedBufferAttribute(personArray, 4);
    const colors = new StorageInstancedBufferAttribute(colorArray, 4);
    const material = createBodyMaterial({ ramp: options.ramp, pose, capacity, slots, persons, colors, hero: options.hero ?? false });
    super(createBodyGeometry(data), material);
    this.capacity = capacity;
    this.slots = slots;
    this.persons = persons;
    this.colors = colors;
    this.slotArray = slotArray;
    this.personArray = personArray;
    this.colorArray = colorArray;
    this.frustumCulled = false;
  }

  /** Instances drawn. */
  get instances(): number {
    return this.geometry.instanceCount;
  }

  /** Sets instance `i` (and grows the drawn count to include it). */
  setInstance(i: number, instance: BodyInstance): void {
    if (i < 0 || i >= this.capacity) throw new Error(`HeroBodyMesh: instance ${i} outside capacity ${this.capacity}`);
    this.slotArray.set(instance.records.slice(0, BODIES_PER_RAGDOLL), i * BODIES_PER_RAGDOLL);
    this.personArray.set([instance.scale, instance.inkId, 0, 0], i * 4);
    this.slots.needsUpdate = true;
    this.persons.needsUpdate = true;
    this.paint(i, instance.palette);
    this.geometry.instanceCount = Math.max(this.geometry.instanceCount, i + 1);
  }

  /** Replaces every zone colour of instance `i` (a silhouette check paints all zones black). */
  paint(i: number, palette: readonly number[]): void {
    for (let z = 0; z < ZONE_COUNT; z++) {
      _color.setHex(palette[z] ?? 0xff00ff);
      this.colorArray.set([_color.r, _color.g, _color.b, 1], (i * ZONE_COUNT + z) * 4);
    }
    this.colors.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
