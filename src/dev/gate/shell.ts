// Gate wiring for the active shell over a frozen core (todo M1.1e), behind `?shell=1`.
// UNVERIFIED: written in a session with no GPU and no typecheck; CI is the first
// compile and the gate on a GPU the first run.
//
// Lifecycle of a ragdoll with the shell on:
//   active → (FreezeTracker) pinned: PileSolver.freeze, fixed, still in the solver
//          → shelled: its bodies leave the solver; its record joins the heightfield,
//            whose slabs (columns.ts) are now what active bodies collide with; it is
//            drawn from the record (FrozenDraw)
//          → re-promoted on impact or over-steepness (relax.ts): rebuilt from the
//            record at its frozen pose (addRagdollAtPoses), active again.
// A pinned ragdoll is shelled only once that buries no active body (an active body
// lying on it blocks it until that one freezes too, so the core shells bottom up),
// and never if it hangs off the grid. The count always comes from the records.

import * as THREE from 'three';
import type { Node, NodeMaterial } from 'three/webgpu';
import { instanceIndex } from 'three/tsl';
import { POSE_STRIDE, type FrozenRecord } from '../../physics/avbd/freeze';
import { addRagdollAtPoses, type Ragdoll } from '../../physics/avbd/ragdoll';
import { BODIES_PER_RAGDOLL, PART_SHAPES } from '../../physics/avbd/ragdollShape.ts';
import type { Body, BodyReadback, PileSolver } from '../../physics/avbd/solver';
import { ColumnSet, applySlabOps, columnDefaults, rowsAround, slabBox, type ColumnRule } from '../../physics/pile/columns.ts';
import { HeightField, rasterizeRecord, rasterizeShape, type Footprint, type GridSpec } from '../../physics/pile/heightfield.ts';
import { Relaxer, predictLanding, type Landing, type ReposeRule } from '../../physics/pile/relax.ts';

const BOXES_PER_RAGDOLL = BODIES_PER_RAGDOLL - 1;

/** What the gate keeps per ragdoll that the shell must update. */
export interface ShellHost {
  solver: PileSolver;
  joints: 'plastic' | 'ball';
  yieldForce: number;
  /** Current bodies of ragdoll r, RAGDOLL_PARTS order. */
  bodiesOf: (r: number) => Body[];
  /** Ragdoll r's bodies just left the solver. */
  shelled: (r: number) => void;
  /** Ragdoll r was rebuilt as active bodies. */
  rebuilt: (r: number, ragdoll: Ragdoll) => void;
  colorOf: (r: number) => number;
}

export interface ShellStats {
  shelled: number;
  pinned: number;
  slabs: number;
  promoted: number;
  /** Re-promotions by trigger: an active body about to land, or an over-steep cell. */
  promotedImpact: number;
  promotedSteep: number;
  /** Surface records left frozen because their cluster was larger than the cap (summed over calls). */
  tooLarge: number;
  /** Pinned records waiting because shelling them would bury an active body (last pass). */
  waitingOnBury: number;
  /** Pinned records that hang off the grid and stay pinned. */
  offGrid: number;
  maxLift: number;
  queued: number;
}

/**
 * Frozen ragdolls drawn from their records: one InstancedMesh for boxes, one for
 * heads. Instance slots are fixed per ragdoll (boxes r·9 + part, head r), so the
 * ink ID derives from instanceIndex exactly as the gate's BodyMesh draw does
 * (ragdoll r → r + 1). Instances not shelled sit at zero scale.
 */
export class FrozenDraw {
  readonly boxes: THREE.InstancedMesh;
  readonly heads: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly c = new THREE.Color();

  constructor(capacity: number, material: (inkId: Node<'uint'>) => NodeMaterial) {
    const boxCount = capacity * BOXES_PER_RAGDOLL;
    this.boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material(instanceIndex.div(BOXES_PER_RAGDOLL)), boxCount);
    this.heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 3), material(instanceIndex), capacity);
    // Colours exist before the first render (as in scenes/earth/markers.ts), so the
    // material compiles with per-instance colour.
    const white = new THREE.Color(1, 1, 1);
    for (const mesh of [this.boxes, this.heads]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, this.hidden);
        mesh.setColorAt(i, white);
      }
    }
  }

  show(r: number, poses: Float32Array, color: number): void {
    this.c.set(color);
    let box = 0;
    PART_SHAPES.forEach((shape, k) => {
      const o = k * POSE_STRIDE;
      this.p.set(poses[o]!, poses[o + 1]!, poses[o + 2]);
      this.q.set(poses[o + 3]!, poses[o + 4]!, poses[o + 5]!, poses[o + 6]!).normalize();
      if (shape.kind === 'box') this.s.set(2 * shape.half[0], 2 * shape.half[1], 2 * shape.half[2]);
      else this.s.setScalar(2 * shape.radius);
      this.m.compose(this.p, this.q, this.s);
      const mesh = shape.kind === 'box' ? this.boxes : this.heads;
      const slot = shape.kind === 'box' ? r * BOXES_PER_RAGDOLL + box++ : r;
      mesh.setMatrixAt(slot, this.m);
      mesh.setColorAt(slot, this.c);
    });
    this.touch();
  }

  hide(r: number): void {
    for (let b = 0; b < BOXES_PER_RAGDOLL; b++) this.boxes.setMatrixAt(r * BOXES_PER_RAGDOLL + b, this.hidden);
    this.heads.setMatrixAt(r, this.hidden);
    this.touch();
  }

  private touch(): void {
    for (const mesh of [this.boxes, this.heads]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}

export interface ShellOptions {
  grid: GridSpec;
  columns?: ColumnRule;
  repose?: Partial<ReposeRule>;
  /** m of overlap with an active body forgiven when shelling (default 0). */
  slack?: number;
}

export class GateShell {
  readonly hf: HeightField<number>;
  readonly columns: ColumnSet;
  readonly relaxer: Relaxer<number>;
  /** Slab colliders standing now, for an optional debug draw (mutated in place). */
  readonly slabBodies: Body[] = [];
  private readonly slabs = new Map<string, Body>();
  private readonly pinned = new Map<number, FrozenRecord<number>>();
  private readonly shelled = new Map<number, FrozenRecord<number>>();
  private readonly offGrid = new Set<number>();
  private readonly slack: number;
  private readonly host: ShellHost;
  readonly draw: FrozenDraw;
  private promotedTotal = 0;
  private promotedImpact = 0;
  private promotedSteep = 0;
  private tooLarge = 0;
  private maxLift = 0;
  private waitingOnBury = 0;

  constructor(host: ShellHost, draw: FrozenDraw, options: ShellOptions) {
    this.host = host;
    this.draw = draw;
    this.hf = new HeightField<number>(options.grid);
    this.columns = new ColumnSet(options.columns ?? columnDefaults(options.grid));
    this.relaxer = new Relaxer<number>(options.repose ?? {});
    this.slack = options.slack ?? 0;
  }

  /** A ragdoll PileSolver.freeze just pinned; it joins the core once that buries nothing. */
  pin(record: FrozenRecord<number>): void {
    this.pinned.set(record.group, record);
  }

  isShelled(r: number): boolean {
    return this.shelled.has(r);
  }

  stats(): ShellStats {
    return {
      shelled: this.shelled.size,
      pinned: this.pinned.size,
      slabs: this.columns.size,
      promoted: this.promotedTotal,
      promotedImpact: this.promotedImpact,
      promotedSteep: this.promotedSteep,
      tooLarge: this.tooLarge,
      waitingOnBury: this.waitingOnBury,
      offGrid: this.offGrid.size,
      maxLift: +this.maxLift.toFixed(3),
      queued: this.relaxer.queued,
    };
  }

  /** World x/z rectangle of a footprint's cells: [x0, z0, x1, z1]. */
  private bounds(fp: Footprint): [number, number, number, number] {
    const { nx, cell, originX, originZ } = this.hf.spec;
    let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    for (const c of fp.cells) {
      const i = c % nx;
      const j = (c - i) / nx;
      i0 = Math.min(i0, i);
      i1 = Math.max(i1, i);
      j0 = Math.min(j0, j);
      j1 = Math.max(j1, j);
    }
    return [originX + i0 * cell, originZ + j0 * cell, originX + (i1 + 1) * cell, originZ + (j1 + 1) * cell];
  }

  /**
   * One pass straight after a readback (`active`: the readback's non-frozen bodies),
   * before any step. Shells pinned records, re-promotes what active bodies are about
   * to land on or what turned over-steep, then brings the slabs up to date. Returns
   * the ragdolls re-promoted (the caller drops their records and tracks them again).
   */
  update(active: readonly BodyReadback[]): number[] {
    const spec = this.hf.spec;
    const changed = new Set<number>();
    const waiting: [number, FrozenRecord<number>, Footprint][] = [];
    for (const [r, record] of this.pinned) {
      if (this.offGrid.has(r)) continue;
      const fp = rasterizeRecord(spec, record.poses);
      if (fp.clipped) this.offGrid.add(r);
      else waiting.push([r, record, fp]);
    }
    // Active bodies as footprints for the burial check, rasterized once and only near a waiting record.
    const cache = new Map<Body, Footprint>();
    const footprintOf = (s: BodyReadback): Footprint => {
      let fp = cache.get(s.body);
      if (!fp) {
        const size = s.body.size;
        fp = rasterizeShape(spec, s.body.shape === 'sphere' ? { kind: 'sphere', radius: size[0] / 2 } : { kind: 'box', half: [size[0] / 2, size[1] / 2, size[2] / 2] }, s.position, s.rotation);
        cache.set(s.body, fp);
      }
      return fp;
    };
    this.waitingOnBury = 0;
    for (const [r, record, fp] of waiting) {
      const [x0, z0, x1, z1] = this.bounds(fp);
      const near = active.filter((s) => s.position[0] >= x0 - 1 && s.position[0] <= x1 + 1 && s.position[2] >= z0 - 1 && s.position[2] <= z1 + 1).map(footprintOf);
      if (this.hf.wouldBury(fp, near, this.slack)) {
        this.waitingOnBury++;
        continue;
      }
      this.pinned.delete(r);
      for (const c of this.hf.add(r, fp)) changed.add(c);
      this.host.solver.remove(this.host.bodiesOf(r));
      this.host.shelled(r);
      this.shelled.set(r, record);
      this.draw.show(r, record.poses, this.host.colorOf(r));
    }

    const landings: Landing[] = [];
    for (const s of active) {
      const radius = s.body.shape === 'sphere' ? s.body.size[0] / 2 : Math.hypot(s.body.size[0], s.body.size[1], s.body.size[2]) / 2;
      const landing = predictLanding(this.hf, { position: s.position, velocity: s.velocity, radius }, this.relaxer.rule);
      if (landing) landings.push(landing);
    }
    landings.sort((a, b) => a.at - b.at || b.speed - a.speed);
    const result = this.relaxer.step(this.hf, landings);
    this.tooLarge += result.tooLarge;
    // TEMP diagnosis: cluster sizes of the shelled records
    (window as unknown as { __clusters?: (maxLift?: number) => Record<string, number> }).__clusters = (maxLift?: number) => {
      const h: Record<string, number> = {};
      const relaxer = maxLift === undefined ? this.relaxer : new Relaxer<number>({ ...this.relaxer.rule, maxLift });
      for (const k of this.shelled.keys()) {
        const n = relaxer.cluster(this.hf, k, 64)?.length ?? 65;
        const b = n <= 1 ? '1' : n <= 4 ? '2-4' : n <= 12 ? '5-12' : n <= 24 ? '13-24' : n <= 64 ? '25-64' : '>64';
        h[b] = (h[b] ?? 0) + 1;
      }
      return h;
    };
    (window as unknown as { __overlaps?: (maxLift?: number) => Record<string, number> }).__overlaps = (maxLift?: number) => {
      const h: Record<string, number> = {};
      const relaxer = maxLift === undefined ? this.relaxer : new Relaxer<number>({ ...this.relaxer.rule, maxLift });
      for (const k of this.shelled.keys()) {
        const n = relaxer.overlappers(this.hf, k).length;
        const b = n === 0 ? '0' : n <= 2 ? '1-2' : n <= 5 ? '3-5' : n <= 10 ? '6-10' : '>10';
        h[b] = (h[b] ?? 0) + 1;
      }
      return h;
    };
    for (const c of result.changed) changed.add(c);
    const promoted: number[] = [];
    for (const p of result.promoted) {
      const record = this.shelled.get(p.key);
      if (!record) continue;
      this.shelled.delete(p.key);
      this.draw.hide(p.key);
      this.maxLift = Math.max(this.maxLift, p.lift);
      if (p.reason === 'impact') this.promotedImpact++;
      else this.promotedSteep++;
      const ragdoll = addRagdollAtPoses(this.host.solver, record.poses, { lift: p.lift, joints: this.host.joints, yieldForce: this.host.yieldForce });
      this.host.rebuilt(p.key, ragdoll);
      promoted.push(p.key);
    }
    this.promotedTotal += promoted.length;

    if (changed.size > 0) {
      const rule = this.columns.rule;
      const solver = this.host.solver;
      applySlabOps(this.columns.sync(this.hf, rowsAround(spec, changed)), this.slabs, {
        add: (slab) => {
          const box = slabBox(spec, rule, slab);
          return solver.addBox({ halfExtents: box.halfExtents, position: box.position, fixed: true });
        },
        move: (body, slab) => solver.place(body, slabBox(spec, rule, slab).position),
        remove: (body) => solver.remove([body]),
      });
      this.slabBodies.splice(0, this.slabBodies.length, ...this.slabs.values());
    }
    return promoted;
  }
}
