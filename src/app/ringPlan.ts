// What the ring does when an event's dead join it (todo M1.6 transfer, M1
// exit). Pure (scenes/ring/*.ts are pure doubles), node-tested by
// tools/app/journey.mts; the app's ring adapter draws it with ringLayer.ts.
//
// - Allocation is ring.ts's: death i of the visit order owns slot i forever,
//   so the ring's filled arc is the true count at 1:1. The order is the
//   journey's `ringed` list (first-visit order). Uncounted events add no
//   slots and are listed by name (D-020).
// - The ring's plane is fixed by the first committed event that has a count
//   (ring-design note: the plane over the first witness site), unless the
//   equatorial plane is asked for.
// - The transfer visual is the ring bench's: a capped number of figures
//   (default 64) spread evenly over the event's slots, launched one every
//   `spacingS` of ring time from the site, each on its own planEntry. Until
//   the last one hands off, the ring shows only the slots before the event;
//   then all of them (setTotal). Ring time runs `TRANSFER_TIME_SCALE` times
//   faster than the wall during the transfer (a 10-minute ascent in ~10 s);
//   that is a disclosed compression of time, not of the count.

import type { EventRecord } from '../data/parse.ts';
import { equatorialRing, ringOverSite, type RingOrbit } from '../scenes/ring/orbit.ts';
import { allocate, createRingLayout, planEntry, visitEvents, type Entry, type RingAllocation, type RingLayout } from '../scenes/ring/ring.ts';
import { eventCount } from '../scenes/earth/placement.ts';

/** Ring seconds per wall second while bodies are on their way up. */
export const TRANSFER_TIME_SCALE = 60;

export const TRANSFER_DEFAULTS = {
  /** Figures drawn on their way up (the ring bench's FLIGHTS). */
  flights: 64,
  /** Ring seconds from the commit to the first launch. */
  leadS: 1,
  /** Ring seconds between launches. */
  spacingS: 2,
} as const;

export type TransferConfig = { -readonly [K in keyof typeof TRANSFER_DEFAULTS]: number };

export interface PlannedFlight {
  /** Ring slot (= death index in visit order). */
  readonly index: number;
  readonly entry: Entry;
}

export interface RingCommit {
  readonly alloc: RingAllocation;
  readonly flights: readonly PlannedFlight[];
  /** Ring time at which the last flight hands off (the ring then shows every slot); null when nothing flies. */
  readonly handoff: number | null;
  /** Slots to show as settled until `handoff`. */
  readonly settledBefore: number;
}

/** Corpus indices of the committed ids, in commit order (unknown ids are dropped). */
export function ringOrder(events: readonly EventRecord[], ringed: readonly string[]): number[] {
  const byId = new Map(events.map((e, i) => [e.id, i]));
  return ringed.map((id) => byId.get(id)).filter((i): i is number => i !== undefined);
}

/** The ring's orbit: over the first committed counted site, or equatorial. Null until something counted is committed. */
export function ringOrbitFor(events: readonly EventRecord[], ringed: readonly string[], plane: 'site' | 'equator'): RingOrbit | null {
  if (plane === 'equator') return equatorialRing();
  for (const i of ringOrder(events, ringed)) {
    const e = events[i];
    if (e && eventCount(e) !== null) return ringOverSite(e.gps.lon, e.gps.lat);
  }
  return null;
}

export function ringLayoutFor(events: readonly EventRecord[], ringed: readonly string[], plane: 'site' | 'equator'): RingLayout | null {
  const orbit = ringOrbitFor(events, ringed, plane);
  return orbit ? createRingLayout(orbit) : null;
}

/**
 * The ring after committing `ringed` (the last id being the new one). With
 * `withFlights`, the new event's dead fly up from its site starting at ring
 * time `t`; without, they are simply there.
 */
export function planCommit(
  layout: RingLayout,
  events: readonly EventRecord[],
  ringed: readonly string[],
  t: number,
  withFlights: boolean,
  config: Partial<TransferConfig> = {},
): RingCommit {
  const c: TransferConfig = { ...TRANSFER_DEFAULTS, ...config };
  const order = ringOrder(events, ringed);
  const alloc = allocate(visitEvents(events, order));
  const newest = order.at(-1);
  const last = alloc.contributions.at(-1);
  if (!withFlights || newest === undefined || last === undefined || last.event !== newest || c.flights <= 0) {
    return { alloc, flights: [], handoff: null, settledBefore: alloc.total };
  }
  const site = events[newest]?.gps;
  if (!site) return { alloc, flights: [], handoff: null, settledBefore: alloc.total };
  const n = Math.min(Math.floor(c.flights), last.count);
  const flights: PlannedFlight[] = [];
  let handoff = -Infinity;
  for (let q = 0; q < n; q++) {
    const index = last.start + Math.floor(((q + 0.5) * last.count) / n);
    const entry = planEntry(layout, index, site, t + c.leadS + q * c.spacingS);
    flights.push({ index, entry });
    handoff = Math.max(handoff, entry.plan.t1);
  }
  return { alloc, flights, handoff, settledBefore: last.start };
}
