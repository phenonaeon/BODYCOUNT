// BODYCOUNT audio: the API scenes call (D-016; todo M2 "Web Audio bus").
// Design and open questions: tasks/audio-design-2026-11-03.md.
//
// SOUND IS OFF UNTIL THE VIEWER TURNS IT ON. `createAudio()` builds nothing:
// no AudioContext exists until `resume()` runs inside a user gesture (a
// click or key handler). Every other call before that is a cheap no-op, so
// scenes can call freely. Mute is a separate, instant master toggle.
//
// WIRING (not done here; the scenes and UI are owned elsewhere):
// - UI (ui/controls.ts `sound` option): a Sound toggle (aria-pressed) in the
//   persistent controls. Drive it with `createSoundSwitch(audio, {
//   initial: initialSoundChoice(params).choice, gestureTarget: window })`
//   (consent.ts): the toggle's click calls `switch.set(on)`, which saves the
//   choice under SOUND_STORAGE_KEY and resumes inside the gesture; a stored
//   'on' starts on the first pointerdown or keydown anywhere (the Reaper
//   intro's click is the natural one). Wired in src/dev/earth, witness, ring.
// - Presentation modes (ui/motion.ts): in 'still' and 'number' modes nothing
//   is emitted, so no impacts reach audio; the ring drone and ambience still
//   follow their setters. Whether reduced motion should also mean quieter or
//   no sound is open question 6 in the design note.
// - Witness scene (scenes/witness): positions are stage-local metres
//   (stage.ts frame). Each frame, `setListener` with the camera pose
//   converted to stage-local (position, forward = -Z of the camera, up).
//   Call `impact({ mass, speed, position, surface, seed })` when a body
//   strikes: for a Rapier hero on its 'contact' trigger with |linvel| as
//   speed and surface 'ground' (a missed pile) or 'pile'; for the AVBD pile,
//   the landing of a promoted body (speed = handoff speed, from
//   promotion.ts `handoffFrom`) and any contact events the pile solver
//   reports above IMPACT_LIMITS.minSpeedMS. Seed with
//   `hashSeed(eventId, body.index)` so a run replays the same sounds.
//   When the emission plan's last body has landed: `aftermath()`. On the
//   next event (or a replay): `beginEvent()`.
// - Ring / orbital: `setRingLevel(deathsInRing)` whenever the visited set
//   changes (the cumulative count the legend shows, not the event count).
// - Earth: `setAmbience(0.3)` or so for distant wind from the Reaper on.
// - Page lifecycle: the context suspends while the tab is hidden and
//   resumes when it returns (option `suspendWhenHidden`, default true).

import { AudioBus, type BusImpact, type BusOptions, type BusStats, type ListenerPose } from './bus.ts';
import { createRandom, mixSeed, type Vec3 } from './dsp.ts';
import type { Surface } from './impact.ts';
import type { AftermathOptions } from './ring.ts';
import type { VoiceConfig } from './voices.ts';

export type { ListenerPose } from './bus.ts';
export type { Vec3 } from './dsp.ts';
export type { Surface } from './impact.ts';
export type { AftermathOptions } from './ring.ts';
export { hashSeed } from './dsp.ts';
export { IMPACT_LIMITS } from './impact.ts';

// The sound choice, its persistence and the toggle's switch live in consent.ts.
export {
  SOUND_STORAGE_KEY, createSoundSwitch, defaultPreferenceStore, initialSoundChoice, loadSoundChoice, parseSoundChoice, saveSoundChoice,
} from './consent.ts';
export type { InitialSound, PreferenceStore, SoundChoice, SoundSwitch, SoundSwitchOptions, SoundTarget } from './consent.ts';

export interface ImpactEvent {
  /** kg. */
  readonly mass: number;
  /** Closing speed at contact, m/s. */
  readonly speed: number;
  /** In the listener's frame (stage-local metres for the witness scene). */
  readonly position: Vec3;
  readonly surface: Surface;
  /** Deterministic variation; defaults to a running counter. */
  readonly seed?: number;
}

/**
 * off: never started (the default; no AudioContext exists).
 * running: playing. suspended: started, then paused (tab hidden or suspend()).
 * unavailable: no Web Audio in this browser. closed: disposed.
 */
export type AudioState = 'off' | 'running' | 'suspended' | 'unavailable' | 'closed';

export interface AudioOptions {
  /** HRTF for impact voices (default true). */
  readonly hrtf?: boolean;
  /** Impact voice cap (default 16, D-016). */
  readonly maxVoices?: number;
  readonly suspendWhenHidden?: boolean;
  /** Scheduling lookahead for impacts (s), so onsets never land in the past. */
  readonly lookaheadS?: number;
  /** For tests: supply the context instead of `new AudioContext()`. */
  readonly createContext?: () => AudioContext;
}

export interface BodycountAudio {
  readonly state: AudioState;
  readonly muted: boolean;
  /** Start or resume sound. Call from inside a user gesture handler. Resolves true when running. */
  resume(): Promise<boolean>;
  /** Pause the audio clock (keeps the graph). */
  suspend(): Promise<void>;
  impact(event: ImpactEvent): void;
  setListener(pose: ListenerPose): void;
  /** Deaths in the ring across visited events; drives the sub-bass on a log scale (0 = silent). */
  setRingLevel(count: number): void;
  /** Distant wind, 0..1 (0 = silent). */
  setAmbience(level: number): void;
  /**
   * The event has concluded: impacts and bed finish, then duck to digital
   * silence. Returns seconds until silent, or null when sound is not
   * running. Ring and ambience continue unless included.
   */
  aftermath(options?: AftermathOptions & { ring?: boolean; ambience?: boolean }): number | null;
  /** A new event (or replay) begins: lifts the aftermath duck. */
  beginEvent(): void;
  mute(): void;
  unmute(): void;
  setMuted(muted: boolean): void;
  /** Master volume 0..1. */
  setVolume(volume: number): void;
  /** Counters for a perf HUD or a test. Null before start. bedDb: the impact bed's level (estimator, before the aftermath duck). */
  stats(): (BusStats & { activeVoices: number; bedDb: number }) | null;
  dispose(): Promise<void>;
}

export function createAudio(options: AudioOptions = {}): BodycountAudio {
  const lookaheadS = options.lookaheadS ?? 0.02;
  const busOptions: BusOptions = {
    hrtf: options.hrtf ?? true,
    ...(options.maxVoices !== undefined ? { voices: { cap: options.maxVoices } satisfies Partial<VoiceConfig> } : {}),
  };
  let ctx: AudioContext | null = null;
  let bus: AudioBus | null = null;
  let state: AudioState = 'off';
  let muted = false;
  let volume = 1;
  let ringCount = 0;
  let ambience = 0;
  let listener: ListenerPose | null = null;
  let hiddenSuspend = false;
  let counter = 0;
  const jitter = createRandom(0x1a77);

  const onVisibility = (): void => {
    if (ctx === null || typeof document === 'undefined') return;
    if (document.hidden && state === 'running') {
      hiddenSuspend = true;
      state = 'suspended';
      void ctx.suspend();
    } else if (!document.hidden && hiddenSuspend) {
      hiddenSuspend = false;
      void ctx.resume().then(() => {
        if (ctx?.state === 'running' && state === 'suspended') state = 'running';
      });
    }
  };

  const live = (): AudioBus | null => (state === 'running' ? bus : null);

  return {
    get state() {
      return state;
    },
    get muted() {
      return muted;
    },

    async resume(): Promise<boolean> {
      if (state === 'closed' || state === 'unavailable') return false;
      if (ctx === null) {
        if (options.createContext === undefined && typeof AudioContext === 'undefined') {
          state = 'unavailable';
          return false;
        }
        ctx = options.createContext?.() ?? new AudioContext({ latencyHint: 'interactive' });
        // Resume first, synchronously inside the gesture (Safari), then build.
        const resuming = ctx.resume();
        bus = new AudioBus(ctx, busOptions);
        bus.setMuted(muted, 0);
        bus.setVolume(volume, 0);
        bus.setRingCount(ringCount, 0);
        bus.setAmbience(ambience, 0, 0);
        if (listener !== null) bus.setListener(listener, 0);
        if (options.suspendWhenHidden ?? true) {
          if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
        }
        try {
          await resuming;
        } catch {
          // Not allowed yet (no gesture): stays suspended until the next resume().
        }
      } else {
        hiddenSuspend = false;
        try {
          await ctx.resume();
        } catch {
          // as above
        }
      }
      // dispose() may have closed it while resume was pending.
      if (ctx === null) return false;
      state = ctx.state === 'running' ? 'running' : 'suspended';
      return state === 'running';
    },

    async suspend(): Promise<void> {
      if (ctx === null || state === 'closed') return;
      hiddenSuspend = false;
      state = 'suspended';
      await ctx.suspend();
    },

    impact(event: ImpactEvent): void {
      const b = live();
      if (b === null || muted || ctx === null) return;
      const seed = event.seed ?? mixSeed(0x1f, counter++);
      // Physics reports contacts on frame boundaries; spread them across the
      // frame so simultaneous landings do not fuse into one flat onset.
      const when = ctx.currentTime + lookaheadS + jitter() / 60;
      const impact: BusImpact = { mass: event.mass, speed: event.speed, position: event.position, surface: event.surface, seed };
      b.impact(impact, when);
    },

    setListener(pose: ListenerPose): void {
      listener = pose;
      bus?.setListener(pose);
    },

    setRingLevel(count: number): void {
      ringCount = Math.max(0, count);
      bus?.setRingCount(ringCount);
    },

    setAmbience(level: number): void {
      ambience = level;
      bus?.setAmbience(level);
    },

    aftermath(opts = {}): number | null {
      const b = live();
      if (b === null || ctx === null) return null;
      const plan = b.aftermath(opts, ctx.currentTime);
      return plan.silentAtS - ctx.currentTime;
    },

    beginEvent(): void {
      bus?.beginEvent();
    },

    mute(): void {
      muted = true;
      bus?.setMuted(true);
    },
    unmute(): void {
      muted = false;
      bus?.setMuted(false);
    },
    setMuted(m: boolean): void {
      muted = m;
      bus?.setMuted(m);
    },

    setVolume(v: number): void {
      volume = v;
      bus?.setVolume(v);
    },

    stats() {
      if (bus === null) return null;
      return { ...bus.stats, activeVoices: bus.activeVoices(), bedDb: bus.scheduler.bed.stateAt(bus.ctx.currentTime).levelDb };
    },

    async dispose(): Promise<void> {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      bus?.dispose();
      bus = null;
      const c = ctx;
      ctx = null;
      state = 'closed';
      if (c !== null) await c.close();
    },
  };
}
