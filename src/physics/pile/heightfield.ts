// Max-height heightfield of the frozen core (todo M1.1e, research §4.2). Pure: no
// GPU, no three, no three-avbd, so tools/physics/shell.mts tests it in node.
//
// Frozen ragdolls leave the solver; what active bodies then collide with is this
// grid's surface (as columns.ts colliders). Each frozen record is rasterized
// conservatively: for every cell its parts reach, the highest and lowest point of
// the parts *inside that cell's vertical prism*. For a box the maximum of y over
// box ∩ prism is exact: it sits at a vertex of that convex polytope, and those are
// box corners inside the prism, box edges crossing the prism's side planes, or the
// prism's four vertical edge lines through the box. For the head sphere it is the
// sphere's height above the cell's nearest point. Touching a cell counts.
//
// Each cell keeps every record that reaches it, highest first, so removing a
// record (re-promotion) recomputes the cell exactly from what is left.

import { POSE_STRIDE } from '../avbd/freeze.ts';
import { PART_SHAPES, type PartShape } from '../avbd/ragdollShape.ts';

export interface GridSpec {
  /** Cell edge (m). */
  cell: number;
  nx: number;
  nz: number;
  /** World x and z of the grid's low corner: cell (i, j) spans x ∈ [originX + i·cell, +cell). */
  originX: number;
  originZ: number;
  /** World y of the ground under the pile: an empty cell's height. */
  floor: number;
  /** Collider height step (m): column tops round *up* to floor + k·quantum. */
  quantum: number;
}

/**
 * Starting values, untuned (no GPU in the session that wrote them). 0.4 m cells are
 * about a limb's length across; the 0.05 m quantum lets equal-height runs merge
 * while lifting the surface at most 5 cm above the frozen bodies it stands for.
 */
export const GRID_DEFAULTS = { cell: 0.4, quantum: 0.05 } as const;

/** A square grid of side `extent` (m) centred on (cx, cz). */
export function centredGrid(extent: number, options: { cell?: number; quantum?: number; floor?: number; centre?: readonly [number, number] } = {}): GridSpec {
  const cell = options.cell ?? GRID_DEFAULTS.cell;
  const quantum = options.quantum ?? GRID_DEFAULTS.quantum;
  const n = Math.ceil(extent / cell);
  const [cx, cz] = options.centre ?? [0, 0];
  if (!(cell > 0 && quantum > 0 && n > 0)) throw new Error(`bad grid: extent ${extent}, cell ${cell}, quantum ${quantum}`);
  return { cell, nx: n, nz: n, originX: cx - (n * cell) / 2, originZ: cz - (n * cell) / 2, floor: options.floor ?? 0, quantum };
}

/** Height rounded up to the collider quantum, never below the floor. */
export function quantizeUp(spec: GridSpec, h: number): number {
  return spec.floor + quantumSteps(spec, h) * spec.quantum;
}

/** Quantum steps above the floor that `h` rounds up to (0 at or under the floor). */
export function quantumSteps(spec: GridSpec, h: number): number {
  return Math.max(0, Math.ceil((h - spec.floor) / spec.quantum - 1e-9));
}

/** What one frozen record covers: per touched cell, its highest and lowest point there. */
export interface Footprint {
  /** Cell indices (i + j·nx), ascending. */
  cells: number[];
  top: number[];
  bottom: number[];
  /** Part of a shape lies outside the grid (that part is not in `cells`). */
  clipped: boolean;
}

/** A cell's [top, bottom] while rasterizing. */
export type Span = [number, number];
/** Inclusive slack on cell edges, so a shape exactly touching a cell counts. */
const EDGE = 1e-6;

function widen(acc: Map<number, Span>, cell: number, top: number, bottom: number): void {
  const s = acc.get(cell);
  if (s) {
    if (top > s[0]) s[0] = top;
    if (bottom < s[1]) s[1] = bottom;
  } else acc.set(cell, [top, bottom]);
}

/** Cell range a world interval covers, clipped; `clipped` says whether clipping cut anything. */
function cellRange(origin: number, cell: number, n: number, lo: number, hi: number): { i0: number; i1: number; clipped: boolean } {
  const a = Math.floor((lo - origin) / cell);
  const b = Math.floor((hi - origin) / cell);
  return { i0: Math.max(0, a), i1: Math.min(n - 1, b), clipped: a < 0 || b > n - 1 };
}

/** Rotation matrix columns (the box's local axes in world) from a unit quaternion x y z w. */
function axesOf(q: ArrayLike<number>): [number, number, number][] {
  const l = Math.hypot(q[0] ?? 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 1) || 1;
  const x = (q[0] ?? 0) / l, y = (q[1] ?? 0) / l, z = (q[2] ?? 0) / l, w = (q[3] ?? 1) / l;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
}

/** Box corner indices joined by an edge (bit k of the index: sign on axis k). */
const BOX_EDGES: readonly [number, number][] = (() => {
  const e: [number, number][] = [];
  for (let a = 0; a < 8; a++) for (let k = 0; k < 3; k++) if (!(a & (1 << k))) e.push([a, a | (1 << k)]);
  return e;
})();

/**
 * Exact max/min y of an oriented box over each cell prism it reaches, into `acc`.
 * Returns true when part of the box lies outside the grid.
 */
export function rasterizeBox(spec: GridSpec, centre: ArrayLike<number>, rotation: ArrayLike<number>, half: ArrayLike<number>, acc: Map<number, Span>): boolean {
  const c = [centre[0] ?? 0, centre[1] ?? 0, centre[2] ?? 0];
  const h = [half[0] ?? 0, half[1] ?? 0, half[2] ?? 0];
  const ax = axesOf(rotation);
  const corners: [number, number, number][] = [];
  for (let a = 0; a < 8; a++) {
    const s = [a & 1 ? 1 : -1, a & 2 ? 1 : -1, a & 4 ? 1 : -1];
    const p: [number, number, number] = [c[0]!, c[1]!, c[2]!];
    for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) p[d] += s[k]! * h[k]! * ax[k]![d]!;
    corners.push(p);
  }
  const xs = corners.map((p) => p[0]);
  const zs = corners.map((p) => p[2]);
  const ri = cellRange(spec.originX, spec.cell, spec.nx, Math.min(...xs) - EDGE, Math.max(...xs) + EDGE);
  const rj = cellRange(spec.originZ, spec.cell, spec.nz, Math.min(...zs) - EDGE, Math.max(...zs) + EDGE);
  for (let j = rj.i0; j <= rj.i1; j++) {
    const z0 = spec.originZ + j * spec.cell - EDGE;
    const z1 = z0 + spec.cell + 2 * EDGE;
    for (let i = ri.i0; i <= ri.i1; i++) {
      const x0 = spec.originX + i * spec.cell - EDGE;
      const x1 = x0 + spec.cell + 2 * EDGE;
      let top = -Infinity;
      let bottom = Infinity;
      const take = (y: number): void => {
        if (y > top) top = y;
        if (y < bottom) bottom = y;
      };
      // Box corners inside the prism.
      for (const p of corners) if (p[0] >= x0 && p[0] <= x1 && p[2] >= z0 && p[2] <= z1) take(p[1]);
      // Box edges crossing the prism's side planes, inside the other two bounds.
      for (const [ia, ib] of BOX_EDGES) {
        const p = corners[ia]!;
        const q = corners[ib]!;
        for (const X of [x0, x1]) {
          if ((p[0] - X) * (q[0] - X) > 0 || p[0] === q[0]) continue;
          const t = (X - p[0]) / (q[0] - p[0]);
          const z = p[2] + t * (q[2] - p[2]);
          if (z >= z0 && z <= z1) take(p[1] + t * (q[1] - p[1]));
        }
        for (const Z of [z0, z1]) {
          if ((p[2] - Z) * (q[2] - Z) > 0 || p[2] === q[2]) continue;
          const t = (Z - p[2]) / (q[2] - p[2]);
          const x = p[0] + t * (q[0] - p[0]);
          if (x >= x0 && x <= x1) take(p[1] + t * (q[1] - p[1]));
        }
      }
      // The prism's vertical edges through the box: a y interval per slab of the box.
      for (const X of [x0, x1]) {
        for (const Z of [z0, z1]) {
          let lo = -Infinity;
          let hi = Infinity;
          for (let k = 0; k < 3 && lo <= hi; k++) {
            const e = ax[k]!;
            const a = e[0]! * (X - c[0]!) + e[2]! * (Z - c[2]!);
            if (Math.abs(e[1]!) < 1e-12) {
              if (Math.abs(a) > h[k]!) lo = Infinity;
              continue;
            }
            const s0 = (-h[k]! - a) / e[1]!;
            const s1 = (h[k]! - a) / e[1]!;
            lo = Math.max(lo, Math.min(s0, s1));
            hi = Math.min(hi, Math.max(s0, s1));
          }
          if (lo <= hi) {
            take(c[1]! + hi);
            take(c[1]! + lo);
          }
        }
      }
      if (top > -Infinity) widen(acc, i + j * spec.nx, top, bottom);
    }
  }
  return ri.clipped || rj.clipped;
}

/** Exact max/min y of a sphere over each cell prism it reaches, into `acc`. True when clipped. */
export function rasterizeSphere(spec: GridSpec, centre: ArrayLike<number>, radius: number, acc: Map<number, Span>): boolean {
  const cx = centre[0] ?? 0, cy = centre[1] ?? 0, cz = centre[2] ?? 0;
  const ri = cellRange(spec.originX, spec.cell, spec.nx, cx - radius - EDGE, cx + radius + EDGE);
  const rj = cellRange(spec.originZ, spec.cell, spec.nz, cz - radius - EDGE, cz + radius + EDGE);
  for (let j = rj.i0; j <= rj.i1; j++) {
    const z0 = spec.originZ + j * spec.cell - EDGE;
    const dz = Math.max(z0 - cz, 0, cz - (z0 + spec.cell + 2 * EDGE));
    for (let i = ri.i0; i <= ri.i1; i++) {
      const x0 = spec.originX + i * spec.cell - EDGE;
      const dx = Math.max(x0 - cx, 0, cx - (x0 + spec.cell + 2 * EDGE));
      const d2 = dx * dx + dz * dz;
      if (d2 > radius * radius) continue;
      const rise = Math.sqrt(radius * radius - d2);
      widen(acc, i + j * spec.nx, cy + rise, cy - rise);
    }
  }
  return ri.clipped || rj.clipped;
}

function toFootprint(acc: Map<number, Span>, clipped: boolean): Footprint {
  const cells = [...acc.keys()].sort((a, b) => a - b);
  return { cells, top: cells.map((c) => acc.get(c)![0]), bottom: cells.map((c) => acc.get(c)![1]), clipped };
}

/** One shape at one pose (for tests and single bodies). */
export function rasterizeShape(spec: GridSpec, shape: PartShape, position: ArrayLike<number>, rotation: ArrayLike<number>): Footprint {
  const acc = new Map<number, Span>();
  const clipped = shape.kind === 'box' ? rasterizeBox(spec, position, rotation, shape.half, acc) : rasterizeSphere(spec, position, shape.radius, acc);
  return toFootprint(acc, clipped);
}

/** A frozen ragdoll's poses (POSE_STRIDE floats per part, `shapes` order) rasterized. */
export function rasterizeRecord(spec: GridSpec, poses: Float32Array, shapes: readonly PartShape[] = PART_SHAPES): Footprint {
  if (poses.length !== shapes.length * POSE_STRIDE) throw new Error(`rasterizeRecord: ${poses.length} floats for ${shapes.length} parts`);
  const acc = new Map<number, Span>();
  let clipped = false;
  shapes.forEach((shape, k) => {
    const o = k * POSE_STRIDE;
    const position = poses.subarray(o, o + 3);
    const c = shape.kind === 'box' ? rasterizeBox(spec, position, poses.subarray(o + 3, o + 7), shape.half, acc) : rasterizeSphere(spec, position, shape.radius, acc);
    clipped ||= c;
  });
  return toFootprint(acc, clipped);
}

/** One record's reach in one cell. */
export interface CellEntry<K> {
  key: K;
  /** Order of `add`: the tie-break, so everything here is deterministic. */
  seq: number;
  top: number;
  bottom: number;
}

/** A body as the shell sees it for burial checks: a bounding sphere. */
export interface Sphere {
  position: ArrayLike<number>;
  radius: number;
}

export class HeightField<K> {
  readonly spec: GridSpec;
  private readonly heights: Float64Array;
  /** Per cell: every record reaching it, highest top first (ties: earlier add first). */
  private readonly stacks: (CellEntry<K>[] | undefined)[];
  private readonly records = new Map<K, { seq: number; footprint: Footprint }>();
  private nextSeq = 0;

  constructor(spec: GridSpec) {
    if (!(spec.cell > 0 && spec.quantum > 0 && spec.nx > 0 && spec.nz > 0)) throw new Error(`bad grid ${JSON.stringify(spec)}`);
    this.spec = spec;
    this.heights = new Float64Array(spec.nx * spec.nz).fill(spec.floor);
    this.stacks = new Array<CellEntry<K>[] | undefined>(spec.nx * spec.nz);
  }

  /** Records in the field. */
  get size(): number {
    return this.records.size;
  }

  has(key: K): boolean {
    return this.records.has(key);
  }

  keys(): IterableIterator<K> {
    return this.records.keys();
  }

  footprintOf(key: K): Footprint | undefined {
    return this.records.get(key)?.footprint;
  }

  /** Cell index of (i, j), or -1 outside the grid. */
  index(i: number, j: number): number {
    return i >= 0 && j >= 0 && i < this.spec.nx && j < this.spec.nz ? i + j * this.spec.nx : -1;
  }

  /** Cell under world (x, z), or -1 outside the grid. */
  cellAt(x: number, z: number): number {
    return this.index(Math.floor((x - this.spec.originX) / this.spec.cell), Math.floor((z - this.spec.originZ) / this.spec.cell));
  }

  /** World x, z of a cell's centre. */
  centreOf(cell: number): [number, number] {
    const i = cell % this.spec.nx;
    const j = (cell - i) / this.spec.nx;
    return [this.spec.originX + (i + 0.5) * this.spec.cell, this.spec.originZ + (j + 0.5) * this.spec.cell];
  }

  /** Max height of a cell (the floor when empty or outside). */
  height(cell: number): number {
    return cell < 0 ? this.spec.floor : (this.heights[cell] ?? this.spec.floor);
  }

  heightAt(x: number, z: number): number {
    return this.height(this.cellAt(x, z));
  }

  /** Records reaching a cell, highest first. */
  stack(cell: number): readonly CellEntry<K>[] {
    return this.stacks[cell] ?? [];
  }

  /** Adds a record; returns the cells whose height rose. */
  add(key: K, footprint: Footprint): number[] {
    if (this.records.has(key)) throw new Error(`heightfield: record ${String(key)} added twice`);
    const seq = this.nextSeq++;
    this.records.set(key, { seq, footprint });
    const changed: number[] = [];
    footprint.cells.forEach((cell, k) => {
      if (cell < 0 || cell >= this.heights.length) throw new Error(`heightfield: cell ${cell} outside the grid`);
      const entry: CellEntry<K> = { key, seq, top: footprint.top[k]!, bottom: footprint.bottom[k]! };
      const stack = (this.stacks[cell] ??= []);
      let at = stack.length;
      while (at > 0 && stack[at - 1]!.top < entry.top) at--;
      stack.splice(at, 0, entry);
      if (at === 0 && entry.top > this.heights[cell]!) {
        this.heights[cell] = entry.top;
        changed.push(cell);
      }
    });
    return changed;
  }

  /** Removes a record; returns the cells whose height fell. */
  remove(key: K): number[] {
    const rec = this.records.get(key);
    if (!rec) return [];
    this.records.delete(key);
    const changed: number[] = [];
    for (const cell of rec.footprint.cells) {
      const stack = this.stacks[cell];
      if (!stack) continue;
      const at = stack.findIndex((e) => e.seq === rec.seq);
      if (at < 0) continue;
      stack.splice(at, 1);
      const h = Math.max(this.spec.floor, stack[0]?.top ?? this.spec.floor);
      if (stack.length === 0) this.stacks[cell] = undefined;
      if (h !== this.heights[cell]) {
        this.heights[cell] = h;
        changed.push(cell);
      }
    }
    return changed;
  }

  /**
   * Whether adding `footprint` would raise a cell's collider top into one of
   * `bodies` (active bodies, as bounding spheres): the shell would then bury them.
   * Only cells the footprint raises are judged, at their quantized new top.
   */
  wouldBury(footprint: Footprint, bodies: readonly Sphere[]): boolean {
    const { cell: size, originX, originZ } = this.spec;
    for (let k = 0; k < footprint.cells.length; k++) {
      const cell = footprint.cells[k]!;
      const old = this.height(cell);
      const top = footprint.top[k]!;
      if (top <= old) continue;
      const lid = quantizeUp(this.spec, top);
      const i = cell % this.spec.nx;
      const j = (cell - i) / this.spec.nx;
      const x0 = originX + i * size;
      const z0 = originZ + j * size;
      for (const b of bodies) {
        const px = b.position[0] ?? 0, py = b.position[1] ?? 0, pz = b.position[2] ?? 0;
        const dx = Math.max(x0 - px, 0, px - (x0 + size));
        const dz = Math.max(z0 - pz, 0, pz - (z0 + size));
        const d2 = dx * dx + dz * dz;
        if (d2 >= b.radius * b.radius) continue;
        if (py - Math.sqrt(b.radius * b.radius - d2) < lid) return true;
      }
    }
    return false;
  }
}
