// Text equivalent for every site (M2 accessibility, WCAG 2.2 SC 1.1.1).
//
// A plain-language, screen-reader-ready description of one event, built only
// from its corpus fields: name, count, years, category, location, accomplices
// (D-011: never omitted), sources and notes. Every sentence is a template over
// those fields; no event-specific prose is written here. Deterministic: the
// same record always yields the same text.
//
// The section labels and the category / location-kind wording come from
// BODYCOUNT-schema.md (the category table and "Location-kind semantics").
//
// Pure module: no DOM, no Vite imports; tested by tools/ui/journalism.mts.

import { countFigures, spokenCount, yearsText } from './counts.ts';
import { inlinePlainText } from './inline.ts';
import type { Accomplice, AccompliceKind, Category, EventRecord, GpsPoint, LocationKind } from './parse.ts';

/** Display names, verbatim from the BODYCOUNT-schema.md category table. */
export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  construction: 'Construction',
  extraction: 'Extraction',
  'famine-policy': 'Policy-driven famine',
  taxation: 'Colonial taxation / confiscation',
  'industrial-disaster': 'Industrial disaster',
  'forced-labour': 'Forced labour / slavery',
  enclosure: 'Enclosure / dispossession',
  sanctions: 'Sanctions / embargo as weapon',
  austerity: 'Austerity / welfare withdrawal',
  'market-pseudomurder': 'Price as weapon',
  'environmental-sacrifice': 'Sacrifice zones',
  carceral: 'Carceral pseudomurder',
  'debt-sap': 'Debt / structural adjustment',
  thermic: 'Heat / cold death',
  war: 'War',
  'slow-violence': 'Slow violence / chronic toxicity',
  automobiles: 'Automobiles',
};

/** Accomplice kinds in display order, with the schema's meaning of each. */
export const ACCOMPLICE_KIND_ORDER: readonly AccompliceKind[] = ['state', 'corp', 'harm'];

export const ACCOMPLICE_KIND_LABEL: Readonly<Record<AccompliceKind, { one: string; many: string; short: string }>> = {
  state: { one: 'state actor', many: 'state actors', short: 'State' },
  corp: { one: 'corporate accomplice', many: 'corporate accomplices', short: 'Corporate' },
  harm: { one: 'harm site', many: 'harm sites', short: 'Harm site' },
};

function plural(n: number, one: string, many: string): string {
  return `${n.toString()} ${n === 1 ? one : many}`;
}

/** "9.015° N, 79.605° W". The corpus value is printed as stored, never rounded. */
export function formatLatLon(p: GpsPoint): string {
  const lat = `${Math.abs(p.lat).toString()}° ${p.lat < 0 ? 'S' : 'N'}`;
  const lon = `${Math.abs(p.lon).toString()}° ${p.lon < 0 ? 'W' : 'E'}`;
  return `${lat}, ${lon}`;
}

/** Where the tombstone stands, per the schema's location-kind semantics. */
export function locationSentence(e: Pick<EventRecord, 'locationKind' | 'gps' | 'extent'>): string {
  const at = formatLatLon(e.gps);
  const n = e.extent?.length ?? 0;
  const byKind: Record<LocationKind, string> = {
    discrete: `a single site at ${at}`,
    polyline: `${at}, the midpoint of a line defined by ${plural(n, 'point', 'points')}`,
    polygon: `${at}, the centroid of an area defined by ${plural(n, 'point', 'points')}`,
    pseudomurderer: `${at}, the location of the presiding entity most responsible`,
  };
  return `Tombstone location: ${byKind[e.locationKind]}.`;
}

/** Accomplices grouped by kind in corpus order, kinds in state, corp, harm order. */
export function groupAccomplices(list: readonly Accomplice[]): { kind: AccompliceKind; names: string[] }[] {
  return ACCOMPLICE_KIND_ORDER.map((kind) => ({
    kind,
    names: list.filter((a) => a.kind === kind).map((a) => inlinePlainText(a.name)),
  })).filter((g) => g.names.length > 0);
}

export function accomplicesSentence(list: readonly Accomplice[]): string {
  if (list.length === 0) return 'Accomplices: none recorded for this event.';
  const parts = groupAccomplices(list).map((g) => {
    const label = ACCOMPLICE_KIND_LABEL[g.kind];
    return `${plural(g.names.length, label.one, label.many)}: ${g.names.join('; ')}`;
  });
  return `Accomplices (${list.length.toString()}). ${parts.join('. ')}.`;
}

export function sourcesSentence(sources: readonly string[]): string {
  return `Sources (${sources.length.toString()}): ${sources.map(inlinePlainText).join(', ')}.`;
}

export type TextSectionId = 'name' | 'count' | 'years' | 'category' | 'location' | 'accomplices' | 'sources' | 'notes';

export interface TextSection {
  id: TextSectionId;
  text: string;
}

export interface TextEquivalent {
  id: string;
  title: string;
  sections: TextSection[];
  /** All sections as one string, one section per line. */
  text: string;
}

function sentence(s: string): string {
  return /[.!?…]["”')]?$/.test(s) ? s : `${s}.`;
}

export function textEquivalent(e: EventRecord): TextEquivalent {
  const title = inlinePlainText(e.name);
  const sections: TextSection[] = [
    { id: 'name', text: sentence(title) },
    { id: 'count', text: spokenCount(countFigures(e)) },
    { id: 'years', text: `Years: ${yearsText(e).spoken}.` },
    { id: 'category', text: `Category: ${CATEGORY_NAMES[e.category]}.` },
    { id: 'location', text: locationSentence(e) },
    { id: 'accomplices', text: accomplicesSentence(e.accomplices) },
    { id: 'sources', text: sourcesSentence(e.sources) },
  ];
  const notes = inlinePlainText(e.notes);
  if (notes.length > 0) sections.push({ id: 'notes', text: `Notes: ${sentence(notes)}` });
  return { id: e.id, title, sections, text: sections.map((s) => s.text).join('\n') };
}

/** Text equivalents for a whole corpus, in corpus order. */
export function textEquivalents(events: readonly EventRecord[]): TextEquivalent[] {
  return events.map(textEquivalent);
}
