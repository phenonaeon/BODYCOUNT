// Journalism + accessibility data layer test (M2), run on the real corpus.
// Covers the pure modules: counts, inline markup, text equivalents, "show as
// number" figures, corrections validation, methodology quotes, presentation
// (reduced-motion) resolution, the globe's keyboard rules (orbitKeys.ts) and
// the site-index camera move (orbitFlight.ts).
// The DOM modules (src/ui/*.ts except motion.ts)
// need a browser and are not exercised here.
// Usage: npm run ui:journalism

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FLIGHT_MAX_S,
  flightPose,
  groundAngle,
  planFlight,
  SITE_VIEW_MAX_ALT,
  SITE_VIEW_MIN_ALT,
  siteView,
} from '../../src/camera/orbitFlight.ts';
import {
  applyOrbitKey,
  globeOwnsKey,
  KEY_PAN_FRACTION,
  KEY_PAN_MAX_DEG,
  KEY_TILT_STEP,
  KEY_TURN_STEP,
  KEY_ZOOM_FACTOR,
  keyPanDegrees,
  ORBIT_MAX_ALT,
  ORBIT_MAX_TILT,
  ORBIT_MIN_ALT,
  orbitKeyAction,
} from '../../src/camera/orbitKeys.ts';
import { WGS84_A } from '../../src/camera/geodesy.ts';
import { COUNT_NOT_ESTABLISHED, countFigures, formatInt, spokenCount, visualCount, yearsText } from '../../src/data/counts.ts';
import { CORRECTION_HEADER, isIsoDate, parseCorrections } from '../../src/data/corrections.ts';
import { inlinePlainText, parseInline } from '../../src/data/inline.ts';
import { CONTENT_NOTE, METHODOLOGY_SECTIONS, hasTodoUser, methodologyTodos } from '../../src/data/methodology.ts';
import { cumulativeNumber, eventNumber } from '../../src/data/numberMode.ts';
import { CATEGORIES, parseCorpus } from '../../src/data/parse.ts';
import type { EventRecord } from '../../src/data/parse.ts';
import { CATEGORY_NAMES, textEquivalent } from '../../src/data/textEquivalent.ts';
import { motionBudget, parsePresentationChoice, resolvePresentation, toggleNumber } from '../../src/ui/motion.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
const corpus = parseCorpus(read('BODYCOUNT-taxonomy.md'), read('BODYCOUNT-timeline.md'));
const events = corpus.events;

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const throws = (f: () => unknown): boolean => {
  try {
    f();
    return false;
  } catch {
    return true;
  }
};
const BAD_TOKEN = /\b(undefined|NaN|null)\b|\[object /;
const isUnknown = (e: EventRecord): boolean => e.low === null && e.mid === null && e.high === null;

check(corpus.errors.length === 0 && events.length > 0, `corpus parses: ${events.length.toString()} events`);

// --- counts ----------------------------------------------------------------
check(formatInt(0) === '0' && formatInt(1234567) === '1,234,567' && formatInt(-5) === '-5', 'formatInt groups thousands');
check(throws(() => formatInt(Number.NaN)) && throws(() => formatInt(1.5)) && throws(() => formatInt(Infinity)), 'formatInt refuses NaN, fractions, Infinity');

const fx = (low: number | null, mid: number | null, high: number | null): Pick<EventRecord, 'low' | 'mid' | 'high'> => ({ low, mid, high });
const golden: [Pick<EventRecord, 'low' | 'mid' | 'high'>, string][] = [
  [fx(2259, 3800, 16000), 'Deaths: 3,800 (central estimate). Range from 2,259 (low estimate) to 16,000 (high estimate).'],
  [fx(28, 28, 28), 'Deaths: 28 (central estimate). Low and high estimates are both 28.'],
  [fx(null, 500, null), 'Deaths: 500 (central estimate). No low estimate or high estimate is given in the sources.'],
  [fx(400, 500, null), 'Deaths: 500 (central estimate). Low estimate 400. No high estimate is given in the sources.'],
  [fx(null, 500, 600), 'Deaths: 500 (central estimate). High estimate 600. No low estimate is given in the sources.'],
  [fx(400, null, 600), 'Deaths: between 400 (low estimate) and 600 (high estimate). No central estimate is given in the sources.'],
  [fx(null, null, 600), 'Deaths: 600 (high estimate). No low estimate or central estimate is given in the sources.'],
  [fx(400, null, null), 'Deaths: 400 (low estimate). No central estimate or high estimate is given in the sources.'],
  [fx(null, null, null), COUNT_NOT_ESTABLISHED],
];
for (const [f, want] of golden) {
  const got = spokenCount(countFigures(f));
  check(got === want, `spoken ${JSON.stringify(f)} → "${got}"`);
}
check(COUNT_NOT_ESTABLISHED === 'Count not established in the sources.', 'D-020 wording is exact');
const vc = visualCount(countFigures(fx(25000, 30609, 35000)));
check(vc.headline === '30,609 dead' && vc.range === '25,000–35,000' && vc.rangeSpoken === 'from 25,000 to 35,000', 'visual count: headline, low–high range, spoken twin');
check(visualCount(countFigures(fx(null, null, 600))).headline === '600 dead (high estimate)', 'visual headline names a non-central basis');
check(yearsText({ startYear: 2017, endYear: 'present' }).spoken === '2017 to the present' && yearsText({ startYear: 1984, endYear: 1984 }).visual === '1984', 'years: present and single year');

// --- inline markup ---------------------------------------------------------
const segs = parseInline('forced *mita* labour, **Empty-pile treatment.** see `pfas-global`<br>next');
check(segs.map((s) => s.kind).join(',') === 'text,em,text,strong,text,code,break,text', 'inline: em, strong, code, break');
check(inlinePlainText('5 * 3 * 2 and *rose*') === '5 * 3 * 2 and rose', 'inline: lone asterisks stay literal');

// --- text equivalent, whole corpus -----------------------------------------
let bad = 0;
const fails: string[] = [];
const fail = (id: string, why: string): void => {
  bad++;
  if (fails.length < 12) fails.push(`${id}: ${why}`);
};
for (const e of events) {
  const t = textEquivalent(e);
  const sec = (id: string): string => t.sections.find((s) => s.id === id)?.text ?? '';
  if (t.title.length === 0 || t.text.length === 0) fail(e.id, 'empty text');
  if (BAD_TOKEN.test(t.text)) fail(e.id, `bad token in "${t.text.match(BAD_TOKEN)?.[0] ?? ''}"`);
  if (/\*\*|`|<br/i.test(t.text)) fail(e.id, 'markup left in text');
  for (const id of ['name', 'count', 'years', 'category', 'location', 'accomplices', 'sources']) if (!sec(id)) fail(e.id, `missing ${id}`);
  for (const a of e.accomplices) if (!sec('accomplices').includes(inlinePlainText(a.name))) fail(e.id, `accomplice not named: ${a.name}`);
  if (e.accomplices.length > 0 && !sec('accomplices').startsWith(`Accomplices (${e.accomplices.length.toString()})`)) fail(e.id, 'accomplice count');
  for (const s of e.sources) if (!sec('sources').includes(s)) fail(e.id, `source not named: ${s}`);
  if (!sec('category').includes(CATEGORY_NAMES[e.category])) fail(e.id, 'category name');
  if (!sec('years').includes(e.startYear.toString())) fail(e.id, 'start year');
  const count = sec('count');
  if (isUnknown(e)) {
    if (count !== COUNT_NOT_ESTABLISHED) fail(e.id, `unknown count reads "${count}"`);
  } else {
    for (const n of [e.low, e.mid, e.high]) if (n !== null && !count.includes(formatInt(n))) fail(e.id, `figure ${n.toString()} missing`);
    if (count.includes('–') || count.includes(COUNT_NOT_ESTABLISHED)) fail(e.id, 'counted event: dash or D-020 sentence in spoken count');
  }
  if (textEquivalent(structuredClone(e)).text !== t.text) fail(e.id, 'not deterministic');
}
for (const f of fails) console.log(`     ${f}`);
check(bad === 0, `text equivalent for all ${events.length.toString()} events: named accomplices and sources, no undefined/NaN/null, D-020 for unknowns`);
const nUnknown = events.filter(isUnknown).length;
const accTotal = events.reduce((n, e) => n + e.accomplices.length, 0);
const srcTotal = events.reduce((n, e) => n + e.sources.length, 0);
console.log(`info ${nUnknown.toString()} unknown-count events, ${accTotal.toString()} accomplices, ${srcTotal.toString()} source handles`);
check(CATEGORIES.every((c) => read('BODYCOUNT-schema.md').includes(`| \`${c}\` | ${CATEGORY_NAMES[c]} |`)), 'category names verbatim from the schema table');
const panama = events.find((e) => e.id === 'panama-canal');
if (panama) console.log(`info sample:\n${textEquivalent(panama).text.split('\n').map((l) => `     ${l}`).join('\n')}`);

// --- show as number --------------------------------------------------------
let numBad = 0;
for (const e of events) {
  const n = eventNumber(e);
  if (BAD_TOKEN.test(n.spoken + n.headline)) numBad++;
  if (isUnknown(e) ? n.headline !== COUNT_NOT_ESTABLISHED || n.status !== 'unknown' : !n.headline.includes(formatInt(n.central ?? -1))) numBad++;
}
check(numBad === 0, 'per-event number for every event (counted headline / D-020)');

const all = cumulativeNumber(events, events.map((e) => e.id));
const counted = events.filter((e) => !isUnknown(e));
const sumMid = counted.reduce((s, e) => s + (e.mid ?? e.high ?? e.low ?? 0), 0);
check(all.visited === events.length && all.counted.events + all.uncounted.events === events.length, 'cumulative: every event is counted or reported as uncounted');
check(all.counted.central === sumMid && Number.isSafeInteger(all.counted.central), `cumulative central ${formatInt(all.counted.central)} = independent sum, safe integer`);
check(all.uncounted.ids.join() === events.filter(isUnknown).map((e) => e.id).join(), 'uncounted events listed, not summed');
check(all.uncounted.names.every((n) => all.spoken.includes(n)), 'every uncounted event is named in the spoken total');
check(!BAD_TOKEN.test(all.spoken + all.lines.join()), 'cumulative text has no undefined/NaN/null');
if (all.counted.range) {
  const lo = counted.reduce((s, e) => s + (e.low ?? 0), 0);
  const hi = counted.reduce((s, e) => s + (e.high ?? 0), 0);
  check(all.counted.range.low === lo && all.counted.range.high === hi && lo <= all.counted.central && all.counted.central <= hi, 'range totals are sums of lows and highs, bracketing the central total');
} else check(all.counted.rangeIncomplete.length > 0, 'no range total only when an event lacks low or high');
console.log(`info whole corpus: ${all.spoken}`.slice(0, 400) + '…');

const unknownId = events.find(isUnknown)?.id;
const countedId = counted[0]?.id;
if (unknownId && countedId) {
  const v = cumulativeNumber(events, [countedId, unknownId, countedId, 'no-such-event']);
  check(v.visited === 2 && v.counted.events === 1 && v.uncounted.events === 1 && v.notInCorpus.join() === 'no-such-event', 'revisits count once; unknown ids reported, never counted');
  const only = cumulativeNumber(events, [unknownId]);
  check(only.counted.events === 0 && only.counted.range === null && !/\b0 dead\b/.test(only.spoken), 'only-uncounted visits never read as zero dead');
}
const synth = (id: string, low: number | null, mid: number | null, high: number | null): EventRecord => ({ ...events[0]!, id, name: id, low, mid, high });
const mixed = cumulativeNumber([synth('a', 1, 2, 3), synth('b', null, 10, null), synth('c', 5, null, 9)], ['a', 'b', 'c']);
check(mixed.counted.central === 2 + 10 + 9 && mixed.counted.range === null && mixed.counted.rangeIncomplete.join() === 'b' && mixed.counted.nonMidBasis.join() === 'c', 'partial figures: no range total, non-mid basis reported');

// --- corrections -----------------------------------------------------------
const ids = new Set(events.map((e) => e.id));
const real = parseCorrections(read('BODYCOUNT-corrections.md'), { knownIds: ids, today: '2026-11-03' });
check(real.errors.length === 0, `BODYCOUNT-corrections.md valid (${real.entries.length.toString()} entries)${real.errors.map((e) => `\n     line ${e.line.toString()}: ${e.message}`).join('')}`);
const table = (...rows: string[]): string => [`| ${CORRECTION_HEADER.join(' | ')} |`, '|---|---|---|---|---|---|---|', ...rows].join('\n');
const opts = { knownIds: ids, today: '2026-11-03' };
const good = parseCorrections(table(
  '| 2026-10-01 | `bhopal-1984` | mid | 3800 | 3900 | Example | src-a, src-b |',
  '| 2026-10-02 | — | site | old wording | new wording | Example | — |',
  '| 2026-10-03 | removed-event | row | (row) | — | Example | src-a |',
), opts);
check(good.errors.length === 0 && good.entries.length === 3 && good.entries[1]?.eventId === null && good.entries[2]?.after === null, 'corrections: valid event, site and row entries parse');
const badCases: [string, string][] = [
  ['| 2026-02-30 | bhopal-1984 | mid | 1 | 2 | r | s |', 'impossible date'],
  ['| 2027-01-01 | bhopal-1984 | mid | 1 | 2 | r | s |', 'future date'],
  ['| 2026-10-01 | not-an-event | mid | 1 | 2 | r | s |', 'unknown event id'],
  ['| 2026-10-01 | bhopal-1984 | site | 1 | 2 | r | s |', 'site row with an event id'],
  ['| 2026-10-01 | bhopal-1984 | colour | 1 | 2 | r | s |', 'unknown field'],
  ['| 2026-10-01 | bhopal-1984 | mid | 1 | 1 | r | s |', 'identical before and after'],
  ['| 2026-10-01 | bhopal-1984 | mid | 1 | 2 | — | s |', 'missing reason'],
  ['| 2026-10-01 | bhopal-1984 | mid | 1 | 2 | r | — |', 'missing sources'],
  ['| 2026-10-01 | bhopal-1984 | mid | 1 | 2 | r |', 'wrong column count'],
];
for (const [row, why] of badCases) check(parseCorrections(table(row), opts).errors.length > 0, `corrections reject: ${why}`);
check(parseCorrections(table('| 2026-10-02 | bhopal-1984 | mid | 1 | 2 | r | s |', '| 2026-10-01 | bhopal-1984 | mid | 2 | 3 | r | s |'), opts).errors.length > 0, 'corrections reject: out of date order');
check(parseCorrections('no table here', opts).errors.length > 0 && parseCorrections(`${table()}\n\n${table()}`, opts).errors.length > 0, 'corrections reject: zero or two tables');
check(isIsoDate('2024-02-29') && !isIsoDate('2023-02-29') && !isIsoDate('2026-1-01'), 'ISO date validation');

// --- methodology -----------------------------------------------------------
let quotes = 0;
let quoteBad = 0;
for (const s of METHODOLOGY_SECTIONS) {
  for (const b of s.blocks) {
    if (b.kind !== 'quote') continue;
    quotes++;
    if (!read(b.source).includes(b.text)) {
      quoteBad++;
      console.log(`     not verbatim in ${b.source}: "${b.text.slice(0, 80)}…"`);
    }
  }
}
check(quoteBad === 0, `all ${quotes.toString()} methodology quotes are verbatim in the cited repo docs`);
check(new Set(METHODOLOGY_SECTIONS.map((s) => s.id)).size === METHODOLOGY_SECTIONS.length && METHODOLOGY_SECTIONS.every((s) => s.blocks.length > 0), 'methodology sections: unique ids, none empty');
check(read('tasks/decisions.md').includes(COUNT_NOT_ESTABLISHED), 'D-020 sentence is verbatim in decisions.md');
check(hasTodoUser(CONTENT_NOTE), 'content note is a visible TODO-USER placeholder until the author writes it');
const todos = methodologyTodos();
console.log(`info ${todos.length.toString()} TODO-USER placeholders: ${todos.map((t) => t.section).join(', ')}`);

// --- presentation / reduced motion ----------------------------------------
check(resolvePresentation('auto', false) === 'animated' && resolvePresentation('auto', true) === 'still', 'auto follows prefers-reduced-motion');
check(resolvePresentation('number', false) === 'number' && resolvePresentation('animated', true) === 'animated' && resolvePresentation('still', false) === 'still', 'an explicit choice wins');
check(parsePresentationChoice(' Number ') === 'number' && parsePresentationChoice('bogus') === 'auto' && parsePresentationChoice(null) === 'auto', 'stored choice parsing is forgiving');
const still = motionBudget('still');
const num = motionBudget('number');
check(!still.simulate && !still.markerMotion && !still.cameraFlights && still.drawBodies && still.showNumber, 'still: settled bodies + count, nothing moves');
check(!num.simulate && !num.markerMotion && !num.drawBodies && num.showNumber, 'number: count only');
check(motionBudget('animated').markerMotion && !motionBudget('animated').showNumber, 'animated: full motion');
check(toggleNumber('auto') === 'number' && toggleNumber('number') === 'auto' && toggleNumber('still') === 'number', 'show-as-number toggle');

// --- globe keyboard camera (SC 2.1.1) --------------------------------------
{
  const FOV = 45;
  const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
  // A press pans a fixed share of the visible ground span, so it scales with altitude.
  const span = (alt: number): number => 2 * alt * Math.tan((FOV * Math.PI) / 360);
  const asMetres = (deg: number): number => (deg * Math.PI * WGS84_A) / 180;
  check([1_000, 10_000, 250_000].every((alt) => near(asMetres(keyPanDegrees(alt, FOV)), KEY_PAN_FRACTION * span(alt))), `pan step = ${KEY_PAN_FRACTION.toString()} of the visible ground span (1 km: ${asMetres(keyPanDegrees(1_000, FOV)).toFixed(0)} m per press)`);
  check(near(keyPanDegrees(2_000, FOV), 2 * keyPanDegrees(1_000, FOV)), 'pan step is proportional to altitude');
  check(keyPanDegrees(20_000_000, FOV) === KEY_PAN_MAX_DEG && keyPanDegrees(ORBIT_MAX_ALT, FOV) === KEY_PAN_MAX_DEG, `pan step capped at ${KEY_PAN_MAX_DEG.toString()}° from orbit`);
  const view = { lon: 77.41, lat: 23.26, altitude: 100_000, tilt: 0, heading: 0 };
  const press = (key: string, v = view, shift = false): ReturnType<typeof applyOrbitKey> => {
    const a = orbitKeyAction(key, shift);
    if (!a) throw new Error(`no action for ${key}`);
    return applyOrbitKey(v, a, FOV);
  };
  const step = keyPanDegrees(view.altitude, FOV);
  const up = press('ArrowUp');
  const right = press('ArrowRight');
  check(near(up.lat, view.lat + step) && up.lon === view.lon && up.altitude === view.altitude, 'heading 0: ArrowUp pans north by one step');
  check(press('ArrowDown').lat < view.lat && press('ArrowLeft').lon < view.lon, 'ArrowDown pans south, ArrowLeft west');
  check(near(right.lon, view.lon + step / Math.cos((view.lat * Math.PI) / 180)) && right.lat === view.lat, 'heading 0: ArrowRight pans east, widened by 1/cos(lat)');
  const turned = press('ArrowUp', { ...view, heading: Math.PI / 2 });
  check(near(turned.lon, right.lon) && near(turned.lat, view.lat, 1e-12), 'heading 90°: ArrowUp pans east (follows the screen)');
  check(near(press('+').altitude, view.altitude / KEY_ZOOM_FACTOR) && near(press('-').altitude, view.altitude * KEY_ZOOM_FACTOR), `+/- zoom by ${KEY_ZOOM_FACTOR.toString()}× per press`);
  check(near(press('=').altitude, press('+').altitude) && near(press('_').altitude, press('-').altitude), "'=' and '_' zoom too (unshifted + and shifted -)");
  check(press('+', { ...view, altitude: ORBIT_MIN_ALT }).altitude === ORBIT_MIN_ALT && press('-', { ...view, altitude: ORBIT_MAX_ALT }).altitude === ORBIT_MAX_ALT, 'zoom is clamped to the controller range');
  const pole = press('ArrowUp', { ...view, lat: 89.85, altitude: 5_000_000 });
  check(pole.lat === 89.9, 'lat clamps short of the pole');
  const wrapped = press('ArrowRight', { ...view, lon: 179.99, lat: 0 });
  const wrappedW = press('ArrowLeft', { ...view, lon: -179.99, lat: 0 });
  check(wrapped.lon >= -180 && wrapped.lon < -170 && wrappedW.lon <= 180 && wrappedW.lon > 170, 'lon wraps across the antimeridian both ways');
  check(['a', 'Enter', ' ', 'Tab', 'Escape', '1', 'PageUp'].every((k) => orbitKeyAction(k) === null), 'other keys (letters, Enter, Space, Tab, Escape, digits) are not taken');

  // Tilt and heading (Shift+arrows) and Home.
  const shift = (key: string, v = view): ReturnType<typeof applyOrbitKey> => press(key, v, true);
  const tilted = shift('ArrowUp');
  check(near(tilted.tilt, KEY_TILT_STEP) && tilted.lon === view.lon && tilted.lat === view.lat && tilted.altitude === view.altitude && tilted.heading === view.heading, `Shift+ArrowUp tilts ${((KEY_TILT_STEP * 180) / Math.PI).toFixed(0)}° toward the horizon and nothing else`);
  check(shift('ArrowDown').tilt === 0 && shift('ArrowUp', { ...view, tilt: ORBIT_MAX_TILT - 0.01 }).tilt === ORBIT_MAX_TILT, 'tilt is clamped between straight down and the controller limit');
  const turnedRight = shift('ArrowRight');
  check(near(turnedRight.heading, KEY_TURN_STEP) && near(shift('ArrowLeft').heading, -KEY_TURN_STEP) && turnedRight.lon === view.lon && turnedRight.tilt === view.tilt, `Shift+ArrowRight/Left turn the heading by ${((KEY_TURN_STEP * 180) / Math.PI).toFixed(0)}°`);
  let spun: ReturnType<typeof applyOrbitKey> = view;
  for (let i = 0; i < 24; i++) spun = shift('ArrowRight', spun);
  check(Math.abs(spun.heading) < 1e-9 && shift('ArrowRight', { ...view, heading: Math.PI - 0.01 }).heading < 0, 'heading wraps into [-180°, 180°); a full turn of presses comes back to north');
  check(near(press('+', view, true).altitude, press('+').altitude) && near(press('-', view, true).altitude, press('-').altitude), 'Shift does not change + and - (+ is itself shifted on most layouts)');
  const away = { lon: 10, lat: 20, altitude: 5_000, tilt: 0.7, heading: 1.2 };
  const home = press('Home', away);
  check(home.tilt === 0 && home.heading === 0 && home.lon === away.lon && home.lat === away.lat && home.altitude === away.altitude, 'Home faces north straight down, over the same point');
  check(press('ArrowUp', away).tilt === away.tilt && press('+', away).heading === away.heading, 'pan and zoom keep tilt and heading');

  const globe = { name: 'canvas' };
  const body = { name: 'body' };
  const html = { name: 'html' };
  const ev = (target: unknown, extra: Partial<Parameters<typeof globeOwnsKey>[0]> = {}): Parameters<typeof globeOwnsKey>[0] => ({
    target, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...extra,
  });
  const owns = (e: Parameters<typeof globeOwnsKey>[0]): boolean => globeOwnsKey(e, globe);
  check(owns(ev(globe)), 'the globe owns its keys while it has focus');
  check(!owns(ev(body)) && !owns(ev(html)), 'SC 2.1.4: with nothing focused (body or html target) no globe key fires');
  check(!owns(ev({ name: 'button' })) && !owns(ev({ name: 'source-card heading' })) && !owns(ev({ name: 'input' })), 'a focused control, card or field keeps its keys');
  check(!owns(ev(globe, { ctrlKey: true })) && !owns(ev(globe, { metaKey: true })) && !owns(ev(globe, { altKey: true })), 'modified presses are never taken (Ctrl/Cmd and +/- is browser zoom)');
  check(!owns(ev(globe, { isComposing: true })) && !owns(ev(globe, { defaultPrevented: true })), 'IME composition and handled events are left alone');
}

// --- site-index camera move (orbitFlight.ts) --------------------------------
{
  const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
  const at = { lon: 77.41, lat: 23.26, altitude: 20_000_000, tilt: 0.4, heading: 0.3 };
  const panama = { lon: -79.6, lat: 9.0 };
  const to = siteView(at, panama);
  check(to.lon === panama.lon && to.lat === panama.lat && to.tilt === 0 && to.heading === at.heading, 'a site pick ends straight down over the site, heading kept');
  check(siteView({ ...at, altitude: 1_000 }, panama).altitude === SITE_VIEW_MIN_ALT && siteView({ ...at, altitude: ORBIT_MAX_ALT }, panama).altitude === SITE_VIEW_MAX_ALT && siteView({ ...at, altitude: 8e6 }, panama).altitude === 8e6, `site altitude held within ${(SITE_VIEW_MIN_ALT / 1e3).toFixed(0)}-${(SITE_VIEW_MAX_ALT / 1e3).toFixed(0)} km, else kept`);
  const f = planFlight(at, to);
  check(f.duration > 0 && f.duration <= FLIGHT_MAX_S && FLIGHT_MAX_S < 5, `flight lasts ${f.duration.toFixed(2)} s (cap ${FLIGHT_MAX_S.toString()} s, under the SC 2.2.2 five seconds)`);
  const start = flightPose(f, 0).pose;
  const end = flightPose(f, f.duration);
  check(near(start.lon, at.lon) && near(start.lat, at.lat) && near(start.altitude, at.altitude) && start.tilt === at.tilt, 'the flight starts at the current view');
  check(end.done && end.pose.lon === to.lon && end.pose.lat === to.lat && end.pose.altitude === to.altitude && end.pose.tilt === 0 && flightPose(f, 99).done, 'it lands exactly on the site view');
  const mid = flightPose(f, f.duration / 2).pose;
  check(near(groundAngle(at, mid), groundAngle(mid, to)) && near(groundAngle(at, mid) + groundAngle(mid, to), groundAngle(at, to)), 'the ground point follows the great circle (midpoint halfway along it)');
  let steady = true;
  let last = -1;
  for (let i = 0; i <= 50; i++) {
    const a = groundAngle(at, flightPose(f, (f.duration * i) / 50).pose);
    if (a < last - 1e-12) steady = false;
    last = a;
  }
  check(steady, 'progress along the arc never turns back');
  const low = { lon: 10, lat: 50, altitude: 3_000_000, tilt: 0, heading: 0 };
  const far = planFlight(low, siteView(low, { lon: 150, lat: -30 }));
  check(near(flightPose(far, far.duration / 2).pose.altitude, far.peak) && far.peak > low.altitude, `a long hop climbs (peak ${(far.peak / 1e3).toFixed(0)} km at mid-flight)`);
  const short = planFlight(low, siteView(low, { lon: 10.5, lat: 50 }));
  const shortAlt = Array.from({ length: 21 }, (_, i) => flightPose(short, (short.duration * i) / 20).pose.altitude);
  check(short.peak === low.altitude && shortAlt.every((a) => near(a, low.altitude)), 'a short hop at the same altitude does not climb');
  const wrap = planFlight({ ...low, lon: 170, lat: 0 }, siteView(low, { lon: -170, lat: 0 }));
  check(Math.abs(Math.abs(flightPose(wrap, wrap.duration / 2).pose.lon) - 180) < 1e-6, 'a hop across the antimeridian goes the short way (through 180°)');
  const anti = planFlight({ ...low, lon: 0, lat: 0 }, siteView(low, { lon: 180, lat: 0 }));
  check(Array.from({ length: 11 }, (_, i) => flightPose(anti, (anti.duration * i) / 10).pose).every((p) => Number.isFinite(p.lon) && Number.isFinite(p.lat) && Number.isFinite(p.altitude)), 'antipodal hops stay finite');
  const turned = planFlight({ ...low, heading: 3 }, { ...low, heading: -3 });
  check(Math.abs(flightPose(turned, turned.duration / 2).pose.heading) > 3, 'heading takes the short way round');
}

if (failures > 0) {
  console.log(`${failures.toString()} failure(s)`);
  process.exit(1);
}
console.log('journalism + accessibility data layer verified');
