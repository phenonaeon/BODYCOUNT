// Orbital ring test (todo M1.6): orbit, transfer, allocation, spacing, legend,
// run on the real corpus. Usage: npm run ring:test

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { geodeticToWorld, worldToGeodetic, WGS84_A, type Vec3d } from '../../src/camera/geodesy.ts';
import { parseCorpus } from '../../src/data/parse.ts';
import { eventCount } from '../../src/scenes/earth/placement.ts';
import {
  circularEnd,
  equatorialRing,
  MU_EARTH,
  planTransfer,
  ringOverSite,
  ringToWorld,
  ringVelocity,
  transferState,
  worldToRing,
  type RingOrbit,
} from '../../src/scenes/ring/orbit.ts';
import {
  allocate,
  bodyPosition,
  bodyTumble,
  centreline,
  createRingLayout,
  figureUnit,
  launchForSlot,
  planEntry,
  RING_FIELDS,
  slotOf,
  slotOwner,
  slotsNear,
  slotTheta,
  strandOffset,
  TUMBLE_MAX,
  TUMBLE_MIN,
  visitEvents,
  type RingLayout,
} from '../../src/scenes/ring/ring.ts';
import { buildLegend, COUNT_NOT_ESTABLISHED, formatArc, formatCount, formatFill, logPosition } from '../../src/scenes/ring/legend.ts';
import { inlinePlainText } from '../../src/data/inline.ts';
import { legendText, spokenArc, spokenFill } from '../../src/dev/ring/legendText.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const corpus = parseCorpus(
  readFileSync(join(root, 'BODYCOUNT-taxonomy.md'), 'utf8'),
  readFileSync(join(root, 'BODYCOUNT-timeline.md'), 'utf8'),
);
const events = corpus.events;

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const sub = (a: Vec3d, b: Vec3d): Vec3d => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3d): number => Math.hypot(a[0], a[1], a[2]);
const dist = (a: Vec3d, b: Vec3d): number => len(sub(a, b));
const angleBetween = (a: Vec3d, b: Vec3d): number =>
  Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))));
// Deterministic sampling.
let seed = 12345;
const rand = (): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

// ---------------------------------------------------------------------------
console.log('-- orbit');
const bhopal = events.find((e) => e.id === 'bhopal-1984')!;
const ring = ringOverSite(bhopal.gps.lon, bhopal.gps.lat);
const equator = equatorialRing();
const layout = createRingLayout(ring);
check(Math.abs(ring.radius - (WGS84_A + 500_000)) < 1e-6, `ring radius ${(ring.radius / 1000).toFixed(3)} km (500 km over the equatorial radius)`);
check(Math.abs(ring.period / 60 - 94.6) < 0.05, `period ${(ring.period / 60).toFixed(2)} min (≈ 94.6)`);
check(Math.abs(ring.speed - 7613) < 5, `orbital speed ${ring.speed.toFixed(0)} m/s`);
check(Math.abs((ring.speed ** 2) / ring.radius - MU_EARTH / ring.radius ** 2) < 1e-9, 'v²/r equals μ/r² (a real circular orbit)');
check(layout.slotsPerLap > 25.3e6 && layout.slotsPerLap < 25.5e6 && layout.slotsPerLap % layout.strands === 0,
  `one lap = ${layout.slotsPerLap.toLocaleString('en-US')} bodies at 1.7 m (≈ 25.4M anchor), a multiple of ${layout.strands.toString()} strands`);
const site = geodeticToWorld(bhopal.gps.lon, bhopal.gps.lat, 0);
const geocentricLat = Math.asin(site[1] / len(site));
check(Math.abs(ring.inclination - Math.abs(geocentricLat)) < 1e-12, `ring over Bhopal: inclination ${(ring.inclination * 180 / Math.PI).toFixed(3)}° = its geocentric latitude`);
const siteRing = worldToRing(ring, site);
check(Math.abs(siteRing.beta) < 1e-12 && Math.abs(siteRing.phi) < 1e-12, 'Bhopal lies under the ring at φ = 0');
check(equator.inclination < 1e-12, 'equatorial ring has inclination 0');
const v0 = ringVelocity(ring, { r: ring.radius, rDot: 0, phi: 0.3, phiDot: ring.omega, beta: 0, betaDot: 0 });
check(Math.abs(len(v0) - ring.speed) < 1e-6, 'ring velocity has orbital speed');

// ---------------------------------------------------------------------------
console.log('-- transfer (every corpus site, both ring planes)');
const checkTransfers = (orbit: RingOrbit, label: string): void => {
  const lay = createRingLayout(orbit);
  let worstStart = 0;
  let worstLift = 0;
  let minAlt = Infinity;
  let worstPos = 0;
  let worstVel = 0;
  let worstAnalytic = 0;
  let worstSpeed = 0;
  let maxDuration = 0;
  let maxDownrange = 0;
  let maxAccel = 0;
  events.forEach((e, n) => {
    const t0 = 1000 + 37 * n;
    const i = Math.floor(rand() * 3 * lay.slotsPerLap);
    const entry = planEntry(lay, i, e.gps, t0);
    const plan = entry.plan;
    const T = plan.duration;
    const p0 = geodeticToWorld(e.gps.lon, e.gps.lat, 0);
    worstStart = Math.max(worstStart, dist(bodyPosition(lay, i, t0, entry), p0));
    // Lift-off is vertical (geocentric): the first motion is along the site's radius.
    const sEarly = transferState(plan, entry.end, t0 + 1e-4 * T);
    worstLift = Math.max(worstLift, angleBetween(ringVelocity(orbit, sEarly), p0));
    for (let k = 1; k <= 400; k++) {
      const tk = t0 + (k / 400) * T * 0.999;
      const p = bodyPosition(lay, i, tk, entry);
      minAlt = Math.min(minAlt, worldToGeodetic(p)[2]);
      if (k % 20 === 0) {
        const ha = 0.5;
        const pm = bodyPosition(lay, i, tk - ha, entry);
        const pp = bodyPosition(lay, i, tk + ha, entry);
        // Proper acceleration (what thrust must supply): path acceleration minus gravity.
        const g = MU_EARTH / len(p) ** 3;
        maxAccel = Math.max(maxAccel, len(p.map((x, c) => (pp[c]! - 2 * x + pm[c]!) / (ha * ha) + g * x) as Vec3d));
      }
    }
    // Hand-off: position and velocity continuous between transfer and ring flow.
    // Second-order one-sided differences, so the jump in acceleration at the
    // hand-off (thrust ends) does not read as a jump in velocity.
    const h = 0.01;
    const pL = bodyPosition(lay, i, plan.t1 - h, entry);
    const pL2 = bodyPosition(lay, i, plan.t1 - 2 * h, entry);
    const pR2 = bodyPosition(lay, i, plan.t1 + 2 * h, entry);
    const pTransfer = (() => {
      const s = transferState(plan, entry.end, plan.t1);
      return ringToWorld(orbit, s.r, s.phi, s.beta);
    })();
    const pRing = bodyPosition(lay, i, plan.t1, entry);
    const pR = bodyPosition(lay, i, plan.t1 + h, entry);
    worstPos = Math.max(worstPos, dist(pTransfer, pRing));
    const vL = pRing.map((x, k) => (3 * x - 4 * pL[k]! + pL2[k]!) / (2 * h)) as Vec3d;
    const vR = pRing.map((x, k) => (-3 * x + 4 * pR[k]! - pR2[k]!) / (2 * h)) as Vec3d;
    worstVel = Math.max(worstVel, dist(vL, vR));
    // Analytic transfer velocity agrees with finite differences mid-flight.
    const tm = plan.t0 + 0.47 * T;
    const va = ringVelocity(orbit, transferState(plan, entry.end, tm));
    const vf = sub(bodyPosition(lay, i, tm + h, entry), bodyPosition(lay, i, tm - h, entry)).map((x) => x / (2 * h)) as Vec3d;
    worstAnalytic = Math.max(worstAnalytic, dist(va, vf));
    worstSpeed = Math.max(worstSpeed, Math.abs(len(vR) / orbit.speed - 1));
    maxDuration = Math.max(maxDuration, T);
    maxDownrange = Math.max(maxDownrange, plan.downrange);
  });
  check(worstStart < 1e-3, `${label}: starts on the surface at the site (worst ${(worstStart * 1000).toFixed(3)} mm)`);
  check(worstLift < (1 * Math.PI) / 180, `${label}: lifts off vertically (worst ${(worstLift * 180 / Math.PI).toFixed(3)}° off the site's radius)`);
  check(minAlt > -1, `${label}: never below the ellipsoid (lowest ${minAlt.toFixed(2)} m)`);
  check(worstPos < 1e-3, `${label}: hand-off position continuous (worst ${(worstPos * 1000).toFixed(3)} mm)`);
  check(worstVel < 0.01, `${label}: hand-off velocity continuous (worst jump ${worstVel.toExponential(1)} m/s at 7.6 km/s)`);
  check(worstAnalytic < 0.01, `${label}: analytic transfer velocity matches finite differences (worst ${worstAnalytic.toExponential(2)} m/s)`);
  check(worstSpeed < 0.01, `${label}: arrives at orbital speed (worst ${(worstSpeed * 100).toFixed(3)}%)`);
  check(maxAccel < 4 * 9.81, `${label}: peak thrust-equivalent acceleration ${(maxAccel / 9.81).toFixed(2)} g (launchers peak at 3–4 g)`);
  console.log(`info ${label}: longest ascent ${(maxDuration / 60).toFixed(1)} min, largest downrange ${(maxDownrange * 180 / Math.PI).toFixed(1)}°`);
};
checkTransfers(ring, 'ring over Bhopal');
checkTransfers(equator, 'equatorial ring');
{
  const plan = planTransfer(ring, bhopal.gps, 0);
  console.log(`info Bhopal → ring: ${(plan.duration / 60).toFixed(1)} min, ${(plan.downrange * ring.radius / 1000).toFixed(0)} km downrange`);
  const s = transferState(plan, circularEnd(ring), plan.t1);
  check(Math.abs(s.r - ring.radius) < 1e-6 && Math.abs(s.beta) < 1e-12, 'bare transfer ends on the ring');
}

// ---------------------------------------------------------------------------
console.log('-- allocation');
const order = [events.indexOf(bhopal), ...events.map((_, i) => i).filter((i) => events[i] !== bhopal)];
const visited = visitEvents(events, order);
const alloc = allocate(visited);
const again = allocate(visitEvents(events, order));
check(JSON.stringify(alloc) === JSON.stringify(again), 'allocation is deterministic');
const knownTotal = events.reduce((n, e) => n + Math.round(eventCount(e) ?? 0), 0);
const unknownCount = events.filter((e) => eventCount(e) === null).length;
check(alloc.total === knownTotal, `ring holds ${alloc.total.toLocaleString('en-US')} deaths = the corpus's counted total`);
check(alloc.unknown.length === unknownCount && alloc.contributions.length + unknownCount === events.length,
  `${alloc.unknown.length.toString()} events without a count add no slots and are kept apart`);
check(alloc.total < 2 ** 32, 'every slot index fits a u32 (GPU)');
check(alloc.contributions[0]!.id === 'bhopal-1984' && alloc.contributions[0]!.start === 0, 'Bhopal, visited first, owns slots from 0');
{
  let bad = 0;
  const probe = (i: number): void => {
    const o = slotOwner(alloc, i);
    const linear = alloc.contributions.find((c) => i >= c.start && i < c.start + c.count) ?? null;
    if ((o?.contribution ?? null) !== linear || (o && o.local !== i - o.contribution.start)) bad++;
  };
  for (const c of alloc.contributions) [c.start, c.start + c.count - 1].forEach(probe);
  for (let k = 0; k < 20000; k++) probe(Math.floor(rand() * alloc.total));
  probe(alloc.total);
  check(bad === 0 && slotOwner(alloc, alloc.total) === null && slotOwner(alloc, -1) === null, 'slot owner (binary search) matches a linear scan');
}

// Brute force: march every slot of 2.3 laps with counters, compare the O(1) lookup at samples.
{
  const N = layout.slotsPerLap;
  const total = Math.floor(2.3 * N);
  const samples = new Set<number>();
  for (let k = 0; k < 3000; k++) samples.add(Math.floor(rand() * total));
  for (const b of [0, 1, 6, 7, N - 1, N, N + 1, 2 * N - 1, 2 * N, total - 1]) samples.add(b);
  let lap = 0;
  let j = 0;
  let strand = 0;
  let badSlot = 0;
  let worstPos = 0;
  const t = 4321.5;
  for (let i = 0; i < total; i++) {
    if (samples.has(i)) {
      const s = slotOf(layout, i);
      if (s.lap !== lap || s.j !== j || s.strand !== strand) badSlot++;
      // Rebuild the position from the ring coordinates by a different path.
      const theta = slotTheta(layout, i, t);
      const chi = theta - ring.omega * t;
      const c = centreline(layout, lap, chi);
      const o = strandOffset(layout, i, strand, chi, t);
      const rc = ring.radius + c.rho + o.rho;
      const nc = c.nu + o.nu;
      const brute = ringToWorld(ring, Math.hypot(rc, nc), theta, Math.atan2(nc, rc));
      worstPos = Math.max(worstPos, dist(brute, bodyPosition(layout, i, t)));
    }
    j++;
    strand = strand === layout.strands - 1 ? 0 : strand + 1;
    if (j === N) {
      j = 0;
      lap++;
      strand = 0;
    }
  }
  check(badSlot === 0, `O(1) slot lookup matches a marched construction over ${total.toLocaleString('en-US')} slots (${samples.size.toString()} samples)`);
  check(worstPos < 1e-4, `O(1) position matches a rebuilt one (worst ${(worstPos * 1000).toFixed(4)} mm)`);
  // Settled bodies ride the orbit calmly: total acceleration is gravity's μ/r²
  // to within a whisker. (Fields standing still in space failed this: bodies
  // crossing them at 7.6 km/s shook at hundreds of m/s².)
  let worstShake = 0;
  for (let k = 0; k < 500; k++) {
    const i = Math.floor(rand() * total);
    const tk = 1e5 * rand();
    const hs = 0.25;
    const p = bodyPosition(layout, i, tk);
    const pm = bodyPosition(layout, i, tk - hs);
    const pp = bodyPosition(layout, i, tk + hs);
    const acc = len(p.map((x, c) => (pp[c]! - 2 * x + pm[c]!) / (hs * hs)) as Vec3d);
    worstShake = Math.max(worstShake, Math.abs(acc - MU_EARTH / len(p) ** 2));
  }
  check(worstShake < 0.05, `settled bodies feel only gravity (worst excess ${worstShake.toFixed(4)} m/s²)`);
  const a = bodyPosition(layout, 123_456_789, 999.25);
  const b = bodyPosition(layout, 123_456_789, 999.25);
  check(a.every((x, k) => x === b[k]), 'positions are deterministic');
}

// ---------------------------------------------------------------------------
console.log('-- spacing');
const wrapPi = (x: number): number => x - 2 * Math.PI * Math.floor((x + Math.PI) / (2 * Math.PI));
const minPairDistance = (pts: Vec3d[], cell: number): number => {
  const grid = new Map<string, number[]>();
  const key = (x: number, y: number, z: number): string => `${x.toString()},${y.toString()},${z.toString()}`;
  pts.forEach((p, n) => {
    const k = key(Math.floor(p[0] / cell), Math.floor(p[1] / cell), Math.floor(p[2] / cell));
    const list = grid.get(k);
    if (list) list.push(n);
    else grid.set(k, [n]);
  });
  let best = Infinity;
  pts.forEach((p, n) => {
    const cx = Math.floor(p[0] / cell);
    const cy = Math.floor(p[1] / cell);
    const cz = Math.floor(p[2] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const m of grid.get(key(cx + dx, cy + dy, cz + dz)) ?? []) if (m > n) best = Math.min(best, dist(p, pts[m]!));
    }
  });
  return best;
};
{
  const N = layout.slotsPerLap;
  const total = Math.floor(3.4 * N);
  let worstPair = Infinity;
  let worstCore = Infinity;
  let bodies = 0;
  for (const t of [0, 1234.5, 86_400.75]) {
    for (let a = 0; a < 5; a++) {
      const theta = 2 * Math.PI * rand();
      const half = 2500 * layout.slotAngle;
      const pts: Vec3d[] = [];
      for (const r of slotsNear(layout, total, theta, half, t)) {
        for (let i = r.start; i < r.end; i++) {
          const th = slotTheta(layout, i, t);
          if (Math.abs(wrapPi(th - theta)) > half) continue;
          const p = bodyPosition(layout, i, t);
          pts.push(p);
          // Distance to every filled lap's tube centreline at this angle.
          for (let L = 0; L < Math.ceil(total / N); L++) {
            const c = centreline(layout, L, th - ring.omega * t);
            const cp = ringToWorld(ring, Math.hypot(ring.radius + c.rho, c.nu), th, Math.atan2(c.nu, ring.radius + c.rho));
            worstCore = Math.min(worstCore, dist(p, cp));
          }
        }
      }
      bodies += pts.length;
      worstPair = Math.min(worstPair, minPairDistance(pts, 4));
    }
  }
  check(worstPair >= 1.7, `no two settled bodies closer than 1.7 m (closest ${worstPair.toFixed(2)} m over ${bodies.toLocaleString('en-US')} bodies, 4 laps, 3 times)`);
  check(worstCore >= 1.7, `every lap's tube centre is clear for phasing bodies (closest ${worstCore.toFixed(2)} m)`);
  check(RING_FIELDS.lapGap >= 2 * RING_FIELDS.tubeRadial * 1.25 + 2 * RING_FIELDS.jitter + 1.7, 'lap gap clears a tube plus a body');
}
// The window query is a superset of a brute-force scan of a whole lap.
{
  const N = layout.slotsPerLap;
  const t = 777.7;
  const theta = 2.2;
  const half = 4000 * layout.slotAngle;
  const ranges = slotsNear(layout, N, theta, half, t);
  const inRanges = (i: number): boolean => ranges.some((r) => i >= r.start && i < r.end);
  let found = 0;
  let missed = 0;
  for (let i = 0; i < N; i++) {
    if (Math.abs(wrapPi(slotTheta(layout, i, t) - theta)) <= half) {
      found++;
      if (!inRanges(i)) missed++;
    }
  }
  const span = ranges.reduce((n, r) => n + r.end - r.start, 0);
  check(missed === 0 && found > 0, `window query covers all ${found.toString()} slots a full-lap scan finds`);
  check(span < found * 1.1, `window query is tight (${span.toString()} slots for ${found.toString()})`);
  // Across the seam at θ = 0.
  const seam = slotsNear(layout, 2 * N, layout.orbit.omega * t, half, t);
  check(seam.length === 4, 'a window across θ = 0 splits into two ranges per lap');
}

// ---------------------------------------------------------------------------
console.log('-- entry, tumble');
{
  const i = 5000;
  const t0 = launchForSlot(layout, i, bhopal.gps, 100);
  const entry = planEntry(layout, i, bhopal.gps, t0);
  check(t0 >= 100 && Math.abs(entry.phaseLag) * ring.radius < RING_FIELDS.sloshAmplitude + 1,
    `launchForSlot meets the slot as it comes round (lag ${(entry.phaseLag * ring.radius).toFixed(1)} m)`);
  const late = bodyPosition(layout, i, entry.settled + 1, entry);
  check(dist(late, bodyPosition(layout, i, entry.settled + 1)) < 1e-6, 'after phasing the body is exactly in its slot');
  const far = planEntry(layout, i, bhopal.gps, 0);
  const mid = bodyPosition(layout, i, (far.plan.t1 + far.settled) / 2, far);
  check(mid.every(Number.isFinite), `an unscheduled launch phases ${(far.phaseLag * ring.radius / 1000).toFixed(0)} km along the tube centre`);
}
{
  let worstNorm = 0;
  let rateOk = true;
  for (let k = 0; k < 2000; k++) {
    const i = Math.floor(rand() * 2e9);
    const q = bodyTumble(i, 50);
    worstNorm = Math.max(worstNorm, Math.abs(Math.hypot(...q) - 1));
    const q2 = bodyTumble(i, 51);
    const d = Math.abs(q[0] * q2[0] + q[1] * q2[1] + q[2] * q2[2] + q[3] * q2[3]);
    const angle = 2 * Math.acos(Math.min(1, d));
    if (angle < TUMBLE_MIN - 1e-9 || angle > TUMBLE_MAX + 1e-9) rateOk = false;
  }
  check(worstNorm < 1e-12, 'tumble quaternions are unit');
  check(rateOk, `every body tumbles at ${TUMBLE_MIN.toString()}–${TUMBLE_MAX.toString()} rad/s`);
  check(bodyTumble(42, 3).every((x, k) => x === bodyTumble(42, 3)[k]), 'tumble is deterministic per body');
}

// ---------------------------------------------------------------------------
console.log('-- legend');
{
  const legend = buildLegend(alloc, layout);
  let monotone = true;
  legend.rows.forEach((r, k) => {
    if (!(r.from <= r.to && r.from >= 0 && r.to <= 1)) monotone = false;
    const next = legend.rows[k + 1];
    if (next && Math.abs(next.from - r.to) > 1e-12) monotone = false;
  });
  check(monotone, `log bar: ${legend.rows.length.toString()} event segments run contiguous and increasing`);
  let prev = -1;
  let sweepOk = true;
  for (let n = 0; n <= 1e10; n = n === 0 ? 1 : n * 1.37) {
    const p = logPosition(n, 1e10);
    if (p < prev) sweepOk = false;
    prev = p;
  }
  check(sweepOk && logPosition(0, 1e10) === 0 && logPosition(1e10, 1e10) === 1, 'log compression is monotone from 0 to the scale top');
  check(legend.ticks.every((tk, k) => k === 0 || tk.at > legend.ticks[k - 1]!.at), 'decade ticks increase');
  check(formatCount(15000) === '15,000' && formatCount(1_200_000) === '1.2 million' && formatCount(400e6) === '400 million' &&
    formatCount(1_816_114_332) === '1.82 billion', `readable figures (${formatCount(alloc.total)})`);
  check(legend.unknown.length === unknownCount && legend.unknown.every((u) => u.text === COUNT_NOT_ESTABLISHED),
    `${legend.unknown.length.toString()} unknown-count events flagged "${COUNT_NOT_ESTABLISHED}"`);
  check(legend.rows.every((r) => r.count > 0) && !legend.rows.some((r) => legend.unknown.some((u) => u.id === r.id)), 'no unknown event appears as a counted row');
  check(legend.headline.includes('no established count'), `headline: ${legend.headline}`);
  // Adding an unknown event changes nothing in the ring but the list.
  const firstUnknown = order.find((i) => eventCount(events[i]!) === null)!;
  const withUnknown = allocate(visitEvents(events, [order[0]!, firstUnknown]));
  const bhopalOnly = allocate(visitEvents(events, [order[0]!]));
  check(withUnknown.total === bhopalOnly.total && withUnknown.unknown.length === 1, 'an unknown count adds nothing to the ring, and is listed');
  const b = buildLegend(bhopalOnly, layout);
  console.log(`info Bhopal alone: ${b.headline}`);
  check(b.totalText === '20,000' && b.arcText === '34 km', 'Bhopal alone: 20,000 deaths, 34 km of ring');
  console.log(`info whole corpus: ${legend.headline}`);
}
// ---------------------------------------------------------------------------
console.log('-- legend text (bench panel, src/dev/ring/legendText.ts)');
{
  check(spokenArc('34 km') === '34 kilometres' && spokenArc('1 km') === '1 kilometre' && spokenArc('3,087,394 km') === '3,087,394 kilometres' &&
    spokenArc('850 m') === '850 metres' && spokenArc('1 m') === '1 metre' && spokenArc('0 m') === '0 metres',
  'spokenArc spells out km and m, singular only for 1');
  check(spokenArc('0.5 m') === '0.5 metres' && spokenArc('1.5 km') === '1.5 kilometres' && spokenArc('1.0 m') === '1.0 metres',
    'spokenArc spells out decimals');
  let arcsSpelled = true;
  for (let n = 0; n <= 2e9; n = n < 10 ? n + 1 : Math.ceil(n * 1.31)) {
    if (/\b(km|m)$/.test(spokenArc(formatArc(n)))) arcsSpelled = false;
  }
  check(arcsSpelled, 'every formatArc output from 0 to 2 billion bodies is spelled out');
  check(spokenFill('<0.01% of one full ring') === 'less than 0.01% of one full ring' && spokenFill(formatFill(1e-9)) === 'less than 0.01% of one full ring',
    'spokenFill spells out "<"');
  check(spokenFill('0.08% of one full ring') === '0.08% of one full ring' && spokenFill('71 full rings') === '71 full rings',
    'spokenFill leaves other fills alone');

  const junk = /undefined|NaN|null|\*|`|<br>/;
  // Symbols a reader reads badly, in the text the bench writes (event names are spoken as the corpus gives them).
  const unspoken = /[<=·–]|\bkm\b|\d m\b/;
  for (const k of [1, 10, 103]) {
    const a = allocate(visitEvents(events, order.slice(0, k)));
    for (const [unit, drawn] of [[1, true], [1000, true], [1e6, true], [1, false]] as const) {
      const lg = buildLegend(a, layout, unit);
      const tx = legendText(lg, drawn);
      const lines = [tx.headline, tx.unit, tx.scale, ...tx.rows.map((r) => r.line), ...tx.unknown];
      const tag = `visited ${k.toString()}, unit ${unit.toString()}${drawn ? '' : ', not drawn'}`;
      check(lines.every((s) => s.visual.length > 0 && s.spoken.length > 0 && !junk.test(s.visual) && !junk.test(s.spoken)),
        `${tag}: ${lines.length.toString()} lines, no undefined/NaN/null or inline markup in either twin`);
      const own = (s: string, name: string): string => s.slice(name.length);
      const generated = [tx.headline.spoken, tx.unit.spoken, tx.scale.spoken, ...tx.rows.map((r) => own(r.line.spoken, r.name))];
      check(tx.rows.every((r) => r.line.visual.startsWith(`${r.name}: `) && r.line.spoken.startsWith(`${r.name}: `)) &&
        generated.every((s) => !unspoken.test(s)), `${tag}: spoken twins read no "<", "=", "·", dash or unit abbreviation`);
      // D-020: exact wording, listed by name, never in a row or a total.
      check(tx.unknown.length === lg.unknown.length &&
        tx.unknown.every((u, i) => u.visual === u.spoken && u.visual === `${inlinePlainText(lg.unknown[i]!.name)}: ${COUNT_NOT_ESTABLISHED}`) &&
        !tx.rows.some((r) => lg.unknown.some((u) => inlinePlainText(u.name) === r.name)),
      `${tag}: ${tx.unknown.length.toString()} unknown-count events read "<name>: ${COUNT_NOT_ESTABLISHED}", none in the ring rows`);
      const rowSum = lg.rows.reduce((n, r) => n + r.count, 0);
      check(rowSum === lg.total && tx.headline.visual.startsWith(`${formatCount(rowSum)} deaths in the ring`) &&
        (lg.rows.at(-1)?.cumulative ?? 0) === rowSum, `${tag}: headline and running total are the counted rows' sum, unknowns add nothing`);
      check(drawn ? tx.unit.visual.startsWith(lg.unitText) : tx.unit.visual === 'Figures not drawn: showing as number', `${tag}: unit line "${tx.unit.visual}"`);
    }
  }
  const tAll = legendText(buildLegend(alloc, layout, 1e6));
  console.log(`info spoken headline, whole corpus: ${tAll.headline.spoken}`);
}

{
  const u1 = figureUnit({ slotsInView: 1000, cap: 1, figureMetres: 1, lapsInView: 1 });
  const u2 = figureUnit({ slotsInView: 1001, cap: 1, figureMetres: 1, lapsInView: 1 });
  check(u1 === 1000 && u2 === 10000, 'figure unit is the smallest sufficient power of ten');
  let mono = true;
  let last = 1;
  for (let s = 1; s < 1e10; s *= 3.1) {
    const u = figureUnit({ slotsInView: s, cap: 8192, figureMetres: 2, lapsInView: 1 });
    if (u < last) mono = false;
    last = u;
  }
  check(mono, 'figure unit never falls as the view holds more');
  const orbitalView = figureUnit({ slotsInView: alloc.total, cap: 16384, figureMetres: 165_000, lapsInView: 72 });
  console.log(`info from orbit (figures ~165 km tall), whole corpus: 1 figure = ${formatCount(orbitalView)} deaths`);
}

if (failures > 0) process.exit(1);
console.log('ring verified');
