// Count figures and number formatting, shared by the text equivalent, the
// "show as number" mode and the source card (M2 journalism surface).
//
// Rules:
//   - Figures come only from the corpus `low` / `mid` / `high` columns. Nothing
//     is imputed, rounded or derived except sums of figures that exist.
//   - The central figure is mid, else high, else low: the same convention as
//     the tombstone pulse (src/scenes/earth/placement.ts eventCount), so the
//     number a reader hears is the number the scene encodes. When it is not
//     the mid, `basis` says which estimate it is and every sentence names it.
//   - No figure at all reads exactly COUNT_NOT_ESTABLISHED (D-020).
//   - Spoken text never uses a dash for a range ("from X to Y"), because
//     screen readers voice an en dash inconsistently or not at all.
//
// Pure module: no DOM, no Vite imports; tested by tools/ui/journalism.mts.

import type { EventRecord } from './parse.ts';

/** D-020: the only wording for an event whose sources give no figure. */
export const COUNT_NOT_ESTABLISHED = 'Count not established in the sources.';

export type CountBasis = 'mid' | 'high' | 'low';

export const BASIS_LABEL: Readonly<Record<CountBasis, string>> = {
  mid: 'central estimate',
  high: 'high estimate',
  low: 'low estimate',
};

export type CountFigures =
  | { status: 'unknown' }
  | {
      status: 'counted';
      central: number;
      basis: CountBasis;
      low: number | null;
      mid: number | null;
      high: number | null;
    };

const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, useGrouping: true });

/** "30609" → "30,609". Throws on anything that is not a safe integer: never prints NaN. */
export function formatInt(n: number): string {
  if (!Number.isSafeInteger(n)) throw new RangeError(`formatInt: not a safe integer (${String(n)})`);
  return INT.format(n);
}

export function countFigures(e: Pick<EventRecord, 'low' | 'mid' | 'high'>): CountFigures {
  const { low, mid, high } = e;
  if (mid !== null) return { status: 'counted', central: mid, basis: 'mid', low, mid, high };
  if (high !== null) return { status: 'counted', central: high, basis: 'high', low, mid, high };
  if (low !== null) return { status: 'counted', central: low, basis: 'low', low, mid, high };
  return { status: 'unknown' };
}

function missingList(names: string[]): string {
  if (names.length === 1) return `No ${names[0] ?? ''} is`;
  return `No ${names.slice(0, -1).join(', ')} or ${names[names.length - 1] ?? ''} is`;
}

/**
 * One or two sentences for a screen reader or a plain-text export.
 * Every figure is named by its estimate; absent estimates are said to be absent.
 */
export function spokenCount(f: CountFigures): string {
  if (f.status === 'unknown') return COUNT_NOT_ESTABLISHED;
  const { low, mid, high } = f;
  const missing: string[] = [];
  if (low === null) missing.push('low estimate');
  if (mid === null) missing.push('central estimate');
  if (high === null) missing.push('high estimate');
  const absent = missing.length > 0 ? ` ${missingList(missing)} given in the sources.` : '';

  if (mid === null && low !== null && high !== null) {
    if (low === high) return `Deaths: ${formatInt(low)} (low and high estimates agree).${absent}`;
    return `Deaths: between ${formatInt(low)} (low estimate) and ${formatInt(high)} (high estimate).${absent}`;
  }
  const head = `Deaths: ${formatInt(f.central)} (${BASIS_LABEL[f.basis]}).`;
  if (mid === null) return `${head}${absent}`;
  if (low !== null && high !== null) {
    if (low === high) return `${head} Low and high estimates are both ${formatInt(low)}.${absent}`;
    return `${head} Range from ${formatInt(low)} (low estimate) to ${formatInt(high)} (high estimate).${absent}`;
  }
  if (low !== null) return `${head} Low estimate ${formatInt(low)}.${absent}`;
  if (high !== null) return `${head} High estimate ${formatInt(high)}.${absent}`;
  return `${head}${absent}`;
}

export interface VisualCount {
  /** Large line on the card, e.g. "30,609 dead". */
  headline: string;
  /** "25,000–35,000" (low–high), or null when there is no low and high pair. */
  range: string | null;
  /** The same range for a screen reader: "from 25,000 to 35,000". */
  rangeSpoken: string | null;
}

/** Card / number-mode display. Visual strings may use an en dash; each has a spoken twin. */
export function visualCount(f: CountFigures): VisualCount {
  if (f.status === 'unknown') return { headline: COUNT_NOT_ESTABLISHED, range: null, rangeSpoken: null };
  const qualifier = f.basis === 'mid' ? '' : ` (${BASIS_LABEL[f.basis]})`;
  const headline = `${formatInt(f.central)} dead${qualifier}`;
  if (f.low === null || f.high === null) return { headline, range: null, rangeSpoken: null };
  if (f.low === f.high) {
    const v = formatInt(f.low);
    return { headline, range: `${v}–${v}`, rangeSpoken: `low and high estimates both ${v}` };
  }
  return {
    headline,
    range: `${formatInt(f.low)}–${formatInt(f.high)}`,
    rangeSpoken: `from ${formatInt(f.low)} to ${formatInt(f.high)}`,
  };
}

/** Years as shown ("1880–1914", "2017–present") and as spoken ("1880 to 1914"). */
export function yearsText(e: Pick<EventRecord, 'startYear' | 'endYear'>): { visual: string; spoken: string } {
  const s = e.startYear.toString();
  if (e.endYear === null) return { visual: s, spoken: `${s} (end year not given in the sources)` };
  if (e.endYear === 'present') return { visual: `${s}–present`, spoken: `${s} to the present` };
  if (e.endYear === e.startYear) return { visual: s, spoken: s };
  const end = e.endYear.toString();
  return { visual: `${s}–${end}`, spoken: `${s} to ${end}` };
}
