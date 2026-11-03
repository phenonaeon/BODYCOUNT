// Runtime corrections loader. Like load.ts: the canonical markdown is imported
// at build time and validated; a malformed log throws before anything renders.

import correctionsText from '../../BODYCOUNT-corrections.md?raw';

import { assertCorrectionsValid, parseCorrections, type CorrectionEntry } from './corrections.ts';
import { loadEvents } from './load.ts';

let cached: CorrectionEntry[] | null = null;

export function loadCorrections(): CorrectionEntry[] {
  if (cached !== null) return cached;
  const result = parseCorrections(correctionsText, { knownIds: new Set(loadEvents().map((e) => e.id)) });
  assertCorrectionsValid(result);
  cached = result.entries;
  return cached;
}
