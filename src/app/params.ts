// URL parameters for the app (index.html). Pure: takes anything with a
// URLSearchParams-like `get`, so node tests it (tools/app/journey.mts).
//
//   ?event=<id>        go straight to this event's site on boot (e.g. bhopal-1984)
//   ?auto=1            unattended run: select ?event (default bhopal-1984), press
//                      Play on landing, let every timer run, and publish the
//                      report on window.__appReport when back in orbit
//   ?clock=fixed       advance the journey 1/60 s per drawn frame instead of by
//                      wall time (deterministic; default under ?pump=1)
//   ?pump=1            drive frames through a MessageChannel instead of
//                      requestAnimationFrame, so a hidden tab keeps running
//   ?motion=auto|animated|still|number   initial presentation choice (ui/motion.ts)
//   ?perf=1            show the perf HUD
//   ?pace=<x>          multiply every journey duration (flights, silence) by x
//   ?seed= ?cap= ?freeze=0 ?joints=ball ?yield=   witness options, as the witness bench
//   ?flights=<n>       transfer figures drawn on their way up (default 64, the ring bench's)
//   ?ring=site|equator ring plane (default: over the first visited site, ring-design note)

import { parsePresentationChoice, type PresentationChoice } from '../ui/motion.ts';
import { JOURNEY_DEFAULTS, type JourneyConfig } from './journey.ts';

export interface ParamSource {
  get: (key: string) => string | null;
}

export interface WitnessParams {
  seed: number;
  cap: number;
  freeze: boolean;
  joints: 'plastic' | 'ball';
  /** null: the solver default (PILE_DEFAULTS.yieldForce). */
  yieldForce: number | null;
}

export interface AppParams {
  event: string | null;
  auto: boolean;
  pump: boolean;
  fixedClock: boolean;
  motion: PresentationChoice;
  perf: boolean;
  journey: JourneyConfig;
  witness: WitnessParams;
  flights: number;
  ring: 'site' | 'equator';
}

export const DEFAULT_EVENT = 'bhopal-1984';
export const DEFAULT_FLIGHTS = 64;

const finite = (raw: string | null): number | null => {
  if (raw === null || raw.trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
};

export function parseAppParams(p: ParamSource): AppParams {
  const auto = p.get('auto') === '1';
  const pump = p.get('pump') === '1';
  const clock = p.get('clock');
  const pace = Math.max(0, finite(p.get('pace')) ?? 1);
  const journey: JourneyConfig = { ...JOURNEY_DEFAULTS };
  for (const k of Object.keys(journey) as (keyof JourneyConfig)[]) journey[k] = JOURNEY_DEFAULTS[k] * pace;
  const rawEvent = p.get('event');
  const event = rawEvent !== null && rawEvent.trim() !== '' ? rawEvent.trim() : auto ? DEFAULT_EVENT : null;
  const cap = finite(p.get('cap'));
  const flights = finite(p.get('flights'));
  return {
    event,
    auto,
    pump,
    fixedClock: clock === 'fixed' || (pump && clock !== 'wall'),
    motion: parsePresentationChoice(p.get('motion')),
    perf: p.get('perf') === '1',
    journey,
    witness: {
      seed: finite(p.get('seed')) ?? 0,
      cap: cap !== null && cap >= 1 ? Math.floor(cap) : 500,
      freeze: p.get('freeze') !== '0',
      joints: p.get('joints') === 'ball' ? 'ball' : 'plastic',
      yieldForce: finite(p.get('yield')),
    },
    flights: flights !== null && flights >= 0 ? Math.floor(flights) : DEFAULT_FLIGHTS,
    ring: p.get('ring') === 'equator' ? 'equator' : 'site',
  };
}
