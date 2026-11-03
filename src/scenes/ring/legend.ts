// The ring's log-compressed legend (todo M1.6): what the ring holds, in words
// a reader can take in, and what one drawn figure stands for at this zoom.
// Pure data, no DOM or three.js: node-tested by tools/ring/ring.mts, rendered
// by whatever panel shows it.
//
// - Figures come only from the allocation, which comes only from the corpus.
// - An event whose sources give no count adds nothing to the ring and is
//   listed as "Count not established in the sources." (D-020), never as 0.
// - The scale is logarithmic: Bhopal's 20,000 and a 400 million famine sit on
//   one bar without the small one vanishing. Each event's segment runs from
//   the cumulative total before it to the total after it.

import { BODY_LENGTH, ringFill, type RingAllocation, type RingLayout } from './ring.ts';

/** The source card's wording (D-020). */
export const COUNT_NOT_ESTABLISHED = 'Count not established in the sources.';

const group = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** 3 significant figures, trailing zeros dropped: 1.82, 12.5, 400. */
const sig3 = (x: number): string => {
  const digits = x >= 100 ? 0 : x >= 10 ? 1 : 2;
  const text = x.toFixed(digits);
  return digits === 0 ? text : text.replace(/\.?0+$/, '');
};

/** A death count as a reader says it: "15,000", "1.2 million", "1.82 billion". */
export function formatCount(n: number): string {
  if (n < 1e6) return group(n);
  if (n < 1e9) return `${sig3(n / 1e6)} million`;
  return `${sig3(n / 1e9)} billion`;
}

/** Position of a count on a log scale running from 0 to `max` (0 → 0, max → 1). Monotone. */
export function logPosition(n: number, max: number): number {
  if (n <= 0) return 0;
  return Math.min(1, Math.log10(1 + n) / Math.log10(1 + max));
}

/** How much of the ring is filled, as words: "0.08% of one full ring", "71.5 full rings". */
export function formatFill(laps: number): string {
  if (laps <= 0) return 'none of the ring';
  if (laps < 1) {
    const pct = laps * 100;
    const text = pct >= 10 ? pct.toFixed(0) : pct >= 1 ? pct.toFixed(1) : pct >= 0.01 ? pct.toFixed(2) : '<0.01';
    return `${text}% of one full ring`;
  }
  return laps < 1.05 ? 'one full ring' : `${laps < 10 ? laps.toFixed(1) : laps.toFixed(0)} full rings`;
}

/** Arc length of `n` bodies head to toe: "34 km", "850 m". */
export function formatArc(n: number): string {
  const m = n * BODY_LENGTH;
  return m < 1000 ? `${m.toFixed(0)} m` : `${group(m / 1000)} km`;
}

export interface LegendRow {
  readonly event: number;
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly countText: string;
  /** Share of the counted total, 0–1. */
  readonly share: number;
  /** Total after this event, and where its segment sits on the log bar. */
  readonly cumulative: number;
  readonly from: number;
  readonly to: number;
  /** Its arc, head to toe. */
  readonly arcText: string;
}

export interface LegendUnknown {
  readonly event: number;
  readonly id: string;
  readonly name: string;
  readonly text: typeof COUNT_NOT_ESTABLISHED;
}

export interface Legend {
  readonly total: number;
  readonly totalText: string;
  /** Laps of the ring filled at 1:1 (total / slots per lap). */
  readonly fill: number;
  readonly fillText: string;
  readonly arcText: string;
  /** Deaths per drawn figure at the current zoom, and the figures that makes. */
  readonly unit: number;
  readonly unitText: string;
  readonly figures: number;
  /** The log bar: its top value (a power of ten) and a tick per decade. */
  readonly scaleMax: number;
  readonly ticks: readonly { value: number; label: string; at: number }[];
  readonly rows: readonly LegendRow[];
  readonly unknown: readonly LegendUnknown[];
  /** One sentence for the panel's header. */
  readonly headline: string;
}

export function buildLegend(alloc: RingAllocation, layout: RingLayout, unit = 1): Legend {
  const total = alloc.total;
  const scaleMax = 10 ** Math.max(1, Math.ceil(Math.log10(Math.max(10, total)) - 1e-12));
  const ticks: { value: number; label: string; at: number }[] = [];
  for (let v = 1; v <= scaleMax; v *= 10) ticks.push({ value: v, label: formatCount(v), at: logPosition(v, scaleMax) });
  const rows: LegendRow[] = alloc.contributions.map((c) => ({
    event: c.event,
    id: c.id,
    name: c.name,
    count: c.count,
    countText: formatCount(c.count),
    share: total > 0 ? c.count / total : 0,
    cumulative: c.start + c.count,
    from: logPosition(c.start, scaleMax),
    to: logPosition(c.start + c.count, scaleMax),
    arcText: formatArc(c.count),
  }));
  const unknown: LegendUnknown[] = alloc.unknown.map((u) => ({ event: u.event, id: u.id, name: u.name, text: COUNT_NOT_ESTABLISHED }));
  const fill = ringFill(layout, total);
  const totalText = formatCount(total);
  const fillText = formatFill(fill);
  const n = unknown.length;
  const headline = `${totalText} deaths in the ring: ${fillText}, ${formatArc(total)} head to toe` +
    (n > 0 ? `; ${n.toString()} visited event${n === 1 ? '' : 's'} with no established count, not in the ring` : '');
  return {
    total,
    totalText,
    fill,
    fillText,
    arcText: formatArc(total),
    unit,
    unitText: unit <= 1 ? '1 figure = 1 death' : `1 figure = ${formatCount(unit)} deaths`,
    figures: Math.ceil(total / Math.max(1, unit)),
    scaleMax,
    ticks,
    rows,
    unknown,
    headline,
  };
}
