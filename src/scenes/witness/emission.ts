// Emission schedule for the witness sequence (todo M1.5; design spec §4, Q1;
// D-020). Pure data from the parsed corpus, no three.js, node-tested in
// tools/witness/witness.mts.
//
// COUNT → BODIES. The design target is one body per death (Q1, accepted
// 2026-09-23). The cap on simulated bodies is a solver limit, not a design
// choice: M1's exit run is 500. So the mapping is
//   - 1 : 1 while the count fits under the cap;
//   - above the cap, every body stands for the same whole number of deaths
//     k = ceil(remaining / (cap - 1)), and the last body takes the remainder.
// The body deaths sum to the corpus count exactly, so a counter that adds each
// body's deaths ends on the sourced figure. The card must state k ("1 body =
// 41 deaths"); it is a disclosed scale, never a hidden one. As the freeze tier
// (M1.1d/e) raises the cap, k falls toward 1 with no change here.
//
// THE COUNT. The figure is the corpus mid, else high, else low (the same
// figure the tombstone pulse encodes). low and high travel with the plan for
// the card. No figure means no count: the plan is 'uncounted' and emits no
// bodies (D-020: unknown is not small, and imputing a number fabricates).
//
// ONE IDENTIFIABLE LIFE (Q1). In a counted plan, body 0 is flagged as the
// identified life. It is released alone at t = 0, before the count, and it
// stands for exactly one death, which is taken from the count (that person is
// one of the dead, so the total stays the sourced total). Nobody is named
// here: the per-event individual is Phase 2 journalism. Until then the plan
// carries `individual.status: 'unsourced'` and the scene shows that, not a
// placeholder name.
//
// PACING. The shape over time comes from BODYCOUNT-timeline.md when the event
// has rows there: annual_mid per marker year, linearly interpolated between
// markers (the timeline's own convention), held flat before the first and
// after the last marker. The shape is then scaled to the taxonomy count, which
// is the authoritative total. Events with no timeline rows get a uniform rate
// over start..end (documented default).
// Sequence time is a blend of calendar time and death time:
//   tau = (1 - warp) * (calendar fraction) + warp * (death fraction)
// warp 0 plays the years linearly (Bhopal's night would be a 2-second flash in
// 41 years); warp 1 releases bodies at a constant rate (the shape is lost).
// The default 0.5 keeps the front-loading legible and the peak rate watchable.
// Each body's release is jittered inside its own quantile stratum by a seeded
// generator, so the order holds and a run replays exactly.

import type { EventRecord, TimelineRow } from '../../data/parse.ts';
import { eventCount } from '../earth/placement.ts';
import { createRandom, hashSeed } from './rng.ts';

export const EMISSION_DEFAULTS = {
  /** Simulated bodies per site, identified life included. M1 exit: 500. */
  cap: 500,
  /** Seconds over which the count releases, after the opener. No spec figure; see the design note. */
  durationS: 120,
  /** Seconds reserved for the identified life before the count releases. */
  openerS: 8,
  /** 0 = calendar-linear, 1 = constant rate. */
  warp: 0.5,
  /** 0 = releases on stratum centres, 1 = anywhere in the stratum. */
  jitter: 0.8,
  seed: 0,
  /** What "present" means for an open-ended event: the timeline's last data year. */
  presentYear: 2024,
} as const;

export interface EmissionOptions {
  cap?: number;
  durationS?: number;
  openerS?: number;
  warp?: number;
  jitter?: number;
  seed?: number;
  presentYear?: number;
}

export interface EmittedBody {
  /** Emission order. 0 is the identified life in a counted plan. */
  readonly index: number;
  /** Seconds from the start of the witness sequence. */
  readonly releaseS: number;
  /** Deaths this body stands for. Integers; the plan's bodies sum to its count. */
  readonly deaths: number;
  /** Fractional calendar year the body's slice of deaths falls in; null for the identified life (date unsourced). */
  readonly year: number | null;
  readonly identifiedLife: boolean;
}

/** Phase 2 adds { status: 'sourced'; name; sources } from the journalism layer. */
export interface IdentifiedLife {
  readonly status: 'unsourced';
}

export interface DeathShape {
  readonly source: 'timeline' | 'uniform';
  readonly startYear: number;
  /** Inclusive. */
  readonly endYear: number;
  /** Relative deaths per calendar year, startYear..endYear (not yet scaled to the count). */
  readonly annual: readonly number[];
  /** Sum of the interpolated timeline over the window; null for a uniform shape. */
  readonly timelineSum: number | null;
  readonly rowsUsed: number;
  /** Rows without an annual_mid, or outside the event window. */
  readonly rowsSkipped: number;
}

export interface CountedEmission {
  readonly kind: 'counted';
  readonly eventId: string;
  readonly count: number;
  readonly low: number | null;
  readonly high: number | null;
  /** Deaths per body for every count body except possibly the last (k above). 1 means one-to-one. */
  readonly deathsPerBody: number;
  readonly bodies: readonly EmittedBody[];
  readonly individual: IdentifiedLife;
  readonly shape: DeathShape;
  readonly openerS: number;
  readonly durationS: number;
}

export interface UncountedEmission {
  readonly kind: 'uncounted';
  readonly eventId: string;
  readonly bodies: readonly [];
  readonly individual: IdentifiedLife;
  readonly openerS: number;
  readonly note: 'Count not established in the sources';
}

export type EmissionPlan = CountedEmission | UncountedEmission;

/** The event's death shape over its calendar window, from its timeline rows when it has any. */
export function deathShape(event: EventRecord, rows: readonly TimelineRow[], presentYear: number = EMISSION_DEFAULTS.presentYear): DeathShape {
  const startYear = event.startYear;
  const endYear = Math.max(startYear, event.endYear === 'present' ? presentYear : (event.endYear ?? startYear));
  const own = rows.filter((r) => r.taxonomyId === event.id);
  const markers = own
    .filter((r): r is TimelineRow & { annualMid: number } => r.annualMid !== null && r.year >= startYear && r.year <= endYear)
    .sort((a, b) => a.year - b.year);
  const years = endYear - startYear + 1;
  if (markers.length === 0) {
    return { source: 'uniform', startYear, endYear, annual: new Array<number>(years).fill(1), timelineSum: null, rowsUsed: 0, rowsSkipped: own.length };
  }
  const annual: number[] = [];
  let m = 0;
  for (let y = startYear; y <= endYear; y++) {
    while (m + 1 < markers.length && (markers[m + 1]?.year ?? Infinity) <= y) m++;
    const a = markers[m];
    const b = markers[m + 1];
    if (a === undefined) throw new Error('unreachable: markers is non-empty');
    if (y <= a.year || b === undefined) annual.push(a.annualMid);
    else annual.push(a.annualMid + ((b.annualMid - a.annualMid) * (y - a.year)) / (b.year - a.year));
  }
  const timelineSum = annual.reduce((s, v) => s + v, 0);
  return { source: 'timeline', startYear, endYear, annual, timelineSum, rowsUsed: markers.length, rowsSkipped: own.length - markers.length };
}

/** Cumulative shape, for inverting death fractions to calendar time. */
interface Cumulative {
  readonly shape: DeathShape;
  /** cum[i] = deaths before year startYear + i; length years + 1. */
  readonly cum: readonly number[];
  readonly total: number;
}

function cumulative(shape: DeathShape): Cumulative {
  const cum = [0];
  for (const v of shape.annual) cum.push((cum[cum.length - 1] ?? 0) + v);
  const total = cum[cum.length - 1] ?? 0;
  if (!(total > 0)) throw new Error(`death shape for ${shape.startYear.toString()}-${shape.endYear.toString()} has no mass`);
  return { shape, cum, total };
}

/** Calendar time (fractional year) at which the death fraction q in [0, 1] is reached. */
function calendarAt(c: Cumulative, q: number): number {
  const target = Math.min(1, Math.max(0, q)) * c.total;
  let lo = 0;
  let hi = c.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((c.cum[mid] ?? 0) < target) lo = mid;
    else hi = mid;
  }
  const before = c.cum[lo] ?? 0;
  const inYear = c.shape.annual[lo] ?? 0;
  return c.shape.startYear + lo + (inYear > 0 ? (target - before) / inYear : 0);
}

/** Sequence fraction in [0, 1] for calendar time t whose death fraction is q. */
function warpFraction(c: Cumulative, t: number, q: number, warp: number): number {
  const span = c.shape.endYear + 1 - c.shape.startYear;
  return (1 - warp) * ((t - c.shape.startYear) / span) + warp * q;
}

/** The release schedule for one event's witness sequence. */
export function planEmission(event: EventRecord, rows: readonly TimelineRow[], options: EmissionOptions = {}): EmissionPlan {
  const o = { ...EMISSION_DEFAULTS, ...options };
  if (!(o.cap >= 2)) throw new Error('emission cap must leave room for the identified life and the count');
  const individual: IdentifiedLife = { status: 'unsourced' };
  const count = eventCount(event);
  if (count === null) {
    return { kind: 'uncounted', eventId: event.id, bodies: [], individual, openerS: o.openerS, note: 'Count not established in the sources' };
  }

  const shape = deathShape(event, rows, o.presentYear);
  const c = cumulative(shape);
  const bodies: EmittedBody[] = [{ index: 0, releaseS: 0, deaths: 1, year: null, identifiedLife: true }];

  const remaining = count - 1;
  const slots = Math.min(remaining, o.cap - 1);
  const k = slots > 0 ? Math.ceil(remaining / slots) : 1;
  const n = slots > 0 ? Math.ceil(remaining / k) : 0;
  const random = createRandom(hashSeed(event.id, o.seed));
  for (let j = 0; j < n; j++) {
    const q = (j + 0.5 + o.jitter * (random() - 0.5)) / n;
    const year = calendarAt(c, q);
    bodies.push({
      index: j + 1,
      releaseS: o.openerS + o.durationS * warpFraction(c, year, q, o.warp),
      deaths: j < n - 1 ? k : remaining - (n - 1) * k,
      year,
      identifiedLife: false,
    });
  }
  return {
    kind: 'counted',
    eventId: event.id,
    count,
    low: event.low,
    high: event.high,
    deathsPerBody: k,
    bodies,
    individual,
    shape,
    openerS: o.openerS,
    durationS: o.durationS,
  };
}

/** Releases in the busiest window of `windowS` seconds: with the flight time, the peak number of bodies in the air. */
export function peakReleases(bodies: readonly EmittedBody[], windowS: number): number {
  const t = bodies.map((b) => b.releaseS).sort((a, b) => a - b);
  let best = 0;
  let lo = 0;
  for (let hi = 0; hi < t.length; hi++) {
    while ((t[hi] ?? 0) - (t[lo] ?? 0) > windowS) lo++;
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}
