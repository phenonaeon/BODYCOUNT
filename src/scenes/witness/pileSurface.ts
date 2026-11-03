// The pile's top surface as the promotion trigger sees it (todo M1.5). Rapier
// cannot see the pile, so a hero hands off when its trunk comes within
// promoteHeight of the surface under it (physics/promotion.ts). The cone model
// in ballistic.ts is the plan; the real pile can grow taller than the cone
// (a steep heap, a body lying on top), and a hero handed off *inside* the pile
// is an explosion. So the bench takes the higher of the two: the cone, and
// this grid of the real pile, rebuilt from every solver readback.
//
// Each cell keeps the highest point any part reaches: centre height plus the
// part's bounding radius, so the grid errs high, never low. Queries take the
// highest cell under a disc around the hero, because a tilted body reaches
// sideways as well as down. The grid lags the pile by up to one readback
// (30 steps, 0.5 s): promoteHeight carries 0.39 m of margin over its safe
// floor for that and for the cone's slack.
// Pure (Float32Array only), node-tested in tools/witness/handoff.mts.

export const PILE_SURFACE_DEFAULTS = {
  /** Cell edge (m): about a forearm. */
  cell: 0.5,
  /** The grid covers [-halfExtent, halfExtent]² around the stage origin (m). */
  halfExtent: 48,
  /** Query disc radius (m) around a hero's trunk: a tilted body's sideways reach. */
  reach: 1.5,
} as const;

export class PileSurface {
  readonly cell: number;
  readonly halfExtent: number;
  private readonly n: number;
  private readonly top: Float32Array;
  private points = 0;

  constructor(cell: number = PILE_SURFACE_DEFAULTS.cell, halfExtent: number = PILE_SURFACE_DEFAULTS.halfExtent) {
    if (!(cell > 0 && halfExtent > cell)) throw new Error(`bad pile surface grid ${cell} / ${halfExtent}`);
    this.cell = cell;
    this.halfExtent = halfExtent;
    this.n = Math.ceil((2 * halfExtent) / cell);
    this.top = new Float32Array(this.n * this.n);
  }

  /** Back to bare ground (height 0 everywhere). */
  clear(): void {
    this.top.fill(0);
    this.points = 0;
  }

  /** Point samples since the last clear. */
  get count(): number {
    return this.points;
  }

  private index(v: number): number {
    return Math.min(this.n - 1, Math.max(0, Math.floor((v + this.halfExtent) / this.cell)));
  }

  /** A part centred at (x, y, z) with bounding radius `bound`: raises every cell its bound covers. */
  add(x: number, y: number, z: number, bound: number): void {
    // Off the grid (a body flung far): ignored, rather than clamped onto an edge cell.
    if (![x, y, z, bound].every(Number.isFinite) || Math.abs(x) > this.halfExtent || Math.abs(z) > this.halfExtent) return;
    const h = y + bound;
    const i0 = this.index(x - bound), i1 = this.index(x + bound);
    const k0 = this.index(z - bound), k1 = this.index(z + bound);
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        const c = k * this.n + i;
        if (h > this.top[c]!) this.top[c] = h;
      }
    }
    this.points++;
  }

  /** Highest surface within `radius` (a square of side 2·radius, erring high) of (x, z); 0 is the ground. */
  heightNear(x: number, z: number, radius: number = PILE_SURFACE_DEFAULTS.reach): number {
    const i0 = this.index(x - radius), i1 = this.index(x + radius);
    const k0 = this.index(z - radius), k1 = this.index(z + radius);
    let best = 0;
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) best = Math.max(best, this.top[k * this.n + i]!);
    }
    return best;
  }
}
