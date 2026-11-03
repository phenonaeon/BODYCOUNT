// Harm extent geometry test (todo M1.4, extents), run on the real corpus plus
// synthetic cases (antimeridian, bad rings).
// Usage: npm run earth:extents

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCorpus } from '../../src/data/parse.ts';
import type { GpsPoint, LocationKind } from '../../src/data/parse.ts';
import {
  buildExtent,
  buildExtents,
  distanceToArcKm,
  EXTENT_EDGE_TOLERANCE,
  EXTENT_STEP_DEG,
  extentPolylines,
  GPS_GROSS_KM,
  surfaceKm,
  type Extent,
} from '../../src/scenes/earth/extents.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const corpus = parseCorpus(
  readFileSync(join(root, 'BODYCOUNT-taxonomy.md'), 'utf8'),
  readFileSync(join(root, 'BODYCOUNT-timeline.md'), 'utf8'),
);
const events = corpus.events;
const extents = buildExtents(events);

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const errors = (x: Extent): string[] => x.issues.filter((i) => i.level === 'error').map((i) => i.message);
const pt = (x: Extent, k: number): [number, number] => [x.lonLat[2 * k]!, x.lonLat[2 * k + 1]!];
const points = (x: Extent): number => x.lonLat.length / 2;

// --- Corpus counts --------------------------------------------------------
const polygons = events.filter((e) => e.locationKind === 'polygon');
const polylines = events.filter((e) => e.locationKind === 'polyline');
check(extents.filter((x) => x.kind === 'polygon').length === polygons.length, `${polygons.length} polygon events → ${extents.filter((x) => x.kind === 'polygon').length} polygon extents`);
check(extents.filter((x) => x.kind === 'polyline').length === polylines.length, `${polylines.length} polyline events → ${extents.filter((x) => x.kind === 'polyline').length} polyline extents`);
check(extents.every((x) => events[x.event]!.id === x.id && x.sourceVertices === events[x.event]!.extent?.length), 'every extent maps back to its event and source vertices');
check(extents.every((x) => points(x) >= 2), 'every extent produces a drawable path');
const corpusErrors = extents.flatMap((x) => errors(x).map((m) => `${x.id}: ${m}`));
check(corpusErrors.length === 0, `no extent errors in the corpus${corpusErrors.length ? `:\n     ${corpusErrors.join('\n     ')}` : ''}`);
check(
  extents.filter((x) => x.kind === 'polygon').every((x) => x.lonLat[0] === x.lonLat[x.lonLat.length - 2] && x.lonLat[1] === x.lonLat[x.lonLat.length - 1]),
  'every polygon path is closed',
);
check(extents.every((x) => x.lonLat.every((v, k) => (k % 2 === 0 ? Math.abs(v) <= 180 : Math.abs(v) <= 90))), 'all path points in lon/lat range');
check(extents.filter((x) => x.kind === 'polygon').every((x) => (x.areaKm2 ?? 0) > 1), 'every polygon has area');

// The line-layer feed: one line per extent, every point accounted for.
const pl = extentPolylines(extents);
check(pl.lineCount === extents.length && pl.pointCount === extents.reduce((n, x) => n + points(x), 0), `line feed ${pl.lineCount} lines, ${pl.pointCount} points`);
let monotone = pl.offsets[0] === 0 && pl.offsets[pl.lineCount] === pl.pointCount;
for (let i = 0; i < pl.lineCount; i++) monotone &&= pl.offsets[i + 1]! - pl.offsets[i]! >= 2;
check(monotone, 'line feed offsets monotone, ≥ 2 points per line');
const one = extentPolylines(extents, (x) => x.id === 'holodomor');
check(one.lineCount === 1, 'filtered feed (one lit event) has exactly its extent');

// --- Edge fidelity ("sag"): each drawn great-circle leg vs its intended edge ---
// Polygon edges are straight in lon/lat: the intended midpoint of a leg is the
// lon/lat midpoint. Polyline legs are great circles by definition: their
// densified points must lie on the source great circle.
const wrap180 = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;
const gcMid = (a: [number, number], b: [number, number]): [number, number] => {
  const u = (p: [number, number]): number[] => {
    const c = Math.cos((p[1] * Math.PI) / 180);
    return [c * Math.cos((p[0] * Math.PI) / 180), c * Math.sin((p[0] * Math.PI) / 180), Math.sin((p[1] * Math.PI) / 180)];
  };
  const m = u(a).map((v, i) => v + u(b)[i]!);
  return [(Math.atan2(m[1]!, m[0]!) * 180) / Math.PI, (Math.atan2(m[2]!, Math.hypot(m[0]!, m[1]!)) * 180) / Math.PI];
};
let worstSag = 0;
let worstSagId = '';
let longestLeg = 0;
for (const x of extents) {
  for (let k = 0; k + 1 < points(x); k++) {
    const a = pt(x, k);
    const b = pt(x, k + 1);
    longestLeg = Math.max(longestLeg, surfaceKm(a, b));
    if (x.kind !== 'polygon') continue;
    const intended: [number, number] = [a[0] + wrap180(b[0] - a[0]) / 2, (a[1] + b[1]) / 2];
    const sag = surfaceKm(gcMid(a, b), intended) * 1000;
    if (sag > worstSag) {
      worstSag = sag;
      worstSagId = x.id;
    }
  }
}
check(worstSag <= EXTENT_EDGE_TOLERANCE, `polygon legs stray ≤ ${worstSag.toFixed(1)} m from their lon/lat edges (bound ${EXTENT_EDGE_TOLERANCE} m; worst ${worstSagId})`);
const stepKm = (EXTENT_STEP_DEG * Math.PI * 6371.0088) / 180;
check(longestLeg <= stepKm * 1.0001, `longest drawn leg ${longestLeg.toFixed(1)} km (≤ ${stepKm.toFixed(1)} km: no leg wraps the wrong way)`);
let worstOff = 0;
for (const x of extents.filter((e) => e.kind === 'polyline')) {
  const src = events[x.event]!.extent!;
  for (let k = 0; k < points(x); k++) {
    let d = Infinity;
    for (let s = 0; s + 1 < src.length; s++) d = Math.min(d, distanceToArcKm(pt(x, k), [src[s]!.lon, src[s]!.lat], [src[s + 1]!.lon, src[s + 1]!.lat]));
    worstOff = Math.max(worstOff, d * 1000);
  }
}
check(worstOff < 1, `polyline points lie on their source great circles (worst ${worstOff.toFixed(4)} m)`);
// Lon/lat boxes are exact under the area integral: Holodomor 46–52°N, 22–40°E.
const holo = extents.find((x) => x.id === 'holodomor')!;
const R = 6371.0088;
const holoArea = R * R * ((18 * Math.PI) / 180) * (Math.sin((52 * Math.PI) / 180) - Math.sin((46 * Math.PI) / 180));
check(Math.abs(holo.areaKm2! - holoArea) / holoArea < 1e-9, `box area exact (Holodomor ${Math.round(holo.areaKm2!).toLocaleString('en')} km²)`);

// --- gps vs extent -------------------------------------------------------
const gross = extents.filter((x) => x.gpsOffsetKm > GPS_GROSS_KM);
check(gross.length === 0, `no gps more than ${GPS_GROSS_KM} km from its extent${gross.length ? `: ${gross.map((x) => `${x.id} (${x.gpsOffsetKm.toFixed(0)} km)`).join(', ')}` : ''}`);
const outside = extents.filter((x) => x.kind === 'polygon' && x.gpsOffsetKm > 0);
console.log(`info ${outside.length} polygon centroids outside their polygon${outside.map((x) => `\n     ${x.id}: ${x.gpsOffsetKm.toFixed(1)} km`).join('')}`);
for (const x of extents.filter((e) => e.kind === 'polyline')) {
  console.log(`info polyline ${x.id}: ${x.sourceVertices} vertices, ${x.lengthKm.toFixed(0)} km, gps ${x.gpsOffsetKm.toFixed(1)} km off the path`);
}

// --- Corpus findings (reported, never repaired) -----------------------------
const byMessage = new Map<string, string[]>();
for (const x of extents) {
  for (const i of x.issues) {
    if (i.level === 'error') continue;
    const key = `${i.level} ${i.message}`;
    byMessage.set(key, [...(byMessage.get(key) ?? []), x.id]);
  }
}
for (const [message, ids] of byMessage) console.log(`${message.startsWith('warn') ? 'WARN' : 'info'} ${message.slice(message.indexOf(' ') + 1)} — ${ids.length > 6 ? `${ids.length} extents` : ids.join(', ')}`);
const shapes = new Map<string, string[]>();
for (const e of [...polygons, ...polylines]) {
  const key = JSON.stringify(e.extent);
  shapes.set(key, [...(shapes.get(key) ?? []), e.id]);
}
const shared = [...shapes.values()].filter((ids) => ids.length > 1);
console.log(`info ${shared.length} extents shared by several events (drawn once each, overlapping): ${shared.map((ids) => ids.join(' = ')).join('; ')}`);

// --- Synthetic cases ------------------------------------------------------
const synth = (kind: LocationKind, gps: [number, number], extent: [number, number][]): Extent => {
  const g: GpsPoint = { lon: gps[0], lat: gps[1] };
  const x = buildExtent({ id: 'synthetic', locationKind: kind, gps: g, extent: extent.map(([lon, lat]) => ({ lon, lat })) }, 0);
  if (!x) throw new Error('synthetic extent not built');
  return x;
};
const levels = (x: Extent, level: string): number => x.issues.filter((i) => i.level === level).length;

// A box around Fiji written 175 → -175: gps says it is 10° wide across the dateline, not 350° around the world.
const fiji = synth('polygon', [180, -17.5], [[175, -15], [-175, -15], [-175, -20], [175, -20]]);
const fijiArea = R * R * ((10 * Math.PI) / 180) * (Math.sin((20 * Math.PI) / 180) - Math.sin((15 * Math.PI) / 180));
let fijiLongest = 0;
for (let k = 0; k + 1 < points(fiji); k++) fijiLongest = Math.max(fijiLongest, surfaceKm(pt(fiji, k), pt(fiji, k + 1)));
check(fiji.crossesAntimeridian && fiji.gpsOffsetKm === 0 && levels(fiji, 'error') === 0, 'antimeridian box: read across the dateline, gps inside');
check(Math.abs(fiji.areaKm2! - fijiArea) / fijiArea < 1e-9, `antimeridian box area ${Math.round(fiji.areaKm2!).toLocaleString('en')} km² (10° wide, not 350°)`);
check(fijiLongest <= stepKm * 1.0001 && fiji.lonLat.every((v, k) => k % 2 === 1 || Math.abs(v) >= 175), 'antimeridian box: every leg short, every point within 5° of the dateline');
// The same corners with gps on the far side read as written: the 350° band.
const band = synth('polygon', [0, -17.5], [[175, -15], [-175, -15], [-175, -20], [175, -20]]);
check(!band.crossesAntimeridian && band.gpsOffsetKm === 0 && band.areaKm2! > 30 * fiji.areaKm2!, 'same corners, gps at lon 0: read as written (350° band)');
// WWII-style: an edge 200° wide whose gps is inside the as-written reading.
const wide = synth('polygon', [15, 30], [[-30, 70], [170, 70], [170, -30], [-30, -30]]);
check(!wide.crossesAntimeridian && wide.gpsOffsetKm === 0, '200°-wide box with gps inside: read as written');
// Polyline across the dateline: a short great circle, not around the world.
const cable = synth('polyline', [180, 0], [[179, 0], [-179, 0]]);
check(cable.crossesAntimeridian && cable.lengthKm < 223 && cable.gpsOffsetKm < 1e-6, `antimeridian polyline ${cable.lengthKm.toFixed(0)} km (2° of equator)`);
// Winding: a CCW ring is drawn as given, a CW ring reversed; both have the same area.
const ccw = synth('polygon', [5, 5], [[0, 0], [10, 0], [10, 10], [0, 10]]);
const cw = synth('polygon', [5, 5], [[0, 0], [0, 10], [10, 10], [10, 0]]);
check(!ccw.reversed && cw.reversed && Math.abs(ccw.areaKm2! - cw.areaKm2!) < 1e-6, 'CW ring reversed to CCW, area unchanged');
// Bad rings.
const bowtie = synth('polygon', [5, 5], [[0, 0], [10, 10], [10, 0], [0, 10]]);
check(bowtie.issues.some((i) => i.level === 'warn' && i.message.startsWith('self-intersecting')), 'bow-tie reported as self-intersecting');
const flat = synth('polygon', [5, 0], [[0, 0], [5, 0], [10, 0]]);
check(levels(flat, 'error') === 1 && flat.issues.some((i) => i.message.startsWith('degenerate')), 'collinear ring is a degenerate-area error');
const two = synth('polygon', [5, 0], [[0, 0], [10, 0], [0, 0], [10, 0]]);
check(levels(two, 'error') === 1 && points(two) === 0, 'two-vertex polygon is an error and not drawn');
const closedRing = synth('polygon', [5, 5], [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
check(closedRing.issues.length === 0 && closedRing.sourceVertices === 5, 'explicitly closed ring accepted without issues');
const far = synth('polygon', [100, 5], [[0, 0], [10, 0], [10, 10], [0, 10]]);
check(far.issues.some((i) => i.level === 'error' && i.message.startsWith('gps is')), 'gps 9,000 km from its polygon is an error');
const point = synth('polyline', [0, 0], [[0, 0], [0, 0]]);
check(levels(point, 'error') === 1 && points(point) === 0, 'zero-length polyline is an error and not drawn');

if (failures > 0) process.exit(1);
console.log(`extents verified: ${extents.length} extents, ${pl.pointCount} points`);
