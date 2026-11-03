// Marker placement (todo M1.4): pure data, no three.js, so node can test it
// (tools/earth/markers.mts). Rendering lives in markers.ts.
//
// Every event gets a primary tombstone at its GPS. Every accomplice gets its
// own marker at its own GPS (D-011: never shown without them). Co-located
// markers, like the 23 primaries at the US Capitol, are fanned on a
// deterministic spiral of a few hundred metres. They stay individually
// reachable at ground level and read as a cluster from orbit. The
// concentration is the journalism (D-012); it is not merged away.

import { enuBasis, geodeticToWorld, type Vec3d } from '../../camera/geodesy.ts';
import type { Polylines } from '../../data/earth/bcvl.ts';
import type { AccompliceKind, EventRecord } from '../../data/parse.ts';

export type MarkerKind = 'primary' | AccompliceKind;
export const MARKER_KINDS: readonly MarkerKind[] = ['primary', 'state', 'corp', 'harm'];

export interface Marker {
  readonly kind: MarkerKind;
  /** Index into the events array. */
  readonly event: number;
  readonly name: string;
  /** Placed position after cluster fanning (degrees). */
  readonly lon: number;
  readonly lat: number;
  /** World metres (double). */
  readonly world: Vec3d;
  readonly up: Vec3d;
  /** Index within its kind's InstancedMesh. */
  readonly instance: number;
}

const EARTH_R = 6371008.8;
const MIN_GAP = 120; // metres between any two markers: separable at ground level
const FAN_STEP = 70; // metres; spiral radius grows as FAN_STEP * sqrt(step)

/** Great-circle distance in metres. */
function surfaceDistance(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const p = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * p) / 2) ** 2 +
    Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(((b.lon - a.lon) * p) / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(h));
}
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Pulse frequency (Hz) for a death count: log-scaled, 10 → 0.25 Hz, 4e8 → 1.5 Hz.
 * An event whose sources give no figure gets 0: it does not beat, it quivers
 * (D-020, markers.ts). Unknown is not
 * small, and the slowest beat would claim it was.
 */
export function pulseHz(count: number | null): number {
  if (count === null) return 0;
  const t = (Math.log10(Math.max(10, count)) - 1) / (Math.log10(4e8) - 1);
  return 0.25 + Math.min(1, Math.max(0, t)) * 1.25;
}

/** Central figure used for encoding: mid, else high, else low; null if none. */
export function eventCount(e: EventRecord): number | null {
  return e.mid ?? e.high ?? e.low;
}

/** Places primaries and accomplices, fanning co-located ones on a spiral. */
export function placeMarkers(events: readonly EventRecord[]): Marker[] {
  const raw: { kind: MarkerKind; event: number; name: string; lon: number; lat: number }[] = [];
  events.forEach((e, i) => raw.push({ kind: 'primary', event: i, name: e.name, lon: e.gps.lon, lat: e.gps.lat }));
  events.forEach((e, i) => {
    for (const a of e.accomplices) raw.push({ kind: a.kind, event: i, name: a.name, lon: a.gps.lon, lat: a.gps.lat });
  });

  // Sequential, global fanning: each marker starts at its true point and walks
  // out on a golden-angle spiral until it is MIN_GAP from everything placed so
  // far. Primaries go first, so they sit nearest their true points. Per-group
  // spirals were not enough: a big fan (the Capitol's) spilled into a
  // neighbouring group's ground.
  const placed: { lon: number; lat: number }[] = [];
  const counters: Record<MarkerKind, number> = { primary: 0, state: 0, corp: 0, harm: 0 };
  return raw.map((m) => {
    let lon = m.lon;
    let lat = m.lat;
    for (let n = 1; placed.some((p) => surfaceDistance(p, { lon, lat }) < MIN_GAP); n++) {
      const r = FAN_STEP * Math.sqrt(n);
      const a = n * GOLDEN_ANGLE;
      lat = m.lat + ((r * Math.cos(a)) / EARTH_R) * (180 / Math.PI);
      lon = m.lon + ((r * Math.sin(a)) / (EARTH_R * Math.cos((m.lat * Math.PI) / 180))) * (180 / Math.PI);
    }
    placed.push({ lon, lat });
    const instance = counters[m.kind]++;
    return { ...m, lon, lat, world: geodeticToWorld(lon, lat, 0), up: enuBasis(lon, lat).up, instance };
  });
}

/** Two-point polylines, primary → each accomplice, for the line layer to arc. */
export function accompliceArcs(markers: readonly Marker[], filter?: (m: Marker) => boolean): Polylines {
  const primaries = new Map<number, Marker>();
  for (const m of markers) if (m.kind === 'primary') primaries.set(m.event, m);
  const pairs = markers.filter((m) => m.kind !== 'primary' && (filter?.(m) ?? true));
  const offsets = new Uint32Array(pairs.length + 1);
  const lonLat = new Float32Array(pairs.length * 4);
  pairs.forEach((m, i) => {
    const p = primaries.get(m.event)!;
    offsets[i + 1] = (i + 1) * 2;
    lonLat.set([p.lon, p.lat, m.lon, m.lat], i * 4);
  });
  return { offsets, lonLat, lineCount: pairs.length, pointCount: pairs.length * 2 };
}

/**
 * D-011: "When the user approaches the primary tombstone, all accomplices light
 * simultaneously." Approach = the eye is within `enter` metres (straight line,
 * world space) of a primary. The nearest such primary wins. The lit event stays
 * lit until the eye is past `exit` from it, so the edge does not flicker.
 * Defaults are a first guess, unjudged: 250 km is about where a single site
 * fills the regional view.
 */
export const APPROACH_ENTER_M = 250_000;
export const APPROACH_EXIT_M = 350_000;

export function approachedEvent(
  markers: readonly Marker[],
  eye: Vec3d,
  current: number | null,
  enter = APPROACH_ENTER_M,
  exit = APPROACH_EXIT_M,
): number | null {
  let best: number | null = null;
  let bestD = enter;
  let currentD = Infinity;
  for (const m of markers) {
    if (m.kind !== 'primary') continue;
    const d = Math.hypot(m.world[0] - eye[0], m.world[1] - eye[1], m.world[2] - eye[2]);
    if (m.event === current) currentD = d;
    if (d < bestD) {
      bestD = d;
      best = m.event;
    }
  }
  if (best !== null) return best;
  return current !== null && currentD < exit ? current : null;
}
