// M1 thread logic test (todo M1 exit): the journey state machine, the
// witness completion rule, the ring commit, the per-phase perf log and the
// URL params, on the real corpus, without a browser.
// Usage: node tools/app/journey.mts   (the camera flights: tools/app/descent.mts)

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCorpus } from '../../src/data/parse.ts';
import { eventCount } from '../../src/scenes/earth/placement.ts';
import { planEmission } from '../../src/scenes/witness/emission.ts';
import { INITIAL_COMPLETION, witnessCompletion, type CompletionInput } from '../../src/scenes/witness/completion.ts';
import {
  JOURNEY_DEFAULTS, bodiesDrawn, cameraLeg, groundLook, initialJourney, journeyRun, journeyStep, numberShown, simulating, userCamera,
  type JourneyEffect, type JourneyInput, type JourneyModel, type Phase,
} from '../../src/app/journey.ts';
import { TRANSFER_DEFAULTS, TRANSFER_TIME_SCALE, planCommit, ringLayoutFor, ringOrbitFor, ringOrder } from '../../src/app/ringPlan.ts';
import { createPerfLog, percentile } from '../../src/app/perfLog.ts';
import { DEFAULT_EVENT, parseAppParams } from '../../src/app/params.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const corpus = parseCorpus(
  readFileSync(join(root, 'BODYCOUNT-taxonomy.md'), 'utf8'),
  readFileSync(join(root, 'BODYCOUNT-timeline.md'), 'utf8'),
);

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const info = (what: string): void => console.log(`info ${what}`);

const events = corpus.events;
const bhopal = events.find((e) => e.id === DEFAULT_EVENT);
if (bhopal === undefined) {
  console.log('FAIL bhopal-1984 missing from the corpus');
  process.exit(1);
}
const counted = (id: string): boolean => {
  const e = events.find((x) => x.id === id);
  return e !== undefined && eventCount(e) !== null;
};
const uncountedEvent = events.find((e) => eventCount(e) === null);
const otherCounted = events.find((e) => e.id !== DEFAULT_EVENT && eventCount(e) !== null);
check(uncountedEvent !== undefined && otherCounted !== undefined, `corpus has an uncounted event (${uncountedEvent?.id ?? '-'}) and a second counted one (${otherCounted?.id ?? '-'})`);
const UNCOUNTED = uncountedEvent?.id ?? 'none';
const OTHER = otherCounted?.id ?? 'none';

const select = (event: string): JourneyInput => ({ type: 'select', event, counted: counted(event) });
const tick = (dt: number): JourneyInput => ({ type: 'tick', dt });
/** Ticks at 60 Hz for `seconds`. */
const ticks = (seconds: number): JourneyInput[] => Array.from({ length: Math.ceil(seconds * 60) }, () => tick(1 / 60));
const phasesOf = (fx: readonly JourneyEffect[]): Phase[] => fx.flatMap((e) => (e.kind === 'phase' ? [e.to] : []));
const count = (fx: readonly JourneyEffect[], pred: (e: JourneyEffect) => boolean): number => fx.filter(pred).length;
const stageCreates = (fx: readonly JourneyEffect[]): number => count(fx, (e) => e.kind === 'stage' && e.op === 'create');
const stageDisposes = (fx: readonly JourneyEffect[]): number => count(fx, (e) => e.kind === 'stage' && e.op === 'dispose');
const C = JOURNEY_DEFAULTS;

// ---------------------------------------------------------------------------
console.log('\n# counted vs uncounted agree with the witness plan (D-020)');
{
  let agree = 0;
  for (const e of events) {
    const plan = planEmission(e, corpus.rows);
    if ((plan.kind === 'counted') === (eventCount(e) !== null)) agree++;
  }
  check(agree === events.length, `every event: journey 'counted' (eventCount) matches planEmission kind (${agree}/${events.length})`);
  const uncounted = events.filter((e) => eventCount(e) === null).length;
  info(`${uncounted} uncounted events take the card + quiver + note path, no witness sequence`);
  const plan = planEmission(bhopal, corpus.rows);
  check(plan.kind === 'counted' && plan.bodies.length === 489 && plan.deathsPerBody === 41, `Bhopal witness: 489 bodies at 1 body = 41 deaths (got ${plan.kind === 'counted' ? `${plan.bodies.length} at ${plan.deathsPerBody}` : plan.kind})`);
}

// ---------------------------------------------------------------------------
console.log('\n# the M1 thread: orbit → tombstone → ground → pile → ring → orbit');
let afterThread: JourneyModel = initialJourney();
{
  const steps: JourneyInput[] = [
    select(DEFAULT_EVENT),
    ...ticks(1),
    { type: 'stageReady' },
    ...ticks(C.approachS + C.descendS),
    { type: 'play' },
    ...ticks(30),
    { type: 'witnessDone' },
    ...ticks(C.aftermathS + 0.1),
    ...ticks(2),
    { type: 'transferDone' },
    ...ticks(C.transferS + C.ascendS + 0.5),
  ];
  const run = journeyRun(initialJourney(), steps);
  const phases = phasesOf(run.effects);
  const want: Phase[] = ['approach', 'descend', 'ground', 'witness', 'aftermath', 'transfer', 'ascend', 'orbit'];
  check(JSON.stringify(phases) === JSON.stringify(want), `phases in order: ${phases.join(' → ')}`);
  const m = run.model;
  check(m.phase === 'orbit' && m.event === null && !m.stage, 'ends in orbit, no event selected, no stage');
  check(JSON.stringify(m.visited) === JSON.stringify([DEFAULT_EVENT]) && JSON.stringify(m.ringed) === JSON.stringify([DEFAULT_EVENT]), 'Bhopal visited once and in the ring once');
  check(stageCreates(run.effects) === 1 && stageDisposes(run.effects) === 1, 'stage created once (on select) and disposed once (on ascent)');
  check(count(run.effects, (e) => e.kind === 'transfer') === 1 && count(run.effects, (e) => e.kind === 'ring') === 0, 'the ring commit is the transfer (with its visual), never a bare commit');
  const legs = run.effects.flatMap((e) => (e.kind === 'flight' ? [e.leg] : []));
  check(JSON.stringify(legs) === JSON.stringify(['approach', 'descend', 'transfer', 'ascend']), `camera legs: ${legs.join(', ')}`);
  check(count(run.effects, (e) => e.kind === 'witness' && e.op === 'start') === 1, 'emission started once, by Play');
  const pausedFx = run.effects.flatMap((e) => (e.kind === 'paused' ? [e.paused] : []));
  check(pausedFx[0] === true && pausedFx[1] === false, 'landing sets the control to Play; Play releases it');
  const cards = run.effects.flatMap((e) => (e.kind === 'card' ? [e.event] : []));
  check(cards[0] === DEFAULT_EVENT && cards.at(-1) === null, 'the source card opens on select and closes on the way up');
  afterThread = m;
}

console.log('\n# landing waits for the stage');
{
  let r = journeyRun(initialJourney(), [select(DEFAULT_EVENT), ...ticks(C.approachS + C.descendS + 5)]);
  check(r.model.phase === 'descend', `no stage yet: holds at the end of the descent (${r.model.phase})`);
  r = journeyRun(r.model, [{ type: 'stageReady' }]);
  check(r.model.phase === 'ground' && r.model.paused, 'stage ready: lands on the ground, waiting on Play');
  r = journeyRun(r.model, ticks(20));
  check(r.model.phase === 'ground', 'the ground waits for Play (no timer moves it on)');
  r = journeyRun(r.model, [{ type: 'skip' }]);
  check(r.model.phase === 'ground', 'skip on the ground does not press Play');
  r = journeyRun(r.model, [{ type: 'pause' }]);
  check(r.model.phase === 'ground' && r.model.paused, 'Pause on the ground keeps waiting');
}

console.log('\n# pause freezes every clock');
{
  let r = journeyRun(initialJourney(), [select(DEFAULT_EVENT), ...ticks(1), { type: 'pause' }]);
  const t = r.model.t;
  r = journeyRun(r.model, ticks(50));
  check(r.model.phase === 'approach' && r.model.t === t, `paused in the approach: t stays ${t.toFixed(3)} s`);
  check(cameraLeg(r.model)?.progress === t / C.approachS, 'camera progress held');
  r = journeyRun(r.model, [{ type: 'play' }, ...ticks(1)]);
  check(r.model.t > t, 'Play resumes the clock');
  check(!journeyStep(r.model, { type: 'tick', dt: Number.NaN }).effects.length && journeyStep(r.model, { type: 'tick', dt: Number.NaN }).model.t === r.model.t, 'a NaN tick changes nothing');
}

console.log('\n# Exit is reachable from every phase');
{
  // Drivers that reach each phase from orbit.
  const reach: Record<string, JourneyInput[]> = {
    approach: [select(DEFAULT_EVENT), ...ticks(1)],
    descend: [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + 1)],
    ground: [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1)],
    witness: [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, ...ticks(3)],
    aftermath: [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, { type: 'witnessDone' }, ...ticks(1)],
    transfer: [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, { type: 'witnessDone' }, ...ticks(C.aftermathS + 1)],
    unknown: [select(UNCOUNTED), ...ticks(C.approachS + 1)],
    'paused witness': [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, ...ticks(3), { type: 'pause' }],
  };
  for (const [name, inputs] of Object.entries(reach)) {
    const at = journeyRun(initialJourney(), inputs);
    const expected = name === 'paused witness' ? 'witness' : name;
    const out = journeyRun(at.model, [{ type: 'exit' }, ...ticks(C.transferS + C.transferWaitS + C.ascendS + 1)]);
    const all = [...at.effects, ...out.effects];
    const ringFx = out.effects.filter((e) => e.kind === 'ring' || e.kind === 'transfer');
    const withVisual = name === 'aftermath' || name === 'transfer';
    check(
      at.model.phase === expected && out.model.phase === 'orbit' && !out.model.stage && stageCreates(all) === stageDisposes(all) &&
        out.model.ringed.length === 1 && out.model.visited.length === 1,
      `exit from ${name}: back in orbit, stage gone, the event in the ring once`,
    );
    if (name !== 'transfer' && name !== 'unknown') {
      check(ringFx.length === 1 && ringFx[0]?.kind === (withVisual ? 'transfer' : 'ring'), `  ${name}: ${withVisual ? 'the transfer still plays (the witness is done)' : 'the dead join the ring with no transfer visual'}`);
    }
  }
  const orbitCard = journeyRun(initialJourney(), [select(UNCOUNTED), ...ticks(C.approachS + C.ascendS + 1), { type: 'exit' }, ...ticks(C.ascendS + 1)]);
  check(orbitCard.model.phase === 'orbit', 'uncounted site: Exit flies back up');
  const deselect = journeyRun(afterThread, [{ type: 'exit' }]);
  check(deselect.effects.length === 0 && deselect.model.phase === 'orbit', 'Exit in orbit with nothing open does nothing');
}

console.log('\n# uncounted events: card + quiver + note only (D-020, witness-design Q4 (a))');
{
  const r = journeyRun(initialJourney(), [select(UNCOUNTED), ...ticks(C.approachS + 1), { type: 'play' }, { type: 'witnessDone' }, ...ticks(30)]);
  check(r.model.phase === 'unknown', `stays at the site's aerial view (${r.model.phase}), whatever is pressed`);
  check(stageCreates(r.effects) === 0 && count(r.effects, (e) => e.kind === 'witness') === 0, 'no stage, no emission');
  check(count(r.effects, (e) => e.kind === 'ring') === 1 && count(r.effects, (e) => e.kind === 'transfer') === 0, 'listed by the ring at once, nothing flies');
  check(userCamera(r.model) && cameraLeg(r.model) === null, 'the globe camera is the user\'s once the approach lands');
  const flying = journeyRun(initialJourney(), [select(UNCOUNTED), ...ticks(1)]);
  check(!userCamera(flying.model) && cameraLeg(flying.model)?.leg === 'approach', 'during the approach the flight owns the camera');
  const ord = ringOrder(events, r.model.ringed);
  check(ord.length === 1 && events[ord[0] ?? -1]?.id === UNCOUNTED, 'ring order resolves the id');
}

console.log('\n# reduced motion: straight to the number (ui/motion.ts)');
{
  for (const mode of ['still', 'number'] as const) {
    const r = journeyRun(initialJourney(mode), [select(DEFAULT_EVENT), ...ticks(20)]);
    check(r.model.phase === 'number' && numberShown(r.model), `${mode}: select → number view`);
    check(count(r.effects, (e) => e.kind === 'flight') === 0 && count(r.effects, (e) => e.kind === 'cut') === 1, `${mode}: a cut, no camera flight`);
    check(stageCreates(r.effects) === 0 && count(r.effects, (e) => e.kind === 'ring') === 1, `${mode}: no stage; the dead join the ring at once`);
    check(bodiesDrawn(r.model) === (mode === 'still'), `${mode}: bodies ${mode === 'still' ? 'drawn' : 'hidden'}`);
    const out = journeyRun(r.model, [{ type: 'exit' }]);
    check(out.model.phase === 'orbit' && phasesOf(out.effects).join() === 'orbit' && count(out.effects, (e) => e.kind === 'cut' && e.to === 'orbit') === 1, `${mode}: Exit cuts to orbit`);
  }
  const u = journeyRun(initialJourney('still'), [select(UNCOUNTED)]);
  check(u.model.phase === 'unknown' && count(u.effects, (e) => e.kind === 'cut') === 1, 'still mode, uncounted: a cut to the site, the note');
}

console.log('\n# changing mode mid-sequence');
{
  const witness = journeyRun(initialJourney(), [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, ...ticks(3)]);
  let r = journeyRun(witness.model, [{ type: 'mode', mode: 'still' }]);
  check(r.model.phase === 'number' && r.model.stage && stageDisposes(r.effects) === 0 && !simulating(r.model) && groundLook(r.model), 'witness → still: the stage is held, not stepped, number shown');
  r = journeyRun(r.model, [{ type: 'mode', mode: 'number' }]);
  check(r.model.phase === 'number' && !bodiesDrawn(r.model), 'still → number: bodies hidden');
  r = journeyRun(r.model, [{ type: 'mode', mode: 'animated' }]);
  check(r.model.phase === 'witness' && r.model.paused && !simulating(r.model), 'back to animated: the witness resumes, paused');
  r = journeyRun(r.model, [{ type: 'play' }]);
  check(simulating(r.model), 'Play: stepping again');
  const approach = journeyRun(initialJourney(), [select(DEFAULT_EVENT), ...ticks(1), { type: 'mode', mode: 'still' }]);
  check(approach.model.phase === 'number' && !approach.model.stage && approach.model.ringed.includes(DEFAULT_EVENT), 'approach → still: stage dropped, the site shown as a number, the dead in the ring');
  const back = journeyRun(approach.model, [{ type: 'mode', mode: 'animated' }]);
  check(back.model.phase === 'approach' && stageCreates(back.effects) === 1, 'back to animated: the approach starts over with a new stage');
  const up = journeyRun(witness.model, [{ type: 'exit' }, ...ticks(1), { type: 'mode', mode: 'number' }]);
  check(up.model.phase === 'orbit' && count(up.effects, (e) => e.kind === 'cut' && e.to === 'orbit') === 1, 'ascending → number: cut to orbit');
}

console.log('\n# another site from mid-sequence, and a revisit');
{
  const witness = journeyRun(initialJourney(), [select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, ...ticks(3)]);
  const r = journeyRun(witness.model, [select(OTHER)]);
  check(r.model.phase === 'approach' && r.model.event === OTHER, `selecting ${OTHER} from the witness: approach to it`);
  check(stageDisposes(r.effects) === 1 && stageCreates(r.effects) === 1, 'old stage disposed, new one created');
  check(JSON.stringify(r.model.ringed) === JSON.stringify([DEFAULT_EVENT]) && JSON.stringify(r.model.visited) === JSON.stringify([DEFAULT_EVENT, OTHER]), 'the left event joins the ring; both visited');
  const same = journeyRun(witness.model, [select(DEFAULT_EVENT)]);
  check(same.effects.length === 0, 'selecting the current event again does nothing');
  const revisit = journeyRun(afterThread, [
    select(DEFAULT_EVENT), { type: 'stageReady' }, ...ticks(C.approachS + C.descendS + 0.1), { type: 'play' }, { type: 'witnessDone' }, ...ticks(C.aftermathS + C.transferS + C.ascendS + 1),
  ]);
  check(revisit.model.phase === 'orbit' && count(revisit.effects, (e) => e.kind === 'transfer' || e.kind === 'ring') === 0, 'a revisit replays the witness; nothing joins the ring twice');
  check(revisit.model.visited.length === 1 && revisit.model.ringed.length === 1, 'visited and ringed stay unique');
}

console.log('\n# skip');
{
  let r = journeyRun(initialJourney(), [select(DEFAULT_EVENT), { type: 'stageReady' }, { type: 'skip' }]);
  check(r.model.phase === 'descend', 'skip in the approach: straight to the descent');
  r = journeyRun(r.model, [{ type: 'skip' }]);
  check(r.model.phase === 'ground', 'skip in the descent (stage ready): lands');
  r = journeyRun(r.model, [{ type: 'play' }, { type: 'skip' }]);
  check(r.model.phase === 'aftermath' && r.model.witnessed && count(r.effects, (e) => e.kind === 'witness' && e.op === 'end') === 1, 'skip in the witness: emission ends, aftermath');
  r = journeyRun(r.model, [{ type: 'skip' }, { type: 'skip' }, { type: 'skip' }]);
  check(r.model.phase === 'orbit' && r.model.ringed.includes(DEFAULT_EVENT), 'skip through aftermath, transfer and ascent: orbit');
}

console.log('\n# a stage that fails to load');
{
  const r = journeyRun(initialJourney(), [select(DEFAULT_EVENT), ...ticks(2), { type: 'stageFailed', reason: 'no adapter' }]);
  check(r.model.phase === 'number' && r.model.failure === 'no adapter' && !r.model.stage, 'falls back to the number, with the reason');
  check(count(r.effects, (e) => e.kind === 'ring') === 1, 'the dead still join the ring');
  const back = journeyRun(r.model, [{ type: 'mode', mode: 'still' }, { type: 'mode', mode: 'animated' }]);
  check(back.model.phase === 'number', 'no retry loop: stays a number');
}

console.log('\n# fuzz: invariants under random input');
{
  let seed = 12345;
  const rand = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
  const ids = [DEFAULT_EVENT, OTHER, UNCOUNTED];
  const modes = ['animated', 'animated', 'still', 'number'] as const;
  let bad = 0;
  let stuck = 0;
  const phasesSeen = new Set<Phase>();
  for (let run = 0; run < 200; run++) {
    let m = initialJourney();
    let live = 0;
    for (let i = 0; i < 120; i++) {
      const r = rand();
      const input: JourneyInput =
        r < 0.35 ? tick(rand() * 3) :
        r < 0.45 ? select(pick(ids)) :
        r < 0.52 ? { type: 'play' } :
        r < 0.57 ? { type: 'pause' } :
        r < 0.62 ? { type: 'exit' } :
        r < 0.67 ? { type: 'skip' } :
        r < 0.72 ? { type: 'mode', mode: pick(modes) } :
        r < 0.8 ? { type: 'stageReady' } :
        r < 0.82 ? { type: 'stageFailed', reason: 'fuzz' } :
        r < 0.9 ? { type: 'witnessDone' } :
        r < 0.97 ? { type: 'transferDone' } : { type: 'deselect' };
      const t = journeyStep(m, input);
      live += stageCreates(t.effects) - stageDisposes(t.effects);
      m = t.model;
      phasesSeen.add(m.phase);
      const uniq = (xs: readonly string[]): boolean => new Set(xs).size === xs.length;
      if (live !== (m.stage ? 1 : 0) || !uniq(m.visited) || !uniq(m.ringed) || !m.ringed.every((x) => m.visited.includes(x)) ||
          (simulating(m) && !m.stage) || (m.event === null && m.phase !== 'orbit') || !(m.t >= 0)) bad++;
    }
    // From anywhere: Exit, Play (to un-pause), the scene signals and time always get home.
    const home = journeyRun(m, [{ type: 'exit' }, { type: 'play' }, { type: 'transferDone' }, ...ticks(C.aftermathS + C.transferS + C.transferWaitS + C.ascendS + 2), { type: 'exit' }, ...ticks(C.ascendS + 1)]);
    live += stageCreates(home.effects) - stageDisposes(home.effects);
    if (home.model.phase !== 'orbit' || home.model.stage || live !== 0) stuck++;
  }
  check(bad === 0, `200 random runs × 120 inputs: stage effects balance, visited/ringed unique, ringed ⊆ visited, no orphan phase (${bad} violations)`);
  check(stuck === 0, `every random state gets back to orbit with no stage left (${stuck} stuck)`);
  info(`phases reached: ${[...phasesSeen].sort().join(', ')}`);
}

// ---------------------------------------------------------------------------
console.log('\n# witness completion (scenes/witness/completion.ts)');
{
  const base: CompletionInput = { simTime: 100, bodies: 489, released: 489, promoted: 489, frozen: 489, freezeOn: true, maxPileSpeed: 0.02, lastReleaseS: 128 };
  check(witnessCompletion(base, INITIAL_COMPLETION).done, 'freeze on: all released, promoted, frozen → done');
  check(!witnessCompletion({ ...base, frozen: 488 }, INITIAL_COMPLETION).done, 'one ragdoll not frozen → not done');
  check(!witnessCompletion({ ...base, promoted: 480 }, INITIAL_COMPLETION).done, 'heroes still in flight → not done');
  check(!witnessCompletion({ ...base, released: 400, promoted: 400, frozen: 400 }, INITIAL_COMPLETION).done, 'bodies still to release → not done');
  const ended = witnessCompletion({ ...base, bodies: 300, released: 300, promoted: 300, frozen: 300 }, INITIAL_COMPLETION);
  check(ended.done && !ended.timedOut, 'emission ended early (skip): what was released is the run');
  const late = witnessCompletion({ ...base, frozen: 10, simTime: 128 + 121 }, INITIAL_COMPLETION);
  check(late.done && late.timedOut, 'restless pile 120 s after the last release → done, flagged timed out');
  let st = INITIAL_COMPLETION;
  const off = { ...base, freezeOn: false, frozen: 0 };
  let v = witnessCompletion({ ...off, simTime: 100 }, st);
  st = v.state;
  check(!v.done && st.calmSince === 100, 'freeze off: calm starts the hold');
  v = witnessCompletion({ ...off, simTime: 104 }, st);
  check(!v.done, '  4 s calm: not yet');
  v = witnessCompletion({ ...off, simTime: 105.01 }, v.state);
  check(v.done, '  5 s calm: done');
  v = witnessCompletion({ ...off, simTime: 106, maxPileSpeed: 0.5 }, v.state);
  check(!v.done && v.state.calmSince === null, '  a stir resets the hold');
}

console.log('\n# ring commit (app/ringPlan.ts)');
{
  check(ringOrbitFor(events, [], 'site') === null, 'no ring before anything counted is committed');
  check(ringOrbitFor(events, [UNCOUNTED], 'site') === null, 'an uncounted commit fixes no plane');
  const layout = ringLayoutFor(events, [UNCOUNTED, DEFAULT_EVENT], 'site');
  check(layout !== null && Math.abs((layout.orbit.inclination * 180) / Math.PI - 23.1) < 0.1, `plane over Bhopal: inclination ${layout ? ((layout.orbit.inclination * 180) / Math.PI).toFixed(2) : '-'}°`);
  if (layout) {
    const t0 = 50;
    const c = planCommit(layout, events, afterThread.ringed, t0, true);
    const n = eventCount(bhopal) ?? -1;
    check(c.alloc.total === n && c.alloc.contributions.length === 1, `Bhopal's ${n.toLocaleString('en-US')} deaths take ${c.alloc.total.toLocaleString('en-US')} slots, 1:1`);
    check(c.flights.length === Math.min(TRANSFER_DEFAULTS.flights, n), `${c.flights.length} figures fly up (cap ${TRANSFER_DEFAULTS.flights})`);
    check(c.flights.every((f) => f.index >= 0 && f.index < n) && new Set(c.flights.map((f) => f.index)).size === c.flights.length, 'flight slots are distinct and inside the event');
    check(c.flights.every((f) => f.entry.plan.t0 >= t0 + TRANSFER_DEFAULTS.leadS - 1e-9), 'nothing launches before the commit');
    check(c.settledBefore === 0 && c.handoff !== null && c.handoff > t0, 'ring shows the event only after the last hand-off');
    const wall = ((c.handoff ?? 0) - t0) / TRANSFER_TIME_SCALE;
    info(`last hand-off ${((c.handoff ?? 0) - t0).toFixed(0)} ring s after the commit = ${wall.toFixed(1)} s wall at ×${TRANSFER_TIME_SCALE}`);
    check(wall < JOURNEY_DEFAULTS.transferS + JOURNEY_DEFAULTS.transferWaitS, `the transfer fits the journey's wait (${wall.toFixed(1)} s < ${JOURNEY_DEFAULTS.transferS + JOURNEY_DEFAULTS.transferWaitS} s)`);
    const plain = planCommit(layout, events, afterThread.ringed, t0, false);
    check(plain.flights.length === 0 && plain.handoff === null && plain.settledBefore === n, 'without the visual: all slots at once');
    const two = planCommit(layout, events, [DEFAULT_EVENT, UNCOUNTED, OTHER], t0, true);
    const oc = otherCounted ? eventCount(otherCounted) ?? 0 : 0;
    check(two.alloc.total === n + Math.round(oc) && two.alloc.unknown.length === 1 && two.settledBefore === n, 'a second counted event stacks after Bhopal; the uncounted one is listed, not summed');
    const unk = planCommit(layout, events, [DEFAULT_EVENT, UNCOUNTED], t0, true);
    check(unk.flights.length === 0, 'an uncounted commit flies nothing');
  }
}

console.log('\n# perf log (app/perfLog.ts)');
{
  check(percentile([1, 2, 3, 4], 50) === 2 && percentile([1, 2, 3, 4], 95) === 4 && percentile([], 50) === 0, 'nearest-rank percentile');
  const log = createPerfLog(100);
  for (let i = 0; i < 200; i++) log.push({ phase: 'witness', frameMs: i < 190 ? 10 : 40, draws: 50 + i, triangles: 1000, simMs: 3, altitude: 1.7 });
  log.push({ phase: 'orbit', frameMs: 16, draws: 300, triangles: 6e5, simMs: 0, altitude: 2e7 });
  const s = log.summary();
  const w = s.find((x) => x.phase === 'witness');
  check(w !== undefined && w.frames === 200 && w.maxMs === 40 && w.maxDraws === 249 && w.avgMs === 11.5 && w.over16Share === 0.05, 'per-phase counts, max, mean and share over 16.7 ms');
  check(w !== undefined && w.p95Ms === 40 && w.p50Ms === 10, 'percentiles over the kept window (last 100 frames)');
  check(s.length === 2 && s.find((x) => x.phase === 'orbit')?.minAltitude === 2e7, 'phases kept apart');
}

console.log('\n# URL params (app/params.ts)');
{
  const p = (q: string): ReturnType<typeof parseAppParams> => parseAppParams(new URLSearchParams(q));
  const d = p('');
  check(d.event === null && !d.auto && !d.pump && !d.fixedClock && d.motion === 'auto' && d.witness.cap === 500 && d.witness.freeze && d.flights === 64 && d.ring === 'site', 'defaults');
  check(p('auto=1').event === DEFAULT_EVENT, '?auto=1 alone runs Bhopal');
  const a = p('event=bhopal-1984&auto=1&pump=1&pace=0.5&cap=120&freeze=0&joints=ball&yield=20&motion=still&flights=8&ring=equator&seed=3');
  check(a.event === 'bhopal-1984' && a.auto && a.pump && a.fixedClock && a.journey.approachS === JOURNEY_DEFAULTS.approachS * 0.5, 'event, auto, pump (fixed clock), pace');
  check(a.witness.cap === 120 && !a.witness.freeze && a.witness.joints === 'ball' && a.witness.yieldForce === 20 && a.witness.seed === 3, 'witness options as the witness bench');
  check(a.motion === 'still' && a.flights === 8 && a.ring === 'equator', 'motion, flights, ring plane');
  check(p('pump=1&clock=wall').fixedClock === false && p('clock=fixed').fixedClock, '?clock= overrides');
  check(p('cap=abc&pace=-2&flights=-1').witness.cap === 500 && p('pace=-2').journey.ascendS === 0 && p('flights=-1').flights === 64, 'bad numbers fall back (negative pace = instant)');
}

console.log(failures === 0 ? '\nALL CHECKS PASS' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
