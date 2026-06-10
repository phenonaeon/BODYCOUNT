// BODYCOUNT data parser.
//
// Reads BODYCOUNT-taxonomy.md and BODYCOUNT-timeline.md per BODYCOUNT-schema.md.
// Pure functions only — no I/O, no Vite imports. The runtime loader
// (src/data/load.ts) and the offline validator (tools/data/validate.mjs)
// are responsible for sourcing the markdown text.
//
// Contract (BODYCOUNT-schema.md):
//   - Tables whose header matches the 15-column event-row shape are taxonomy rows.
//   - Tables whose header matches the 6-column timeline shape are timeline rows.
//   - Other tables (analytical, narrative) are skipped without warning.
//   - Every required field is validated. Never silently coerce.
//   - Every taxonomy_id referenced from the timeline must exist in the taxonomy.
//   - Output: typed EventRecord[] and TimelineRow[].

// ---------------------------------------------------------------------------
// Schema constants

export const CATEGORIES = [
  'construction',
  'extraction',
  'famine-policy',
  'taxation',
  'industrial-disaster',
  'forced-labour',
  'enclosure',
  'sanctions',
  'austerity',
  'market-pseudomurder',
  'environmental-sacrifice',
  'carceral',
  'debt-sap',
  'thermic',
  'war',
  'slow-violence',
  'automobiles',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const LOCATION_KINDS = [
  'discrete',
  'polyline',
  'polygon',
  'pseudomurderer',
] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export const ACCOMPLICE_KINDS = ['state', 'corp', 'harm'] as const;
export type AccompliceKind = (typeof ACCOMPLICE_KINDS)[number];

const TAXONOMY_HEADER = [
  'id',
  'name',
  'category',
  'location_kind',
  'gps',
  'extent',
  'start',
  'end',
  'low',
  'mid',
  'high',
  'palette_id',
  'accomplices',
  'sources',
  'notes',
] as const;

const TIMELINE_HEADER = [
  'taxonomy_id',
  'year',
  'annual_low',
  'annual_mid',
  'annual_high',
  'notes',
] as const;

const EM_DASH = '—';

// ---------------------------------------------------------------------------
// Public types

export interface GpsPoint {
  lat: number;
  lon: number;
}

export interface Accomplice {
  kind: AccompliceKind;
  name: string;
  gps: GpsPoint;
}

export interface EventRecord {
  id: string;
  name: string;
  rawName: string;
  category: Category;
  locationKind: LocationKind;
  gps: GpsPoint;
  extent: GpsPoint[] | null;
  startYear: number;
  endYear: number | 'present' | null;
  low: number | null;
  mid: number | null;
  high: number | null;
  paletteId: string;
  accomplices: Accomplice[];
  sources: string[];
  notes: string;
  sourceLine: number;
}

export interface TimelineRow {
  taxonomyId: string;
  year: number;
  annualLow: number | null;
  annualMid: number | null;
  annualHigh: number | null;
  notes: string;
  sourceLine: number;
}

export type IssueFile = 'taxonomy' | 'timeline';

export interface ValidationIssue {
  file: IssueFile;
  line: number;
  context: string;
  message: string;
}

export interface ParseStats {
  taxonomyTablesFound: number;
  timelineTablesFound: number;
  taxonomyRows: number;
  timelineRows: number;
  duplicateIds: number;
  brokenTimelineRefs: number;
  malformedRows: number;
}

export interface ParseResult {
  events: EventRecord[];
  rows: TimelineRow[];
  errors: ValidationIssue[];
  stats: ParseStats;
}

export class CorpusValidationError extends Error {
  public readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    const head = `BODYCOUNT corpus validation failed (${issues.length.toString()} issue${issues.length === 1 ? '' : 's'}):`;
    const body = issues
      .slice(0, 50)
      .map((i) => `  ${i.file}:${i.line.toString()} [${i.context}] ${i.message}`)
      .join('\n');
    const tail = issues.length > 50 ? `\n  …and ${(issues.length - 50).toString()} more` : '';
    super(`${head}\n${body}${tail}`);
    this.name = 'CorpusValidationError';
    this.issues = issues;
  }
}

// ---------------------------------------------------------------------------
// Markdown table extraction

interface RawTable {
  headerLine: number;
  header: string[];
  rows: RawRow[];
}

interface RawRow {
  line: number;
  cells: string[];
}

function splitPipeRow(line: string): string[] {
  // Markdown table row: | a | b | c |  → ['a', 'b', 'c']
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return [];
  const inner = trimmed.slice(1, -1);
  return inner.split('|').map((c) => c.trim());
}

function isSeparatorRow(cells: string[]): boolean {
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-+:?$/.test(c));
}

function extractTables(text: string): RawTable[] {
  const lines = text.split(/\r?\n/);
  const tables: RawTable[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line === undefined) {
      i++;
      continue;
    }
    const cells = splitPipeRow(line);
    if (cells.length === 0) {
      i++;
      continue;
    }
    // Candidate header — next line must be a separator.
    const next = lines[i + 1];
    if (next === undefined) {
      i++;
      continue;
    }
    const sepCells = splitPipeRow(next);
    if (!isSeparatorRow(sepCells) || sepCells.length !== cells.length) {
      i++;
      continue;
    }
    // We have a table. Read body rows until a non-pipe line.
    const headerLine = i + 1; // 1-indexed for human-readable error messages
    const rows: RawRow[] = [];
    let j = i + 2;
    while (j < lines.length) {
      const row = lines[j];
      if (row === undefined) break;
      const rowCells = splitPipeRow(row);
      if (rowCells.length === 0) break;
      rows.push({ line: j + 1, cells: rowCells });
      j++;
    }
    tables.push({ headerLine, header: cells, rows });
    i = j + 1;
  }
  return tables;
}

function headerMatches(header: string[], expected: readonly string[]): boolean {
  if (header.length !== expected.length) return false;
  for (let k = 0; k < expected.length; k++) {
    if (header[k]?.toLowerCase() !== expected[k]) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Cell parsers — return either a parsed value or an error message string

const KEBAB_CASE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function stripBackticks(s: string): string {
  const m = s.match(/^`(.+)`$/);
  return m && m[1] !== undefined ? m[1] : s;
}

function stripBold(s: string): string {
  const m = s.match(/^\*\*(.+)\*\*$/);
  return m && m[1] !== undefined ? m[1] : s;
}

function isEmpty(s: string): boolean {
  return s === EM_DASH || s.length === 0;
}

function parseGps(s: string): GpsPoint | string {
  const parts = s.split(',');
  if (parts.length !== 2) return `gps must be "lat,lon" (got "${s}")`;
  const lat = Number(parts[0]?.trim());
  const lon = Number(parts[1]?.trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return `gps coordinates must be numeric (got "${s}")`;
  }
  if (lat < -90 || lat > 90) return `gps lat out of range [-90, 90] (got ${lat.toString()})`;
  if (lon < -180 || lon > 180) return `gps lon out of range [-180, 180] (got ${lon.toString()})`;
  return { lat, lon };
}

function parseExtent(
  s: string,
  kind: LocationKind,
): GpsPoint[] | null | string {
  if (isEmpty(s)) {
    if (kind === 'polyline' || kind === 'polygon') {
      return `extent is required for location_kind=${kind}`;
    }
    return null;
  }
  if (kind !== 'polyline' && kind !== 'polygon') {
    return `extent must be — for location_kind=${kind} (got "${s}")`;
  }
  const points: GpsPoint[] = [];
  const parts = splitTopLevel(s, ';');
  for (const part of parts) {
    const result = parseGps(part);
    if (typeof result === 'string') return `extent point invalid: ${result}`;
    points.push(result);
  }
  if (kind === 'polyline' && points.length < 2) {
    return `polyline extent must have ≥ 2 points (got ${points.length.toString()})`;
  }
  if (kind === 'polygon' && points.length < 3) {
    return `polygon extent must have ≥ 3 points (got ${points.length.toString()})`;
  }
  return points;
}

function parseInteger(s: string, field: string): number | null | string {
  if (isEmpty(s)) return null;
  // Allow leading + and digits + optional decimal? Schema says int. Strict integer.
  if (!/^-?\d+$/.test(s)) return `${field} must be an integer or — (got "${s}")`;
  const n = Number(s);
  if (!Number.isFinite(n)) return `${field} not finite (got "${s}")`;
  return n;
}

function parseStartYear(s: string): number | string {
  if (isEmpty(s)) return `start is required (got —)`;
  if (!/^-?\d+$/.test(s)) return `start must be an integer year (got "${s}")`;
  return Number(s);
}

type EndYear = number | 'present' | null;
type EndYearResult = { ok: true; value: EndYear } | { ok: false; error: string };

function parseEndYear(s: string): EndYearResult {
  if (isEmpty(s)) return { ok: true, value: null };
  if (s === 'present') return { ok: true, value: 'present' };
  if (!/^-?\d+$/.test(s)) {
    return { ok: false, error: `end must be an integer year, "present", or — (got "${s}")` };
  }
  return { ok: true, value: Number(s) };
}

function splitTopLevel(s: string, sep: ';'): string[] {
  // Like String.prototype.split but ignores `sep` inside (), [], or {}.
  // Lets accomplice cells embed a "(historical; GM/Standard Oil/DuPont JV)"
  // descriptor without the inner ';' breaking entry boundaries.
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out.map((e) => e.trim()).filter((e) => e.length > 0);
}

function parseAccomplices(s: string): Accomplice[] | string {
  if (isEmpty(s)) return [];
  const accomplices: Accomplice[] = [];
  const entries = splitTopLevel(s, ';');
  for (const entry of entries) {
    // Form: kind:Name@lat,lon  — name may contain spaces, parens, accented chars.
    // GPS is always last; match @<lat>,<lon> at end.
    const match = entry.match(
      /^(state|corp|harm):(.+)@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/,
    );
    if (!match) return `accomplice entry malformed (expected "kind:Name@lat,lon"): "${entry}"`;
    const kind = match[1] as AccompliceKind;
    const name = match[2]?.trim() ?? '';
    const lat = Number(match[3]);
    const lon = Number(match[4]);
    if (name.length === 0) return `accomplice name empty in: "${entry}"`;
    if (lat < -90 || lat > 90) return `accomplice lat out of range in: "${entry}"`;
    if (lon < -180 || lon > 180) return `accomplice lon out of range in: "${entry}"`;
    accomplices.push({ kind, name, gps: { lat, lon } });
  }
  return accomplices;
}

function parseSources(s: string): string[] | string {
  if (isEmpty(s)) return `sources is required (got —)`;
  // Free text per schema; split on commas, trim, ensure at least one non-empty entry.
  const items = s.split(',').map((x) => x.trim()).filter((x) => x.length > 0);
  if (items.length === 0) return `sources must contain at least one entry`;
  return items;
}

// ---------------------------------------------------------------------------
// Row → record

function parseTaxonomyRow(
  raw: RawRow,
  issues: ValidationIssue[],
): EventRecord | null {
  if (raw.cells.length !== TAXONOMY_HEADER.length) {
    issues.push({
      file: 'taxonomy',
      line: raw.line,
      context: 'row',
      message: `expected ${TAXONOMY_HEADER.length.toString()} columns, got ${raw.cells.length.toString()}`,
    });
    return null;
  }
  const c = raw.cells;
  const issuesBefore = issues.length;
  const push = (context: string, message: string): void => {
    issues.push({ file: 'taxonomy', line: raw.line, context, message });
  };

  // id
  const idRaw = c[0] ?? '';
  const id = stripBackticks(idRaw);
  if (id.length === 0) push('id', 'id is empty');
  else if (!KEBAB_CASE.test(id)) push('id', `id must be kebab-case (got "${id}")`);

  // name
  const rawName = c[1] ?? '';
  const name = stripBold(rawName);
  if (name.length === 0 || isEmpty(name)) push('name', 'name is empty');

  // category
  const categoryStr = c[2] ?? '';
  let category: Category | null = null;
  if (!(CATEGORIES as readonly string[]).includes(categoryStr)) {
    push('category', `category must be one of {${CATEGORIES.join(', ')}} (got "${categoryStr}")`);
  } else {
    category = categoryStr as Category;
  }

  // location_kind
  const lkStr = c[3] ?? '';
  let locationKind: LocationKind | null = null;
  if (!(LOCATION_KINDS as readonly string[]).includes(lkStr)) {
    push('location_kind', `location_kind must be one of {${LOCATION_KINDS.join(', ')}} (got "${lkStr}")`);
  } else {
    locationKind = lkStr as LocationKind;
  }

  // gps
  let gps: GpsPoint | null = null;
  const gpsRaw = c[4] ?? '';
  const gpsResult = parseGps(gpsRaw);
  if (typeof gpsResult === 'string') push('gps', gpsResult);
  else gps = gpsResult;

  // extent (depends on location_kind)
  let extent: GpsPoint[] | null = null;
  const extentRaw = c[5] ?? '';
  if (locationKind !== null) {
    const extentResult = parseExtent(extentRaw, locationKind);
    if (typeof extentResult === 'string') push('extent', extentResult);
    else extent = extentResult;
  }

  // start
  let startYear = 0;
  const startResult = parseStartYear(c[6] ?? '');
  if (typeof startResult === 'string') push('start', startResult);
  else startYear = startResult;

  // end
  let endYear: EndYear = null;
  const endResult = parseEndYear(c[7] ?? '');
  if (endResult.ok) endYear = endResult.value;
  else push('end', endResult.error);

  // low/mid/high
  let low: number | null = null;
  const lowResult = parseInteger(c[8] ?? '', 'low');
  if (typeof lowResult === 'string') push('low', lowResult);
  else low = lowResult;

  let mid: number | null = null;
  const midResult = parseInteger(c[9] ?? '', 'mid');
  if (typeof midResult === 'string') push('mid', midResult);
  else mid = midResult;

  let high: number | null = null;
  const highResult = parseInteger(c[10] ?? '', 'high');
  if (typeof highResult === 'string') push('high', highResult);
  else high = highResult;

  // palette_id
  const paletteId = c[11] ?? '';
  if (paletteId.length === 0 || isEmpty(paletteId)) {
    push('palette_id', 'palette_id is required');
  } else if (!KEBAB_CASE.test(paletteId)) {
    push('palette_id', `palette_id must be kebab-case (got "${paletteId}")`);
  }

  // accomplices
  let accomplices: Accomplice[] = [];
  const accResult = parseAccomplices(c[12] ?? '');
  if (typeof accResult === 'string') push('accomplices', accResult);
  else accomplices = accResult;

  // sources
  let sources: string[] = [];
  const srcResult = parseSources(c[13] ?? '');
  if (typeof srcResult === 'string') push('sources', srcResult);
  else sources = srcResult;

  // notes (allow — but normalise to empty string)
  const notesRaw = c[14] ?? '';
  const notes = isEmpty(notesRaw) ? '' : notesRaw;

  if (issues.length > issuesBefore) return null;
  if (category === null || locationKind === null || gps === null) return null;

  return {
    id,
    name,
    rawName,
    category,
    locationKind,
    gps,
    extent,
    startYear,
    endYear,
    low,
    mid,
    high,
    paletteId,
    accomplices,
    sources,
    notes,
    sourceLine: raw.line,
  };
}

function parseTimelineRowFromRaw(
  raw: RawRow,
  issues: ValidationIssue[],
): TimelineRow | null {
  if (raw.cells.length !== TIMELINE_HEADER.length) {
    issues.push({
      file: 'timeline',
      line: raw.line,
      context: 'row',
      message: `expected ${TIMELINE_HEADER.length.toString()} columns, got ${raw.cells.length.toString()}`,
    });
    return null;
  }
  const c = raw.cells;
  const issuesBefore = issues.length;
  const push = (context: string, message: string): void => {
    issues.push({ file: 'timeline', line: raw.line, context, message });
  };

  const taxonomyId = stripBackticks(c[0] ?? '');
  if (taxonomyId.length === 0) push('taxonomy_id', 'taxonomy_id is empty');
  else if (!KEBAB_CASE.test(taxonomyId)) {
    push('taxonomy_id', `taxonomy_id must be kebab-case (got "${taxonomyId}")`);
  }

  const yearStr = c[1] ?? '';
  let year = 0;
  if (!/^-?\d+$/.test(yearStr)) push('year', `year must be an integer (got "${yearStr}")`);
  else year = Number(yearStr);

  let annualLow: number | null = null;
  const lowResult = parseInteger(c[2] ?? '', 'annual_low');
  if (typeof lowResult === 'string') push('annual_low', lowResult);
  else annualLow = lowResult;

  let annualMid: number | null = null;
  const midResult = parseInteger(c[3] ?? '', 'annual_mid');
  if (typeof midResult === 'string') push('annual_mid', midResult);
  else annualMid = midResult;

  let annualHigh: number | null = null;
  const highResult = parseInteger(c[4] ?? '', 'annual_high');
  if (typeof highResult === 'string') push('annual_high', highResult);
  else annualHigh = highResult;

  const notesRaw = c[5] ?? '';
  const notes = isEmpty(notesRaw) ? '' : notesRaw;

  if (issues.length > issuesBefore) return null;

  return {
    taxonomyId,
    year,
    annualLow,
    annualMid,
    annualHigh,
    notes,
    sourceLine: raw.line,
  };
}

// ---------------------------------------------------------------------------
// Top-level

export function parseCorpus(taxonomyText: string, timelineText: string): ParseResult {
  const errors: ValidationIssue[] = [];
  const events: EventRecord[] = [];
  const rows: TimelineRow[] = [];

  const taxonomyTables = extractTables(taxonomyText).filter((t) =>
    headerMatches(t.header, TAXONOMY_HEADER),
  );
  const timelineTables = extractTables(timelineText).filter((t) =>
    headerMatches(t.header, TIMELINE_HEADER),
  );

  let malformedRows = 0;

  for (const table of taxonomyTables) {
    for (const raw of table.rows) {
      const before = errors.length;
      const record = parseTaxonomyRow(raw, errors);
      if (record !== null) events.push(record);
      else if (errors.length > before) malformedRows++;
    }
  }

  for (const table of timelineTables) {
    for (const raw of table.rows) {
      const before = errors.length;
      const record = parseTimelineRowFromRaw(raw, errors);
      if (record !== null) rows.push(record);
      else if (errors.length > before) malformedRows++;
    }
  }

  // Duplicate-id detection.
  const seenIds = new Map<string, number>();
  let duplicateIds = 0;
  for (const ev of events) {
    const prev = seenIds.get(ev.id);
    if (prev !== undefined) {
      duplicateIds++;
      errors.push({
        file: 'taxonomy',
        line: ev.sourceLine,
        context: 'id',
        message: `duplicate id "${ev.id}" (first seen at line ${prev.toString()})`,
      });
    } else {
      seenIds.set(ev.id, ev.sourceLine);
    }
  }

  // Broken-ref detection: every timeline.taxonomyId must exist.
  let brokenTimelineRefs = 0;
  for (const r of rows) {
    if (!seenIds.has(r.taxonomyId)) {
      brokenTimelineRefs++;
      errors.push({
        file: 'timeline',
        line: r.sourceLine,
        context: 'taxonomy_id',
        message: `taxonomy_id "${r.taxonomyId}" not found in BODYCOUNT-taxonomy.md`,
      });
    }
  }

  return {
    events,
    rows,
    errors,
    stats: {
      taxonomyTablesFound: taxonomyTables.length,
      timelineTablesFound: timelineTables.length,
      taxonomyRows: events.length,
      timelineRows: rows.length,
      duplicateIds,
      brokenTimelineRefs,
      malformedRows,
    },
  };
}

export function assertCorpusValid(result: ParseResult): void {
  if (result.errors.length > 0) throw new CorpusValidationError(result.errors);
}
