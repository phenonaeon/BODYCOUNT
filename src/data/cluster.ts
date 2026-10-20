// Tombstone clustering (todo M1.4 stub; D-012). Concentrated culpability is
// the journalism: 21 events sit at the US Capitol and the IMF/World Bank, so
// they must read as one heavy site, not 21 overlapping markers. Pure function;
// the renderer decides how a cluster looks.
//
// Single-link by great-circle distance, seeded from the deadliest event so a
// cluster's anchor is its most significant member. Counts are never summed
// across a cluster: estimates overlap and differ in method, so the card lists
// each event's own range instead.

import type { EventRecord, GpsPoint } from './parse.ts';

export interface TombstoneCluster {
  /** Anchor event id (the deadliest member). */
  id: string;
  gps: GpsPoint;
  /** Deadliest first. */
  events: EventRecord[];
  /** Largest per-event central estimate in the cluster; null if none has one. */
  peak: number | null;
}

const EARTH_RADIUS_KM = 6371.0088;
const DEG = Math.PI / 180;

export function greatCircleKm(a: GpsPoint, b: GpsPoint): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The figure an event is ranked and pulsed by: mid, else high, else low. */
export function eventMagnitude(e: EventRecord): number | null {
  return e.mid ?? e.high ?? e.low;
}

export function clusterEvents(events: readonly EventRecord[], radiusKm = 25): TombstoneCluster[] {
  const ranked = [...events].sort((a, b) => (eventMagnitude(b) ?? -1) - (eventMagnitude(a) ?? -1));
  const assigned = new Set<EventRecord>();
  const clusters: TombstoneCluster[] = [];
  for (const seed of ranked) {
    if (assigned.has(seed)) continue;
    const members = [seed];
    assigned.add(seed);
    // Grow until no unassigned event is within reach of any member.
    for (let i = 0; i < members.length; i++) {
      const m = members[i]!;
      for (const e of ranked) {
        if (!assigned.has(e) && greatCircleKm(m.gps, e.gps) <= radiusKm) {
          members.push(e);
          assigned.add(e);
        }
      }
    }
    members.sort((a, b) => (eventMagnitude(b) ?? -1) - (eventMagnitude(a) ?? -1));
    clusters.push({ id: seed.id, gps: seed.gps, events: members, peak: eventMagnitude(seed) });
  }
  return clusters;
}
