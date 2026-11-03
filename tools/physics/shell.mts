// Active shell over a frozen core (todo M1.1e). No GPU: the heightfield raster,
// add/remove, angle-of-repose relaxation, re-promotion and the slab colliders.
// Usage: npm run physics:shell

import { POSE_STRIDE, freezeRecord, type PartPose } from '../../src/physics/avbd/freeze.ts';
import { PART_OFFSETS, PART_SHAPES, restBetween } from '../../src/physics/avbd/ragdollShape.ts';
import { ColumnSet, SLAB_MAX_RADIUS, applySlabOps, columnDefaults, maxRunFor, rowSlabs, rowsAround, slabBox, type Slab } from '../../src/physics/pile/columns.ts';
import { HeightField, centredGrid, quantizeUp, rasterizeRecord, rasterizeShape, type Footprint, type GridSpec } from '../../src/physics/pile/heightfield.ts';
import { Relaxer, impactCells, isOverSteep, predictLanding, steepness, type Landing } from '../../src/physics/pile/relax.ts';

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

// Deterministic PRNG (mulberry32).
const rng = (seed: number): (() => number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Q = [number, number, number, number];
type V = [number, number, number];
const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const rotate = (q: Q, v: V): V => {
  const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [r[0], r[1], r[2]];
};
const axisAngle = (axis: V, angle: number): Q => {
  const l = Math.hypot(...axis);
  const s = Math.sin(angle / 2) / l;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
const randomQuat = (r: () => number): Q => axisAngle([r() - 0.5, r() - 0.5, r() - 0.5], r() * Math.PI * 2);
const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps;

/** Plain grid with its corner at the origin. */
const grid = (n: number, cell = 0.5, quantum = 0.05): GridSpec => ({ cell, nx: n, nz: n, originX: 0, originZ: 0, floor: 0, quantum });
const fpOf = (fp: Footprint): Map<number, [number, number]> => new Map(fp.cells.map((c, k) => [c, [fp.top[k]!, fp.bottom[k]!]]));
/** A footprint written by hand: cell → [top, bottom]. */
const spans = (cells: Record<number, [number, number]>): Footprint => {
  const ids = Object.keys(cells).map(Number).sort((a, b) => a - b);
  return { cells: ids, top: ids.map((c) => cells[c]![0]), bottom: ids.map((c) => cells[c]![1]), clipped: false };
};
/** A footprint written by hand: cell → top (bottom 0). */
const manual = (tops: Record<number, number>): Footprint => {
  const cells = Object.keys(tops).map(Number).sort((a, b) => a - b);
  return { cells, top: cells.map((c) => tops[c]!), bottom: cells.map(() => 0), clipped: false };
};

// ---------------------------------------------------------------- rasterization
{
  // Axis-aligned box over x [0.6, 1.4], z [0.6, 0.9], y [0, 1]: cells (1,1) and (2,1).
  const spec = grid(8);
  const fp = rasterizeShape(spec, { kind: 'box', half: [0.4, 0.5, 0.15] }, [1.0, 0.5, 0.75], [0, 0, 0, 1]);
  const m = fpOf(fp);
  check(fp.cells.join() === '9,10' && [...m.values()].every(([t, b]) => near(t, 1) && near(b, 0)) && !fp.clipped,
    `axis-aligned box covers exactly its 2 cells at top 1.0 (${fp.cells.join()})`);
}
{
  // A tilted bar (45° about z): the top falls across the cells it spans.
  const spec = grid(8);
  const q = axisAngle([0, 0, 1], Math.PI / 4);
  const fp = rasterizeShape(spec, { kind: 'box', half: [1.0, 0.1, 0.1] }, [2.0, 1.0, 2.25], q);
  const m = fpOf(fp);
  const tops = [2, 3, 4, 5].map((i) => m.get(i + 4 * 8)?.[0] ?? -1);
  check(tops.every((t, k) => k === 0 || t > tops[k - 1]!), `tilted bar: cell tops rise along its slope (${tops.map((t) => t.toFixed(3)).join(' ')})`);
}
{
  // Random boxes: every sampled interior point is inside its cell's [bottom, top]
  // (conservative), every cell with a sample is in the footprint, and the top is
  // tight (exact: within the sampling resolution of the true maximum).
  const r = rng(7);
  const spec = grid(16, 0.4);
  let worstLoose = 0;
  let ok = true;
  let tighterThanAabb = 0;
  for (let n = 0; n < 40; n++) {
    const half: V = [0.05 + r() * 0.6, 0.05 + r() * 0.6, 0.05 + r() * 0.6];
    const centre: V = [2 + r() * 2, 0.5 + r(), 2 + r() * 2];
    const q = randomQuat(r);
    const fp = rasterizeShape(spec, { kind: 'box', half }, centre, q);
    const m = fpOf(fp);
    const sampledTop = new Map<number, number>();
    const S = 24;
    for (let a = 0; a <= S; a++) for (let b = 0; b <= S; b++) for (let c = 0; c <= S; c++) {
      const local: V = [(2 * a / S - 1) * half[0], (2 * b / S - 1) * half[1], (2 * c / S - 1) * half[2]];
      const w = rotate(q, local);
      const p: V = [centre[0] + w[0], centre[1] + w[1], centre[2] + w[2]];
      const cell = Math.floor(p[0] / spec.cell) + Math.floor(p[2] / spec.cell) * spec.nx;
      const span = m.get(cell);
      if (!span || p[1] > span[0] + 1e-9 || p[1] < span[1] - 1e-9) ok = false;
      sampledTop.set(cell, Math.max(sampledTop.get(cell) ?? -Infinity, p[1]));
    }
    for (const [cell, top] of sampledTop) worstLoose = Math.max(worstLoose, m.get(cell)![0] - top);
    // Cells of the world AABB footprint vs the exact footprint.
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => rotate(q, [(k & 1 ? 1 : -1) * half[0], (k & 2 ? 1 : -1) * half[1], (k & 4 ? 1 : -1) * half[2]]));
    const span = (d: 0 | 2): number => {
      const lo = Math.floor((centre[d] + Math.min(...corners.map((c) => c[d]))) / spec.cell);
      const hi = Math.floor((centre[d] + Math.max(...corners.map((c) => c[d]))) / spec.cell);
      return hi - lo + 1;
    };
    if (fp.cells.length < span(0) * span(2)) tighterThanAabb++;
  }
  check(ok, 'rotated boxes: every interior sample lies within its cell span (conservative)');
  // The sample grid on a 1.2 m box edge is 5 cm apart, so the true max can sit up to ~the diagonal step above a sample.
  check(worstLoose < 0.12, `rotated boxes: tops are tight (worst gap to sampled max ${worstLoose.toFixed(3)} m)`);
  check(tighterThanAabb > 10, `rotated boxes: footprint tighter than the AABB in ${tighterThanAabb}/40`);
}
{
  const spec = grid(8);
  const fp = rasterizeShape(spec, { kind: 'sphere', radius: 0.2 }, [1.25, 2, 1.25], [0, 0, 0, 1]);
  const m = fpOf(fp);
  const centre = m.get(2 + 2 * 8);
  check(fp.cells.length === 1 && !!centre && near(centre[0], 2.2) && near(centre[1], 1.8), 'sphere inside one cell: top cy+r, bottom cy-r');
  const big = fpOf(rasterizeShape(spec, { kind: 'sphere', radius: 0.4 }, [1.25, 2, 1.25], [0, 0, 0, 1]));
  const side = big.get(3 + 2 * 8);
  check(big.size === 9 && !!side && near(side[0], 2 + Math.sqrt(0.16 - 0.25 * 0.25)), 'sphere over 3x3 cells: side cell top at the nearest point');
}
{
  // Clipping is reported, not silent.
  const fp = rasterizeShape(grid(4), { kind: 'box', half: [0.5, 0.5, 0.5] }, [0.2, 0.5, 1], [0, 0, 0, 1]);
  check(fp.clipped && fp.cells.length > 0, 'a box hanging off the grid is marked clipped');
}

// A ragdoll lying face up along -z, root at height y (rotated -90° about x).
const LYING = axisAngle([1, 0, 0], -Math.PI / 2);
const lyingParts = (x: number, y: number, z: number): PartPose[] =>
  PART_OFFSETS.map((o) => {
    const w = rotate(LYING, o);
    return { position: [x + w[0], y + w[1], z + w[2]] as const, rotation: LYING };
  });
const recordAt = (id: number, x: number, y: number, z: number) => freezeRecord({ group: id, reason: 'still' }, 0, lyingParts(x, y, z));
{
  const spec = centredGrid(8, { cell: 0.4 });
  const upright = freezeRecord({ group: 0, reason: 'still' }, 0, PART_OFFSETS.map((o) => ({ position: [o[0], o[1] + 1.5, o[2]] as const, rotation: [0, 0, 0, 1] as const })));
  const fp = rasterizeRecord(spec, upright.poses);
  check(near(Math.max(...fp.top), 1.5 + PART_OFFSETS[1]![1] + 0.22, 1e-5), `upright ragdoll: highest cell is the head top (${Math.max(...fp.top).toFixed(3)})`);
  const lying = rasterizeRecord(spec, recordAt(1, 0, 0.22, 0).poses);
  check(near(Math.max(...lying.top), 0.44, 1e-5) && near(Math.min(...lying.bottom), 0, 1e-5), 'lying ragdoll on the floor: top 0.44 (head), bottom 0');
  check(PART_SHAPES.length * POSE_STRIDE === upright.poses.length, 'record layout matches the part shapes');
}

// ------------------------------------------------------------ add / remove
{
  const spec = centredGrid(6, { cell: 0.4 });
  const hf = new HeightField<number>(spec);
  const r = rng(11);
  const live = new Map<number, Footprint>();
  const brute = (): Float64Array => {
    const h = new Float64Array(spec.nx * spec.nz).fill(spec.floor);
    for (const fp of live.values()) fp.cells.forEach((c, k) => { h[c] = Math.max(h[c]!, fp.top[k]!); });
    return h;
  };
  let ok = true;
  let changedOk = true;
  let next = 0;
  for (let step = 0; step < 300; step++) {
    const before = Float64Array.from({ length: spec.nx * spec.nz }, (_, c) => hf.height(c));
    let changed: number[];
    if (live.size === 0 || r() < 0.6) {
      const pose = [...Array(10)].map(() => ({ position: [(r() - 0.5) * 4, 0.2 + r() * 2, (r() - 0.5) * 4] as const, rotation: randomQuat(r) }));
      const fp = rasterizeRecord(spec, freezeRecord({ group: next, reason: 'still' }, 0, pose).poses);
      live.set(next, fp);
      changed = hf.add(next++, fp);
    } else {
      const keys = [...live.keys()];
      const k = keys[Math.floor(r() * keys.length)]!;
      live.delete(k);
      changed = hf.remove(k);
    }
    const want = brute();
    for (let c = 0; c < want.length; c++) if (hf.height(c) !== want[c]) ok = false;
    const really = [...want.keys()].filter((c) => before[c] !== want[c]);
    if (really.join() !== [...changed].sort((a, b) => a - b).join()) changedOk = false;
  }
  check(ok, `300 random adds/removes: every cell equals the brute-force max of the live records (${live.size} live)`);
  check(changedOk, 'add/remove report exactly the cells whose height changed');
  let threw = false;
  try { hf.add(0, live.values().next().value ?? manual({ 0: 1 })); hf.add(0, manual({ 0: 1 })); } catch { threw = true; }
  check(threw, 'adding a record twice throws');
  for (const k of [...live.keys()]) hf.remove(k);
  if (hf.has(0)) hf.remove(0);
  check(hf.size === 0 && [...Array(spec.nx * spec.nz).keys()].every((c) => hf.height(c) === spec.floor && hf.stack(c).length === 0), 'removing everything restores the floor');
}
{
  // Stacks keep the highest first; ties by add order.
  const hf = new HeightField<string>(grid(4));
  hf.add('a', manual({ 5: 1 }));
  hf.add('b', manual({ 5: 2 }));
  hf.add('c', manual({ 5: 1 }));
  check(hf.stack(5).map((e) => e.key).join('') === 'bac' && hf.height(5) === 2, 'cell stack: highest first, ties in add order');
  hf.remove('b');
  check(hf.height(5) === 1 && hf.stack(5)[0]!.key === 'a', 'removing the top drops the cell to the next record');
}
{
  // Burial: adding a record must not raise a column into an active body.
  const hf = new HeightField<number>(grid(8));
  hf.add(1, manual({ 18: 0.5 }));
  const raise = manual({ 18: 1.0, 19: 0.2 });
  const ball = (x: number, y: number, z: number): Footprint => rasterizeShape(hf.spec, { kind: 'sphere', radius: 0.2 }, [x, y, z], [0, 0, 0, 1]);
  check(hf.wouldBury(raise, [ball(1.25, 0.8, 1.25)]), 'a body inside a raised cell would be buried');
  check(!hf.wouldBury(raise, [ball(1.25, 1.4, 1.25)]), 'a body above the new top is not');
  check(!hf.wouldBury(manual({ 18: 0.4 }), [ball(1.25, 0.45, 1.25)]), 'a cell the record does not raise is not judged');
  check(!hf.wouldBury(raise, [ball(2.25, 0.1, 1.25)]), 'a body beside the raised cells is not');
  check(hf.wouldBury(raise, [ball(1.25, 1.15, 1.25)]) && !hf.wouldBury(raise, [ball(1.25, 1.15, 1.25)], 0.1), 'a body resting 5 cm into the new lid is buried unless slack forgives it');
}

// ------------------------------------------------------------ relaxation
{
  // 0.4 m cells, 0.8 m baseline (span 2), repose 35°: a drop of 0.8·tan(θ).
  const spec = centredGrid(8, { cell: 0.4 });
  const at = (deg: number): boolean => {
    const hf = new HeightField<number>(spec);
    const c = hf.index(10, 10);
    hf.add(1, manual({ [c]: 0.8 * Math.tan((deg * Math.PI) / 180) }));
    const relax = new Relaxer<number>();
    return isOverSteep(hf, c, relax.rule);
  };
  check(at(35.5) && !at(34.5), 'a cell 35.5° above its surroundings is over-steep, 34.5° is not (repose 35°)');
  const hf = new HeightField<number>(spec);
  const c = hf.index(10, 10);
  hf.add(1, manual({ [c]: 1.0, [hf.index(12, 10)]: 0.6 }));
  check(near(steepness(hf, c, new Relaxer<number>().rule), (Math.atan2(1.0, 0.8) * 180) / Math.PI), 'steepness is the steepest downhill drop over the baseline');
}
{
  // Only queued cells are judged; an over-steep queued cell promotes its top record, a gentle one does nothing.
  const spec = centredGrid(8, { cell: 0.4 });
  const hf = new HeightField<number>(spec);
  const steep = hf.index(5, 5);
  const gentle = hf.index(14, 14);
  // Record 2 rests on record 1 (bottom 0.4 = 1's top), so it comes back alone.
  hf.add(1, manual({ [steep]: 0.4 }));
  hf.add(2, spans({ [steep]: [1.0, 0.4] }));
  hf.add(3, manual({ [gentle]: 0.3 }));
  const relax = new Relaxer<number>();
  const none = relax.step(hf, []);
  check(none.promoted.length === 0, 'nothing queued, nothing promoted (freezing never triggers relaxation)');
  relax.watch(hf, [steep, gentle]);
  const res = relax.step(hf, []);
  check(res.promoted.map((p) => `${p.key}:${p.reason}`).join() === '2:steep', `over-steep cell promotes its topmost record only (${res.promoted.map((p) => p.key).join()})`);
  check(hf.height(steep) === 0.4 && !hf.has(2) && hf.has(3), 'the promoted record left the field; the gentle cell kept its record');
  check(relax.queued > 0, 'cells around the drop are queued for the next wave');
  const wave2 = relax.step(hf, []);
  check(wave2.promoted.length === 0, 'a 0.4 m step over 0.8 m (26.6°) is stable: the avalanche stops');
}
{
  // Landing prediction.
  const hf = new HeightField<number>(centredGrid(8, { cell: 0.4 }));
  const c = hf.cellAt(0.1, 0.1);
  hf.add(1, manual({ [c]: 1.0 }));
  const rule = new Relaxer<number>().rule;
  const falling = predictLanding(hf, { position: [0.1, 3, 0.1], velocity: [0, -6, 0], radius: 0.2 }, rule);
  check(!!falling && falling.speed > rule.impactSpeed && falling.at > 0 && falling.at < rule.horizon, `a falling body is predicted to land (in ${falling?.at.toFixed(3)} s at ${falling?.speed.toFixed(1)} m/s)`);
  check(predictLanding(hf, { position: [0.1, 3, 0.1], velocity: [0, 8, 0], radius: 0.2 }, rule) === null, 'a body flying up does not land within the horizon');
  check(predictLanding(hf, { position: [3.5, 3, 3.5], velocity: [0, -6, 0], radius: 0.2 }, rule) === null, 'a body over empty ground lands on no record');
  const resting = predictLanding(hf, { position: [0.1, 1.2, 0.1], velocity: [0, 0, 0], radius: 0.2 }, rule);
  check(!!resting && resting.at === 0 && resting.speed < rule.impactSpeed, 'a body resting on the surface touches it, too slowly to disturb');
  // Held 0.5 m over the column top by something the field does not hold (an active or pinned body).
  check(predictLanding(hf, { position: [0.1, 1.7, 0.1], velocity: [0, 0, 0], radius: 0.2 }, rule) === null, 'a body at rest above the surface is supported, not falling: no landing');
  check(predictLanding(hf, { position: [0.1, 1.7, 0.1], velocity: [0, -0.5, 0], radius: 0.2 }, rule) === null, 'a body settling slower than fallingSpeed does not fall freely: no landing within the horizon');
  const slowFall = predictLanding(hf, { position: [0.1, 1.7, 0.1], velocity: [0, -1.5, 0], radius: 0.2 }, rule);
  check(!!slowFall && slowFall.speed > 1.5, `a body coming down faster than fallingSpeed is ballistic: gravity adds speed (${slowFall?.speed.toFixed(2)} m/s)`);
  const relax = new Relaxer<number>();
  check(relax.step(hf, [resting!]).promoted.length === 0, 'a slow landing promotes nothing');
  const cells = impactCells(hf, falling!, rule);
  check(cells[0] === c && cells.length > 1, `impact cells: the landing cell first, then by distance (${cells.length} cells)`);
}
{
  // Three lying ragdolls stacked head to head; a body falls on them.
  const spec = centredGrid(10, { cell: 0.4 });
  const build = (): HeightField<number> => {
    const hf = new HeightField<number>(spec);
    for (let k = 0; k < 3; k++) hf.add(k, rasterizeRecord(spec, recordAt(k, 0, 0.22 + 0.44 * k, 0).poses));
    return hf;
  };
  const landing: Landing = { point: [0, 1.4, 0], speed: 8, at: 0.1 };
  const hf = build();
  const one = new Relaxer<number>({ cap: 1 }).step(hf, [landing]);
  check(one.promoted.length === 1 && one.promoted[0]!.key === 2 && one.promoted[0]!.reason === 'impact', 'impact promotes the topmost ragdoll first; cap 1 holds');
  const lift = one.promoted[0]!.lift;
  check(lift >= 0 && lift <= spec.quantum + 1e-9, `its lift clears the quantized column under it (${lift.toFixed(3)} m)`);
  const deep = build();
  const relax = new Relaxer<number>({ cap: 4 });
  const layers = [0, 1, 2, 3].map(() => relax.step(deep, [landing]).promoted.map((p) => p.key).join());
  check(layers.join(' / ') === '2 / 1 / 0 / ', `one layer per call, top down, even under cap 4 (${layers.join(' / ')})`);
  const all = new Relaxer<number>({ cap: 4 }).step(build(), [landing]);
  const again = new Relaxer<number>({ cap: 4 }).step(build(), [landing]);
  check(JSON.stringify(again) === JSON.stringify(all), 'relaxation is deterministic');
}
{
  // A record that is top in the impacted cell but lies under another record elsewhere
  // comes back only together with it (its cluster); a cluster over the cap stays frozen.
  const spec = grid(8, 0.4);
  const build = (): HeightField<string> => {
    const hf = new HeightField<string>(spec);
    hf.add('under', manual({ 10: 1.0, 11: 0.5 }));
    hf.add('over', manual({ 11: 1.2, 12: 1.2 }));
    return hf;
  };
  const landing: Landing = { point: [10 % 8 * 0.4 + 0.2, 1.1, Math.floor(10 / 8) * 0.4 + 0.2], speed: 5, at: 0 };
  const r1 = new Relaxer<string>({ cap: 1, impactRadius: 0 }).step(build(), [landing]);
  check(r1.promoted.length === 0 && r1.tooLarge === 1, `cap 1: a 2-record cluster stays frozen, never one of them lifted over the other (${r1.promoted.map((p) => p.key).join()})`);
  const r2 = new Relaxer<string>({ cap: 2, impactRadius: 0 }).step(build(), [landing]);
  check(r2.promoted.map((p) => p.key).sort().join() === 'over,under' && r2.tooLarge === 0, 'cap 2: the impacted record comes back with what covers it');
}
{
  // A neighbour interleaved in a shared cell comes back with the seed; a record wholly
  // below the seed (within maxLift) stays. Nothing is lifted more than maxLift.
  const spec = grid(8, 0.4);
  const hf = new HeightField<string>(spec);
  hf.add('seed', spans({ 10: [1.0, 0.7], 11: [0.9, 0.6] }));
  hf.add('side', spans({ 11: [0.95, 0.3], 12: [0.95, 0.3] }));
  hf.add('under', spans({ 10: [0.65, 0.2] }));
  const relax = new Relaxer<string>({ impactRadius: 0 });
  check(relax.cluster(hf, 'seed', 12)?.join() === 'seed,side', `cluster = seed + interleaved neighbour (${relax.cluster(hf, 'seed', 12)?.join()})`);
  const landing: Landing = { point: [10 % 8 * 0.4 + 0.2, 1.1, Math.floor(10 / 8) * 0.4 + 0.2], speed: 5, at: 0 };
  const res = relax.step(hf, [landing]);
  check(res.promoted.map((p) => p.key).join() === 'seed,side' && hf.has('under'), `the seed and its neighbour come back, the record under them stays (${res.promoted.map((p) => p.key).join()})`);
  check(res.promoted.every((p) => p.lift <= relax.rule.maxLift + 1e-9), `no lift above maxLift (${res.promoted.map((p) => p.lift.toFixed(2)).join()})`);
  check(relax.rule.maxLift <= relax.rule.impactSpeed ** 2 / (2 * -relax.rule.gravity), 'a drop from maxLift lands under impactSpeed: no lift can trigger an impact');
}
{
  // A dense tangle: 40 lying ragdolls at random offsets, hit everywhere for several calls.
  // Every promotion is lifted at most maxLift, whatever the clusters.
  const spec = centredGrid(10, { cell: 0.4 });
  const hf = new HeightField<number>(spec);
  let seed = 7;
  const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 40; k++) hf.add(k, rasterizeRecord(spec, recordAt(k, rand() * 2 - 1, 0.22 + 0.25 * Math.floor(k / 8) + rand() * 0.1, rand() * 2 - 1).poses));
  const relax = new Relaxer<number>();
  const landings: Landing[] = [...Array(9).keys()].map((k) => ({ point: [(k % 3) - 1, 3, Math.floor(k / 3) - 1], speed: 6, at: 0 }));
  let maxLift = 0;
  let promoted = 0;
  for (let call = 0; call < 6; call++) {
    const res = relax.step(hf, landings);
    promoted += res.promoted.length;
    for (const p of res.promoted) maxLift = Math.max(maxLift, p.lift);
    check(res.promoted.length <= relax.rule.cap, `call ${call}: at most cap promoted (${res.promoted.length}, ${res.tooLarge} too large)`);
  }
  check(promoted > 0 && maxLift <= relax.rule.maxLift + 1e-9, `dense tangle: ${promoted} promoted, max lift ${maxLift.toFixed(3)} m <= ${relax.rule.maxLift}`);
}
{
  // Records within `band` (5 cm) of a cell's top are all surface there; one 10 cm down,
  // resting under them, is not (and is no overlapper: it rises less than maxLift above them).
  const hf = new HeightField<string>(grid(8, 0.4));
  hf.add('a', spans({ 10: [1.0, 0.8] }));
  hf.add('b', spans({ 10: [0.97, 0.77] }));
  hf.add('c', spans({ 10: [0.9, 0.6] }));
  const landing: Landing = { point: [2 * 0.4 + 0.2, 1.1, 1 * 0.4 + 0.2], speed: 5, at: 0 };
  const res = new Relaxer<string>({ impactRadius: 0 }).step(hf, [landing]);
  check(res.promoted.map((p) => p.key).join() === 'a,b', `surface layer = records within band of the top (${res.promoted.map((p) => p.key).join()})`);
}
{
  // Many impacts, cap 4: never more than 4 per call.
  const spec = centredGrid(10, { cell: 0.4 });
  const hf = new HeightField<number>(spec);
  for (let k = 0; k < 20; k++) hf.add(k, rasterizeRecord(spec, recordAt(k, -3 + (k % 5) * 1.5, 0.22, -3 + Math.floor(k / 5) * 2.2).poses));
  const landings: Landing[] = [...Array(20).keys()].map((k) => ({ point: [-3 + (k % 5) * 1.5, 0.6, -3 + Math.floor(k / 5) * 2.2], speed: 6, at: 0 }));
  const relax = new Relaxer<number>({ cap: 4 });
  const counts = [0, 1, 2].map(() => relax.step(hf, landings).promoted.length);
  check(counts.every((n) => n <= 4) && counts[0] === 4, `cap 4 per call under 20 impacts (${counts.join(', ')})`);
}

// ------------------------------------------------------------ colliders
{
  check(maxRunFor(0.4, 0.4) === 3, `slab run limit for 0.4 m cells and slabs: ${maxRunFor(0.4, 0.4)}`);
  const half = (len: number): number => Math.hypot((len * 0.4) / 2, 0.2, 0.2);
  check(half(3) <= SLAB_MAX_RADIUS && half(4) > SLAB_MAX_RADIUS, 'a 3-cell slab fits the radius limit, a 4-cell one does not');
}
// A fake solver: slots on a LIFO free list, like three-avbd 0.3.0's World.add/remove.
class FakeWorld {
  free: number[] = [];
  next = 0;
  live = new Map<number, Slab>();
  highWater = 0;
  writes = 0;
  add = (s: Slab): number => {
    const slot = this.free.length ? this.free.pop()! : this.next++;
    this.live.set(slot, s);
    this.highWater = Math.max(this.highWater, this.next);
    this.writes++;
    return slot;
  };
  move = (slot: number, s: Slab): void => {
    this.live.set(slot, s);
    this.writes++;
  };
  remove = (slot: number): void => {
    this.live.delete(slot);
    this.free.push(slot);
    this.writes++;
  };
}
const allRows = (spec: GridSpec): number[] => [...Array(spec.nz).keys()];
const expectSlabs = (hf: HeightField<number>, rule: ReturnType<typeof columnDefaults>): string =>
  allRows(hf.spec).flatMap((r) => rowSlabs(hf, r, rule)).map((s) => `${s.key}@${s.steps}`).sort().join('|');
const standing = (w: FakeWorld): string => [...w.live.values()].map((s) => `${s.key}@${s.steps}`).sort().join('|');
{
  // A plateau: 9×3 cells at 1.0 m. Row 1's interior cells have equal neighbours, so one slab each, merged in runs of 3.
  const spec = grid(12, 0.4);
  const rule = columnDefaults(spec);
  const hf = new HeightField<number>(spec);
  const tops: Record<number, number> = {};
  for (let j = 0; j < 3; j++) for (let i = 1; i <= 9; i++) tops[i + j * 12] = j === 1 && i === 5 ? 0.98 : 1.0;
  hf.add(0, manual(tops));
  const row = rowSlabs(hf, 1, rule);
  const desc = row.map((s) => `${s.i0}+${s.len}L${s.level}`).join(' ');
  // Ends (i=1, i=9) face the floor: 1.0 m wall → 3 slabs. Interior 2..8 (0.98 rounds up to 1.0): runs 2-4, 5-7, 8.
  check(desc === '1+1L0 1+1L1 1+1L2 2+3L0 5+3L0 8+1L0 9+1L0 9+1L1 9+1L2', `plateau row: equal-height runs merge up to 3 cells, walls stack to the lowest neighbour (${desc})`);
  const box = slabBox(spec, rule, row[3]!);
  check(near(box.position[1], 1.0 - 0.2) && near(box.halfExtents[0], 0.6) && near(box.position[0], (2 + 1.5) * 0.4), 'slab box: top at the quantized height, 3 cells wide');
}
{
  // An isolated cell: add, move, grow a level, shrink, vanish.
  const spec = grid(12, 0.4);
  const rule = columnDefaults(spec);
  const hf = new HeightField<number>(spec);
  const set = new ColumnSet(rule);
  const world = new FakeWorld();
  const handles = new Map<string, number>();
  const cell = 5 + 5 * 12;
  const step = (h: number | null): string => {
    if (hf.has(0)) hf.remove(0);
    if (h !== null) hf.add(0, manual({ [cell]: h }));
    const ops = set.sync(hf, rowsAround(spec, [cell]));
    applySlabOps(ops, handles, world);
    return ops.map((o) => o.kind).join(',');
  };
  const seq = [step(0.3), step(0.35), step(0.5), step(0.3), step(null)];
  check(seq.join(' / ') === 'add / move / move,add / remove,move / remove', `isolated cell ops are minimal (${seq.join(' / ')})`);
  check(world.highWater === 2 && world.live.size === 0 && set.size === 0, `slots: high-water 2 for a 2-slab peak, nothing left (${world.highWater})`);
}
{
  // Random fields: after every sync the standing colliders are exactly the field's
  // slabs, an unchanged field costs nothing, slot high-water never exceeds the peak
  // live count, and walls are closed (a cell's slabs reach down to its lowest neighbour).
  const spec = centredGrid(8, { cell: 0.4 });
  const rule = columnDefaults(spec);
  const hf = new HeightField<number>(spec);
  const set = new ColumnSet(rule);
  const world = new FakeWorld();
  const handles = new Map<string, number>();
  const r = rng(5);
  let exact = true;
  let peak = 0;
  let closed = true;
  let radiusOk = true;
  let minimal = true;
  let next = 0;
  const live: number[] = [];
  for (let step = 0; step < 120; step++) {
    let changed: number[];
    if (live.length === 0 || r() < 0.65) {
      const fp = rasterizeRecord(spec, recordAt(next, (r() - 0.5) * 5, 0.22 + r() * 2.5, (r() - 0.5) * 5).poses);
      live.push(next);
      changed = hf.add(next++, fp);
    } else {
      const k = live.splice(Math.floor(r() * live.length), 1)[0]!;
      changed = hf.remove(k);
    }
    const before = [...world.live.values()];
    const ops = set.sync(hf, rowsAround(spec, changed));
    applySlabOps(ops, handles, world);
    // Lower bound on solver writes: a slab whose key and height survive costs
    // nothing; per run length (box size), the rest need max(gone, new) writes.
    const after = [...world.live.values()];
    const id = (x: Slab): string => `${x.key}@${x.steps}`;
    const kept = new Set(before.map(id).filter((k) => after.some((a) => id(a) === k)));
    let bound = 0;
    for (const len of new Set([...before, ...after].map((x) => x.len))) {
      const gone = before.filter((x) => x.len === len && !kept.has(id(x))).length;
      const made = after.filter((x) => x.len === len && !kept.has(id(x))).length;
      bound += Math.max(gone, made);
    }
    if (ops.length !== bound) minimal = false;
    peak = Math.max(peak, world.live.size);
    if (standing(world) !== expectSlabs(hf, rule) || set.size !== world.live.size) exact = false;
  }
  for (const s of set.slabs()) {
    const b = slabBox(spec, rule, s);
    if (Math.hypot(...b.halfExtents) > SLAB_MAX_RADIUS) radiusOk = false;
  }
  // Wall closure: for each covered cell, the lowest slab bottom ≤ min(neighbour top, its own top).
  for (let c = 0; c < spec.nx * spec.nz; c++) {
    const top = quantizeUp(spec, hf.height(c));
    if (top <= spec.floor) continue;
    const i = c % spec.nx;
    const j = (c - i) / spec.nx;
    const ns = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => quantizeUp(spec, hf.height(hf.index(i + di!, j + dj!))));
    const low = Math.max(spec.floor, Math.min(top, ...ns));
    const mine = [...set.slabs()].filter((s) => s.row === j && i >= s.i0 && i < s.i0 + s.len);
    const bottom = Math.min(...mine.map((s) => slabBox(spec, rule, s)).map((b) => b.position[1] - b.halfExtents[1]));
    const roof = Math.max(...mine.map((s) => slabBox(spec, rule, s)).map((b) => b.position[1] + b.halfExtents[1]));
    if (!(bottom <= low + 1e-9 && near(roof, top, 1e-9))) closed = false;
  }
  check(exact, 'random fields: standing colliders always equal the field slabs');
  check(minimal, 'every sync is minimal: ops = sum over box sizes of max(slabs gone, slabs new)');
  check(world.highWater <= peak, `slot high-water ${world.highWater} ≤ peak live slabs ${peak}`);
  check(closed, 'walls are closed: every covered cell has slabs from its top down to its lowest neighbour');
  check(radiusOk, 'every slab stays under the broadphase radius limit');
  const writes = world.writes;
  applySlabOps(set.sync(hf, allRows(spec)), handles, world);
  check(world.writes === writes, 'syncing an unchanged field costs no ops');
}

// ------------------------------------------------------------ rebuild from a record
{
  const r = rng(3);
  let ok = true;
  for (let n = 0; n < 50; n++) {
    const a = randomQuat(r);
    const b = randomQuat(r);
    const rest = restBetween(a, b);
    const back = qmul(a, rest);
    const s = Math.sign(back[3] * b[3] + back[0] * b[0] + back[1] * b[1] + back[2] * b[2]);
    if (!back.every((v, k) => near(v * s, b[k]!, 1e-9))) ok = false;
  }
  const same = restBetween(LYING, LYING);
  check(ok && near(Math.abs(same[3]), 1, 1e-12), 'restBetween(a, b) = a⁻¹·b: a·rest = b, and equal rotations rest at identity');
}

if (failures) {
  console.error(`${failures} shell check(s) failed`);
  process.exit(1);
}
console.log('shell verified');
