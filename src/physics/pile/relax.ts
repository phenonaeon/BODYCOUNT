// Angle-of-repose relaxation and re-promotion (todo M1.1e, research §4.2). Pure;
// tools/physics/shell.mts tests it.
//
// The frozen core changes in two ways only:
// - **Impact.** An active body about to land on the surface (its ballistic path
//   reaches the column tops within `horizon` seconds, coming down faster than
//   `impactSpeed`) re-promotes the top ragdolls of the cells around the landing
//   point, ahead of the hit, so it lands on bodies rather than on slabs.
// - **Over-steep.** After cells drop (a promotion), their neighbours are queued; a
//   queued cell steeper than the repose angle (downhill over `baseline` metres)
//   re-promotes its top ragdoll. Each call takes one wave of this, so an avalanche
//   runs over several calls.
// Freezing never queues a check: a ragdoll the solver let come to rest is never
// judged by the raster's coarser slope (that would churn freeze ↔ promote).
//
// Seeds are the surface layer: the records within `band` of a seed cell's top.
// Deeper layers follow on later impacts or steepness waves.
// A seed never comes back alone if that would lift it: ragdolls interleave inside a
// cell, but a cell's slab stands for its highest top, so a ragdoll promoted alone
// overlaps its neighbours' slabs and must be raised over them. Dropped from there it
// is a real impact, which promoted more (measured 2026-11-03: 35 of 36 lifts were
// 0.3–2.9 m, and the shell never settled). So a seed comes back with its **cluster**:
// itself and, transitively, every record rising more than `maxLift` above its
// bottom in a cell they share. Nothing is then lifted more than `maxLift`, which is
// below the drop height that reaches `impactSpeed`, so no lift sets off another
// promotion. A cluster larger than `cap` is left frozen (the body lands on slabs);
// at most `cap` ragdolls per call, and steep cells that did not fit wait in the queue.

import { quantizeUp, type HeightField } from './heightfield.ts';

export interface ReposeRule {
  /** Steepest stable slope (degrees), measured downhill over `baseline`. */
  reposeDeg: number;
  /** Slope baseline (m), rounded to whole cells (at least 1). */
  baseline: number;
  /** A record counts as covering another where its top is more than this higher (m). */
  band: number;
  /** Most ragdolls re-promoted per call; a larger cluster is never promoted. */
  cap: number;
  /**
   * Most a re-promoted ragdoll is raised (m) to clear the columns left under it.
   * Records rising higher than this above its bottom come back with it. Keep it
   * under impactSpeed² / (2·|gravity|) so a lifted ragdoll's drop is no impact.
   */
  maxLift: number;
  /** Cells within this distance (m) of a landing point are disturbed. */
  impactRadius: number;
  /** Downward speed (m/s) at the surface below which a landing disturbs nothing. */
  impactSpeed: number;
  /** How far ahead (s) a ballistic path is followed: the caller's sampling interval. */
  horizon: number;
  /** Steepness checks per call; queued cells past it wait. */
  maxChecks: number;
  /** Most cells waiting for a steepness check; later ones are dropped. */
  maxQueue: number;
  /** Gravity's y (m/s²) for the ballistic path. */
  gravity: number;
  /**
   * Downward speed (m/s) below which a body counts as supported, not falling: its
   * path gets no gravity. Most active bodies rest on things the field does not
   * hold (other active bodies, pinned ragdolls); followed in free fall for the
   * horizon they "land" at up to g·horizon and re-promote the core under them.
   */
  fallingSpeed: number;
}

/**
 * Untuned starting values (no GPU in the session that wrote them). The repose is
 * 35°: the only measured figure is D-014's bulk 12–27° on the old solver (HUD
 * `angleOfReposeDeg` = atan(pile height / r90 spread)), a whole-pile average that
 * sits under local slopes, and the raster is conservative (cell maxima, tops
 * rounded up), so 35° over a 0.8 m baseline leaves a solver-settled pile alone
 * while a wall two bodies high (≥ 0.56 m over 0.8 m) left by a promotion slides.
 * Replace it with the M1.1 gate's measured repose once a GPU run records one.
 */
export const REPOSE_DEFAULTS: Readonly<ReposeRule> = {
  reposeDeg: 35,
  baseline: 0.8,
  band: 0.05,
  // Clusters of tangled ragdolls come back whole; 4 fitted almost none. Untuned.
  cap: 12,
  // 2² / (2·9.81) = 0.204 m: a drop from 0.2 m lands under impactSpeed.
  maxLift: 0.2,
  impactRadius: 0.8,
  impactSpeed: 2,
  horizon: 0.5,
  maxChecks: 256,
  maxQueue: 4096,
  gravity: -9.81,
  // The gate's settle bound (max speed <= 1 m/s): slower than that is not falling.
  // Measured 2026-11-03: free-falling every active body made 95% of the shell's
  // predicted impacts come from bodies with vy ≈ 0, and the shell never settled.
  fallingSpeed: 1,
};

/** Slope baseline in cells. */
export const spanCells = <K>(hf: HeightField<K>, rule: Readonly<ReposeRule>): number => Math.max(1, Math.round(rule.baseline / hf.spec.cell));

const DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Steepest downhill slope (degrees) from a cell to the cells `span` away on the grid axes (outside the grid: the floor). */
export function steepness<K>(hf: HeightField<K>, cell: number, rule: Readonly<ReposeRule>): number {
  const span = spanCells(hf, rule);
  const { nx } = hf.spec;
  const i = cell % nx;
  const j = (cell - i) / nx;
  const h = hf.height(cell);
  let drop = 0;
  for (const [di, dj] of DIRS) drop = Math.max(drop, h - hf.height(hf.index(i + di * span, j + dj * span)));
  return (Math.atan2(drop, span * hf.spec.cell) * 180) / Math.PI;
}

export const isOverSteep = <K>(hf: HeightField<K>, cell: number, rule: Readonly<ReposeRule>): boolean => steepness(hf, cell, rule) > rule.reposeDeg;

/** An active body as the relaxer sees it. */
export interface Mover {
  position: ArrayLike<number>;
  velocity: ArrayLike<number>;
  /** Bounding radius (m). */
  radius: number;
}

export interface Landing {
  /** Where the body's path meets the column tops. */
  point: [number, number, number];
  /** Downward speed there (m/s). */
  speed: number;
  /** Seconds from now. */
  at: number;
}

/**
 * Follows a body's path for `rule.horizon` seconds (16 steps) and returns where it
 * first reaches the quantized column tops, or null. A body already touching the
 * surface lands at once. Only a body coming down faster than `fallingSpeed` is
 * ballistic; a slower one is held up by something and moves at its own velocity.
 * (A body at the top of its arc is missed until the next sample; it lands at most
 * g·horizon fast.)
 */
export function predictLanding<K>(hf: HeightField<K>, body: Mover, rule: Readonly<ReposeRule>): Landing | null {
  const STEPS = 16;
  const p = [body.position[0] ?? 0, body.position[1] ?? 0, body.position[2] ?? 0];
  const v = [body.velocity[0] ?? 0, body.velocity[1] ?? 0, body.velocity[2] ?? 0];
  const dt = rule.horizon / STEPS;
  const g = v[1]! <= -rule.fallingSpeed ? rule.gravity : 0;
  for (let s = 0; s <= STEPS; s++) {
    const t = s * dt;
    const x = p[0]! + v[0]! * t;
    const y = p[1]! + v[1]! * t + 0.5 * g * t * t;
    const z = p[2]! + v[2]! * t;
    const cell = hf.cellAt(x, z);
    if (cell < 0 || hf.stack(cell).length === 0) continue;
    if (y - body.radius <= quantizeUp(hf.spec, hf.height(cell))) return { point: [x, y, z], speed: Math.max(0, -(v[1]! + g * t)), at: t };
  }
  return null;
}

/** Cells within `impactRadius` of a landing, nearest first (ties: lower index). */
export function impactCells<K>(hf: HeightField<K>, landing: Landing, rule: Readonly<ReposeRule>): number[] {
  const { cell: size, originX, originZ } = hf.spec;
  const [x, , z] = landing.point;
  const r = rule.impactRadius;
  const out: [number, number][] = [];
  const i0 = Math.floor((x - r - originX) / size);
  const i1 = Math.floor((x + r - originX) / size);
  const j0 = Math.floor((z - r - originZ) / size);
  const j1 = Math.floor((z + r - originZ) / size);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const cell = hf.index(i, j);
      if (cell < 0) continue;
      const dx = Math.max(originX + i * size - x, 0, x - (originX + (i + 1) * size));
      const dz = Math.max(originZ + j * size - z, 0, z - (originZ + (j + 1) * size));
      const d = Math.hypot(dx, dz);
      if (d <= r) out.push([cell, d]);
    }
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([c]) => c);
}

export interface Promotion<K> {
  key: K;
  reason: 'impact' | 'steep';
  /** Raise the rebuilt ragdoll by this (m) to clear the columns left under it. */
  lift: number;
}

export interface RelaxResult<K> {
  promoted: Promotion<K>[];
  /** Surface records left frozen this call because their cluster is larger than `cap`. */
  tooLarge: number;
  /** Cells whose height changed (feed ColumnSet.sync through rowsAround). */
  changed: number[];
}

export class Relaxer<K> {
  readonly rule: Readonly<ReposeRule>;
  /** Cells waiting for a steepness check, in arrival order. */
  private readonly queue = new Set<number>();

  constructor(rule: Partial<ReposeRule> = {}) {
    this.rule = { ...REPOSE_DEFAULTS, ...rule };
    const r = this.rule;
    if (!(r.reposeDeg > 0 && r.reposeDeg < 90 && r.baseline > 0 && r.band >= 0 && r.cap >= 1 && r.maxLift >= 0 && r.impactRadius >= 0 && r.horizon >= 0 && r.maxChecks >= 1 && r.maxQueue >= 1 && r.fallingSpeed >= 0)) {
      throw new Error(`bad repose rule ${JSON.stringify(r)}`);
    }
  }

  get queued(): number {
    return this.queue.size;
  }

  /** Queue cells (and everything within the slope baseline of them) for a steepness check. */
  watch(hf: HeightField<K>, cells: Iterable<number>): void {
    const span = spanCells(hf, this.rule);
    const { nx } = hf.spec;
    for (const c of cells) {
      const i = c % nx;
      const j = (c - i) / nx;
      for (let dj = -span; dj <= span; dj++) {
        for (let di = -span; di <= span; di++) {
          const n = hf.index(i + di, j + dj);
          if (n >= 0 && this.queue.size < this.rule.maxQueue) this.queue.add(n);
        }
      }
    }
  }

  /**
   * The records that rise more than `maxLift` above `key`'s bottom in a cell they
   * share (quantized, as their slabs stand), by add order: promoted without them,
   * `key` would be lifted over them.
   */
  overlappers(hf: HeightField<K>, key: K): K[] {
    const fp = hf.footprintOf(key);
    if (!fp) return [];
    const found = new Map<K, number>();
    fp.cells.forEach((cell, k) => {
      const clear = fp.bottom[k]! + this.rule.maxLift;
      for (const e of hf.stack(cell)) {
        if (quantizeUp(hf.spec, e.top) <= clear) break;
        if (e.key !== key && !found.has(e.key)) found.set(e.key, e.seq);
      }
    });
    return [...found.entries()].sort((a, b) => a[1] - b[1]).map(([k]) => k);
  }

  /** `key` and everything it must come back with (overlappers, transitively), or null once past `limit`. */
  cluster(hf: HeightField<K>, key: K, limit: number): K[] | null {
    const out = [key];
    const seen = new Set<K>(out);
    for (let i = 0; i < out.length; i++) {
      for (const o of this.overlappers(hf, out[i]!)) {
        if (seen.has(o)) continue;
        seen.add(o);
        out.push(o);
        if (out.length > limit) return null;
      }
    }
    return out;
  }

  /**
   * One relaxation step: landings first (in the order given), then queued cells
   * that are over-steep (steepest first). Promoted records are **removed from
   * `hf`**; the caller rebuilds them as active ragdolls, raised by `lift`.
   */
  step(hf: HeightField<K>, landings: readonly Landing[]): RelaxResult<K> {
    const rule = this.rule;
    const seeds: { cell: number; reason: 'impact' | 'steep' }[] = [];
    for (const landing of landings) {
      if (landing.speed < rule.impactSpeed) continue;
      for (const cell of impactCells(hf, landing, rule)) seeds.push({ cell, reason: 'impact' });
    }
    const checked: [number, number][] = [];
    for (const cell of this.queue) {
      if (checked.length >= rule.maxChecks) break;
      this.queue.delete(cell);
      const s = steepness(hf, cell, rule);
      if (s > rule.reposeDeg && hf.stack(cell).length > 0) checked.push([cell, s]);
    }
    checked.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [cell] of checked) seeds.push({ cell, reason: 'steep' });

    const chosen: Promotion<K>[] = [];
    const taken = new Set<K>();
    const tooLargeKeys = new Set<K>();
    const waiting: number[] = [];
    let next = 0;
    for (; next < seeds.length && chosen.length < rule.cap; next++) {
      const seed = seeds[next]!;
      // Every record reaching the cell's top (within `band`): the surface layer there.
      const stack = hf.stack(seed.cell);
      const lid = (stack[0]?.top ?? Infinity) - rule.band;
      let deferred = false;
      for (const e of stack) {
        if (e.top < lid) break;
        if (taken.has(e.key) || tooLargeKeys.has(e.key)) continue;
        const group = this.cluster(hf, e.key, rule.cap);
        if (!group) {
          tooLargeKeys.add(e.key);
          continue;
        }
        const fresh = group.filter((k) => !taken.has(k));
        if (chosen.length + fresh.length > rule.cap) {
          deferred = true;
          continue;
        }
        for (const k of fresh) {
          taken.add(k);
          chosen.push({ key: k, reason: seed.reason, lift: 0 });
        }
      }
      if (deferred && seed.reason === 'steep') waiting.push(seed.cell);
    }
    // Steep cells the cap cut off wait for the next call.
    for (let k = next; k < seeds.length; k++) if (seeds[k]!.reason === 'steep') waiting.push(seeds[k]!.cell);
    for (const cell of waiting) if (this.queue.size < rule.maxQueue) this.queue.add(cell);

    const footprints = chosen.map((p) => hf.footprintOf(p.key)!);
    const changed = new Set<number>();
    for (const p of chosen) for (const c of hf.remove(p.key)) changed.add(c);
    chosen.forEach((p, n) => {
      const fp = footprints[n]!;
      let lift = 0;
      fp.cells.forEach((cell, k) => {
        lift = Math.max(lift, quantizeUp(hf.spec, hf.height(cell)) - fp.bottom[k]!);
      });
      p.lift = lift;
    });
    const cells = [...changed].sort((a, b) => a - b);
    this.watch(hf, cells);
    return { promoted: chosen, tooLarge: tooLargeKeys.size, changed: cells };
  }
}
