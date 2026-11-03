// Corrections log (M2 journalism surface, Q3). The canonical source is
// BODYCOUNT-corrections.md (D-008: docs are the schema); this module parses
// and validates it. Validation fails loudly, like parse.ts: a malformed log
// must not reach the methodology page.
//
// Pure module: no DOM, no Vite imports; tested by tools/ui/journalism.mts.
// The runtime loader is src/data/loadCorrections.ts.

export const CORRECTION_HEADER = ['date', 'event_id', 'field', 'before', 'after', 'reason', 'sources'] as const;

/** Taxonomy columns (BODYCOUNT-schema.md), plus `row` (whole event) and `site` (non-event). */
export const CORRECTION_FIELDS = [
  'id', 'name', 'category', 'location_kind', 'gps', 'extent', 'start', 'end',
  'low', 'mid', 'high', 'palette_id', 'accomplices', 'sources', 'notes',
  'row', 'site',
] as const;
export type CorrectionField = (typeof CORRECTION_FIELDS)[number];

export interface CorrectionEntry {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** Taxonomy id, or null for a site-wide correction. */
  eventId: string | null;
  field: CorrectionField;
  /** Values as published and as corrected; null means the cell was empty (—). */
  before: string | null;
  after: string | null;
  reason: string;
  sources: string[];
  line: number;
}

export interface CorrectionIssue {
  line: number;
  message: string;
}

export interface CorrectionsResult {
  entries: CorrectionEntry[];
  errors: CorrectionIssue[];
}

export interface CorrectionsOptions {
  /** Every taxonomy id; corrections must point at a real event (except `row`). */
  knownIds: ReadonlySet<string>;
  /** Today as YYYY-MM-DD; rows dated after it are rejected. Omit to skip. */
  today?: string;
}

const EM_DASH = '—';
const KEBAB = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function cells(line: string): string[] | null {
  const t = line.trim();
  if (!t.startsWith('|') || !t.endsWith('|')) return null;
  return t.slice(1, -1).split('|').map((c) => c.trim());
}

const empty = (s: string): boolean => s.length === 0 || s === EM_DASH;
const unticked = (s: string): string => s.match(/^`(.+)`$/)?.[1] ?? s;

/** True for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function parseCorrections(text: string, opts: CorrectionsOptions): CorrectionsResult {
  const lines = text.split(/\r?\n/);
  const errors: CorrectionIssue[] = [];
  const entries: CorrectionEntry[] = [];

  let tables = 0;
  for (let i = 0; i < lines.length; i++) {
    const head = cells(lines[i] ?? '');
    if (!head || head.length !== CORRECTION_HEADER.length) continue;
    if (!head.every((h, k) => h.toLowerCase() === CORRECTION_HEADER[k])) continue;
    const sep = cells(lines[i + 1] ?? '');
    if (!sep || sep.length !== head.length || !sep.every((c) => /^:?-+:?$/.test(c))) continue;
    tables++;
    let j = i + 2;
    for (; j < lines.length; j++) {
      const row = cells(lines[j] ?? '');
      if (!row) break;
      const entry = parseRow(row, j + 1, opts, errors);
      if (entry) entries.push(entry);
    }
    i = j;
  }
  if (tables !== 1) {
    errors.push({ line: 0, message: `expected exactly one corrections table (| ${CORRECTION_HEADER.join(' | ')} |), found ${tables.toString()}` });
  }
  for (let k = 1; k < entries.length; k++) {
    const prev = entries[k - 1];
    const cur = entries[k];
    if (prev && cur && cur.date < prev.date) {
      errors.push({ line: cur.line, message: `rows must be in date order (append-only): ${cur.date} follows ${prev.date}` });
    }
  }
  return { entries, errors };
}

function parseRow(row: string[], line: number, opts: CorrectionsOptions, errors: CorrectionIssue[]): CorrectionEntry | null {
  const before = errors.length;
  const push = (message: string): void => {
    errors.push({ line, message });
  };
  if (row.length !== CORRECTION_HEADER.length) {
    push(`expected ${CORRECTION_HEADER.length.toString()} columns, got ${row.length.toString()}`);
    return null;
  }
  const [date = '', idRaw = '', fieldRaw = '', beforeRaw = '', afterRaw = '', reason = '', sourcesRaw = ''] = row;

  if (!isIsoDate(date)) push(`date must be a real YYYY-MM-DD date (got "${date}")`);
  else if (opts.today !== undefined && date > opts.today) push(`date ${date} is after today (${opts.today})`);

  const field = unticked(fieldRaw);
  const isField = (CORRECTION_FIELDS as readonly string[]).includes(field);
  if (!isField) push(`field must be one of {${CORRECTION_FIELDS.join(', ')}} (got "${field}")`);

  const id = unticked(idRaw);
  let eventId: string | null = null;
  if (field === 'site') {
    if (!empty(id)) push(`a site correction takes event_id — (got "${id}")`);
  } else if (empty(id)) {
    push('event_id is required unless field is site');
  } else if (!KEBAB.test(id)) {
    push(`event_id must be a kebab-case taxonomy id (got "${id}")`);
  } else {
    eventId = id;
    if (field !== 'row' && !opts.knownIds.has(id)) push(`event_id "${id}" is not in BODYCOUNT-taxonomy.md`);
  }

  const was = empty(beforeRaw) ? null : beforeRaw;
  const now = empty(afterRaw) ? null : afterRaw;
  if (was === now) push('before and after are identical');
  if (empty(reason)) push('reason is required');

  const sources = empty(sourcesRaw) ? [] : sourcesRaw.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  if (sources.length === 0 && field !== 'site') push('sources are required (— allowed only for site rows)');

  if (errors.length > before || !isField) return null;
  return { date, eventId, field: field as CorrectionField, before: was, after: now, reason, sources, line };
}

export class CorrectionsValidationError extends Error {
  public readonly issues: CorrectionIssue[];

  constructor(issues: CorrectionIssue[]) {
    super(`BODYCOUNT corrections log invalid:\n${issues.map((i) => `  corrections:${i.line.toString()} ${i.message}`).join('\n')}`);
    this.name = 'CorrectionsValidationError';
    this.issues = issues;
  }
}

export function assertCorrectionsValid(result: CorrectionsResult): void {
  if (result.errors.length > 0) throw new CorrectionsValidationError(result.errors);
}
