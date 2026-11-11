// The hero body's material (M2 draft): cel ramp, palette zones, one ink ID per
// person, and a vertex stage that places every vertex from its part's pose in a
// storage buffer. The buffer layout is three-avbd 0.3.0's body record (BodyMesh
// reads the same: `three-avbd` src/lib/mesh.ts), so the solver's `world.bodyAttribute`
// can drive the mesh zero-copy: per instance, a slot table names the solver body
// of each of the 10 parts, and the shader reads that body's position and rotation.
// The bench fills a buffer of its own in the same layout.

import type { DataTexture } from 'three';
import { MeshToonNodeMaterial, type Node, type StorageBufferAttribute, type StorageInstancedBufferAttribute } from 'three/webgpu';
import { attribute, cross, dot, float, instanceIndex, mix, normalGeometry, normalize, select, storage, transformNormalToView, varying } from 'three/tsl';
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
  const arm = attribute('skinArm', 'vec3');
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

  // A rigid vertex (arm = 0, weight 1) rides its part. A blended one turns about the
  // joint between its two parts by the normalised blend of their rotations, from the
  // blend of the joint's two world positions (bodyPose.ts skinPositions is the same maths).
  const pivotA = posA.add(rotate(rotA, localA.sub(arm).mul(scale)));
  const pivotB = posB.add(rotate(rotB, localB.sub(arm).mul(scale)));
  const nearB = rotB.mul(select(dot(rotA, rotB).lessThan(0), float(-1), float(1)));
  const turn = normalize(mix(nearB, rotA, weight));
  material.positionNode = mix(pivotB, pivotA, weight).add(rotate(turn, arm.mul(scale)));
  // The normal turned the same way (vertex stage, where the records are at hand),
  // then interpolated, as BodyMesh does.
  material.normalNode = transformNormalToView(normalize(varying(rotate(turn, normalGeometry))));
  // Zones are constant over each triangle, so the interpolated colour is flat.
  const zoneIndex = zone.add(0.5).toUint();
  material.colorNode = varying(colors.element(instanceIndex.mul(ZONE_COUNT).add(zoneIndex)).xyz);
  // One ink ID per person, so the ink pass separates people but never parts.
  setInkId(material, varying(person.y), { hero: options.hero ?? false });
  return material;
}
