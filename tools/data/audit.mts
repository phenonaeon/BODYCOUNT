// Corpus consistency audit (report only; it never edits the data).
// Usage: node tools/data/audit.mts [--present YEAR] [--quiet]
//
// Reads BODYCOUNT-taxonomy.md and BODYCOUNT-timeline.md through the runtime
// parser and cross-checks fields and files against each other:
//   1 counts      low/mid/high order and spread; D-020 unknown counts
//   2 timeline    timeline rows vs taxonomy totals, years and stated rates
//   3 totals      per-year sums vs the era table and the README/timeline claims
//   4 overlap     events that could count the same deaths (double counting)
//   5 geography   gps vs extent, winding, shared extents, accomplice locations
//   6 sources     source handles
//   7 accomplices kinds and D-011/D-012 coverage
//
// Output: one `info` / `warn` / `error` line per finding, then a summary.
// Exit 1 only on hard schema violations (parse errors, inverted count order,
// end before start, duplicate or inverted timeline rows): things
// tools/data/validate.mjs catches or should catch. Editorial findings are
// `warn` and never fail the run. The report built from this output is
// tasks/corpus-audit-2026-11-03.md.
//
// Interpolation rule (stated once, used everywhere): the one the witness
// sequence uses (src/scenes/witness/emission.ts deathShape) and the timeline
// doc describes ("the renderer interpolates between markers"). For an event
// window start..end (inclusive; `present` = PRESENT, default 2024, the
// timeline's last data year, as EMISSION_DEFAULTS.presentYear), rows inside
// the window are markers; each year takes the linear interpolation between
// its neighbouring markers, held flat before the first marker and after the
// last. Rows outside the window are ignored (as the renderer ignores them).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES, parseCorpus, type Category, type EventRecord, type TimelineRow } from '../../src/data/parse.ts';
import { buildExtents, surfaceKm } from '../../src/scenes/earth/extents.ts';
import { eventCount } from '../../src/scenes/earth/placement.ts';
import { EMISSION_DEFAULTS, deathShape } from '../../src/scenes/witness/emission.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const taxonomyText = readFileSync(join(root, 'BODYCOUNT-taxonomy.md'), 'utf8');
const timelineText = readFileSync(join(root, 'BODYCOUNT-timeline.md'), 'utf8');
const readmeText = readFileSync(join(root, 'README-First.md'), 'utf8');

const argv = process.argv.slice(2);
const presentArg = argv.indexOf('--present');
const PRESENT = presentArg >= 0 ? Number(argv[presentArg + 1]) : EMISSION_DEFAULTS.presentYear;
const QUIET = argv.includes('--quiet');
if (!Number.isInteger(PRESENT)) throw new Error('--present needs an integer year');

// ---------------------------------------------------------------------------
// Output

type Level = 'info' | 'warn' | 'error';
interface Finding {
  readonly check: number;
  readonly level: Level;
  readonly subject: string;
  readonly message: string;
}
const findings: Finding[] = [];
const CHECK_NAMES: Record<number, string> = {
  0: 'schema',
  1: 'counts',
  2: 'timeline',
  3: 'totals',
  4: 'overlap',
  5: 'geography',
  6: 'sources',
  7: 'accomplices',
};
function report(check: number, level: Level, subject: string, message: string): void {
  findings.push({ check, level, subject, message });
  if (QUIET && level === 'info') return;
  console.log(`${level.padEnd(5)} [${check.toString()} ${CHECK_NAMES[check] ?? ''}] ${subject}: ${message}`);
}
function section(title: string): void {
  console.log(`\n== ${title}`);
}

const n = (x: number): string => Math.round(x).toLocaleString('en-US');
const ratio = (a: number, b: number): string => (b === 0 ? '∞' : `×${(a / b).toFixed(2)}`);
const pct = (a: number, b: number): string => `${(((a - b) / b) * 100).toFixed(0)}%`;
const mag = (x: number): string => {
  const a = Math.abs(x);
  if (a >= 1e9) return `${(x / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(x / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${(x / 1e3).toFixed(1)}K`;
  return x.toFixed(0);
};

// ---------------------------------------------------------------------------
// Check 0: the parser's own verdict (what validate.mjs also enforces)

const corpus = parseCorpus(taxonomyText, timelineText);
section('0 schema (parser)');
for (const e of corpus.errors) report(0, 'error', `${e.file}:${e.line.toString()}`, `[${e.context}] ${e.message}`);
report(0, 'info', 'corpus', `${corpus.events.length.toString()} events, ${corpus.rows.length.toString()} timeline rows, ${corpus.errors.length.toString()} parse errors`);

const events = corpus.events;
const rows = corpus.rows;
const byId = new Map(events.map((e) => [e.id, e]));
const rowsOf = new Map<string, TimelineRow[]>();
for (const r of rows) {
  const list = rowsOf.get(r.taxonomyId) ?? [];
  list.push(r);
  rowsOf.set(r.taxonomyId, list);
}
for (const list of rowsOf.values()) list.sort((a, b) => a.year - b.year);
const endYearOf = (e: EventRecord): number => Math.max(e.startYear, e.endYear === 'present' ? PRESENT : (e.endYear ?? e.startYear));
const yearsOf = (e: EventRecord): number => endYearOf(e) - e.startYear + 1;
const counted = (e: EventRecord): boolean => eventCount(e) !== null;

// ---------------------------------------------------------------------------
// Shapes

type Field = 'annualLow' | 'annualMid' | 'annualHigh';

/** Interpolated per-year values over the event window for one field; null when no in-window marker has it. */
function interpolated(e: EventRecord, field: Field): number[] | null {
  const start = e.startYear;
  const end = endYearOf(e);
  const markers = (rowsOf.get(e.id) ?? [])
    .filter((r) => r[field] !== null && r.year >= start && r.year <= end)
    .map((r) => ({ year: r.year, v: r[field] as number }));
  if (markers.length === 0) return null;
  const out: number[] = [];
  let m = 0;
  for (let y = start; y <= end; y++) {
    while (m + 1 < markers.length && markers[m + 1]!.year <= y) m++;
    const a = markers[m]!;
    const b = markers[m + 1];
    out.push(y <= a.year || b === undefined ? a.v : a.v + ((b.v - a.v) * (y - a.year)) / (b.year - a.year));
  }
  return out;
}
const sum = (xs: readonly number[]): number => xs.reduce((s, v) => s + v, 0);

// Mirror check: our mid interpolation equals the renderer's.
for (const e of events) {
  const mine = interpolated(e, 'annualMid');
  const theirs = deathShape(e, rows, PRESENT);
  const a = mine === null ? null : sum(mine);
  if ((a === null) !== (theirs.timelineSum === null) || (a !== null && Math.abs(a - (theirs.timelineSum ?? 0)) > 1e-6)) {
    throw new Error(`audit interpolation disagrees with emission.ts deathShape for ${e.id}`);
  }
}

/** Per-year deaths as the witness renders them: the timeline shape (or uniform) scaled to the taxonomy count. */
function scaledAnnual(e: EventRecord): number[] | null {
  const count = eventCount(e);
  if (count === null) return null;
  const shape = interpolated(e, 'annualMid') ?? new Array<number>(yearsOf(e)).fill(1);
  const total = sum(shape);
  return total > 0 ? shape.map((v) => (v * count) / total) : null;
}
const scaled = new Map(events.map((e) => [e.id, scaledAnnual(e)]));
const interpMid = new Map(events.map((e) => [e.id, interpolated(e, 'annualMid')]));
const interpLow = new Map(events.map((e) => [e.id, interpolated(e, 'annualLow')]));
const interpHigh = new Map(events.map((e) => [e.id, interpolated(e, 'annualHigh')]));

/** Value of a per-year array (indexed from the event's start) at a calendar year, 0 outside. */
function at(e: EventRecord, arr: readonly number[] | null | undefined, year: number): number {
  if (!arr) return 0;
  const i = year - e.startYear;
  return i >= 0 && i < arr.length ? arr[i]! : 0;
}

// ---------------------------------------------------------------------------
// Check 1: count fields

section('1 counts');
let unknown = 0;
const unknownIds: string[] = [];
for (const e of events) {
  const { low, mid, high } = e;
  const present = [low, mid, high].filter((v) => v !== null).length;
  if (present === 0) {
    unknown++;
    unknownIds.push(e.id);
    if ((rowsOf.get(e.id) ?? []).some((r) => r.annualMid !== null || r.annualLow !== null || r.annualHigh !== null)) {
      report(1, 'warn', e.id, 'no taxonomy count (D-020 quiver) but the timeline gives annual figures');
    }
    if (/\b\d[\d,.]*\s*(K|M)?\s*(deaths|dead|killed)\b/i.test(e.notes)) {
      report(1, 'info', e.id, 'no taxonomy count (D-020) but the notes state a death figure; see the notes cell');
    }
    continue;
  }
  if (present < 3) {
    report(1, 'warn', e.id, `partial count: low=${String(low)} mid=${String(mid)} high=${String(high)} (D-020 covers "no figure"; partial figures fall back to ${mid === null ? (high === null ? 'low' : 'high') : 'mid'})`);
  }
  if (low !== null && mid !== null && low > mid) report(1, 'error', e.id, `low ${n(low)} > mid ${n(mid)}`);
  if (mid !== null && high !== null && mid > high) report(1, 'error', e.id, `mid ${n(mid)} > high ${n(high)}`);
  if (low !== null && high !== null && low > high) report(1, 'error', e.id, `low ${n(low)} > high ${n(high)}`);
  if (low !== null && mid !== null && high !== null) {
    if (low === mid || mid === high) report(1, 'info', e.id, `mid equals ${low === mid ? 'low' : 'high'} (${n(low)} / ${n(mid)} / ${n(high)})`);
    if (low > 0 && high / low > 10) report(1, 'info', e.id, `range spans ×${(high / low).toFixed(1)} (${n(low)}–${n(high)}, mid ${n(mid)})`);
  }
  if (/unquantif/i.test(e.notes)) report(1, 'info', e.id, `counted (mid ${n(eventCount(e)!)}) but the notes say "unquantified" for part of the harm; check the count's scope is stated`);
}
report(1, 'info', 'D-020', `${unknown.toString()} events with no count (quiver): ${unknownIds.join(', ')}`);
if (unknown !== 14) report(1, 'warn', 'D-020', `D-020 records 14 uncounted events at ruling time; the corpus now has ${unknown.toString()}`);

// Identical count triples across different events.
{
  const seen = new Map<string, string[]>();
  for (const e of events) {
    if (!counted(e)) continue;
    const k = `${String(e.low)}/${String(e.mid)}/${String(e.high)}`;
    seen.set(k, [...(seen.get(k) ?? []), e.id]);
  }
  for (const [k, ids] of seen) {
    if (ids.length < 2) continue;
    const evs = ids.map((id) => byId.get(id)!);
    const shareSource = evs.some((a, i) => evs.some((b, j) => j > i && a.sources.some((s) => b.sources.includes(s))));
    const shareGps = evs.some((a, i) => evs.some((b, j) => j > i && a.locationKind !== 'pseudomurderer' && a.gps.lat === b.gps.lat && a.gps.lon === b.gps.lon));
    const level: Level = shareSource || shareGps ? 'warn' : 'info';
    report(1, level, ids.join(' = '), `identical low/mid/high ${k.replaceAll('/', ' / ')}${shareSource ? '; they share source handles' : ''}${shareGps ? '; they share a gps' : ''}${level === 'info' ? ' (round figures; no shared source or place)' : ''}`);
  }
}

// Start/end.
for (const e of events) {
  if (typeof e.endYear === 'number' && e.endYear < e.startYear) report(1, 'error', e.id, `end ${e.endYear.toString()} < start ${e.startYear.toString()}`);
  if (e.endYear === null) report(1, 'info', e.id, 'end is — (treated as a one-year event)');
}

// ---------------------------------------------------------------------------
// Check 2: taxonomy vs timeline, per event

section(`2 timeline vs taxonomy (rule: linear between in-window markers, flat at the ends; present = ${PRESENT.toString()})`);

// Row-level structure.
{
  const seen = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.taxonomyId}@${r.year.toString()}`;
    const prev = seen.get(k);
    if (prev !== undefined) report(2, 'error', r.taxonomyId, `duplicate timeline row for ${r.year.toString()} (lines ${prev.toString()} and ${r.sourceLine.toString()})`);
    seen.set(k, r.sourceLine);
    const { annualLow: lo, annualMid: mi, annualHigh: hi } = r;
    if ((lo !== null && mi !== null && lo > mi) || (mi !== null && hi !== null && mi > hi) || (lo !== null && hi !== null && lo > hi)) {
      report(2, 'error', r.taxonomyId, `timeline row ${r.year.toString()} (line ${r.sourceLine.toString()}) out of order: ${String(lo)} / ${String(mi)} / ${String(hi)}`);
    }
    if (lo === null && mi === null && hi === null) report(2, 'info', r.taxonomyId, `timeline row ${r.year.toString()} (line ${r.sourceLine.toString()}) has no figures: "${r.notes}"`);
    const e = byId.get(r.taxonomyId);
    if (e && (r.year < e.startYear || r.year > endYearOf(e))) {
      report(2, 'warn', r.taxonomyId, `timeline row ${r.year.toString()} (line ${r.sourceLine.toString()}, mid ${r.annualMid === null ? '—' : n(r.annualMid)}) lies outside the event window ${e.startYear.toString()}–${String(e.endYear)}; the renderer ignores it`);
    }
  }
}

// Timeline section headings vs row years.
{
  const lines = timelineText.split(/\r?\n/);
  let range: [number, number] | null = null;
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const h = line.match(/^###\s+(.*)$/);
    if (h) {
      heading = h[1]!;
      const m = heading.match(/(\d{4})\s*[–-]\s*(\d{4}|present)/);
      const pre = heading.match(/^Pre-(\d{4})/);
      range = m ? [Number(m[1]), m[2] === 'present' ? 9999 : Number(m[2])] : pre ? [-9999, Number(pre[1])] : null;
      continue;
    }
    const row = rows.find((r) => r.sourceLine === i + 1);
    if (row && range && (row.year < range[0] || row.year > range[1])) {
      report(2, 'info', row.taxonomyId, `row ${row.year.toString()} (line ${(i + 1).toString()}) sits under "### ${heading}"`);
    }
  }
}

interface Disc {
  id: string;
  mid: number;
  interp: number;
  markers: number;
}
const discrepancies: Disc[] = [];
const noRows: string[] = [];
for (const e of events) {
  const own = rowsOf.get(e.id) ?? [];
  const count = eventCount(e);
  const mids = interpMid.get(e.id) ?? null;
  if (own.length === 0) {
    if (count !== null) noRows.push(e.id);
    continue;
  }
  if (count === null) continue;
  if (mids === null) {
    report(2, 'warn', e.id, `${own.length.toString()} timeline row(s) but none in the window with an annual_mid; the renderer falls back to a uniform rate`);
    continue;
  }
  const end = endYearOf(e);
  const inWin = own.filter((r) => r.annualMid !== null && r.year >= e.startYear && r.year <= end);
  const markerSum = sum(inWin.map((r) => r.annualMid!));
  const interp = sum(mids);
  const lo = interpLow.get(e.id);
  const hi = interpHigh.get(e.id);
  const first = inWin[0]!.year;
  const last = inWin[inWin.length - 1]!.year;
  const cover: string[] = [];
  if (first > e.startYear) cover.push(`first marker ${first.toString()} > start ${e.startYear.toString()} (held flat ${(first - e.startYear).toString()} yr)`);
  if (last < end) cover.push(`last marker ${last.toString()} < end ${end.toString()} (held flat ${(end - last).toString()} yr)`);
  const r = e.mid === null ? interp / count : interp / e.mid;
  discrepancies.push({ id: e.id, mid: count, interp, markers: inWin.length });
  const parts = [
    `interpolated sum ${n(interp)} vs taxonomy mid ${n(count)} (${ratio(interp, count)})`,
    `marker rows alone ${n(markerSum)} (${ratio(markerSum, count)}, ${inWin.length.toString()} rows over ${yearsOf(e).toString()} yr)`,
  ];
  if (lo && e.low !== null) parts.push(`low ${n(sum(lo))} vs ${n(e.low)} (${ratio(sum(lo), e.low)})`);
  if (hi && e.high !== null) parts.push(`high ${n(sum(hi))} vs ${n(e.high)} (${ratio(sum(hi), e.high)})`);
  const level: Level = r < 0.8 || r > 1.25 ? 'warn' : 'info';
  if (level === 'warn' || Math.abs(r - 1) > 0.02 || cover.length > 0) report(2, level, e.id, [...parts, ...cover].join('; '));
}
if (noRows.length > 0) report(2, 'info', 'no rows', `${noRows.length.toString()} counted events have no timeline rows (uniform rate over the window): ${noRows.join(', ')}`);

section('2 ranking: largest timeline/taxonomy discrepancies (|log ratio|)');
discrepancies.sort((a, b) => Math.abs(Math.log(b.interp / b.mid)) - Math.abs(Math.log(a.interp / a.mid)));
for (const [i, d] of discrepancies.slice(0, 20).entries()) {
  report(2, 'info', `#${(i + 1).toString()} ${d.id}`, `interpolated ${n(d.interp)} vs mid ${n(d.mid)} (${ratio(d.interp, d.mid)}, ${pct(d.interp, d.mid)})`);
}

// Rates stated in the notes.
section('2 rates stated in notes');
const UNIT: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 };
interface Rate {
  perYear: number;
  perYearHigh: number | null;
  text: string;
  year: number | null;
  headline: boolean;
  scope: string;
}
function ratesIn(text: string): Rate[] {
  const out: Rate[] = [];
  // "~8.7M/yr (WHO 2024)", "1.5–5.5M/yr", "~700 hypothermia deaths/year", "~1 death/day", "~1/day"
  const re =
    /(~|≈)?\s*(?<![\d.,$])(\d[\d,]*(?:\.\d+)?)\s*([KMB])?(?:\s*[–-]\s*(\d[\d,]*(?:\.\d+)?)\s*([KMB])?\+?)?\s*((?:[a-z]+\s+){0,2}deaths?\s*)?\/\s*(yr|year|day)\b(?=([^;]{0,40}))/gi;
  let headlineTaken = false;
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 7), m.index ?? 0);
    if (/\b(under|aged?|ages)\s*$/i.test(before)) continue;
    const words = (m[6] ?? '').trim();
    if (words !== '' && !/deaths?$/i.test(words)) continue;
    if (/\b(gallons?|tons?|particles?|cases?|points?)\b/i.test(words)) continue;
    const u2 = m[5] ? UNIT[m[5].toUpperCase()]! : 1;
    const u1 = m[3] ? UNIT[m[3].toUpperCase()]! : m[4] ? u2 : 1;
    const per = m[7]!.toLowerCase() === 'day' ? 365 : 1;
    const a = Number(m[2]!.replaceAll(',', '')) * u1 * per;
    const b = m[4] ? Number(m[4].replaceAll(',', '')) * u2 * per : null;
    const tail = m[8] ?? '';
    const yr = tail.match(/^[^(]{0,25}\((?:[^)]*?)\b(1[89]\d\d|20\d\d)\)/);
    const headline = m[1] !== undefined && !headlineTaken;
    if (headline) headlineTaken = true;
    out.push({
      perYear: a,
      perYearHigh: b,
      text: `${m[0].trim()}${tail.slice(0, 30)}`.replace(/\s+/g, ' ').trim(),
      year: yr ? Number(yr[1]) : null,
      headline,
      scope: tail,
    });
  }
  return out;
}
for (const e of events) {
  const rates = ratesIn(e.notes);
  if (rates.length === 0) continue;
  const mids = interpMid.get(e.id);
  for (const rt of rates) {
    const peak = /at peak/i.test(rt.scope);
    const label = `notes "${rt.text}"`;
    const scopeMismatch = /\bglobal(ly)?\b/i.test(rt.scope) && /-us$/.test(e.id);
    if (scopeMismatch) report(2, 'warn', e.id, `${label} is labelled global but the event is US (${e.name}); compare the timeline rows' scope`);
    if (mids) {
      const year = rt.year !== null && rt.year >= e.startYear && rt.year <= endYearOf(e) ? rt.year : endYearOf(e);
      const v = at(e, mids, year);
      const within = rt.perYearHigh !== null ? v >= rt.perYear * 0.95 && v <= rt.perYearHigh * 1.05 : Math.abs(v - rt.perYear) / rt.perYear <= 0.2;
      const level: Level = within || peak || !rt.headline ? 'info' : 'warn';
      if (!within || !QUIET) {
        report(2, level, e.id, `${label} → ${mag(rt.perYear)}${rt.perYearHigh !== null ? `–${mag(rt.perYearHigh)}` : ''}/yr vs timeline ${year.toString()} annual_mid ${mag(v)}${within ? ' (agrees)' : ''}${peak ? ' (stated as a peak rate)' : ''}${!rt.headline && !within ? ' (sub-rate, not the headline figure)' : ''}`);
      }
    } else if (counted(e) && !peak) {
      const implied = rt.perYear * yearsOf(e);
      const c = eventCount(e)!;
      const r = implied / c;
      const level: Level = rt.headline && (r < 0.5 || r > 2) ? 'warn' : 'info';
      report(2, level, e.id, `${label} × ${yearsOf(e).toString()} yr (${e.startYear.toString()}–${String(e.endYear)}) = ${n(implied)} vs taxonomy mid ${n(c)} (${ratio(implied, c)}); no timeline rows`);
    }
  }
}
for (const r of rows) {
  const e = byId.get(r.taxonomyId);
  if (!e) continue;
  for (const rt of ratesIn(r.notes)) {
    if (r.annualMid === null) continue;
    const ok = Math.abs(r.annualMid - rt.perYear) / rt.perYear <= 0.2;
    report(2, ok ? 'info' : 'warn', r.taxonomyId, `timeline row ${r.year.toString()} note "${rt.text}" (${mag(rt.perYear)}/yr) vs the same row's annual_mid ${mag(r.annualMid)}`);
  }
}

// Years stated in the notes vs the window ("12,836 summer deaths ... 2001–2019", "since 1886").
section('2 years stated in notes vs start/end');
for (const e of events) {
  const c = eventCount(e);
  if (c !== null) {
    // A figure equal to the mid followed by a year span.
    const figs = [...e.notes.matchAll(/(\d[\d,]{3,})[^.;]{0,60}?\b(1[5-9]\d\d|20\d\d)\s*[–-]\s*(1[5-9]\d\d|20\d\d)\b/g)];
    for (const m of figs) {
      const v = Number(m[1]!.replaceAll(',', ''));
      const a = Number(m[2]);
      const b = Number(m[3]);
      if (Math.abs(v - c) / c < 0.01 && (a !== e.startYear || b !== endYearOf(e))) {
        report(2, 'warn', e.id, `mid ${n(c)} matches the notes' "${m[0].trim()}" (${a.toString()}–${b.toString()}), but the window is ${e.startYear.toString()}–${String(e.endYear)}`);
      }
    }
  }
  const since = e.notes.match(/since (1[5-9]\d\d|20\d\d)/);
  if (since && Number(since[1]) !== e.startYear && /cumulative/i.test(e.notes)) {
    report(2, 'warn', e.id, `notes give a cumulative figure "since ${since[1]!}" but start is ${e.startYear.toString()}`);
  }
}

// Analytical tables in the taxonomy (documentation snapshots).
section('2 taxonomy analytical tables (density rankings, slow-violence total)');
function parseQty(s: string): [number, number] | null {
  const t = s.replace(/[~+≈]/g, '').replace(/\(.*?\)/g, '').replace(/,/g, '').trim();
  const m = t.match(/^(\d+(?:\.\d+)?)\s*([KMB])?\s*(?:[–-]\s*(\d+(?:\.\d+)?)\s*([KMB])?)?/);
  if (!m) return null;
  const u2 = m[4] ? UNIT[m[4]]! : 1;
  const u1 = m[2] ? UNIT[m[2]]! : m[3] ? u2 : 1;
  const a = Number(m[1]) * u1;
  return [a, m[3] ? Number(m[3]) * u2 : a];
}
function tableAfter(text: string, header: RegExp): string[][] {
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => header.test(l));
  if (i < 0) return [];
  const out: string[][] = [];
  for (let j = i + 1; j < lines.length; j++) {
    const l = lines[j]!.trim();
    if (!l.startsWith('|')) break;
    const cells = l.slice(1, -1).split('|').map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    out.push(cells);
  }
  return out;
}
const DENSITY_ALIASES: Record<string, string> = {
  'Hawks Nest Tunnel': 'hawks-nest-tunnel',
  'Panama Canal': 'panama-canal',
  'CPR (BC section)': 'cpr-bc-section',
  'Burma Railway': 'burma-siam-railway',
  'Suez Canal': 'suez-canal',
  'Karakoram Highway': 'karakoram-highway',
  'NEOM/Vision 2030': 'neom-vision-2030',
  'Bhopal (first night)': 'bhopal-1984',
  'Great Leap Forward': 'great-leap-forward-famine',
  'Bengal 1770': 'bengal-famine-1770',
};
const extents = buildExtents(events);
const extentOf = new Map(extents.map((x) => [x.id, x]));
function figureNote(e: EventRecord, stated: [number, number]): string {
  const { low, mid, high } = e;
  const eq = (v: number | null): boolean => v !== null && Math.abs(v - stated[0]) / v < 0.02;
  if (stated[0] !== stated[1]) return `range ${n(stated[0])}–${n(stated[1])} vs taxonomy low–high ${String(low)}–${String(high)}`;
  if (eq(mid)) return 'equals mid';
  if (eq(low)) return `equals the LOW (${n(low!)}), not the mid (${n(mid ?? 0)})`;
  if (eq(high)) return `equals the HIGH (${n(high!)}), not the mid (${n(mid ?? 0)})`;
  return `matches none of low/mid/high (${String(low)} / ${String(mid)} / ${String(high)})`;
}
for (const cells of tableAfter(taxonomyText, /^\|\s*Event\s*\|\s*Deaths\s*\|\s*Length \(km\)/)) {
  const [name, deaths, len, perKm] = cells;
  const id = DENSITY_ALIASES[name ?? ''];
  const e = id ? byId.get(id) : undefined;
  const d = parseQty(deaths ?? '');
  const L = parseQty(len ?? '');
  const k = parseQty(perKm ?? '');
  if (!e || !d || !L || !k) {
    report(2, 'info', `density table "${String(name)}"`, 'could not map to an event');
    continue;
  }
  const recomputed = [d[0] / L[0], d[1] / L[1]];
  const arithmeticOk = Math.abs(recomputed[0]! - k[0]) / k[0] < 0.05 && Math.abs(recomputed[1]! - k[1]) / k[1] < 0.05;
  const x = extentOf.get(e.id);
  const fn = figureNote(e, d);
  const level: Level = !arithmeticOk || /LOW|HIGH|none/.test(fn) ? 'warn' : 'info';
  report(2, level, e.id, `deaths/km table: deaths "${String(deaths)}" ${fn}; ${String(deaths)}/${String(len)} km = ${recomputed.map((v) => v.toFixed(1)).join('–')} vs printed "${String(perKm)}"${arithmeticOk ? '' : ' (ARITHMETIC MISMATCH)'}${x ? `; extent chord ${x.lengthKm.toFixed(0)} km` : ''}`);
}
for (const cells of tableAfter(taxonomyText, /^\|\s*Event\s*\|\s*Deaths\s*\|\s*Duration \(days\)/)) {
  const [name, deaths, dur, perDay] = cells;
  const id = DENSITY_ALIASES[name ?? ''];
  const e = id ? byId.get(id) : undefined;
  const d = parseQty(deaths ?? '');
  const D = parseQty(dur ?? '');
  const k = parseQty(perDay ?? '');
  if (!e || !d || !D || !k) {
    report(2, 'info', `deaths/day table "${String(name)}"`, 'could not map to an event');
    continue;
  }
  const recomputed = d[0] / D[0];
  const arithmeticOk = Math.abs(recomputed - k[0]) / k[0] < 0.05;
  const windowDays = yearsOf(e) * 365;
  const fn = name?.includes('first night') ? `taxonomy has no first-night field; timeline ${e.startYear.toString()} row is ${n(at(e, interpMid.get(e.id), e.startYear))}` : figureNote(e, d);
  const level: Level = !arithmeticOk || /LOW|HIGH|none/.test(fn) ? 'warn' : 'info';
  report(2, level, e.id, `deaths/day table: deaths "${String(deaths)}" ${fn}; duration "${String(dur)}" vs window ${e.startYear.toString()}–${String(e.endYear)} (${yearsOf(e).toString()} calendar yr ≈ ${n(windowDays)} d); ${n(d[0])}/${n(D[0])} = ${recomputed.toFixed(1)} vs printed "${String(perDay)}"${arithmeticOk ? '' : ' (ARITHMETIC MISMATCH)'}`);
}
{
  const SV_ALIASES: Record<string, string> = {
    Tobacco: 'tobacco-global',
    'Air pollution': 'air-pollution-global',
    Lead: 'lead-global',
    Alcohol: 'alcohol-global',
    'Poor water/sanitation': 'wash-global',
    Suicide: 'suicide-global',
    Asbestos: 'asbestos-global',
    'Iatrogenic (US alone, conservative)': 'iatrogenic-us',
    'Opioid overdose (global)': 'opioid-overdose-us',
    'Pesticide acute': 'pesticides-global',
    'Nuclear fallout (ongoing)': 'nuclear-fallout-global',
  };
  let lo = 0;
  let hi = 0;
  let tlLo = 0;
  let tlMid = 0;
  let tlHi = 0;
  let printedTotal: [number, number] | null = null;
  for (const cells of tableAfter(taxonomyText, /^\|\s*Category\s*\|\s*Deaths\/year\s*\|/)) {
    const [name, val] = cells;
    const clean = (name ?? '').replace(/\*/g, '');
    if (clean === 'Total') {
      printedTotal = parseQty((val ?? '').replace(/\*/g, '').replace(/M[–-]/, 'M–'));
      continue;
    }
    const id = SV_ALIASES[clean];
    const e = id ? byId.get(id) : undefined;
    const q = parseQty(val ?? '');
    if (!e) continue;
    const tl = interpMid.get(e.id);
    const v = at(e, tl, PRESENT);
    const vl = at(e, interpLow.get(e.id), PRESENT);
    const vh = at(e, interpHigh.get(e.id), PRESENT);
    tlLo += vl;
    tlMid += v;
    tlHi += vh;
    if (!q) {
      report(2, v > 0 ? 'warn' : 'info', e.id, `slow-violence table says "${String(val)}" but the timeline gives ${mag(v)}/yr in ${PRESENT.toString()}${v > 0 ? ` (held flat from the last marker, ${String((rowsOf.get(e.id) ?? []).at(-1)?.year)})` : ''}; taxonomy mid ${e.mid === null ? '—' : n(e.mid)}`);
      continue;
    }
    lo += q[0];
    hi += q[1];
    const agrees = v >= q[0] * 0.95 && v <= q[1] * 1.05;
    report(2, agrees ? 'info' : 'warn', e.id, `slow-violence table "${clean}: ${String(val)}" vs timeline ${PRESENT.toString()} annual_mid ${mag(v)}${agrees ? ' (agrees)' : ''}`);
  }
  if (printedTotal) {
    const ok = Math.abs(lo - printedTotal[0]) / printedTotal[0] < 0.05 && Math.abs(hi - printedTotal[1]) / printedTotal[1] < 0.05;
    report(2, ok ? 'info' : 'warn', 'slow-violence total', `rows of the table sum to ${mag(lo)}–${mag(hi)}/yr vs printed ${mag(printedTotal[0])}–${mag(printedTotal[1])}+; timeline ${PRESENT.toString()} rows for the same events: low ${mag(tlLo)}, mid ${mag(tlMid)}, high ${mag(tlHi)}`);
    const wwii = byId.get('wwii');
    if (wwii?.mid) report(2, 'info', 'slow-violence total', `"a WWII every 3–3.5 years": WWII mid ${mag(wwii.mid)} ÷ ${mag(lo)}–${mag(hi)} = ${(wwii.mid / hi).toFixed(2)}–${(wwii.mid / lo).toFixed(2)} yr; ÷ timeline mid ${mag(tlMid)} = ${(wwii.mid / tlMid).toFixed(2)} yr`);
  }
}

// Stated lengths of polylines vs their extent chords.
for (const e of events) {
  if (e.locationKind !== 'polyline') continue;
  const x = extentOf.get(e.id);
  if (!x) continue;
  const km = [...e.notes.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*km\b/g)].map((m) => Number(m[1]!.replaceAll(',', '')));
  const mi = [...e.notes.matchAll(/(\d[\d,]*(?:\.\d+)?)[- ]mile\b/g)].map((m) => Number(m[1]!.replaceAll(',', '')) * 1.609344);
  const stated = [...km, ...mi];
  if (stated.length === 0) continue;
  const s = stated[0]!;
  const r = s / x.lengthKm;
  const level: Level = r > 2 || r < 0.9 ? 'warn' : 'info';
  report(2, level, e.id, `notes state ${s.toFixed(0)} km; extent path is ${x.lengthKm.toFixed(0)} km (${x.sourceVertices.toString()} vertices; stated/drawn ${r.toFixed(2)})${r > 2 ? ' — endpoints do not span the stated route' : r < 0.9 ? ' — drawn path longer than the stated route' : ''}`);
}

// ---------------------------------------------------------------------------
// Check 3: per-year totals vs the era table and the README/timeline claims

section(`3 totals by year (A = timeline rows as written, interpolated in-window; C = every counted event as the witness renders it, scaled to the taxonomy count, uniform when it has no rows; present = ${PRESENT.toString()})`);
const AGGREGATORS = events.filter((e) => /aggregator/i.test(e.name) || /aggregator row/i.test(e.notes)).map((e) => e.id);
interface YearTotal {
  aLow: number;
  aMid: number;
  aHigh: number;
  c: number;
  cAgg: number;
  byCat: Map<Category, number>;
}
function totalAt(year: number, filter: (e: EventRecord) => boolean = () => true): YearTotal {
  const t: YearTotal = { aLow: 0, aMid: 0, aHigh: 0, c: 0, cAgg: 0, byCat: new Map() };
  for (const e of events) {
    if (!filter(e)) continue;
    t.aLow += at(e, interpLow.get(e.id), year);
    t.aMid += at(e, interpMid.get(e.id), year);
    t.aHigh += at(e, interpHigh.get(e.id), year);
    const s = at(e, scaled.get(e.id), year);
    t.c += s;
    if (AGGREGATORS.includes(e.id)) t.cAgg += s;
    t.byCat.set(e.category, (t.byCat.get(e.category) ?? 0) + s);
  }
  return t;
}
for (const cells of tableAfter(timelineText, /^\|\s*Era\s*\|\s*Pseudomurder annual toll/)) {
  const [era, toll, dominant] = cells;
  const year = Number(era);
  const printed = parseQty(toll ?? '');
  if (!Number.isInteger(year) || !printed) continue;
  const t = totalAt(year);
  const lo = printed[0] * 0.9;
  const hi = printed[1] * 1.1;
  const aIn = t.aMid >= lo && t.aMid <= hi;
  const cIn = t.c >= lo && t.c <= hi;
  const top = [...t.byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${mag(v)}`).join(', ');
  report(
    3,
    aIn ? 'info' : 'warn',
    `era ${year.toString()}`,
    `printed ${String(toll)} | A mid ${mag(t.aMid)} (low ${mag(t.aLow)}, high ${mag(t.aHigh)})${aIn ? '' : ' OUTSIDE ±10%'} | C ${mag(t.c)}${t.cAgg > 0 ? ` (of which aggregator ${mag(t.cAgg)})` : ''}${cIn ? '' : ' outside'} | top categories (C): ${top} | printed dominant: ${String(dominant)}`,
  );
}

// README / timeline claim: "36 to 48 million per year presently".
{
  const m = readmeText.match(/roughly (\d+) to (\d+) million/);
  const t = totalAt(PRESENT);
  if (m) {
    const lo = Number(m[1]) * 1e6;
    const hi = Number(m[2]) * 1e6;
    const inA = t.aMid >= lo && t.aMid <= hi;
    report(3, inA ? 'info' : 'warn', 'README "36–48M/yr presently"', `${PRESENT.toString()} rows give low ${mag(t.aLow)}, mid ${mag(t.aMid)}, high ${mag(t.aHigh)} (A); C ${mag(t.c)}; the claim is ${mag(lo)}–${mag(hi)}`);
  }
  const t26 = PRESENT < 2026 ? null : t;
  if (t26 === null) {
    // Sensitivity: the schema says `present` normalizes to the current calendar year.
    const extra: string[] = [];
    let extraSum = 0;
    for (const e of events) {
      if (e.endYear !== 'present') continue;
      const v = at(e, interpMid.get(e.id), PRESENT);
      if (v > 0) extraSum += v;
    }
    extra.push(`each year past ${PRESENT.toString()} adds ~${mag(extraSum)} of held-flat timeline deaths to open-ended events`);
    report(3, 'info', 'present year', `schema: "present is normalized to current calendar year" (2026); emission.ts uses ${PRESENT.toString()}. ${extra.join('; ')}`);
  }
}

// Timeline note 5 / README: chronic toll permanently above WWII's average annual rate by ~1980.
{
  const wwii = byId.get('wwii')!;
  const wwiiRows = sum(interpMid.get('wwii') ?? []);
  const avgTax = wwii.mid! / yearsOf(wwii);
  const avgRows = wwiiRows / yearsOf(wwii);
  const NOTE5 = ['tobacco-global', 'air-pollution-global', 'alcohol-global', 'lead-global', 'wash-global', 'automobiles-collisions'];
  const chronicAt = (y: number, ignoreWindow: boolean): number => {
    let s = 0;
    for (const id of NOTE5) {
      const e = byId.get(id)!;
      if (!ignoreWindow) {
        s += at(e, interpMid.get(id), y);
        continue;
      }
      // Same rule, but every row of the event counts as a marker regardless of start/end.
      const own = (rowsOf.get(id) ?? []).filter((r) => r.annualMid !== null);
      if (own.length === 0) continue;
      let v = own[0]!.annualMid!;
      if (y >= own[own.length - 1]!.year) v = own[own.length - 1]!.annualMid!;
      else if (y > own[0]!.year) {
        const k = own.findIndex((r) => r.year > y);
        const a = own[k - 1]!;
        const b = own[k]!;
        v = a.annualMid! + ((b.annualMid! - a.annualMid!) * (y - a.year)) / (b.year - a.year);
      }
      s += v;
    }
    return s;
  };
  const firstPermanent = (threshold: number, ignoreWindow: boolean): number | null => {
    let first: number | null = null;
    for (let y = 1900; y <= PRESENT; y++) {
      if (chronicAt(y, ignoreWindow) >= threshold) first ??= y;
      else first = null;
    }
    return first;
  };
  const pieces = (y: number): string => NOTE5.map((id) => `${id.replace(/-global|-collisions/, '')} ${mag(at(byId.get(id)!, interpMid.get(id), y))}`).join(' + ');
  report(3, 'info', 'WWII average', `taxonomy mid ${mag(wwii.mid!)} / ${yearsOf(wwii).toString()} yr = ${mag(avgTax)}/yr; timeline rows ${mag(wwiiRows)} / ${yearsOf(wwii).toString()} = ${mag(avgRows)}/yr; the note says "~12M/yr"`);
  report(3, 'info', 'chronic 1980', `note-5 set in 1980 (in-window rule): ${pieces(1980)} = ${mag(chronicAt(1980, false))}; with wash-global's pre-1990 rows used anyway: ${mag(chronicAt(1980, true))}`);
  for (const [label, thr] of [
    ['12M (as printed)', 12e6],
    [`${mag(avgTax)} (taxonomy mid ÷ 7)`, avgTax],
  ] as const) {
    const a = firstPermanent(thr, false);
    const b = firstPermanent(thr, true);
    const level: Level = a === null || Math.abs(a - 1980) > 5 ? 'warn' : 'info';
    report(3, level, 'note 5 "~1980"', `note-5 chronic set first stays ≥ ${label} from ${a === null ? 'never' : a.toString()} (in-window rule); from ${b === null ? 'never' : b.toString()} if wash-global's 1900/1950 rows (outside its 1990 start) are counted`);
  }
  // Note 4: by 2000 the chronic baseline exceeds any war year except the worst of WWII.
  const chronic2000 = totalAt(2000, (e) => e.category === 'slow-violence' || e.category === 'automobiles');
  let worstWar = { id: '', year: 0, v: 0 };
  for (const e of events.filter((x) => x.category === 'war')) {
    const arr = interpMid.get(e.id);
    if (!arr) continue;
    arr.forEach((v, i) => {
      if (v > worstWar.v) worstWar = { id: e.id, year: e.startYear + i, v };
    });
  }
  const exceedsAll = chronic2000.aMid > worstWar.v;
  report(3, exceedsAll ? 'warn' : 'info', 'note 4 (2000 baseline)', `slow-violence + automobiles in 2000 = ${mag(chronic2000.aMid)} (A); the worst war year in the rows is ${worstWar.id} ${worstWar.year.toString()} at ${mag(worstWar.v)}; the note says the 2000 baseline exceeds every war year "except the worst of WWII"${exceedsAll ? ' — the rows say it exceeds that one too' : ''}`);
}

// ---------------------------------------------------------------------------
// Check 4: overlap / double counting

section('4 overlap candidates (bound = min of the two events\' deaths inside the shared years, as rendered (C); an upper bound on double counting, not a finding that it happens)');
interface Box {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}
// Geometry for overlap: polygons as their lon/lat box (every corpus polygon is
// a box), polylines as their drawn (densified) points, discrete as the gps.
// Pseudomurderer placements carry no harm geography and are left to the
// mechanism list below.
type Geo = { kind: 'box'; box: Box } | { kind: 'points'; pts: [number, number][] };
function geoOf(e: EventRecord): Geo | null {
  if (e.locationKind === 'pseudomurderer') return null;
  if (e.locationKind === 'polygon' && e.extent) {
    const lons = e.extent.map((p) => p.lon);
    const lats = e.extent.map((p) => p.lat);
    return { kind: 'box', box: { minLon: Math.min(...lons), maxLon: Math.max(...lons), minLat: Math.min(...lats), maxLat: Math.max(...lats) } };
  }
  const x = e.locationKind === 'polyline' ? extentOf.get(e.id) : undefined;
  if (x && x.lonLat.length >= 4) {
    const pts: [number, number][] = [];
    for (let k = 0; k < x.lonLat.length; k += 2) pts.push([x.lonLat[k]!, x.lonLat[k + 1]!]);
    return { kind: 'points', pts };
  }
  return { kind: 'points', pts: [[e.gps.lon, e.gps.lat]] };
}
const inBox = (b: Box, p: [number, number]): boolean => p[0] >= b.minLon && p[0] <= b.maxLon && p[1] >= b.minLat && p[1] <= b.maxLat;
const boxArea = (b: Box): number => Math.max(0, b.maxLon - b.minLon) * Math.max(0, b.maxLat - b.minLat);
/** Share of the smaller footprint that lies in the other (0 = apart). */
function geoOverlap(a: Geo, b: Geo): number {
  if (a.kind === 'box' && b.kind === 'box') {
    const i: Box = { minLon: Math.max(a.box.minLon, b.box.minLon), maxLon: Math.min(a.box.maxLon, b.box.maxLon), minLat: Math.max(a.box.minLat, b.box.minLat), maxLat: Math.min(a.box.maxLat, b.box.maxLat) };
    if (i.minLon > i.maxLon || i.minLat > i.maxLat) return 0;
    return boxArea(i) / Math.max(1e-9, Math.min(boxArea(a.box), boxArea(b.box)));
  }
  if (a.kind === 'box' || b.kind === 'box') {
    const box = a.kind === 'box' ? a.box : (b as { box: Box }).box;
    const pts = a.kind === 'points' ? a.pts : (b as { pts: [number, number][] }).pts;
    return pts.filter((p) => inBox(box, p)).length / pts.length;
  }
  let best = Infinity;
  for (const p of a.pts) for (const q of b.pts) best = Math.min(best, surfaceKm(p, q));
  return best < 50 ? 1 : 0;
}
/** Categories whose tolls are population mortality in a place, so a shared place and time can mean shared deaths. */
const POPULATION = new Set<Category>(['war', 'famine-policy', 'taxation', 'enclosure', 'sanctions', 'extraction', 'forced-labour']);

// Mechanism overlaps the geometry cannot see (chronic, pseudomurderer-placed or
// global-vs-regional). Each is a reviewer's candidate, with the reason.
const MECHANISM_PAIRS: [string, string, string][] = [
  ['pfas-global', 'pfas-c8-parkersburg', 'notes: "Sub-event of pfas-global"'],
  ['lead-global', 'flint-water-crisis', 'Flint lead exposure is inside global lead mortality'],
  ['air-pollution-global', 'cancer-alley', 'Cancer Alley air toxics are inside global air pollution'],
  ['air-pollution-global', 'european-heat-2003', 'taxonomy §14: climate-attributable thermic mortality is folded into air-pollution-global'],
  ['air-pollution-global', 'european-heat-2022', 'taxonomy §14: climate-thermic folded into air-pollution-global'],
  ['air-pollution-global', 'indian-heat-2015', 'taxonomy §14: climate-thermic folded into air-pollution-global'],
  ['air-pollution-global', 'outdoor-worker-heat-us', 'taxonomy §14: climate-thermic folded into air-pollution-global'],
  ['air-pollution-global', 'unhoused-heat-cold-us', 'taxonomy §14: climate-thermic folded into air-pollution-global'],
  ['air-pollution-global', 'us-prison-heat-deaths', 'taxonomy §14: climate-thermic folded into air-pollution-global'],
  ['air-pollution-global', 'automobiles-collisions', 'taxonomy §17: tailpipe channel cross-referenced to air-pollution-global (row counts collisions only)'],
  ['alcohol-global', 'automobiles-collisions', 'alcohol notes: "156K/yr from someone else\'s drinking (traffic alone)"'],
  ['suicide-global', 'seed-patents-india', 'farmer suicides are inside global suicide'],
  ['suicide-global', 'greek-austerity-2010-2018', 'greek notes: "Suicide +35%"'],
  ['suicide-global', 'us-prison-heat-deaths', 'prison notes: heatwaves → +22.8% suicides'],
  ['imf-sap-global', 'world-bank-sap-ssa', 'same mechanism, SSA inside global ("twin tombstones")'],
  ['imf-sap-global', 'greek-austerity-2010-2018', 'IMF is a Troika accomplice of greek-austerity'],
  ['us-healthcare-structural', 'insulin-pricing-us', 'both notes cite insulin rationing (~1.3M Americans)'],
  ['us-healthcare-structural', 'opioid-overdose-us', 'US health-system deaths; opioid notes cite Medicaid reimbursement'],
  ['us-healthcare-structural', 'iatrogenic-us', 'US health-system deaths'],
  ['housing-financialization', 'uk-austerity-2010-2019', 'housing notes: UK housing-benefit cuts share the mechanism'],
  ['housing-financialization', 'unhoused-heat-cold-us', 'unhoused notes cross-reference housing-financialization'],
  ['wash-global', 'water-privatization', 'water-access deaths'],
  ['wash-global', 'yemen-war', 'yemen notes: cholera epidemic'],
  ['total-british-india-famines', 'bengal-famine-1770', 'aggregator names it'],
  ['total-british-india-famines', 'chalisa-famine-1783', 'aggregator names it'],
  ['total-british-india-famines', 'great-famine-india-1876', 'aggregator names it'],
  ['total-british-india-famines', 'indian-famine-1896', 'aggregator names it'],
  ['total-british-india-famines', 'bengal-famine-1943', 'aggregator names it'],
  ['wwii', 'nazi-hunger-plan', 'wwii notes list the Nazi Hunger Plan'],
  ['wwii', 'second-sino-japanese-war', 'its notes: "often folded into WWII statistics"'],
  ['wwii', 'burma-siam-railway', 'built 1942–43 by POW and conscripted labour inside the WWII theatre polygon'],
  ['wwi', 'armenian-genocide-1915', 'wwi notes: "Armenian genocide ~1.5M during this period (separate row recommended)"'],
  ['iraq-war-2003', 'du-munitions', 'DU deployment theatre is Iraq'],
  ['atlantic-slave-trade', 'brazilian-sugar-plantations', 'slave-trade notes count deaths in "seasoning, labour"; sugar deaths are enslaved labour'],
  ['atlantic-slave-trade', 'potosi-silver-mines', 'Potosí notes: "Indigenous and African slave labour"; slave-trade notes count labour deaths'],
  ['indigenous-americas-collapse', 'potosi-silver-mines', 'Potosí mita labour was Indigenous; the collapse row counts forced labour deaths'],
];
interface Pair {
  a: string;
  b: string;
  bases: Set<string>;
}
const pairs = new Map<string, Pair>();
const addPair = (a: string, b: string, basis: string): void => {
  if (a === b || !byId.has(a) || !byId.has(b)) {
    if (!byId.has(a) || !byId.has(b)) report(4, 'warn', `${a} × ${b}`, 'audit candidate names an id that is not in the taxonomy');
    return;
  }
  const [x, y] = a < b ? [a, b] : [b, a];
  const k = `${x}|${y}`;
  const p = pairs.get(k) ?? { a: x, b: y, bases: new Set<string>() };
  p.bases.add(basis);
  pairs.set(k, p);
};
for (const [a, b, why] of MECHANISM_PAIRS) addPair(a, b, `mechanism: ${why}`);
// Notes that name another event id.
for (const e of events) {
  for (const o of events) {
    if (o.id === e.id) continue;
    if (new RegExp(`\`${o.id}\`|\\b${o.id}\\b`).test(e.notes)) addPair(e.id, o.id, `${e.id} notes name ${o.id}`);
  }
}
// Geography and time.
const spatialShare = new Map<string, number>();
for (let i = 0; i < events.length; i++) {
  for (let j = i + 1; j < events.length; j++) {
    const a = events[i]!;
    const b = events[j]!;
    const ga = geoOf(a);
    const gb = geoOf(b);
    if (!ga || !gb) continue;
    const share = geoOverlap(ga, gb);
    if (share <= 0) continue;
    if (Math.max(a.startYear, b.startYear) > Math.min(endYearOf(a), endYearOf(b))) continue;
    const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
    spatialShare.set(`${x}|${y}`, share);
    addPair(a.id, b.id, `same place and years (${(share * 100).toFixed(0)}% of the smaller footprint)`);
  }
}
// Identical extents (any years).
{
  const key = (e: EventRecord): string => (e.extent ?? []).map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(';');
  const groups = new Map<string, string[]>();
  for (const e of events) if (e.extent) groups.set(key(e), [...(groups.get(key(e)) ?? []), e.id]);
  for (const ids of groups.values()) if (ids.length > 1) for (let i = 1; i < ids.length; i++) addPair(ids[0]!, ids[i]!, 'identical extent');
}
interface Scored extends Pair {
  years: [number, number] | null;
  aIn: number | null;
  bIn: number | null;
  bound: number | null;
}
const scored: Scored[] = [];
for (const p of pairs.values()) {
  const a = byId.get(p.a)!;
  const b = byId.get(p.b)!;
  const y0 = Math.max(a.startYear, b.startYear);
  const y1 = Math.min(endYearOf(a), endYearOf(b));
  const years: [number, number] | null = y0 <= y1 ? [y0, y1] : null;
  const inside = (e: EventRecord): number | null => {
    const s = scaled.get(e.id);
    if (!s || !years) return s ? 0 : null;
    let t = 0;
    for (let y = years[0]; y <= years[1]; y++) t += at(e, s, y);
    return t;
  };
  const aIn = inside(a);
  const bIn = inside(b);
  scored.push({ ...p, years, aIn, bIn, bound: aIn === null || bIn === null ? null : Math.min(aIn, bIn) });
}
scored.sort((x, y) => (y.bound ?? -1) - (x.bound ?? -1));
for (const s of scored) {
  const a = byId.get(s.a)!;
  const b = byId.get(s.b)!;
  const yrs = s.years ? `${s.years[0].toString()}–${s.years[1].toString()}` : 'no shared years';
  const fig = (e: EventRecord, v: number | null): string => (v === null ? `${e.id} uncounted` : `${e.id} ${mag(v)} of ${mag(eventCount(e)!)}`);
  // warn: a non-zero bound backed by a stated link (mechanism list, a note naming
  // the other id, a shared extent) or by a shared place where both tolls are
  // population mortality and the footprints overlap substantially.
  const linked = [...s.bases].some((x) => !x.startsWith('same place'));
  const share = spatialShare.get(`${s.a}|${s.b}`) ?? 0;
  const spatial = share >= 0.5 && (a.category === b.category || (POPULATION.has(a.category) && POPULATION.has(b.category)));
  const level: Level = s.bound !== null && s.bound > 0 && s.years !== null && (linked || spatial) ? 'warn' : 'info';
  report(4, level, `${s.a} × ${s.b}`, `${yrs}; ${fig(a, s.aIn)}, ${fig(b, s.bIn)}; bound ${s.bound === null ? '—' : mag(s.bound)} [${[...s.bases].join(' | ')}]`);
}
{
  const total = sum(events.map((e) => eventCount(e) ?? 0));
  const agg = sum(AGGREGATORS.map((id) => eventCount(byId.get(id)!) ?? 0));
  const bounds = scored.filter((s) => s.bound !== null && s.bound > 0);
  report(4, 'info', 'corpus total', `sum of every counted event = ${mag(total)} (the ring/cumulative figure); aggregator rows ${AGGREGATORS.join(', ') || 'none'} contribute ${mag(agg)}; ${bounds.length.toString()} candidate pairs have a non-zero bound`);
  for (const id of AGGREGATORS) {
    const agg = byId.get(id)!;
    const named = MECHANISM_PAIRS.filter(([x]) => x === id).map(([, y]) => byId.get(y)!);
    const inside = sum(named.map((e) => eventCount(e) ?? 0));
    report(4, 'warn', id, `aggregator mid ${n(agg.mid ?? 0)} (${agg.startYear.toString()}–${String(agg.endYear)}) contains the named rows ${named.map((e) => `${e.id} ${mag(eventCount(e) ?? 0)}`).join(', ')} = ${mag(inside)}; the ring sums aggregator and parts (${mag((agg.mid ?? 0) + inside)})`);
  }
  if (AGGREGATORS.length > 0 && /deduplicates against the discrete famine rows/.test(taxonomyText)) {
    report(4, 'warn', 'total-british-india-famines', 'taxonomy notes say "The parser deduplicates against the discrete famine rows when computing ring totals"; src/data/parse.ts and src/scenes/ring/ring.ts do no such deduplication (eventCount is summed as-is)');
  }
}

// ---------------------------------------------------------------------------
// Check 5: geography

section('5 geography');
for (const x of extents) {
  for (const iss of x.issues) {
    if (/clockwise/.test(iss.message)) continue; // tallied below
    report(5, iss.level === 'error' ? 'warn' : iss.level, x.id, iss.message);
  }
}
{
  const cw = extents.filter((x) => x.kind === 'polygon' && x.reversed).map((x) => x.id);
  const polys = extents.filter((x) => x.kind === 'polygon').length;
  if (cw.length > 0) report(5, 'warn', 'winding', `${cw.length.toString()} of ${polys.toString()} polygons are listed clockwise; the schema says CCW (BODYCOUNT-schema.md, polygon). extents.ts draws them reversed`);
}
for (const e of events) {
  if (e.locationKind !== 'polygon' || !e.extent) continue;
  const lon = sum(e.extent.map((p) => p.lon)) / e.extent.length;
  const lat = sum(e.extent.map((p) => p.lat)) / e.extent.length;
  const d = surfaceKm([e.gps.lon, e.gps.lat], [lon, lat]);
  if (d > 100) report(5, 'info', e.id, `gps ${e.gps.lat.toString()},${e.gps.lon.toString()} is ${d.toFixed(0)} km from the vertex mean ${lat.toFixed(2)},${lon.toFixed(2)} (schema: gps is the centroid)`);
}
// Location kind vs placement.
for (const e of events) {
  if (e.locationKind === 'discrete' && /\bPrimary at\b/i.test(e.notes)) {
    report(5, 'warn', e.id, `location_kind is discrete but the notes place the primary at an institution ("${e.notes.match(/Primary at[^.]*/i)?.[0] ?? ''}"); D-012 calls that pseudomurderer`);
  }
}
// Shared primary coordinates.
{
  const at = new Map<string, string[]>();
  for (const e of events) {
    const k = `${e.gps.lat.toFixed(4)},${e.gps.lon.toFixed(4)}`;
    at.set(k, [...(at.get(k) ?? []), e.id]);
  }
  for (const [k, ids] of [...at.entries()].sort((a, b) => b[1].length - a[1].length)) {
    if (ids.length < 2) continue;
    report(5, 'info', `gps ${k}`, `${ids.length.toString()} primaries: ${ids.join(', ')}`);
  }
  // Same place, near-identical coordinates (e.g. 38.899,-77.042 vs 38.8990,-77.0445).
  const keys = [...at.keys()].map((k) => k.split(',').map(Number) as [number, number]);
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const d = surfaceKm([keys[i]![1], keys[i]![0]], [keys[j]![1], keys[j]![0]]);
      if (d > 0 && d < 1) report(5, 'info', 'near-duplicate gps', `${keys[i]!.join(',')} and ${keys[j]!.join(',')} are ${(d * 1000).toFixed(0)} m apart (${(at.get(keys[i]!.map((v) => v.toFixed(4)).join(',')) ?? []).join(', ')} | ${(at.get(keys[j]!.map((v) => v.toFixed(4)).join(',')) ?? []).join(', ')})`);
    }
  }
}
// Accomplices: range, duplicates, at the primary, naming.
{
  const names = new Map<string, Set<string>>();
  const coords = new Map<string, Set<string>>();
  for (const e of events) {
    const seen = new Set<string>();
    for (const a of e.accomplices) {
      const { lat, lon } = a.gps;
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) report(5, 'error', e.id, `accomplice ${a.name} out of range ${lat.toString()},${lon.toString()}`);
      if (lat === 0 && lon === 0) report(5, 'warn', e.id, `accomplice ${a.name} at 0,0`);
      const k = `${a.kind}:${a.name}`;
      if (seen.has(k)) report(5, 'warn', e.id, `accomplice ${k} listed twice`);
      seen.add(k);
      const d = surfaceKm([lon, lat], [e.gps.lon, e.gps.lat]);
      if (d < 1) report(5, 'info', e.id, `accomplice ${a.kind}:${a.name} sits on the primary (${(d * 1000).toFixed(0)} m)`);
      const ck = `${lat.toFixed(4)},${lon.toFixed(4)}`;
      names.set(a.name, (names.get(a.name) ?? new Set()).add(ck));
      coords.set(ck, (coords.get(ck) ?? new Set()).add(a.name));
    }
  }
  const moved = [...names].filter(([, cs]) => cs.size > 1);
  for (const [name, cs] of moved) report(5, 'warn', `accomplice "${name}"`, `appears at ${cs.size.toString()} different coordinates: ${[...cs].join(' | ')}`);
  report(5, 'info', 'accomplices', `${names.size.toString()} distinct accomplice names; ${moved.length.toString()} appear at more than one coordinate`);
  for (const [c, ns] of coords) if (ns.size > 1) report(5, 'info', `accomplice coords ${c}`, `${ns.size.toString()} different names: ${[...ns].join(' | ')}`);
  // Within-event accomplice pairs on the same point.
  for (const e of events) {
    for (let i = 0; i < e.accomplices.length; i++) {
      for (let j = i + 1; j < e.accomplices.length; j++) {
        const a = e.accomplices[i]!;
        const b = e.accomplices[j]!;
        if (surfaceKm([a.gps.lon, a.gps.lat], [b.gps.lon, b.gps.lat]) < 0.05) report(5, 'info', e.id, `accomplices ${a.kind}:${a.name} and ${b.kind}:${b.name} share one point (markers fan apart in the renderer)`);
      }
    }
  }
}
// Low-precision coordinates (whole degrees) for points that are not region centroids.
for (const e of events) {
  for (const a of e.accomplices) {
    if (Number.isInteger(a.gps.lat) && Number.isInteger(a.gps.lon)) report(5, 'info', e.id, `accomplice ${a.name} at whole degrees ${a.gps.lat.toString()},${a.gps.lon.toString()}`);
  }
  if (e.locationKind === 'discrete' && Number.isInteger(e.gps.lat) && Number.isInteger(e.gps.lon)) report(5, 'info', e.id, `discrete gps at whole degrees`);
}

// ---------------------------------------------------------------------------
// Check 6: sources

section('6 sources');
{
  const KEBAB = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
  const uses = new Map<string, string[]>();
  for (const e of events) {
    if (e.sources.length === 0) report(6, 'error', e.id, 'no source handle');
    for (const s of e.sources) {
      if (!KEBAB.test(s)) report(6, 'warn', e.id, `source handle "${s}" is not a kebab-case slug`);
      uses.set(s, [...(uses.get(s) ?? []), e.id]);
    }
    if (e.sources.length === 1 && counted(e) && e.high !== null && e.low !== null && e.low > 0 && e.high / e.low > 2) {
      report(6, 'info', e.id, `one source (${e.sources[0]!}) for a range ${n(e.low)}–${n(e.high)}`);
    }
  }
  const noYear = [...uses.keys()].filter((s) => !/(1[5-9]\d\d|20\d\d)/.test(s));
  report(6, 'info', 'handles', `${uses.size.toString()} distinct handles over ${events.length.toString()} events; ${noYear.length.toString()} carry no year: ${noYear.join(', ')}`);
  for (const [s, ids] of [...uses.entries()].sort((a, b) => b[1].length - a[1].length)) {
    if (ids.length > 1) report(6, 'info', `handle ${s}`, `used by ${ids.length.toString()} events: ${ids.join(', ')}`);
  }
  // Identical source lists across events.
  const lists = new Map<string, string[]>();
  for (const e of events) lists.set(e.sources.join(','), [...(lists.get(e.sources.join(',')) ?? []), e.id]);
  for (const [l, ids] of lists) if (ids.length > 1) report(6, 'info', ids.join(' = '), `identical source list "${l}"`);
  report(6, 'info', 'BODYCOUNT-sources.md', 'handles are unresolved slugs until the Phase 2 sources file exists (schema, Source pinning)');
}

// ---------------------------------------------------------------------------
// Check 7: accomplices

section('7 accomplices (D-011 / D-012)');
{
  const kinds = new Map<string, number>();
  for (const e of events) for (const a of e.accomplices) kinds.set(a.kind, (kinds.get(a.kind) ?? 0) + 1);
  report(7, 'info', 'kinds', [...kinds.entries()].map(([k, v]) => `${k} ${v.toString()}`).join(', '));
  const STATE_VIOLENCE = new Set<Category>(['war', 'sanctions', 'famine-policy', 'taxation', 'carceral', 'enclosure', 'forced-labour', 'extraction']);
  const noCorp: string[] = [];
  const noHarm: string[] = [];
  for (const e of events) {
    const has = (k: string): boolean => e.accomplices.some((a) => a.kind === k);
    if (e.accomplices.length === 0) report(7, 'info', e.id, `no accomplices (${e.category}, ${e.locationKind}); D-011: "no UI mode in which a primary tombstone is shown without its accomplices"`);
    if (e.locationKind === 'pseudomurderer') {
      if (!has('corp') && e.accomplices.length > 0) report(7, 'info', e.id, 'pseudomurderer row without a corp: accomplice (D-012: accomplices carry the corporate executors)');
      if (!has('harm')) noHarm.push(e.id);
    } else if (!has('state')) {
      report(7, 'info', e.id, `${e.locationKind} harm-site primary without a state: accomplice (D-012: the responsible legislature goes in accomplices)`);
    }
    if (STATE_VIOLENCE.has(e.category) && !has('corp')) noCorp.push(e.id);
  }
  report(7, 'info', 'D-012 harm sites', `${noHarm.length.toString()} pseudomurderer rows have no harm: site (optional, "where editorially load-bearing"): ${noHarm.join(', ')}`);
  report(7, 'info', 'D-011 corporate partner', `${noCorp.length.toString()} state-violence-category events have no corp: accomplice: ${noCorp.join(', ')}`);
  // Schema examples vs the rows they quote.
  const schemaText = readFileSync(join(root, 'BODYCOUNT-schema.md'), 'utf8');
  for (const m of schemaText.matchAll(/^- `([a-z0-9-]+)` — primary at ([^;]+); `accomplices: ([^`]+)`/gm)) {
    const e = byId.get(m[1]!);
    if (!e) {
      report(7, 'warn', `schema example ${m[1]!}`, 'id not in the taxonomy');
      continue;
    }
    const data = new Set(e.accomplices.map((a) => `${a.kind}:${a.name}@${a.gps.lat.toFixed(4)},${a.gps.lon.toFixed(4)}`));
    const quoted = m[3]!.split(';').map((s) => s.trim()).map((s) => {
      const q = s.match(/^(\w+):(.+)@(-?[\d.]+),(-?[\d.]+)$/);
      return q ? `${q[1]!}:${q[2]!}@${Number(q[3]).toFixed(4)},${Number(q[4]).toFixed(4)}` : s;
    });
    const missing = quoted.filter((q) => !data.has(q));
    const here = [...new Set(events.flatMap((x) => x.accomplices).filter((a) => surfaceKm([a.gps.lon, a.gps.lat], [e.gps.lon, e.gps.lat]) < 0.05).map((a) => a.name))];
    const primary = m[2]!.trim();
    if (here.length > 0 && !here.some((h) => primary.includes(h) || h.includes(primary))) {
      report(7, 'info', `schema example ${e.id}`, `BODYCOUNT-schema.md says "primary at ${primary}"; the row's gps ${e.gps.lat.toString()},${e.gps.lon.toString()} is the point the corpus names "${here.join('" / "')}" elsewhere`);
    }
    if (missing.length > 0) report(7, 'info', `schema example ${e.id}`, `BODYCOUNT-schema.md quotes "primary at ${m[2]!.trim()}" with accomplices not in the row: ${missing.join('; ')} (row gps ${e.gps.lat.toString()},${e.gps.lon.toString()}; ${e.accomplices.length.toString()} accomplices)`);
  }
  const used = new Set(events.map((e) => e.category));
  const empty = CATEGORIES.filter((c) => !used.has(c));
  if (empty.length > 0) report(7, 'info', 'categories', `no events in: ${empty.join(', ')}`);
  for (const e of events) if (e.paletteId !== e.category) report(7, 'info', e.id, `palette_id ${e.paletteId} overrides category ${e.category}`);
}

// ---------------------------------------------------------------------------
// Summary

console.log('\n== summary');
const levels: Level[] = ['error', 'warn', 'info'];
console.log(`check          ${levels.map((l) => l.padStart(6)).join('')}`);
for (const c of Object.keys(CHECK_NAMES).map(Number)) {
  const f = findings.filter((x) => x.check === c);
  console.log(`${`${c.toString()} ${CHECK_NAMES[c] ?? ''}`.padEnd(15)}${levels.map((l) => f.filter((x) => x.level === l).length.toString().padStart(6)).join('')}`);
}
const errors = findings.filter((f) => f.level === 'error');
console.log(`${'total'.padEnd(15)}${levels.map((l) => findings.filter((x) => x.level === l).length.toString().padStart(6)).join('')}`);
if (errors.length > 0) {
  console.log(`\n${errors.length.toString()} hard schema violation(s); exit 1`);
  process.exit(1);
}
console.log('\nno hard schema violations (warn/info findings are editorial; see tasks/corpus-audit-2026-11-03.md)');
