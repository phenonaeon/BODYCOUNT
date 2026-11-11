// The journey: one state machine for the whole M1 thread (todo M1 exit;
// design spec §2-§7). Pure: no DOM, no three.js, no clock. Node-tested by
// tools/app/journey.mts. The app (app.ts) feeds it inputs and carries out the
// effects it returns; what it draws per frame it reads from the model through
// the selectors at the bottom.
//
// PHASES (counted event, animated mode):
//   orbit ─select→ approach ─(flight done)→ descend ─(flight done + stage ready)→ ground
//   ground ─play→ witness ─(all released, promoted, frozen | skip)→ aftermath
//   aftermath ─(silence held | skip | exit)→ transfer ─(flights handed off + lift done)→ ascend
//   ascend ─(flight done)→ orbit (the event visited, its dead in the ring)
// Side paths:
//   - Exit (the journalism control, or Escape) is reachable from every phase.
//     Before the witness has finished it flies straight up (ascend) and the
//     event's dead join the ring without the transfer visual; from the
//     aftermath on, Exit means "go up now", so the transfer still plays.
//   - Uncounted events (D-020; witness-design Q4, option (a) until the user
//     rules): no witness sequence. Select flies to the aerial view and holds
//     in `unknown`: the card, the quiver and "Count not established in the
//     sources" only. The ring lists them by name and adds nothing.
//   - Reduced motion (ui/motion.ts): in still or number mode there are no
//     camera flights and no simulation. Select cuts to the site and shows the
//     number (`number` phase); the dead join the ring at once. Switching to
//     still/number mid-sequence holds the stage (still the bodies, or hide
//     them) and shows the number; switching back resumes, paused.
//   - Selecting another event (a stone or the site index) works from every
//     phase: the current event is left (as by Exit, but without the flight up)
//     and the approach to the new one starts from wherever the camera is.
//   - Pause (the journalism control) freezes every clock: flights, the
//     witness, the silence. Arriving on the ground sets it, so the control
//     reads "Play": that is the design's play button.
//
// "Visited" = selected at least once (as the earth bench's number view). Every
// visited event joins the ring exactly once, in first-visit order.

import type { PresentationMode } from '../ui/motion.ts';

export type Phase =
  | 'orbit'
  | 'approach'
  | 'descend'
  | 'ground'
  | 'witness'
  | 'aftermath'
  | 'transfer'
  | 'ascend'
  | 'unknown'
  | 'number';

/** Camera legs, each a planned flight from wherever the camera is. */
export type Leg = 'approach' | 'descend' | 'transfer' | 'ascend';

export const JOURNEY_DEFAULTS = {
  /** Orbit to the aerial view over the site (s). */
  approachS: 4,
  /** Aerial view to eye height (s). */
  descendS: 6,
  /** The settled pile, held in silence before anything moves on (spec §6: "do not fade"). */
  aftermathS: 10,
  /** The camera's lift off the ground while the bodies leave for the ring (s). */
  transferS: 8,
  /** Longest wait for the transfer flights after the lift, before ascending anyway (s). */
  transferWaitS: 60,
  /** Up to the orbit view (s). */
  ascendS: 6,
} as const;

export type JourneyConfig = { -readonly [K in keyof typeof JOURNEY_DEFAULTS]: number };

/** Where the number phase returns to when animation comes back (null: start over from the camera). */
export type Resume = 'ground' | 'witness' | 'aftermath' | null;

export interface JourneyModel {
  readonly phase: Phase;
  /** The event the journey is about (selected), by corpus id. */
  readonly event: string | null;
  /** Whether that event has a count (D-020). */
  readonly counted: boolean;
  /** Seconds spent in the current phase, paused time excluded. */
  readonly t: number;
  readonly paused: boolean;
  readonly mode: PresentationMode;
  /** The ground stage exists (created, possibly still loading). */
  readonly stage: boolean;
  /** The stage finished loading (physics worlds up). */
  readonly stageReady: boolean;
  /** The witness sequence for this event has run to its end. */
  readonly witnessed: boolean;
  /** The transfer flights have all handed off to the ring. */
  readonly transferDone: boolean;
  readonly resume: Resume;
  /** First-visit order. */
  readonly visited: readonly string[];
  /** Events whose dead are in the ring (or, uncounted, listed by it), in commit order. */
  readonly ringed: readonly string[];
  /** Why the stage failed, if it did (shown with the number). */
  readonly failure: string | null;
}

export type JourneyInput =
  | { readonly type: 'select'; readonly event: string; readonly counted: boolean }
  /** The source card closed at orbit. */
  | { readonly type: 'deselect' }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'exit' }
  /** Finish the current timed phase now (flights, the silence) or end the witness's emission. */
  | { readonly type: 'skip' }
  | { readonly type: 'mode'; readonly mode: PresentationMode }
  | { readonly type: 'tick'; readonly dt: number }
  | { readonly type: 'stageReady' }
  | { readonly type: 'stageFailed'; readonly reason: string }
  /** Scene signal: every body released, promoted and frozen (or the run timed out). */
  | { readonly type: 'witnessDone' }
  /** Scene signal: every transfer flight has handed off to the ring. */
  | { readonly type: 'transferDone' };

export type JourneyEffect =
  /** Open the source card on an event, or close it. */
  | { readonly kind: 'card'; readonly event: string | null }
  /** Plan a flight for `leg` from the camera's current pose. */
  | { readonly kind: 'flight'; readonly leg: Leg; readonly event: string; readonly duration: number }
  /** Cut the camera (no flight): to the orbit view, or the aerial view of the event. */
  | { readonly kind: 'cut'; readonly to: 'orbit' | 'aerial'; readonly event: string | null }
  | { readonly kind: 'stage'; readonly op: 'create'; readonly event: string }
  | { readonly kind: 'stage'; readonly op: 'dispose' }
  /** Start emission (first play), or stop admitting new bodies (skip, or the run's end). */
  | { readonly kind: 'witness'; readonly op: 'start' | 'end' }
  /** Launch the transfer flights for the event's dead (the ring commit, with its visual). */
  | { readonly kind: 'transfer'; readonly event: string }
  /** Add the event to the ring with no transfer visual (an Exit, a cut, an uncounted event). */
  | { readonly kind: 'ring'; readonly event: string }
  /** Keep the Pause/Play control in step. */
  | { readonly kind: 'paused'; readonly paused: boolean }
  | { readonly kind: 'visited'; readonly event: string }
  /** The phase changed (for logs, announcements and the report). */
  | { readonly kind: 'phase'; readonly from: Phase; readonly to: Phase };

export interface Transition {
  readonly model: JourneyModel;
  readonly effects: readonly JourneyEffect[];
}

export function initialJourney(mode: PresentationMode = 'animated'): JourneyModel {
  return {
    phase: 'orbit',
    event: null,
    counted: false,
    t: 0,
    paused: false,
    mode,
    stage: false,
    stageReady: false,
    witnessed: false,
    transferDone: false,
    resume: null,
    visited: [],
    ringed: [],
    failure: null,
  };
}

const animated = (m: JourneyModel): boolean => m.mode === 'animated';

/** Phases that hold a live ground stage the user is standing on. */
const SITE_PHASES: readonly Phase[] = ['ground', 'witness', 'aftermath'];

/** Seconds a timed phase lasts (the camera leg's or the silence's); 0 for untimed phases. */
export function phaseDuration(phase: Phase, config: Partial<JourneyConfig> = {}): number {
  const c: JourneyConfig = { ...JOURNEY_DEFAULTS, ...config };
  switch (phase) {
    case 'approach':
    case 'unknown':
      return c.approachS;
    case 'descend':
      return c.descendS;
    case 'aftermath':
      return c.aftermathS;
    case 'transfer':
      return c.transferS;
    case 'ascend':
      return c.ascendS;
    default:
      return 0;
  }
}

/**
 * One input. Returns the next model and the effects to carry out, in order.
 * Inputs that mean nothing in the current phase return the model unchanged
 * and no effects.
 */
export function journeyStep(m: JourneyModel, input: JourneyInput, config: Partial<JourneyConfig> = {}): Transition {
  const c: JourneyConfig = { ...JOURNEY_DEFAULTS, ...config };
  const fx: JourneyEffect[] = [];
  let next: JourneyModel = m;

  const go = (phase: Phase, patch: Partial<JourneyModel> = {}): void => {
    if (phase !== next.phase) fx.push({ kind: 'phase', from: next.phase, to: phase });
    next = { ...next, ...patch, phase, t: 0 };
  };
  const setPaused = (paused: boolean): void => {
    if (paused !== next.paused) fx.push({ kind: 'paused', paused });
    next = { ...next, paused };
  };
  const disposeStage = (): void => {
    if (!next.stage) return;
    fx.push({ kind: 'stage', op: 'dispose' });
    next = { ...next, stage: false, stageReady: false };
  };
  const ring = (event: string | null): void => {
    if (event === null || next.ringed.includes(event)) return;
    fx.push({ kind: 'ring', event });
    next = { ...next, ringed: [...next.ringed, event] };
  };
  /** Leaves the current event: its stage goes, its dead join the ring (no visual). */
  const leave = (): void => {
    disposeStage();
    ring(next.event);
  };
  const createStage = (event: string): void => {
    fx.push({ kind: 'stage', op: 'create', event });
    next = { ...next, stage: true, stageReady: false };
  };
  /** Up to orbit: a flight when animated, a cut otherwise (motion.ts: no camera flights). */
  const toOrbit = (): void => {
    fx.push({ kind: 'card', event: null });
    setPaused(false);
    if (animated(next) && next.event !== null) {
      fx.push({ kind: 'flight', leg: 'ascend', event: next.event, duration: c.ascendS });
      go('ascend');
    } else {
      fx.push({ kind: 'cut', to: 'orbit', event: next.event });
      go('orbit', { event: null, resume: null });
    }
  };
  const startTransfer = (): void => {
    const event = next.event;
    if (event === null) return;
    setPaused(false);
    if (!next.ringed.includes(event)) {
      fx.push({ kind: 'transfer', event });
      next = { ...next, ringed: [...next.ringed, event], transferDone: false };
    } else {
      next = { ...next, transferDone: true }; // a revisit: its dead are already in the ring
    }
    fx.push({ kind: 'flight', leg: 'transfer', event, duration: c.transferS });
    go('transfer');
  };
  const startAscent = (): void => {
    const event = next.event;
    if (event === null) return;
    setPaused(false);
    disposeStage();
    fx.push({ kind: 'card', event: null });
    fx.push({ kind: 'flight', leg: 'ascend', event, duration: c.ascendS });
    go('ascend');
  };
  /** Moves on when the current phase's clock (and its scene signal) is done. */
  const advance = (): void => {
    switch (next.phase) {
      case 'approach':
        if (next.t >= c.approachS && next.event !== null) {
          fx.push({ kind: 'flight', leg: 'descend', event: next.event, duration: c.descendS });
          go('descend');
        }
        break;
      case 'descend':
        if (next.t >= c.descendS && next.stageReady) {
          go('ground');
          setPaused(true); // the control now reads "Play": the design's play button
        }
        break;
      case 'aftermath':
        if (next.t >= c.aftermathS) startTransfer();
        break;
      case 'transfer':
        if ((next.t >= c.transferS && next.transferDone) || next.t >= c.transferS + c.transferWaitS) startAscent();
        break;
      case 'ascend':
        if (next.t >= c.ascendS) go('orbit', { event: null, resume: null, witnessed: false, transferDone: false });
        break;
      default:
        break;
    }
  };
  /** Still or number mode arrived: no flights, no simulation, the number shown. */
  const toStill = (): void => {
    const phase = next.phase;
    if (phase === 'ground' || phase === 'witness' || phase === 'aftermath') {
      // Hold the stage as it is; the app stops stepping it (`simulating`).
      go('number', { resume: phase });
    } else if (phase === 'approach' || phase === 'descend') {
      leave();
      fx.push({ kind: 'cut', to: 'aerial', event: next.event });
      go('number', { resume: null });
    } else if (phase === 'transfer' || phase === 'ascend') {
      // The transfer flights still land (the ring is committed); the camera cuts up.
      disposeStage();
      fx.push({ kind: 'card', event: null });
      fx.push({ kind: 'cut', to: 'orbit', event: next.event });
      go('orbit', { event: null, resume: null });
    }
    // orbit, unknown, number: nothing moves there anyway.
  };
  /** Animation came back. A held stage resumes, paused; otherwise the approach starts over. */
  const fromStill = (): void => {
    const event = next.event;
    const resume = next.resume;
    if (next.phase !== 'number' || event === null) return;
    if (resume !== null && next.stage) {
      go(resume, { resume: null });
      setPaused(true);
      return;
    }
    if (!next.counted || next.failure !== null) return; // stays a number
    createStage(event);
    fx.push({ kind: 'flight', leg: 'approach', event, duration: c.approachS });
    go('approach', { resume: null });
  };

  switch (input.type) {
    case 'tick': {
      if (next.paused || !(input.dt > 0)) break;
      next = { ...next, t: next.t + input.dt };
      advance();
      break;
    }

    case 'select': {
      const event = input.event;
      if (event === next.event && next.phase !== 'orbit' && next.phase !== 'ascend') break; // already on it
      if (next.event !== null && next.event !== event) leave();
      else disposeStage();
      if (!next.visited.includes(event)) {
        fx.push({ kind: 'visited', event });
        next = { ...next, visited: [...next.visited, event] };
      }
      fx.push({ kind: 'card', event });
      next = { ...next, event, counted: input.counted, witnessed: false, transferDone: false, resume: null, failure: null };
      setPaused(false);
      if (!input.counted) {
        // D-020: card + quiver + note only. The ring lists it by name.
        ring(event);
        if (animated(next)) fx.push({ kind: 'flight', leg: 'approach', event, duration: c.approachS });
        else fx.push({ kind: 'cut', to: 'aerial', event });
        go('unknown');
      } else if (!animated(next)) {
        ring(event);
        fx.push({ kind: 'cut', to: 'aerial', event });
        go('number');
      } else {
        // The stage loads during the approach so it is ready on landing.
        createStage(event);
        fx.push({ kind: 'flight', leg: 'approach', event, duration: c.approachS });
        go('approach');
      }
      break;
    }

    case 'deselect': {
      if (next.phase !== 'orbit' || next.event === null) break;
      fx.push({ kind: 'card', event: null });
      next = { ...next, event: null };
      break;
    }

    case 'play': {
      if (next.phase === 'ground') {
        setPaused(false);
        fx.push({ kind: 'witness', op: 'start' });
        go('witness');
      } else if (next.paused) {
        setPaused(false);
      }
      break;
    }

    case 'pause': {
      if (next.phase !== 'ground') setPaused(true); // on the ground it already waits on Play
      break;
    }

    case 'exit': {
      switch (next.phase) {
        case 'orbit':
          if (next.event !== null) {
            fx.push({ kind: 'card', event: null });
            next = { ...next, event: null };
          }
          setPaused(false);
          break;
        case 'ascend':
          setPaused(false); // already on the way up
          break;
        case 'aftermath':
          startTransfer();
          break;
        case 'transfer':
          startAscent();
          break;
        default:
          leave();
          toOrbit();
      }
      break;
    }

    case 'skip': {
      switch (next.phase) {
        case 'approach':
        case 'descend':
        case 'transfer':
        case 'ascend':
        case 'aftermath':
        case 'unknown':
          // Finish the phase's clock now; its flight jumps to the end.
          next = { ...next, t: Math.max(next.t, phaseDuration(next.phase, c)) };
          if (next.phase === 'transfer') next = { ...next, transferDone: true };
          advance();
          break;
        case 'witness':
          fx.push({ kind: 'witness', op: 'end' });
          go('aftermath', { witnessed: true });
          break;
        default:
          break;
      }
      break;
    }

    case 'mode': {
      const was = next.mode;
      next = { ...next, mode: input.mode };
      if (was === input.mode) break;
      if (input.mode !== 'animated') {
        if (was === 'animated') toStill();
      } else {
        fromStill();
      }
      break;
    }

    case 'stageReady': {
      if (!next.stage) break;
      next = { ...next, stageReady: true };
      advance();
      break;
    }

    case 'stageFailed': {
      if (!next.stage) break;
      disposeStage();
      ring(next.event);
      next = { ...next, failure: input.reason };
      if (next.phase === 'approach' || next.phase === 'descend' || SITE_PHASES.includes(next.phase)) {
        fx.push({ kind: 'cut', to: 'aerial', event: next.event });
        setPaused(false);
        go('number', { resume: null });
      }
      break;
    }

    case 'witnessDone': {
      if (next.phase !== 'witness') break;
      fx.push({ kind: 'witness', op: 'end' });
      go('aftermath', { witnessed: true });
      break;
    }

    case 'transferDone': {
      if (next.phase !== 'transfer') break;
      next = { ...next, transferDone: true };
      advance();
      break;
    }
  }

  return { model: next, effects: fx };
}

/** Runs inputs in order; returns the final model and every effect. */
export function journeyRun(m: JourneyModel, inputs: readonly JourneyInput[], config: Partial<JourneyConfig> = {}): Transition {
  const effects: JourneyEffect[] = [];
  let model = m;
  for (const input of inputs) {
    const t = journeyStep(model, input, config);
    model = t.model;
    effects.push(...t.effects);
  }
  return { model, effects };
}

// ---------------------------------------------------------------------------
// Selectors: what the app reads each frame.

/** The camera leg flying now and its progress (0..1), or null when the camera is held or free. */
export function cameraLeg(m: JourneyModel, config: Partial<JourneyConfig> = {}): { leg: Leg; progress: number } | null {
  if (!animated(m)) return null;
  let leg: Leg;
  switch (m.phase) {
    case 'approach':
    case 'unknown':
      leg = 'approach';
      break;
    case 'descend':
      leg = 'descend';
      break;
    case 'transfer':
      leg = 'transfer';
      break;
    case 'ascend':
      leg = 'ascend';
      break;
    default:
      return null;
  }
  const d = phaseDuration(m.phase, config);
  const progress = d <= 0 ? 1 : Math.min(1, m.t / d);
  // An uncounted site's approach ends in a hold: the user's camera takes over.
  if (m.phase === 'unknown' && progress >= 1) return null;
  return { leg, progress };
}

/** The user's globe camera (drag, wheel, keys) is live: orbit, or a site held at the aerial view. */
export function userCamera(m: JourneyModel, config: Partial<JourneyConfig> = {}): boolean {
  if (m.phase === 'orbit') return true;
  if (m.phase === 'unknown') return cameraLeg(m, config) === null;
  return m.phase === 'number' && m.resume === null;
}

/** Look-around at eye height: the camera stays put and only turns. */
export function groundLook(m: JourneyModel): boolean {
  return SITE_PHASES.includes(m.phase) || (m.phase === 'number' && m.resume !== null);
}

/** The pile and the heroes step this frame. */
export function simulating(m: JourneyModel): boolean {
  return (m.phase === 'witness' || m.phase === 'aftermath' || m.phase === 'transfer') && !m.paused && animated(m) && m.stage && m.stageReady;
}

/** The count and range are shown as text: the number phase, or still/number mode anywhere. */
export function numberShown(m: JourneyModel): boolean {
  return m.phase === 'number' || !animated(m);
}

/** Bodies are drawn (number mode hides them). */
export function bodiesDrawn(m: JourneyModel): boolean {
  return m.mode !== 'number';
}
