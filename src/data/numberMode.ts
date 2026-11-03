// "Show as number" / reduced-motion data (M2; todo: "static settled pile or
// ring + the count"). Per-event figures, and cumulative figures for the events
// a viewer has visited (the ring's bodycount, as numbers).
//
// Unknowns are never summed as zero. An event whose sources give no figure
// (D-020) is reported separately, by name, and excluded from every total. A
// range total (sum of lows, sum of highs) is given only when every counted
// event in the set has both estimates; otherwise it is null and the events
// that lack one are listed. Totals use the same central figure as the pulse
// and the source card (counts.ts), and the text names the estimate behind it.
//
// Pure module: no DOM, no Vite imports; tested by tools/ui/journalism.mts.

import { BASIS_LABEL, COUNT_NOT_ESTABLISHED, countFigures, formatInt, visualCount, yearsText } from './counts.ts';
import type { CountBasis } from './counts.ts';
import { inlinePlainText } from './inline.ts';
import type { EventRecord } from './parse.ts';

export interface EventNumber {
  id: string;
  name: string;
  years: string;
  status: 'counted' | 'unknown';
  central: number | null;
  basis: CountBasis | null;
  low: number | null;
  high: number | null;
  /** "30,609 dead", or the D-020 sentence. */
  headline: string;
  /** "25,000–35,000" or null. */
  range: string | null;
  /** The range read aloud: "from 25,000 to 35,000", or null. */
  rangeSpoken: string | null;
  /** One line for a screen reader or a live region. */
  spoken: string;
}

export function eventNumber(e: EventRecord): EventNumber {
  const f = countFigures(e);
  const v = visualCount(f);
  const name = inlinePlainText(e.name);
  const years = yearsText(e);
  if (f.status === 'unknown') {
    return {
      id: e.id, name, years: years.visual, status: 'unknown',
      central: null, basis: null, low: null, high: null,
      headline: v.headline, range: null, rangeSpoken: null,
      spoken: `${name}, ${years.spoken}. ${COUNT_NOT_ESTABLISHED}`,
    };
  }
  const range = v.rangeSpoken === null ? '' : `, range ${v.rangeSpoken}`;
  return {
    id: e.id, name, years: years.visual, status: 'counted',
    central: f.central, basis: f.basis, low: f.low, high: f.high,
    headline: v.headline, range: v.range, rangeSpoken: v.rangeSpoken,
    spoken: `${name}, ${years.spoken}. ${formatInt(f.central)} dead (${BASIS_LABEL[f.basis]})${range}.`,
  };
}

export interface CumulativeNumber {
  /** Distinct visited events found in the corpus. */
  visited: number;
  counted: {
    events: number;
    /** Sum of the central figures (mid, else high, else low) of counted events. */
    central: number;
    /** Ids whose central figure is a high or low estimate (no mid in the sources). */
    nonMidBasis: string[];
    /** Sum of lows and sum of highs, or null when any counted event lacks one. */
    range: { low: number; high: number } | null;
    /** Counted events without a low or a high estimate (why `range` is null). */
    rangeIncomplete: string[];
  };
  uncounted: { events: number; ids: string[]; names: string[] };
  /** Visited ids that are not in the corpus (a caller bug; reported, never counted). */
  notInCorpus: string[];
  /** Each line twice: as displayed (may use an en dash) and as read aloud. */
  items: { visual: string; spoken: string }[];
  /** The displayed lines alone. */
  lines: string[];
  /** All spoken lines as one string. */
  spoken: string;
}

function safeAdd(a: number, b: number): number {
  const s = a + b;
  if (!Number.isSafeInteger(s)) throw new RangeError('cumulative total exceeds safe integer range');
  return s;
}

/**
 * Cumulative figures over the visited events. `visitedIds` may repeat (a
 * revisit) and may be in any order; each event counts once.
 */
export function cumulativeNumber(events: readonly EventRecord[], visitedIds: Iterable<string>): CumulativeNumber {
  const byId = new Map(events.map((e) => [e.id, e] as const));
  const seen = new Set<string>();
  const notInCorpus: string[] = [];
  const visited: EventRecord[] = [];
  for (const id of visitedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const e = byId.get(id);
    if (e === undefined) notInCorpus.push(id);
    else visited.push(e);
  }

  let central = 0;
  let lowSum = 0;
  let highSum = 0;
  let countedEvents = 0;
  const nonMidBasis: string[] = [];
  const rangeIncomplete: string[] = [];
  const uncounted: { ids: string[]; names: string[] } = { ids: [], names: [] };
  for (const e of visited) {
    const f = countFigures(e);
    if (f.status === 'unknown') {
      uncounted.ids.push(e.id);
      uncounted.names.push(inlinePlainText(e.name));
      continue;
    }
    countedEvents++;
    central = safeAdd(central, f.central);
    if (f.basis !== 'mid') nonMidBasis.push(e.id);
    if (f.low === null || f.high === null) rangeIncomplete.push(e.id);
    else {
      lowSum = safeAdd(lowSum, f.low);
      highSum = safeAdd(highSum, f.high);
    }
  }
  const range = countedEvents > 0 && rangeIncomplete.length === 0 ? { low: lowSum, high: highSum } : null;

  const items: { visual: string; spoken: string }[] = [];
  const say = (visual: string, spoken: string): void => {
    items.push({ visual, spoken });
  };
  const nVisited = plural(visited.length, 'event', 'events');
  say(`Visited: ${nVisited}`, `Visited: ${nVisited}.`);
  if (countedEvents > 0) {
    const nCounted = plural(countedEvents, 'counted event', 'counted events');
    say(`${formatInt(central)} dead across ${nCounted} (sum of central estimates)`, `${formatInt(central)} dead across ${nCounted} (sum of central estimates).`);
    if (range !== null) {
      say(`Range ${formatInt(range.low)}–${formatInt(range.high)} (sums of low and high estimates)`, `Range from ${formatInt(range.low)} to ${formatInt(range.high)} (sums of low and high estimates).`);
    } else {
      const n = plural(rangeIncomplete.length, 'counted event lacks', 'counted events lack');
      say(`No range total: ${n} a low or high estimate`, `No range total: ${n} a low or high estimate.`);
    }
    if (nonMidBasis.length > 0) {
      const n = plural(nonMidBasis.length, 'event has', 'events have');
      say(`${n} no central estimate; the ${BASIS_LABEL.high} or ${BASIS_LABEL.low} is used`, `${n} no central estimate; the ${BASIS_LABEL.high} or ${BASIS_LABEL.low} is used.`);
    }
  }
  if (uncounted.ids.length > 0) {
    const n = plural(uncounted.ids.length, 'visited event', 'visited events');
    const verb = uncounted.ids.length === 1 ? 'is' : 'are';
    say(`Not in the total, count not established in the sources (${n}): ${uncounted.names.join('; ')}`, `${n} ${verb} not in the total because the count is not established in the sources: ${uncounted.names.join('; ')}.`);
  }

  return {
    visited: visited.length,
    counted: { events: countedEvents, central, nonMidBasis, range, rangeIncomplete },
    uncounted: { events: uncounted.ids.length, ...uncounted },
    notInCorpus,
    items,
    lines: items.map((i) => i.visual),
    spoken: items.map((i) => i.spoken).join(' '),
  };
}

function plural(n: number, one: string, many: string): string {
  return `${n.toString()} ${n === 1 ? one : many}`;
}
