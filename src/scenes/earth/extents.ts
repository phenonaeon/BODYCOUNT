// Harm extents (todo M1.4 open item): the corpus's polygon and polyline
// `extent`s as surface paths for the ink line layer. Pure data, no three.js,
// so node can test it (tools/earth/extents.mts). Drawing is extentLayer.ts.
//
// How an extent is read (BODYCOUNT-schema.md, location_kind):
// - polyline: vertices joined by great circles (canals, railways, routes).
// - polygon: vertices joined by straight lines in lon/lat, the GIS convention.
//   Every corpus polygon is a lon/lat box ("26–32°N, 105–118°E"), so its edges
//   are parallels and meridians. A great circle between two corners would bow
//   poleward: 38 km on the Holodomor box's 52°N edge, and almost over the pole
//   on WWII's 200°-wide 70°N edge. Edges are densified every EXTENT_STEP_DEG so
//   the great-circle legs lines.ts draws stay within EXTENT_EDGE_TOLERANCE of
//   the parallel; lines.ts then subdivides each leg to its own 5 m chord sag.
// - Longitude across the antimeridian is ambiguous in a vertex list: 170 → -170
//   is either 20° east or 340° west. Both readings are tried (as written, and
//   shortest step) and the one that contains the event's `gps` (the centroid,
//   per the schema) wins. WWII's -30 → 170 edge is read as written for that
//   reason; a box written 175 → -175 around Fiji is read across the antimeridian.
// - Winding is normalized to CCW. Outlines don't care; a future fill will.
//
// Nothing is repaired silently: every reading choice and every suspect
// extent lands in `issues`, and the bench and the node test report them.

import type { Polylines } from '../../data/earth/bcvl.ts';
import type { EventRecord } from '../../data/parse.ts';

const EARTH_R = 6371008.8;
const DEG = Math.PI / 180;

/** Densification step: degrees of lon or lat (polygons), degrees of arc (polylines). */
export const EXTENT_STEP_DEG = 0.5;
/** How far a drawn great-circle leg may stray from its intended polygon edge, metres. */
export const EXTENT_EDGE_TOLERANCE = 50;
/** A `gps` this far from its own extent is a data error, not an editorial offset (km). */
export const GPS_GROSS_KM = 2000;
/** A 2-point polyline's `gps` is its midpoint (schema); further off than this is reported (km). */
const MIDPOINT_REPORT_KM = 25;

export type ExtentKind = 'polyline' | 'polygon';
export type ExtentIssueLevel = 'error' | 'warn' | 'info';

export interface ExtentIssue {
  readonly level: ExtentIssueLevel;
  readonly message: string;
}

/** The fields an extent is built from; synthetic records work too (tests). */
export type ExtentSource = Pick<EventRecord, 'id' | 'locationKind' | 'gps' | 'extent'>;

export interface Extent {
  /** Index into the events array. */
  readonly event: number;
  readonly id: string;
  readonly kind: ExtentKind;
  /**
   * Drawn path, interleaved lon/lat degrees, lon in [-180, 180]. Consecutive
   * points are at most ~EXTENT_STEP_DEG apart. Polygons are closed (last = first).
   * Empty when the extent cannot be drawn (see `issues`).
   */
  readonly lonLat: Float64Array;
  readonly sourceVertices: number;
  /** Path length (polyline) or perimeter (polygon), km. */
  readonly lengthKm: number;
  /** Polygon area, km² (null for polylines). */
  readonly areaKm2: number | null;
  /** Great-circle distance from the event's gps to the extent; 0 inside a polygon. */
  readonly gpsOffsetKm: number;
  readonly crossesAntimeridian: boolean;
  /** The source vertices were clockwise and are drawn reversed. */
  readonly reversed: boolean;
  readonly issues: readonly ExtentIssue[];
}

type LonLat = [number, number];
type V3 = [number, number, number];

const wrap180 = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;
const normLon = (lon: number): number => (lon > 180 || lon < -180 ? wrap180(lon) : lon);

function unit(lon: number, lat: number): V3 {
  const c = Math.cos(lat * DEG);
  return [c * Math.cos(lon * DEG), c * Math.sin(lon * DEG), Math.sin(lat * DEG)];
}
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const angle = (a: V3, b: V3): number => Math.atan2(norm(cross(a, b)), dot(a, b));

/** Great-circle distance, km. */
export function surfaceKm(a: LonLat, b: LonLat): number {
  return (angle(unit(a[0], a[1]), unit(b[0], b[1])) * EARTH_R) / 1000;
}

/** Distance from p to the great-circle arc a→b (shorter way), km. */
export function distanceToArcKm(p: LonLat, a: LonLat, b: LonLat): number {
  const pv = unit(p[0], p[1]);
  const av = unit(a[0], a[1]);
  const bv = unit(b[0], b[1]);
  const n = cross(av, bv);
  const nl = norm(n);
  if (nl > 1e-12) {
    const s = dot(pv, n) / nl;
    const q: V3 = [pv[0] - (s * n[0]) / nl, pv[1] - (s * n[1]) / nl, pv[2] - (s * n[2]) / nl];
    // The foot of the perpendicular lies on the arc iff it is between a and b.
    if (norm(q) > 1e-12 && dot(cross(av, q), n) >= 0 && dot(cross(q, bv), n) >= 0) {
      return (Math.asin(Math.min(1, Math.abs(s))) * EARTH_R) / 1000;
    }
  }
  return (Math.min(angle(pv, av), angle(pv, bv)) * EARTH_R) / 1000;
}

/** Point on the great circle a→b at fraction t (slerp), as lon/lat. */
function slerpLonLat(a: V3, b: V3, omega: number, t: number): LonLat {
  const s = Math.sin(omega);
  const wa = s > 1e-12 ? Math.sin((1 - t) * omega) / s : 1 - t;
  const wb = s > 1e-12 ? Math.sin(t * omega) / s : t;
  const x = a[0] * wa + b[0] * wb;
  const y = a[1] * wa + b[1] * wb;
  const z = a[2] * wa + b[2] * wb;
  const l = Math.hypot(x, y, z);
  return [Math.atan2(y, x) / DEG, Math.asin(Math.max(-1, Math.min(1, z / l))) / DEG];
}

/** Drops consecutive duplicates (and a closing repeat of the first vertex for rings). */
function dedupe(points: readonly LonLat[], ring: boolean): { points: LonLat[]; dropped: number } {
  // Same latitude and the same meridian (lon 180 = lon -180), or both at one pole.
  const same = (a: LonLat, b: LonLat): boolean => a[1] === b[1] && (Math.abs(a[1]) === 90 || wrap180(a[0] - b[0]) === 0);
  const out: LonLat[] = [];
  for (const p of points) if (out.length === 0 || !same(out[out.length - 1]!, p)) out.push(p);
  const dropped = points.length - out.length;
  if (ring && out.length > 1 && same(out[0]!, out[out.length - 1]!)) {
    out.pop(); // an explicit closing vertex is not a duplicate
  }
  return { points: out, dropped };
}

/** Planar shoelace in (lon east, lat north): positive = CCW. */
function planarSignedArea(ring: readonly LonLat[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Ray-cast point-in-polygon on an unwrapped (planar lon/lat) ring. */
function insidePlanar(ring: readonly LonLat[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Does the ring contain the point, at any 360° shift of its longitude? */
function containsLonLat(ring: readonly LonLat[], p: LonLat): boolean {
  return [-360, 0, 360].some((k) => insidePlanar(ring, p[0] + k, p[1]));
}

/** Planar segment intersection, touching included. */
function segmentsIntersect(a: LonLat, b: LonLat, c: LonLat, d: LonLat): boolean {
  const orient = (p: LonLat, q: LonLat, r: LonLat): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const onSeg = (p: LonLat, q: LonLat, r: LonLat): boolean =>
    Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && onSeg(a, b, c)) || (o2 === 0 && onSeg(a, b, d)) || (o3 === 0 && onSeg(c, d, a)) || (o4 === 0 && onSeg(c, d, b));
}

/** Pairs of non-adjacent edges that cross or touch. `closed` adds the edge last → first. */
function selfIntersections(pts: readonly LonLat[], closed: boolean): [number, number][] {
  const edges = closed ? pts.length : pts.length - 1;
  const hits: [number, number][] = [];
  for (let i = 0; i < edges; i++) {
    for (let j = i + 2; j < edges; j++) {
      if (closed && i === 0 && j === edges - 1) continue; // adjacent through the closing vertex
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const c = pts[j]!;
      const d = pts[(j + 1) % pts.length]!;
      if (segmentsIntersect(a, b, c, d)) hits.push([i, j]);
    }
  }
  return hits;
}

/** Linear lon/lat densification of a closed, unwrapped ring; returns the closed path. */
function densifyRing(ring: readonly LonLat[]): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / EXTENT_STEP_DEG));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  out.push([ring[0]![0], ring[0]![1]]);
  return out;
}

/** Great-circle densification of an open path. */
function densifyPath(pts: readonly LonLat[]): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = unit(pts[i]![0], pts[i]![1]);
    const b = unit(pts[i + 1]![0], pts[i + 1]![1]);
    const omega = angle(a, b);
    const pieces = Math.max(1, Math.ceil(omega / (EXTENT_STEP_DEG * DEG)));
    out.push([pts[i]![0], pts[i]![1]]);
    for (let k = 1; k < pieces; k++) out.push(slerpLonLat(a, b, omega, k / pieces));
  }
  const last = pts[pts.length - 1]!;
  out.push([last[0], last[1]]);
  return out;
}

/** Min distance from p to a path's legs (great circles between consecutive points), km. */
function pathDistanceKm(p: LonLat, path: readonly LonLat[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) best = Math.min(best, distanceToArcKm(p, path[i]!, path[i + 1]!));
  return best;
}

function pathLengthKm(path: readonly LonLat[]): number {
  let km = 0;
  for (let i = 0; i + 1 < path.length; i++) km += surfaceKm(path[i]!, path[i + 1]!);
  return km;
}

/**
 * Spherical area of a closed, unwrapped, densified ring (km²): ∫ sin φ dλ by
 * trapezoids. Exact for parallels and meridians, so exact for lon/lat boxes.
 */
function ringAreaKm2(closed: readonly LonLat[]): number {
  let s = 0;
  for (let i = 0; i + 1 < closed.length; i++) {
    const a = closed[i]!;
    const b = closed[i + 1]!;
    s += (b[0] - a[0]) * DEG * (Math.sin(a[1] * DEG) + Math.sin(b[1] * DEG)) / 2;
  }
  return (Math.abs(s) * EARTH_R * EARTH_R) / 1e6;
}

function toFloat(path: readonly LonLat[]): Float64Array {
  const out = new Float64Array(path.length * 2);
  path.forEach((p, i) => {
    out[2 * i] = normLon(p[0]);
    out[2 * i + 1] = p[1];
  });
  return out;
}

/** True when consecutive drawn points jump across lon ±180. */
function crossesDateline(lonLat: Float64Array): boolean {
  for (let k = 2; k < lonLat.length; k += 2) if (Math.abs(lonLat[k]! - lonLat[k - 2]!) > 180) return true;
  return false;
}

const fmt = (x: number, d = 0): string => x.toFixed(d);

type Geometry = Omit<Extent, 'event' | 'id' | 'kind' | 'sourceVertices' | 'issues'>;

/** An extent too broken to draw: no path, offset to the nearest listed vertex. */
function undrawable(points: readonly LonLat[], gps: LonLat, areaKm2: number | null): Geometry {
  const gpsOffsetKm = points.reduce((d, p) => Math.min(d, surfaceKm(gps, p)), Infinity);
  return { lonLat: new Float64Array(0), lengthKm: 0, areaKm2, gpsOffsetKm, crossesAntimeridian: false, reversed: false };
}

function buildPolygon(source: readonly LonLat[], gps: LonLat, issues: ExtentIssue[]): Geometry {
  const { points, dropped } = dedupe(source, true);
  if (dropped > 0) issues.push({ level: 'warn', message: `${dropped.toString()} repeated vertex(es) dropped` });
  // lon 180 = lon -180; every lon is the same point at a pole.
  const distinct = new Set(points.map((p) => `${(Math.abs(p[1]) === 90 ? 0 : wrap180(p[0])).toString()},${p[1].toString()}`)).size;
  if (distinct < 3) {
    issues.push({ level: 'error', message: `polygon has ${distinct.toString()} distinct vertices (needs ≥ 3); not drawn` });
    return undrawable(points, gps, 0);
  }

  // Two readings of the longitudes: as written, and shortest step per edge.
  const literal: LonLat[] = points.map((p) => [p[0], p[1]]);
  const shortest: LonLat[] = [[points[0]![0], points[0]![1]]];
  for (let i = 1; i < points.length; i++) {
    shortest.push([shortest[i - 1]![0] + wrap180(points[i]![0] - points[i - 1]![0]), points[i]![1]]);
  }
  const lastS = shortest[shortest.length - 1]!;
  const turn = lastS[0] + wrap180(points[0]![0] - points[points.length - 1]![0]) - shortest[0]![0];
  const wide = literal.some((p, i) => Math.abs(literal[(i + 1) % literal.length]![0] - p[0]) > 180);
  let ring = literal;
  if (wide && Math.abs(turn) > 1e-9) {
    issues.push({ level: 'warn', message: 'shortest-step reading encircles a pole (unsupported); drawn as written' });
  } else if (wide) {
    const inL = containsLonLat(literal, gps);
    const inS = containsLonLat(shortest, gps);
    if (inL !== inS) {
      if (inS) ring = shortest;
      const span = Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0]));
      issues.push({
        level: 'info',
        message: inL
          ? `an edge spans more than 180° of longitude; read as written (${fmt(span)}° wide) because gps lies inside`
          : `crosses the antimeridian; read shortest-step (${fmt(span)}° wide) because gps lies inside`,
      });
    } else {
      // Neither (or both) contains gps: take the reading whose outline is nearer.
      if (pathDistanceKm(gps, densifyRing(shortest)) < pathDistanceKm(gps, densifyRing(literal))) ring = shortest;
      issues.push({ level: 'warn', message: `longitude span ambiguous and gps does not settle it; took the ${ring === literal ? 'as-written' : 'shortest-step'} reading` });
    }
  }

  const hits = selfIntersections(ring, true);
  if (hits.length > 0) {
    issues.push({ level: 'warn', message: `self-intersecting: edges ${hits.map(([i, j]) => `${i.toString()}×${j.toString()}`).join(', ')}` });
  }

  const signed = planarSignedArea(ring);
  let reversed = false;
  if (signed < 0) {
    ring = [...ring].reverse();
    reversed = true;
    issues.push({ level: 'info', message: 'vertices listed clockwise (schema says CCW); drawn reversed' });
  }

  const path = densifyRing(ring);
  const lengthKm = pathLengthKm(path);
  const areaKm2 = ringAreaKm2(path);
  if (Math.abs(signed) < 1e-9 || areaKm2 < 1) {
    issues.push({ level: 'error', message: `degenerate polygon (area ${fmt(areaKm2, 3)} km²)` });
  } else if ((4 * Math.PI * areaKm2) / (lengthKm * lengthKm) < 1e-3) {
    issues.push({ level: 'warn', message: `sliver polygon (${fmt(areaKm2)} km² inside a ${fmt(lengthKm)} km perimeter)` });
  }
  const gpsOffsetKm = containsLonLat(ring, gps) ? 0 : pathDistanceKm(gps, path);
  const lonLat = toFloat(path);
  return { lonLat, lengthKm, areaKm2, gpsOffsetKm, crossesAntimeridian: crossesDateline(lonLat), reversed };
}

function buildPolyline(source: readonly LonLat[], gps: LonLat, issues: ExtentIssue[]): Geometry {
  const { points, dropped } = dedupe(source, false);
  if (dropped > 0) issues.push({ level: 'warn', message: `${dropped.toString()} repeated vertex(es) dropped` });
  if (points.length < 2) {
    issues.push({ level: 'error', message: `polyline has ${points.length.toString()} distinct vertices (needs ≥ 2); not drawn` });
    return undrawable(points, gps, null);
  }
  if (points.length > 2) {
    issues.push({ level: 'info', message: `${points.length.toString()} vertices drawn as one path in order (schema describes a polyline as start and end)` });
  } else {
    const a = unit(points[0]![0], points[0]![1]);
    const b = unit(points[1]![0], points[1]![1]);
    const mid = slerpLonLat(a, b, angle(a, b), 0.5);
    const off = surfaceKm(gps, mid);
    if (off > MIDPOINT_REPORT_KM) issues.push({ level: 'info', message: `gps is ${fmt(off)} km from the great-circle midpoint (schema: gps is the midpoint)` });
  }
  const hits = selfIntersections(points, false);
  if (hits.length > 0) issues.push({ level: 'info', message: `path crosses itself: legs ${hits.map(([i, j]) => `${i.toString()}×${j.toString()}`).join(', ')}` });
  const path = densifyPath(points);
  const lonLat = toFloat(path);
  return { lonLat, lengthKm: pathLengthKm(path), areaKm2: null, gpsOffsetKm: pathDistanceKm(gps, path), crossesAntimeridian: crossesDateline(lonLat), reversed: false };
}

/** One event's extent, or null for discrete / pseudomurderer events. */
export function buildExtent(source: ExtentSource, event: number): Extent | null {
  const kind = source.locationKind;
  if (kind !== 'polygon' && kind !== 'polyline') return null;
  const issues: ExtentIssue[] = [];
  const vertices: LonLat[] = (source.extent ?? []).map((p) => [p.lon, p.lat]);
  const gps: LonLat = [source.gps.lon, source.gps.lat];
  const geometry = kind === 'polygon' ? buildPolygon(vertices, gps, issues) : buildPolyline(vertices, gps, issues);
  // An undrawable extent is already an error; there is no outline to measure gps against.
  const drawn = geometry.lonLat.length > 0;
  if (drawn && geometry.gpsOffsetKm > GPS_GROSS_KM) {
    issues.push({ level: 'error', message: `gps is ${fmt(geometry.gpsOffsetKm)} km from its ${kind} (> ${GPS_GROSS_KM.toString()} km)` });
  } else if (drawn && geometry.gpsOffsetKm > 0 && kind === 'polygon') {
    issues.push({ level: 'info', message: `gps lies ${fmt(geometry.gpsOffsetKm)} km outside its polygon` });
  }
  return { event, id: source.id, kind, sourceVertices: vertices.length, ...geometry, issues };
}

/** Extents for every polygon/polyline event, in event order. */
export function buildExtents(events: readonly ExtentSource[]): Extent[] {
  const out: Extent[] = [];
  events.forEach((e, i) => {
    const x = buildExtent(e, i);
    if (x) out.push(x);
  });
  return out;
}

/** Drawable extents as polylines for the line layer (lines.ts), optionally filtered. */
export function extentPolylines(extents: readonly Extent[], filter?: (e: Extent) => boolean): Polylines {
  const drawn = extents.filter((e) => e.lonLat.length >= 4 && (filter?.(e) ?? true));
  const pointCount = drawn.reduce((n, e) => n + e.lonLat.length / 2, 0);
  const offsets = new Uint32Array(drawn.length + 1);
  const lonLat = new Float32Array(pointCount * 2);
  let at = 0;
  drawn.forEach((e, i) => {
    lonLat.set(e.lonLat, at * 2);
    at += e.lonLat.length / 2;
    offsets[i + 1] = at;
  });
  return { offsets, lonLat, lineCount: drawn.length, pointCount };
}
