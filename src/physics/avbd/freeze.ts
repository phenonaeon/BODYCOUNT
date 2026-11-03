// Freeze tier (D-021 §3, todo M1.1d): when a ragdoll leaves the active solve.
// Pure policy and records, no GPU and no three-avbd import, so tools/physics/freeze.mts
// tests it in node. PileSolver.freeze() applies a decision; the gate wires the two.
//
// A ragdoll freezes whole (never part of one): every part below `speed` and `spin`
// at every sample for `hold` seconds, or unconditionally once it is `ageCap` seconds
// old. The cap is what guarantees the pile comes to rest (research §4.2).

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export interface FreezeRule {
  /** m/s: every part's linear speed must stay below this. */
  speed: number;
  /** rad/s: every part's angular speed must stay below this. */
  spin: number;
  /** s: how long the whole ragdoll must stay calm. */
  hold: number;
  /** s since spawn: freeze regardless of motion. Infinity disables it. */
  ageCap: number;
}

/**
 * Starting values, not tuned (no GPU in the session that wrote them). `speed` sits
 * a third under the gate's 0.15 m/s settled line, so freezing never decides the
 * settle verdict on its own. The cap is set past the gate's settle plateau.
 */
export const FREEZE_DEFAULTS: Readonly<FreezeRule> = { speed: 0.05, spin: 0.5, hold: 2, ageCap: 30 };

export interface PartSample {
  velocity: Vec3;
  angularVelocity: Vec3;
}

export interface PartPose {
  position: Vec3;
  rotation: Quat;
}

export type FreezeReason = 'still' | 'age';

export interface FreezeDecision<G> {
  group: G;
  reason: FreezeReason;
}

/** Floats per part in `FrozenRecord.poses`: px py pz qx qy qz qw. */
export const POSE_STRIDE = 7;

/** A ragdoll that has left the solve: what the count, the renderer and M1.1e re-promotion need. */
export interface FrozenRecord<G> {
  group: G;
  frozenAt: number;
  reason: FreezeReason;
  /** Part poses in ragdoll part order, POSE_STRIDE floats each. */
  poses: Float32Array;
}

interface Tracked {
  bornAt: number;
  calmSince: number | null;
}

const norm = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);

export class FreezeTracker<G> {
  private readonly tracked = new Map<G, Tracked>();
  readonly rule: Readonly<FreezeRule>;

  constructor(rule: Partial<FreezeRule> = {}) {
    this.rule = { ...FREEZE_DEFAULTS, ...rule };
    const { speed, spin, hold, ageCap } = this.rule;
    if (!(speed > 0 && spin > 0 && hold >= 0 && ageCap > 0)) throw new Error(`bad freeze rule ${JSON.stringify(this.rule)}`);
  }

  /** Starts watching a group (a ragdoll) born at sim time `t`. */
  register(group: G, t: number): void {
    if (this.tracked.has(group)) throw new Error(`freeze: group ${String(group)} registered twice`);
    this.tracked.set(group, { bornAt: t, calmSince: null });
  }

  get active(): number {
    return this.tracked.size;
  }

  /** True when every part is under both thresholds. */
  calm(parts: readonly PartSample[]): boolean {
    return parts.length > 0 && parts.every((p) => norm(p.velocity) < this.rule.speed && norm(p.angularVelocity) < this.rule.spin);
  }

  /**
   * One sample at sim time `t`. Returns the groups to freeze now and stops tracking
   * them. Groups missing from `samples` keep their state; registered groups only.
   */
  update(t: number, samples: ReadonlyMap<G, readonly PartSample[]>): FreezeDecision<G>[] {
    const out: FreezeDecision<G>[] = [];
    for (const [group, parts] of samples) {
      const s = this.tracked.get(group);
      if (!s) continue;
      if (this.calm(parts)) s.calmSince ??= t;
      else s.calmSince = null;
      const reason: FreezeReason | null =
        s.calmSince !== null && t - s.calmSince >= this.rule.hold ? 'still' : t - s.bornAt >= this.rule.ageCap ? 'age' : null;
      if (reason) {
        this.tracked.delete(group);
        out.push({ group, reason });
      }
    }
    return out;
  }
}

export function freezeRecord<G>(decision: FreezeDecision<G>, t: number, parts: readonly PartPose[]): FrozenRecord<G> {
  const poses = new Float32Array(parts.length * POSE_STRIDE);
  parts.forEach((p, i) => {
    poses.set(p.position, i * POSE_STRIDE);
    poses.set(p.rotation, i * POSE_STRIDE + 3);
  });
  return { group: decision.group, frozenAt: t, reason: decision.reason, poses };
}

/** Part `i`'s position from a record. */
export function recordPosition(record: FrozenRecord<unknown>, i: number): [number, number, number] {
  const o = i * POSE_STRIDE;
  const p = record.poses;
  return [p[o]!, p[o + 1]!, p[o + 2]!];
}
