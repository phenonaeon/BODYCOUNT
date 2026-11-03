// Journalism + accessibility data layer test (M2), run on the real corpus.
// Covers the pure modules: counts, inline markup, text equivalents, "show as
// number" figures, corrections validation, methodology quotes, presentation
// (reduced-motion) resolution, and the globe's keyboard rules (orbitKeys.ts).
// The controls' methodology link, the methodology route (D-023) and the
// methodology page's structure run on a minimal fake DOM (fakeDom.mts); the
// other DOM modules, and all look, focus and reflow, need a browser.
// Usage: npm run ui:journalism

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyOrbitKey,
  globeOwnsKey,
  KEY_PAN_FRACTION,
  KEY_PAN_MAX_DEG,
  KEY_ZOOM_FACTOR,
  keyPanDegrees,
  ORBIT_MAX_ALT,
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
import { mountJournalismControls, type ControlsOptions } from '../../src/ui/controls.ts';
import { renderCorrectionsLog, renderMethodology } from '../../src/ui/methodology.ts';
import { METHODOLOGY_PAGE, methodologyHref } from '../../src/pages/methodology/route.ts';
import viteConfig from '../../vite.config.ts';
import { installFakeDom, type FakeElement } from './fakeDom.mts';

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
  const view = { lon: 77.41, lat: 23.26, altitude: 100_000, heading: 0 };
  const press = (key: string, v = view): ReturnType<typeof applyOrbitKey> => {
    const a = orbitKeyAction(key);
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

  const globe = { name: 'canvas' };
  const body = { name: 'body' };
  const html = { name: 'html' };
  const ev = (target: unknown, extra: Partial<Parameters<typeof globeOwnsKey>[0]> = {}): Parameters<typeof globeOwnsKey>[0] => ({
    target, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...extra,
  });
  const owns = (e: Parameters<typeof globeOwnsKey>[0]): boolean => globeOwnsKey(e, globe, [body, html]);
  check(owns(ev(globe)) && owns(ev(body)) && owns(ev(html)), 'the globe owns keys when it or nothing has focus');
  check(!owns(ev({ name: 'button' })) && !owns(ev({ name: 'source-card heading' })) && !owns(ev({ name: 'input' })), 'a focused control, card or field keeps its keys');
  check(!owns(ev(globe, { ctrlKey: true })) && !owns(ev(globe, { metaKey: true })) && !owns(ev(globe, { altKey: true })), 'modified presses are never taken (Ctrl/Cmd and +/- is browser zoom)');
  check(!owns(ev(globe, { isComposing: true })) && !owns(ev(globe, { defaultPrevented: true })), 'IME composition and handled events are left alone');
}

// --- methodology route + controls link (D-023), on a fake DOM --------------
{
  check(methodologyHref() === '/src/pages/methodology/index.html' && methodologyHref('/bodycount/') === '/bodycount/src/pages/methodology/index.html', 'methodologyHref joins the deployment base and the page path');
  check(throws(() => methodologyHref('./')) && throws(() => methodologyHref('')) && throws(() => methodologyHref('/sub')), 'methodologyHref refuses a relative or unterminated base');
  const page = read(METHODOLOGY_PAGE);
  check(page.includes('src="./main.ts"') && page.includes('id="main"') && page.includes('href="#main"'), `${METHODOLOGY_PAGE} exists, loads main.ts, and has a skip link to #main`);
  const input = (viteConfig as { build?: { rollupOptions?: { input?: Record<string, string> } } }).build?.rollupOptions?.input ?? {};
  const inputs = Object.values(input).map((f) => f.replaceAll('\\', '/'));
  check(inputs.length === 2 && inputs.some((f) => f.endsWith(`/${METHODOLOGY_PAGE}`)) && inputs.some((f) => f.endsWith('/index.html') && !f.includes('/src/')) && inputs.every((f) => existsSync(f)), 'vite build inputs: the app entry and the methodology page, both on disk');

  const noop = (): void => undefined;
  const base: ControlsOptions = { onPauseChange: noop, onExit: noop, onPresentationChange: noop };
  const mount = (opts: Partial<ControlsOptions>): { parent: FakeElement; root: FakeElement } => {
    const doc = installFakeDom();
    const handle = mountJournalismControls(doc.body as unknown as HTMLElement, { ...base, ...opts });
    return { parent: doc.body, root: handle.element as unknown as FakeElement };
  };
  const barOf = (root: FakeElement): FakeElement | undefined => root.findAll((e) => e.getAttribute('role') === 'group')[0];
  const labels = (bar: FakeElement | undefined): string[] => (bar?.children ?? []).map((c) => `${c.tagName}:${c.textContent}`);

  const plain = mount({});
  check(labels(barOf(plain.root)).join('|') === 'BUTTON:Pause|BUTTON:Show as number|BUTTON:Exit' && plain.root.byTag('a').length === 0, 'controls without methodologyHref: the same three buttons, no link (backward-compatible)');
  const href = methodologyHref();
  const linked = mount({ methodologyHref: href, exitLabel: 'Exit to orbit' });
  const bar = barOf(linked.root);
  const link = bar?.children[3];
  check(labels(bar).join('|') === 'BUTTON:Pause|BUTTON:Show as number|BUTTON:Exit to orbit|A:Methodology', 'methodologyHref adds a "Methodology" link after the buttons');
  check(link?.getAttribute('href') === href && !link.hasAttribute('target') && !link.hasAttribute('role'), 'the link is a plain same-tab <a href> to the page (navigation, not a button)');
  check(linked.parent.firstElementChild === linked.root && linked.root.firstElementChild?.tagName === 'ASIDE', 'content note still comes first in reading order');
  check(throws(() => mount({ methodologyHref: '' })) && throws(() => mount({ methodologyHref: '  ' })), 'an empty methodologyHref is a wiring error');

  // Page structure, as renderMethodology builds it on the page.
  const doc = installFakeDom();
  const main = doc.createElement('main');
  doc.body.appendChild(main);
  renderMethodology(main as unknown as HTMLElement, { corrections: [], events, publishable: false });
  const navs = main.byTag('nav');
  const sectionIds = main.byTag('section').map((e) => e.id);
  const tocTargets = (navs[0]?.byTag('a') ?? []).map((a) => a.href.slice(1));
  check(main.byTag('h1').length === 1 && navs.length === 1 && navs[0]?.getAttribute('aria-label') === 'On this page', 'page: one h1 and one labelled ToC nav');
  check(tocTargets.length === sectionIds.length && tocTargets.every((id, i) => id === sectionIds[i]), `page: ${tocTargets.length.toString()} ToC links, each to a section in order (incl. the corrections log)`);
  check(main.findAll((e) => e.className === 'bc-todo-user').length === methodologyTodos().length, 'page (publishable: false): every TODO-USER placeholder is shown');
  check(main.byTag('table').length === 0 && main.textContent.includes('No corrections have been published.'), 'page: the empty log says so rather than showing an empty table');
  check(throws(() => renderMethodology(main as unknown as HTMLElement, { publishable: true })), 'page: publishable: true refuses while placeholders remain');

  const [first] = events;
  if (!first) throw new Error('corpus is empty');
  const entries: Parameters<typeof renderCorrectionsLog>[0] = [
    { date: '2026-01-02', eventId: first.id, field: 'mid', before: '10', after: '12', reason: 'r1', sources: ['s1'], line: 1 },
    { date: '2026-02-03', eventId: 'gone-id', field: 'row', before: 'x', after: null, reason: 'r2', sources: [], line: 2 },
  ];
  const log = renderCorrectionsLog(entries, events) as unknown as FakeElement;
  const region = log.findAll((e) => e.getAttribute('role') === 'region')[0];
  const caption = log.byTag('caption')[0];
  const ths = log.byTag('th');
  const rows = log.byTag('tbody')[0]?.byTag('tr') ?? [];
  check(caption?.textContent === '2 corrections, newest first' && region?.getAttribute('aria-labelledby') === caption.id && region.getAttribute('tabindex') === '0', 'log table: captioned, inside a focusable scroll region named by the caption');
  check(ths.length === 7 && ths.every((th) => th.scope === 'col'), 'log table: seven column headers, scope="col"');
  const cells = rows.map((r) => r.children.map((c) => c.textContent));
  check(cells[0]?.slice(0, 5).join('|') === '2026-02-03|gone-id (no longer in the corpus)|row|x|(empty)' && cells[1]?.[1] === inlinePlainText(first.name), 'log table: newest first, withdrawn ids and empty values labelled, event names shown');
}

if (failures > 0) {
  console.log(`${failures.toString()} failure(s)`);
  process.exit(1);
}
console.log('journalism + accessibility data layer verified');
