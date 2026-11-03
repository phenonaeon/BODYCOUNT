// Heightfield → solver colliders (todo M1.1e). Pure; tools/physics/shell.mts tests it.
//
// three-avbd 0.3.0 has boxes, spheres and hulls but no heightfield shape, and a
// body's size is fixed for its life (`Body.size` is readonly; only pose and
// velocity can be rewritten). Its broadphase also sets the size of its uniform grid
// from the bodies' bounding radii: up to 64 bodies above 2× the median radius are
// tested against everything, and past those the largest left size the cells
// (avbd3d/gpu/radii.ts). Hundreds of tall columns would set metre-scale cells and
// turn the broadphase quadratic. So the surface is built from **slabs**: fixed
// boxes of one thickness whose half-diagonal stays under the ragdoll trunk's
// (0.76 m), so they never size the grid.
//
// - A cell's top slab sits at its quantized height. More slabs stack under it down
//   to its lowest 4-neighbour, so the wall between a high and a low cell is closed
//   (a body can't slide under a slab). Below that the core needs no collider:
//   nothing active reaches it.
// - Runs of cells along x with the same quantized top and the same stack depth
//   merge into one wider slab, up to `maxRun` cells (the radius limit).
// - Every slab of a given run length has the same size, so a slab whose cell
//   changed height is *moved* (`Body.set`), not re-made. `ColumnSet.sync` diffs the
//   dirty rows: same slab, new height → move; leftovers of equal run length pair up
//   as moves; only the rest are adds and removes, with removes first so adds
//   reuse the freed slots and the slot high-water stays at the live slab count.

import { quantumSteps, type GridSpec, type HeightField } from './heightfield.ts';

export interface ColumnRule {
  /** Slab thickness (m). */
  slab: number;
  /** Most cells one slab spans along x. */
  maxRun: number;
}

/** Half-diagonal limit for a slab: just under the ragdoll trunk's 0.761 m. */
export const SLAB_MAX_RADIUS = 0.75;

/** Most cells a slab may span along x while its half-diagonal stays ≤ maxRadius (at least 1). */
export function maxRunFor(cell: number, slab: number, maxRadius = SLAB_MAX_RADIUS): number {
  const room = maxRadius * maxRadius - (cell / 2) ** 2 - (slab / 2) ** 2;
  return room <= 0 ? 1 : Math.max(1, Math.floor((2 * Math.sqrt(room)) / cell + 1e-9));
}

/** Untuned: 0.4 m slabs on 0.4 m cells; maxRun 3 (a 1.2 m slab, half-diagonal 0.66 m). */
export function columnDefaults(spec: GridSpec): ColumnRule {
  const slab = 0.4;
  return { slab, maxRun: maxRunFor(spec.cell, slab) };
}

/** One collider box: `level` 0 is the top slab of its run. */
export interface Slab {
  key: string;
  row: number;
  i0: number;
  len: number;
  level: number;
  /** Quantum steps of the run's top above the floor. */
  steps: number;
}

export interface SlabBox {
  halfExtents: [number, number, number];
  position: [number, number, number];
}

/** The box a slab stands for. */
export function slabBox(spec: GridSpec, rule: ColumnRule, s: Slab): SlabBox {
  const top = spec.floor + s.steps * spec.quantum;
  return {
    halfExtents: [(s.len * spec.cell) / 2, rule.slab / 2, spec.cell / 2],
    position: [spec.originX + (s.i0 + s.len / 2) * spec.cell, top - (s.level + 0.5) * rule.slab, spec.originZ + (s.row + 0.5) * spec.cell],
  };
}

const slabKey = (row: number, i0: number, len: number, level: number): string => `${row}:${i0}:${len}:${level}`;

/** The slabs of one grid row, from the field as it is now. */
export function rowSlabs<K>(hf: HeightField<K>, row: number, rule: ColumnRule): Slab[] {
  const { nx, nz, quantum } = hf.spec;
  const steps = (i: number, j: number): number => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : quantumSteps(hf.spec, hf.height(i + j * nx)));
  const perCell: { steps: number; levels: number }[] = [];
  for (let i = 0; i < nx; i++) {
    const k = steps(i, row);
    if (k === 0) {
      perCell.push({ steps: 0, levels: 0 });
      continue;
    }
    const low = Math.min(steps(i - 1, row), steps(i + 1, row), steps(i, row - 1), steps(i, row + 1));
    const wall = Math.ceil(((k - low) * quantum) / rule.slab - 1e-9);
    const toFloor = Math.ceil((k * quantum) / rule.slab - 1e-9);
    perCell.push({ steps: k, levels: Math.max(1, Math.min(wall, toFloor)) });
  }
  const out: Slab[] = [];
  let i = 0;
  while (i < nx) {
    const c = perCell[i]!;
    if (c.levels === 0) {
      i++;
      continue;
    }
    let len = 1;
    while (len < rule.maxRun && i + len < nx && perCell[i + len]!.steps === c.steps && perCell[i + len]!.levels === c.levels) len++;
    for (let level = 0; level < c.levels; level++) out.push({ key: slabKey(row, i, len, level), row, i0: i, len, level, steps: c.steps });
    i += len;
  }
  return out;
}

export type SlabOp =
  | { kind: 'remove'; slab: Slab }
  | { kind: 'move'; from: Slab; to: Slab }
  | { kind: 'add'; slab: Slab };

const bySlab = (a: Slab, b: Slab): number => a.row - b.row || a.i0 - b.i0 || a.level - b.level;

/** The slabs standing now, by row; `sync` brings dirty rows up to date. */
export class ColumnSet {
  readonly rule: ColumnRule;
  private readonly rows = new Map<number, Slab[]>();
  private count = 0;

  constructor(rule: ColumnRule) {
    if (!(rule.slab > 0 && rule.maxRun >= 1)) throw new Error(`bad column rule ${JSON.stringify(rule)}`);
    this.rule = rule;
  }

  /** Slabs standing. */
  get size(): number {
    return this.count;
  }

  *slabs(): IterableIterator<Slab> {
    for (const row of this.rows.values()) yield* row;
  }

  /**
   * Rebuilds `rows` from the field and returns the ops that turn the old slabs into
   * the new ones: removes, then moves, then adds. A cell's height change also moves
   * its neighbours' wall depth, so callers pass rows j-1..j+1 of every changed cell
   * (`rowsAround`).
   */
  sync<K>(hf: HeightField<K>, rows: Iterable<number>): SlabOp[] {
    const dirty = [...new Set(rows)].filter((r) => r >= 0 && r < hf.spec.nz).sort((a, b) => a - b);
    const oldByKey = new Map<string, Slab>();
    const fresh: Slab[] = [];
    for (const r of dirty) {
      for (const s of this.rows.get(r) ?? []) oldByKey.set(s.key, s);
      const now = rowSlabs(hf, r, this.rule);
      fresh.push(...now);
      this.count += now.length - (this.rows.get(r)?.length ?? 0);
      if (now.length) this.rows.set(r, now);
      else this.rows.delete(r);
    }
    const moves: SlabOp[] = [];
    const unmatchedNew: Slab[] = [];
    for (const s of fresh) {
      const old = oldByKey.get(s.key);
      if (!old) {
        unmatchedNew.push(s);
        continue;
      }
      oldByKey.delete(s.key);
      if (old.steps !== s.steps) moves.push({ kind: 'move', from: old, to: s });
    }
    // Same-size leftovers pair up as moves (a slab's size is its run length).
    const spare = new Map<number, Slab[]>();
    for (const s of [...oldByKey.values()].sort(bySlab)) {
      const list = spare.get(s.len) ?? [];
      list.push(s);
      spare.set(s.len, list);
    }
    const adds: SlabOp[] = [];
    for (const s of unmatchedNew.sort(bySlab)) {
      const from = spare.get(s.len)?.shift();
      if (from) moves.push({ kind: 'move', from, to: s });
      else adds.push({ kind: 'add', slab: s });
    }
    const removes: SlabOp[] = [];
    for (const list of [...spare.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l)) for (const s of list) removes.push({ kind: 'remove', slab: s });
    return [...removes, ...moves, ...adds];
  }
}

/** Rows whose slabs may change when these cells change height (each cell's row and its two neighbours). */
export function rowsAround(spec: GridSpec, cells: Iterable<number>): Set<number> {
  const rows = new Set<number>();
  for (const c of cells) {
    const j = Math.floor(c / spec.nx);
    for (const r of [j - 1, j, j + 1]) if (r >= 0 && r < spec.nz) rows.add(r);
  }
  return rows;
}

/** What applying ops needs from the solver side. */
export interface SlabIO<H> {
  add: (slab: Slab) => H;
  move: (handle: H, slab: Slab) => void;
  remove: (handle: H) => void;
}

/** Applies `sync` ops, keeping `handles` (slab key → collider) in step. */
export function applySlabOps<H>(ops: readonly SlabOp[], handles: Map<string, H>, io: SlabIO<H>): void {
  for (const op of ops) {
    if (op.kind === 'add') {
      handles.set(op.slab.key, io.add(op.slab));
      continue;
    }
    const key = op.kind === 'remove' ? op.slab.key : op.from.key;
    const h = handles.get(key);
    if (h === undefined) throw new Error(`slab ${key} has no collider`);
    handles.delete(key);
    if (op.kind === 'remove') io.remove(h);
    else {
      io.move(h, op.to);
      handles.set(op.to.key, h);
    }
  }
}
