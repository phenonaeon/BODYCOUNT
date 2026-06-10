// Runtime corpus loader.
//
// Imports the canonical markdown source documents at build time via Vite's
// `?raw` query, runs them through src/data/parse.ts, and asserts validity.
// Per BODYCOUNT-schema.md the parser fails loudly: a malformed corpus throws
// CorpusValidationError before the app can boot.

import taxonomyText from '../../BODYCOUNT-taxonomy.md?raw';
import timelineText from '../../BODYCOUNT-timeline.md?raw';

import {
  assertCorpusValid,
  parseCorpus,
  type EventRecord,
  type ParseResult,
  type TimelineRow,
} from './parse.ts';

let cached: ParseResult | null = null;

export function loadCorpus(): ParseResult {
  if (cached !== null) return cached;
  const result = parseCorpus(taxonomyText, timelineText);
  assertCorpusValid(result);
  cached = result;
  return result;
}

export function loadEvents(): EventRecord[] {
  return loadCorpus().events;
}

export function loadTimeline(): TimelineRow[] {
  return loadCorpus().rows;
}
