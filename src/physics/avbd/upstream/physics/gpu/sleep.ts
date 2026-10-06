// BODYCOUNT island sleep (D-017). Replaces upstream's per-body velocity sleep
// (removed in webphysics 6cb1402, archived in tools/perf/upstream-history/).
//
// Two departures from the classic designs, both forced by a growing pile:
//  - Sleep is judged by *displacement*, not speed: a body sleeps once it has
//    stayed within `sleepRadius` / `sleepAngle` of an anchor pose for
//    `sleepTime`. AVBD's settled heaps jitter at 0.15-0.5 m/s in place; a
//    speed threshold never fires on them, a displacement threshold does.
//  - Wake is a *bounded ripple*, not whole-island. A body moving faster than
//    `wakeSpeed` (an impact, not creep) emits a wake level of `wakeHops`, which decays by one per hop through the
//    contact/joint graph. Box2D-style island wake would wake an entire heap
//    whenever one body lands on it, and in a witness sequence one always is.
//
// Sleeping bodies stay in the AVBD solve with their inertial target pinned to
// the current pose and velocities zeroed after each substep. Load from above
// can still compress them; spurious energy can no longer accumulate.
//
// sleepData layout, 3 vec4 per body:
//   [0] anchor position xyz, quiet time (s)
//   [1] anchor quaternion
//   [2] x = wake level (hops remaining), y = asleep (0 | 1)

import { StorageBufferAttribute } from 'three/webgpu';
import { storage, uniform, workgroupId, localId, wgsl, wgslFn } from './tslCompat';
import { CONTACT_RECORD_VEC4S, contactRecordHelpers } from './contactRecord';
import { JOINT_RECORD_VEC4S, jointRecordHelpers } from './jointRecord';
import { SPRING_RECORD_VEC4S, springRecordHelpers } from './springRecord';
import { assertStorageBufferBudget } from './bindingBudget';

const WORKGROUP_SIZE = 256;
export const SLEEP_VEC4S_PER_BODY = 3;
export const SLEEP_STATE_OFFSET = 2;

const CONSTRAINT_REF_TAG_MASK = 0xc0000000;
const CONSTRAINT_REF_INDEX_MASK = 0x3fffffff;
const CONSTRAINT_REF_TAG_JOINT = 0x80000000;
const CONSTRAINT_REF_TAG_SPRING = 0xc0000000;

export interface SleepParams {
  sleepRadius: number;
  sleepAngle: number;
  sleepTime: number;
  wakeSpeed: number;
  wakeHops: number;
}

export class SleepStage {
  private readonly kernel: any;

  constructor(
    positions: StorageBufferAttribute,
    quaternions: StorageBufferAttribute,
    velocities: StorageBufferAttribute,
    bodyConstraintCounts: StorageBufferAttribute,
    bodyConstraintRefs: StorageBufferAttribute,
    pairContacts: StorageBufferAttribute,
    jointRecords: StorageBufferAttribute,
    springRecords: StorageBufferAttribute,
    sleepData: StorageBufferAttribute,
    maxBodies: number,
    maxPairContacts: number,
    maxJoints: number,
    maxSprings: number,
    maxConstraintsPerBody: number,
    params: SleepParams,
  ) {
    // Resolves the body on the far side of a tagged constraint ref.
    const otherBodyHelper = wgsl(/* wgsl */`
      fn otherBody(
        body: u32,
        constraintRef: u32,
        pairContacts: ptr<storage, array<vec4f>, read_write>,
        jointRecords: ptr<storage, array<vec4f>, read_write>,
        springRecords: ptr<storage, array<vec4f>, read_write>,
      ) -> u32 {
        let tag = constraintRef & ${CONSTRAINT_REF_TAG_MASK}u;
        let index = constraintRef & ${CONSTRAINT_REF_INDEX_MASK}u;
        if (tag == ${CONSTRAINT_REF_TAG_JOINT}u) {
          if (index >= ${maxJoints}u) { return ${maxBodies}u; }
          let jointMeta = loadJointMetaWords(jointRecords, index);
          if (jointMeta.w == 0u) { return ${maxBodies}u; }
          return select(select(${maxBodies}u, jointMeta.x, jointMeta.y == body), jointMeta.y, jointMeta.x == body);
        }
        if (tag == ${CONSTRAINT_REF_TAG_SPRING}u) {
          if (index >= ${maxSprings}u) { return ${maxBodies}u; }
          let springMeta = loadSpringMetaWords(springRecords, index);
          if (springMeta.z == 0u) { return ${maxBodies}u; }
          return select(select(${maxBodies}u, springMeta.x, springMeta.y == body), springMeta.y, springMeta.x == body);
        }
        if (index >= ${maxPairContacts}u) { return ${maxBodies}u; }
        let contactMeta = loadContactMeta(pairContacts, index);
        let i = u32(contactMeta.x + 0.5);
        let j = u32(contactMeta.y + 0.5);
        return select(select(${maxBodies}u, i, j == body), j, i == body);
      }
    `);

    const shader = wgslFn(/* wgsl */`
      fn compute(
        positions: ptr<storage, array<vec4f>, read>,
        quaternions: ptr<storage, array<vec4f>, read>,
        velocities: ptr<storage, array<vec4f>, read>,
        bodyConstraintCounts: ptr<storage, array<u32>, read>,
        bodyConstraintRefs: ptr<storage, array<u32>, read>,
        pairContacts: ptr<storage, array<vec4f>, read_write>,
        jointRecords: ptr<storage, array<vec4f>, read_write>,
        springRecords: ptr<storage, array<vec4f>, read_write>,
        sleepData: ptr<storage, array<vec4f>, read_write>,
        bodyCount: u32,
        enabled: u32,
        dt: f32,
        sleepRadius: f32,
        sleepAngle: f32,
        sleepTime: f32,
        wakeSpeed: f32,
        wakeHops: f32,
        workgroupId: vec3u,
        localId: vec3u,
      ) -> void {
        let gid = workgroupId.x * ${WORKGROUP_SIZE}u + localId.x;
        if (gid >= bodyCount) { return; }

        let base = gid * ${SLEEP_VEC4S_PER_BODY}u;
        let pose = positions[gid];
        let q = normalize(quaternions[gid]);

        // Static bodies neither sleep nor relay wake.
        if (pose.w == 0.0 || enabled == 0u) {
          sleepData[base] = vec4f(pose.xyz, 0.0);
          sleepData[base + 1u] = q;
          sleepData[base + 2u] = vec4f(0.0);
          return;
        }

        let anchor = sleepData[base];
        let anchorQ = sleepData[base + 1u];

        let drift = length(pose.xyz - anchor.xyz);
        let halfCos = clamp(abs(dot(q, anchorQ)), 0.0, 1.0);
        let turned = 2.0 * acos(halfCos);
        let leftAnchor = drift > sleepRadius || turned > sleepAngle;
        let fast = length(velocities[gid].xyz) > wakeSpeed;

        var neighbourWake = 0.0;
        let constraintCount = min(bodyConstraintCounts[gid] & 0xFFFFu, ${maxConstraintsPerBody}u);
        let refBase = gid * ${maxConstraintsPerBody}u;
        for (var k = 0u; k < ${maxConstraintsPerBody}u; k++) {
          if (k >= constraintCount) { break; }
          let other = otherBody(gid, bodyConstraintRefs[refBase + k], pairContacts, jointRecords, springRecords);
          if (other >= bodyCount) { continue; }
          neighbourWake = max(neighbourWake, sleepData[other * ${SLEEP_VEC4S_PER_BODY}u + ${SLEEP_STATE_OFFSET}u].x);
        }

        // Only impact-speed motion ripples outward. Leaving the anchor (slow
        // creep, settling compaction) restarts this body's own clock and no more.
        let wake = select(max(neighbourWake - 1.0, 0.0), wakeHops, fast);

        var anchorPos = anchor.xyz;
        var nextAnchorQ = anchorQ;
        var quiet = anchor.w + dt;
        if (leftAnchor) {
          anchorPos = pose.xyz;
          nextAnchorQ = q;
          quiet = 0.0;
        }
        if (wake > 0.0) { quiet = 0.0; }
        quiet = min(quiet, sleepTime);

        sleepData[base] = vec4f(anchorPos, quiet);
        sleepData[base + 1u] = nextAnchorQ;
        sleepData[base + 2u] = vec4f(wake, select(0.0, 1.0, quiet >= sleepTime), 0.0, 0.0);
      }
    `, [contactRecordHelpers, jointRecordHelpers, springRecordHelpers, otherBodyHelper]);

    assertStorageBufferBudget('BODYCOUNT Island Sleep', 9);
    this.kernel = shader({
      positions: storage(positions, 'vec4f', maxBodies).toReadOnly(),
      quaternions: storage(quaternions, 'vec4f', maxBodies).toReadOnly(),
      velocities: storage(velocities, 'vec4f', maxBodies).toReadOnly(),
      bodyConstraintCounts: storage(bodyConstraintCounts, 'uint', maxBodies).toReadOnly(),
      bodyConstraintRefs: storage(bodyConstraintRefs, 'uint', maxBodies * maxConstraintsPerBody).toReadOnly(),
      pairContacts: storage(pairContacts, 'vec4f', maxPairContacts * CONTACT_RECORD_VEC4S),
      jointRecords: storage(jointRecords, 'vec4f', maxJoints * JOINT_RECORD_VEC4S),
      springRecords: storage(springRecords, 'vec4f', maxSprings * SPRING_RECORD_VEC4S),
      sleepData: storage(sleepData, 'vec4f', maxBodies * SLEEP_VEC4S_PER_BODY),
      bodyCount: uniform(0),
      enabled: uniform(1),
      dt: uniform(1 / 60 / 4),
      sleepRadius: uniform(params.sleepRadius),
      sleepAngle: uniform(params.sleepAngle),
      sleepTime: uniform(params.sleepTime),
      wakeSpeed: uniform(params.wakeSpeed),
      wakeHops: uniform(params.wakeHops),
      workgroupId,
      localId,
    }).computeKernel([WORKGROUP_SIZE, 1, 1]).setName('BODYCOUNT Island Sleep');
  }

  setEnabled(enabled: boolean): void {
    this.kernel.computeNode.parameters.enabled.value = enabled ? 1 : 0;
  }

  setParams(params: Partial<SleepParams>): void {
    const p = this.kernel.computeNode.parameters;
    if (params.sleepRadius !== undefined) p.sleepRadius.value = params.sleepRadius;
    if (params.sleepAngle !== undefined) p.sleepAngle.value = params.sleepAngle;
    if (params.sleepTime !== undefined) p.sleepTime.value = params.sleepTime;
    if (params.wakeSpeed !== undefined) p.wakeSpeed.value = params.wakeSpeed;
    if (params.wakeHops !== undefined) p.wakeHops.value = params.wakeHops;
  }

  dispatch(renderer: any, bodyCount: number, dt: number): void {
    if (bodyCount <= 0) return;
    this.kernel.computeNode.parameters.bodyCount.value = bodyCount;
    this.kernel.computeNode.parameters.dt.value = dt;
    renderer.compute(this.kernel, [Math.ceil(bodyCount / WORKGROUP_SIZE), 1, 1]);
  }
}
