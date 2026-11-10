// The hero body's material (M2 draft): cel ramp, palette zones, one ink ID per
// person, and a vertex stage that places every vertex from its part's pose in a
// storage buffer. The buffer layout is three-avbd 0.3.0's body record (BodyMesh
// reads the same: `three-avbd` src/lib/mesh.ts), so the solver's `world.bodyAttribute`
// can drive the mesh zero-copy: per instance, a slot table names the solver body
// of each of the 10 parts, and the shader reads that body's position and rotation.
// The bench fills a buffer of its own in the same layout.

import type { DataTexture } from 'three';
import { MeshToonNodeMaterial, type Node, type StorageBufferAttribute, type StorageInstancedBufferAttribute } from 'three/webgpu';
import { attribute, cross, instanceIndex, mix, normalGeometry, normalize, storage, transformNormalToView, varying } from 'three/tsl';
import { setInkId } from '../ink';
import { BODIES_PER_RAGDOLL } from '../../physics/avbd/ragdollShape.ts';
import { ZONE_COUNT } from './bodyVariation.ts';

/** Where part poses live: a buffer of vec4 records, `stride` vec4 per body. */
export interface PoseLayout {
  attribute: StorageBufferAttribute | StorageInstancedBufferAttribute;
  /** Bodies the buffer holds. */
  bodies: number;
  /** vec4 per body record. */
  stride: number;
  /** vec4 index of the position (xyz) and rotation (xyzw quaternion) in a record. */
  position: number;
  rotation: number;
}

/**
 * three-avbd 0.3.0's record (`three-avbd/advanced`: BODY_FLOATS 40, B_POS 0, B_ROT 4,
 * as floats): 10 vec4 per body, position in the first, rotation in the second.
 */
export const AVBD_RECORD = { stride: 10, position: 0, rotation: 1 } as const;

export interface BodyMaterialOptions {
  ramp: DataTexture;
  pose: PoseLayout;
  /** Instances the per-instance buffers hold. */
  capacity: number;
  /** uint per part per instance: the pose record of each of the 10 parts. */
  slots: StorageInstancedBufferAttribute;
  /** vec4 per instance: scale, ink ID, unused, unused. */
  persons: StorageInstancedBufferAttribute;
  /** vec4 (linear rgb, unused) per zone per instance. */
  colors: StorageInstancedBufferAttribute;
  /** Black hero lines instead of the pile's darkened fill (ink.ts). */
  hero?: boolean;
}

type Vec3 = Node<'vec3'>;
type Vec4 = Node<'vec4'>;

/** v turned by the unit quaternion q = (u, w): v + 2w(u × v) + 2u × (u × v). */
function rotate(q: Vec4, v: Vec3): Vec3 {
  const t = cross(q.xyz, v).mul(2);
  return v.add(t.mul(q.w)).add(cross(q.xyz, t));
}

export function createBodyMaterial(options: BodyMaterialOptions): MeshToonNodeMaterial {
  const { pose, capacity } = options;
  const material = new MeshToonNodeMaterial({ gradientMap: options.ramp });

  const records = storage(pose.attribute, 'vec4', pose.bodies * pose.stride).toReadOnly();
  const slots = storage(options.slots, 'uint', capacity * BODIES_PER_RAGDOLL).toReadOnly();
  const persons = storage(options.persons, 'vec4', capacity).toReadOnly();
  const colors = storage(options.colors, 'vec4', capacity * ZONE_COUNT).toReadOnly();

  const part = attribute('skinPart', 'vec2');
  const weight = attribute('skinWeight', 'float');
  const localA = attribute('skinLocalA', 'vec3');
  const localB = attribute('skinLocalB', 'vec3');
  const zone = attribute('zone', 'float');

  const person = persons.element(instanceIndex);
  const scale = person.x;
  const slotBase = instanceIndex.mul(BODIES_PER_RAGDOLL);
  const recordOf = (partIndex: Node<'float'>): Node<'uint'> => slots.element(slotBase.add(partIndex.toUint())).mul(pose.stride);
  const recordA = recordOf(part.x);
  const recordB = recordOf(part.y);
  const posA = records.element(recordA.add(pose.position)).xyz;
  const posB = records.element(recordB.add(pose.position)).xyz;
  const rotA = records.element(recordA.add(pose.rotation));
  const rotB = records.element(recordB.add(pose.rotation));

  const worldA = posA.add(rotate(rotA, localA.mul(scale)));
  const worldB = posB.add(rotate(rotB, localB.mul(scale)));
  material.positionNode = mix(worldB, worldA, weight);
  // The normal turned with each part and blended (vertex stage, where the records
  // are at hand), then interpolated, as BodyMesh does.
  const normalA = rotate(rotA, normalGeometry);
  const normalB = rotate(rotB, normalGeometry);
  material.normalNode = transformNormalToView(normalize(varying(mix(normalB, normalA, weight))));
  // Zones are constant over each triangle, so the interpolated colour is flat.
  const zoneIndex = zone.add(0.5).toUint();
  material.colorNode = varying(colors.element(instanceIndex.mul(ZONE_COUNT).add(zoneIndex)).xyz);
  // One ink ID per person, so the ink pass separates people but never parts.
  setInkId(material, varying(person.y), { hero: options.hero ?? false });
  return material;
}
