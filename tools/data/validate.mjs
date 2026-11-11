#!/usr/bin/env node
// BODYCOUNT corpus validator (offline).
//
// Standalone Node script. Reads BODYCOUNT-taxonomy.md and BODYCOUNT-timeline.md
// via Node fs and runs the same regex-based extraction the runtime parser uses,
// then runs targeted strict checks. Reports counts and exits non-zero on any
// validation issue. Pure ESM; no dependencies beyond node:fs / node:path / node:url.
//
// Usage:
//   npm run validate-data
//   node tools/data/validate.mjs
//
// The strict source of truth is src/data/parse.ts. This script duplicates the
// validation logic in plain JavaScript so it can run on bare Node without
// TypeScript tooling. Keep the two in sync when the schema changes.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const taxonomyPath = join(repoRoot, 'BODYCOUNT-taxonomy.md');
const timelinePath = join(repoRoot, 'BODYCOUNT-timeline.md');

const CATEGORIES = [
  'construction', 'extraction', 'famine-policy', 'taxation',
  'industrial-disaster', 'forced-labour', 'enclosure', 'sanctions',
  'austerity', 'market-pseudomurder', 'environmental-sacrifice', 'carceral',
  'debt-sap', 'thermic', 'war', 'slow-violence', 'automobiles',
];
const LOCATION_KINDS = ['discrete', 'polyline', 'polygon', 'pseudomurderer'];
const ACCOMPLICE_KINDS = ['state', 'corp', 'harm'];

const TAXONOMY_HEADER = [
  'id', 'name', 'category', 'location_kind', 'gps', 'extent',
  'start', 'end', 'low', 'mid', 'high', 'palette_id',
  'accomplices', 'sources', 'notes',
];
const TIMELINE_HEADER = [
  'taxonomy_id', 'year', 'annual_low', 'annual_mid', 'annual_high', 'notes',
];

const EM_DASH = '—';
const KEBAB = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

const issues = [];
function issue(file, line, context, message) {
  issues.push({ file, line, context, message });
}

function splitPipeRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return [];
  return trimmed.slice(1, -1).split('|').map((c) => c.trim());
}

function isSeparatorRow(cells) {
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-+:?$/.test(c));
}

function extractTables(text) {
  const lines = text.split(/\r?\n/);
  const tables = [];
  let i = 0;
  while (i < lines.length) {
    const cells = splitPipeRow(lines[i]);
    if (cells.length === 0) { i++; continue; }
    const sep = splitPipeRow(lines[i + 1] ?? '');
    if (!isSeparatorRow(sep) || sep.length !== cells.length) { i++; continue; }
    const headerLine = i + 1;
    const rows = [];
    let j = i + 2;
    while (j < lines.length) {
      const r = splitPipeRow(lines[j]);
      if (r.length === 0) break;
      rows.push({ line: j + 1, cells: r });
      j++;
    }
    tables.push({ headerLine, header: cells, rows });
    i = j + 1;
  }
  return tables;
}

function headerMatches(header, expected) {
  if (header.length !== expected.length) return false;
  for (let k = 0; k < expected.length; k++) {
    if ((header[k] ?? '').toLowerCase() !== expected[k]) return false;
  }
  return true;
}

const stripTicks = (s) => {
  const m = s.match(/^`(.+)`$/);
  return m ? m[1] : s;
};
const stripBold = (s) => {
  const m = s.match(/^\*\*(.+)\*\*$/);
  return m ? m[1] : s;
};
const isEmpty = (s) => s === EM_DASH || s.length === 0;

function parseGps(s) {
  const parts = s.split(',');
  if (parts.length !== 2) return `gps must be "lat,lon" (got "${s}")`;
  const lat = Number(parts[0].trim());
  const lon = Number(parts[1].trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return `gps not numeric (got "${s}")`;
  if (lat < -90 || lat > 90) return `gps lat out of range (got ${lat})`;
  if (lon < -180 || lon > 180) return `gps lon out of range (got ${lon})`;
  return { lat, lon };
}

function splitTopLevel(s, sep) {
  // Split on `sep` only at paren-depth 0 — accomplice cells embed parentheticals
  // that may themselves contain ';' (e.g. "(historical; GM/Standard Oil/DuPont JV)").
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out.map((e) => e.trim()).filter((e) => e.length > 0);
}

function parseExtent(s, kind) {
  if (isEmpty(s)) {
    if (kind === 'polyline' || kind === 'polygon') return `extent required for ${kind}`;
    return null;
  }
  if (kind !== 'polyline' && kind !== 'polygon') return `extent must be — for ${kind}`;
  const parts = splitTopLevel(s, ';');
  const points = [];
  for (const p of parts) {
    const r = parseGps(p);
    if (typeof r === 'string') return `extent point invalid: ${r}`;
    points.push(r);
  }
  if (kind === 'polyline' && points.length < 2) return `polyline extent < 2 points`;
  if (kind === 'polygon' && points.length < 3) return `polygon extent < 3 points`;
  return points;
}

function parseInt10(s, field) {
  if (isEmpty(s)) return null;
  if (!/^-?\d+$/.test(s)) return `${field} must be integer or — (got "${s}")`;
  return Number(s);
}

function parseStart(s) {
  if (isEmpty(s)) return `start required`;
  if (!/^-?\d+$/.test(s)) return `start must be integer (got "${s}")`;
  return Number(s);
}

function parseEnd(s) {
  if (isEmpty(s)) return null;
  if (s === 'present') return 'present';
  if (!/^-?\d+$/.test(s)) return `end must be integer | "present" | — (got "${s}")`;
  return Number(s);
}

function parseAccomplices(s) {
  if (isEmpty(s)) return [];
  const out = [];
  for (const entry of splitTopLevel(s, ';')) {
    const m = entry.match(/^(state|corp|harm):(.+)@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
    if (!m) return `accomplice malformed: "${entry}"`;
    const lat = Number(m[3]);
    const lon = Number(m[4]);
    if (lat < -90 || lat > 90) return `accomplice lat range: "${entry}"`;
    if (lon < -180 || lon > 180) return `accomplice lon range: "${entry}"`;
    out.push({ kind: m[1], name: m[2].trim(), gps: { lat, lon } });
  }
  return out;
}

function parseSources(s) {
  if (isEmpty(s)) return `sources required`;
  const items = s.split(',').map((x) => x.trim()).filter((x) => x.length > 0);
  if (items.length === 0) return `sources empty`;
  return items;
}

// ---------------------------------------------------------------------------

function parseTaxonomyRow(raw) {
  if (raw.cells.length !== TAXONOMY_HEADER.length) {
    issue('taxonomy', raw.line, 'row',
      `expected ${TAXONOMY_HEADER.length} columns, got ${raw.cells.length}`);
    return null;
  }
  const c = raw.cells;
  let bad = false;
  const fail = (ctx, msg) => { issue('taxonomy', raw.line, ctx, msg); bad = true; };

  const id = stripTicks(c[0]);
  if (!id) fail('id', 'empty');
  else if (!KEBAB.test(id)) fail('id', `not kebab-case: "${id}"`);

  const name = stripBold(c[1]);
  if (!name || isEmpty(name)) fail('name', 'empty');

  if (!CATEGORIES.includes(c[2])) fail('category', `unknown: "${c[2]}"`);

  if (!LOCATION_KINDS.includes(c[3])) fail('location_kind', `unknown: "${c[3]}"`);
  const kind = c[3];

  const gpsR = parseGps(c[4]);
  if (typeof gpsR === 'string') fail('gps', gpsR);

  const extR = parseExtent(c[5], kind);
  if (typeof extR === 'string') fail('extent', extR);

  const startR = parseStart(c[6]);
  if (typeof startR === 'string') fail('start', startR);

  const endR = parseEnd(c[7]);
  if (endR !== 'present' && typeof endR === 'string') fail('end', endR);

  const counts = [];
  for (const [idx, fld] of [[8, 'low'], [9, 'mid'], [10, 'high']]) {
    const r = parseInt10(c[idx], fld);
    if (typeof r === 'string') fail(fld, r);
    else if (r !== null) counts.push([fld, r]);
  }
  // Present figures must run low ≤ mid ≤ high (audit 2026-11-03: was unchecked).
  for (let k = 1; k < counts.length; k++) {
    if (counts[k - 1][1] > counts[k][1]) fail('counts', `${counts[k - 1][0]} ${counts[k - 1][1]} > ${counts[k][0]} ${counts[k][1]}`);
  }
  if (typeof startR === 'number' && typeof endR === 'number' && endR < startR) fail('end', `end ${endR} before start ${startR}`);

  const palette = c[11];
  if (!palette || isEmpty(palette)) fail('palette_id', 'empty');
  else if (!KEBAB.test(palette)) fail('palette_id', `not kebab-case: "${palette}"`);

  const accR = parseAccomplices(c[12]);
  if (typeof accR === 'string') fail('accomplices', accR);

  const srcR = parseSources(c[13]);
  if (typeof srcR === 'string') fail('sources', srcR);

  if (bad) return null;
  return { id, line: raw.line };
}

function parseTimelineRow(raw, idIndex) {
  if (raw.cells.length !== TIMELINE_HEADER.length) {
    issue('timeline', raw.line, 'row',
      `expected ${TIMELINE_HEADER.length} columns, got ${raw.cells.length}`);
    return null;
  }
  const c = raw.cells;
  let bad = false;
  const fail = (ctx, msg) => { issue('timeline', raw.line, ctx, msg); bad = true; };

  const tid = stripTicks(c[0]);
  if (!tid) fail('taxonomy_id', 'empty');
  else if (!KEBAB.test(tid)) fail('taxonomy_id', `not kebab-case: "${tid}"`);

  if (!/^-?\d+$/.test(c[1])) fail('year', `not integer: "${c[1]}"`);

  const annual = [];
  for (const [idx, fld] of [[2, 'annual_low'], [3, 'annual_mid'], [4, 'annual_high']]) {
    const r = parseInt10(c[idx], fld);
    if (typeof r === 'string') fail(fld, r);
    else if (r !== null) annual.push([fld, r]);
  }
  for (let k = 1; k < annual.length; k++) {
    if (annual[k - 1][1] > annual[k][1]) fail('annual', `${annual[k - 1][0]} ${annual[k - 1][1]} > ${annual[k][0]} ${annual[k][1]}`);
  }

  if (bad) return null;
  const year = Number(c[1]);
  if (!idIndex.has(tid)) {
    issue('timeline', raw.line, 'taxonomy_id', `unknown taxonomy_id "${tid}"`);
    return { tid, year, broken: true };
  }
  return { tid, year, broken: false };
}

// ---------------------------------------------------------------------------

const taxonomyText = readFileSync(taxonomyPath, 'utf8');
const timelineText = readFileSync(timelinePath, 'utf8');

const taxonomyTables = extractTables(taxonomyText)
  .filter((t) => headerMatches(t.header, TAXONOMY_HEADER));
const timelineTables = extractTables(timelineText)
  .filter((t) => headerMatches(t.header, TIMELINE_HEADER));

const idIndex = new Map();
let taxonomyRows = 0;
let malformedRows = 0;
let duplicateIds = 0;
let brokenTimelineRefs = 0;

for (const t of taxonomyTables) {
  for (const raw of t.rows) {
    const before = issues.length;
    const r = parseTaxonomyRow(raw);
    if (r === null) { if (issues.length > before) malformedRows++; continue; }
    if (idIndex.has(r.id)) {
      duplicateIds++;
      issue('taxonomy', r.line, 'id',
        `duplicate id "${r.id}" (first at line ${idIndex.get(r.id)})`);
    } else {
      idIndex.set(r.id, r.line);
    }
    taxonomyRows++;
  }
}

let timelineRows = 0;
const lastYear = new Map();
for (const t of timelineTables) {
  for (const raw of t.rows) {
    const before = issues.length;
    const r = parseTimelineRow(raw, idIndex);
    if (r === null) { if (issues.length > before) malformedRows++; continue; }
    if (r.broken) brokenTimelineRefs++;
    // One row per (event, year), in ascending year order (audit 2026-11-03).
    const prev = lastYear.get(r.tid);
    if (prev !== undefined && r.year === prev.year) issue('timeline', raw.line, 'year', `duplicate row for ${r.tid} ${r.year} (first at line ${prev.line})`);
    else if (prev !== undefined && r.year < prev.year) issue('timeline', raw.line, 'year', `${r.tid} ${r.year} after ${prev.year} (line ${prev.line}): rows out of order`);
    lastYear.set(r.tid, { year: r.year, line: raw.line });
    timelineRows++;
  }
}

// ---------------------------------------------------------------------------

const stats = {
  taxonomyTablesFound: taxonomyTables.length,
  timelineTablesFound: timelineTables.length,
  taxonomyRows,
  timelineRows,
  duplicateIds,
  brokenTimelineRefs,
  malformedRows,
};

const errorIssues = issues; // every recorded issue is fatal under "fail loudly"

const w = (s) => process.stdout.write(s + '\n');
w('BODYCOUNT corpus validation');
w('---------------------------');
w(`taxonomy tables found: ${stats.taxonomyTablesFound}`);
w(`timeline tables found: ${stats.timelineTablesFound}`);
w(`taxonomy rows:         ${stats.taxonomyRows}`);
w(`timeline rows:         ${stats.timelineRows}`);
w(`duplicate ids:         ${stats.duplicateIds}`);
w(`broken timeline refs:  ${stats.brokenTimelineRefs}`);
w(`malformed rows:        ${stats.malformedRows}`);
w(`total issues:          ${errorIssues.length}`);

if (errorIssues.length > 0) {
  w('');
  w('issues:');
  for (const i of errorIssues.slice(0, 50)) {
    w(`  ${i.file}:${i.line} [${i.context}] ${i.message}`);
  }
  if (errorIssues.length > 50) w(`  …and ${errorIssues.length - 50} more`);
  process.exit(1);
}
process.exit(0);
