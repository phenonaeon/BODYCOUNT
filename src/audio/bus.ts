// The audio bus graph (D-016: raw Web Audio, PannerNode HRTF, our own bus
// graph, impact-bed collapse above ~16 voices). Works on any
// BaseAudioContext, so the same graph renders in an OfflineAudioContext for
// tests (tools/audio/browser.mts) and plays in the realtime context that
// index.ts creates on a user gesture.
//
//   slot 0..15: impact voice → HRTF PannerNode ─┐
//                                               ├→ impacts ─┐
//   bed: sparse/dense loops → lowpass → level   │           ├→ event (aftermath duck) → glue comp ─┐
//        → equal-power panner ──────────────────┴─→ bed ────┘                                      │
//   ring drone ───────────────────────────────────→ ring ──────────────────────────────────────────┤
//   wind ─────────────────────────────────────────→ ambience ──────────────────────────────────────┤
//                                                                                                  ↓
//   destination ← mute ← volume ← ceiling (waveshaper) ← limiter (compressor) ←──────────────── mix
//
// - The 16 slot panners are built once and reused (no per-impact HRTF node).
//   Each impact builds its own short-lived source/filter/gain nodes
//   (impact.ts), at most ~40, which disconnect when the impact ends.
// - Ceiling: the limiter is a DynamicsCompressorNode, which is not a
//   brick wall. After it, a WaveShaper that is linear up to 0.6 and bends
//   smoothly to a hard ceiling of -1.2 dBFS guarantees no sample above
//   -1 dBFS, whatever happens upstream. With oversample 'none' and an odd
//   curve length, 0 in gives exactly 0 out, so silence stays digital.
// - Mute is a gain after everything: muted means every output sample is 0.
// - Positions are in the listener's frame (the witness scene's stage-local
//   metres, +X east, +Y up, +Z south: right-handed, as Web Audio is).

import { AmbienceVoice } from './ambience.ts';
import { clamp, dbToGain, type Samples, type Vec3 } from './dsp.ts';
import { createNoiseBank, impactRecipe, playImpact, type PlayingImpact, type Surface } from './impact.ts';
import { ParamLevel } from './param.ts';
import { aftermathPlan, RingVoice, type AftermathOptions, type AftermathPlan } from './ring.ts';
import { synthBedTexture, VoiceScheduler, type Admission, type BedState, type VoiceConfig } from './voices.ts';

export const BUS_LEVELS = {
  impactsDb: -2,
  bedDb: 0,
  ringDb: 0,
  ambienceDb: 0,
  /** Hard output ceiling, dBFS (the waveshaper's top). */
  ceilingDb: -1.2,
  /** The waveshaper is exactly linear below this (linear amplitude). */
  ceilingKnee: 0.6,
  /** Mute and unmute ramp (s): short, never a click. */
  muteRampS: 0.03,
} as const;

/**
 * Output latency of the bus beyond the scheduled times: the glue compressor
 * and the limiter each delay their input by a 6 ms lookahead (Chromium's
 * DynamicsCompressorNode). So the output is digitally silent from
 * AftermathPlan.silentAtS + BUS_LATENCY_S.
 */
export const BUS_LATENCY_S = 0.012;

export interface ListenerPose {
  readonly position: Vec3;
  /** Unit vector the listener faces (the camera's forward). */
  readonly forward: Vec3;
  readonly up: Vec3;
}

export interface BusImpact {
  readonly mass: number;
  readonly speed: number;
  readonly position: Vec3;
  readonly surface: Surface;
  readonly seed: number;
}

export interface BusOptions {
  readonly voices?: Partial<VoiceConfig>;
  /** HRTF panning for impact voices (default true); 'equalpower' is cheaper (mobile presets). */
  readonly hrtf?: boolean;
  readonly seed?: number;
  /** Keep a log of every voice (tests). */
  readonly logVoices?: boolean;
}

export interface VoiceLogEntry {
  readonly slot: number;
  readonly startS: number;
  /** Natural end, or the steal time if it was stolen. */
  endS: number;
  readonly levelDb: number;
  stolen: boolean;
}

export interface BusStats {
  voices: number;
  steals: number;
  folded: number;
  /** Impacts after an aftermath duck started (event closed). */
  dropped: number;
  /** Impacts below the audible speed. */
  silent: number;
}

/** A WaveShaper curve: identity below `knee`, a tanh bend above it, flat at `ceiling` beyond ±1. Odd length so 0 → 0 exactly. */
export function ceilingCurve(ceiling: number, knee: number, length = 4097): Samples {
  const curve = new Float32Array(length);
  const span = ceiling - knee;
  for (let i = 0; i < length; i++) {
    const x = (2 * i) / (length - 1) - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + span * Math.tanh((a - knee) / span);
    curve[i] = Math.sign(x) * Math.min(y, ceiling);
  }
  curve[(length - 1) / 2] = 0;
  return curve;
}

const bedCache = new Map<string, { sparse: Samples; dense: Samples }>();

function bedTextures(sampleRate: number, seed: number): { sparse: Samples; dense: Samples } {
  const key = `${sampleRate.toString()}:${seed.toString()}`;
  let t = bedCache.get(key);
  if (t === undefined) {
    // Incommensurate loop lengths, so the two layers never line up the same way twice.
    t = {
      sparse: synthBedTexture({ sampleRate, seconds: 9.7, grainsPerS: 14, seed: seed + 1 }),
      dense: synthBedTexture({ sampleRate, seconds: 13.1, grainsPerS: 110, seed: seed + 2 }),
    };
    bedCache.set(key, t);
  }
  return t;
}

interface Slot {
  readonly panner: PannerNode;
  voice: PlayingImpact | null;
  log: VoiceLogEntry | null;
}

function setParam(param: AudioParam, value: number, when: number): void {
  param.setValueAtTime(value, when);
}

export class AudioBus {
  readonly ctx: BaseAudioContext;
  readonly scheduler: VoiceScheduler;
  readonly ring: RingVoice;
  readonly ambience: AmbienceVoice;
  readonly stats: BusStats = { voices: 0, steals: 0, folded: 0, dropped: 0, silent: 0 };
  readonly voiceLog: VoiceLogEntry[] = [];
  /** Named gains, for tests and debugging (e.g. solo the bed by zeroing impacts). */
  readonly gains: { readonly impacts: GainNode; readonly bed: GainNode; readonly ring: GainNode; readonly ambience: GainNode };

  private readonly slots: Slot[];
  private readonly bank: AudioBuffer[];
  private readonly logVoices: boolean;
  private readonly eventLevel: ParamLevel;
  private readonly muteLevel: ParamLevel;
  private readonly volumeLevel: ParamLevel;
  private readonly bedSparse: GainNode;
  private readonly bedDense: GainNode;
  private readonly bedFilter: BiquadFilterNode;
  private readonly bedLevel: GainNode;
  private readonly bedPanner: PannerNode;
  private readonly bedSources: AudioBufferSourceNode[];
  private readonly output: GainNode;
  private listenerPos: Vec3 = [0, 0, 0];
  private closedAtS = Infinity;
  private mutedState = false;

  constructor(ctx: BaseAudioContext, options: BusOptions = {}) {
    this.ctx = ctx;
    const seed = options.seed ?? 0x0b0d;
    this.scheduler = new VoiceScheduler(options.voices);
    this.logVoices = options.logVoices ?? false;
    const cfg = this.scheduler.config;

    // Output chain, from the destination back.
    const mute = ctx.createGain();
    this.muteLevel = new ParamLevel(mute.gain, 1);
    mute.connect(ctx.destination);
    this.output = mute;
    const volume = ctx.createGain();
    this.volumeLevel = new ParamLevel(volume.gain, 1);
    volume.connect(mute);
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = ceilingCurve(dbToGain(BUS_LEVELS.ceilingDb), BUS_LEVELS.ceilingKnee);
    ceiling.oversample = 'none';
    ceiling.connect(volume);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    limiter.connect(ceiling);
    const mix = ctx.createGain();
    mix.connect(limiter);

    // Event bus: impacts + bed, under the aftermath duck and a gentle glue compressor.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -20;
    glue.knee.value = 12;
    glue.ratio.value = 2.5;
    glue.attack.value = 0.008;
    glue.release.value = 0.3;
    glue.connect(mix);
    const event = ctx.createGain();
    this.eventLevel = new ParamLevel(event.gain, 1);
    event.connect(glue);

    const impacts = ctx.createGain();
    impacts.gain.value = dbToGain(BUS_LEVELS.impactsDb);
    impacts.connect(event);
    const bed = ctx.createGain();
    bed.gain.value = dbToGain(BUS_LEVELS.bedDb);
    bed.connect(event);
    const ring = ctx.createGain();
    ring.gain.value = dbToGain(BUS_LEVELS.ringDb);
    ring.connect(mix);
    const ambience = ctx.createGain();
    ambience.gain.value = dbToGain(BUS_LEVELS.ambienceDb);
    ambience.connect(mix);
    this.gains = { impacts, bed, ring, ambience };

    // Voice slots: one persistent panner each.
    const model: PanningModelType = (options.hrtf ?? true) ? 'HRTF' : 'equalpower';
    this.slots = [];
    for (let i = 0; i < cfg.cap; i++) {
      const panner = ctx.createPanner();
      panner.panningModel = model;
      panner.distanceModel = 'inverse';
      panner.refDistance = cfg.refDistance;
      panner.rolloffFactor = cfg.rolloff;
      panner.maxDistance = cfg.maxDistance;
      panner.connect(impacts);
      this.slots.push({ panner, voice: null, log: null });
    }
    this.bank = createNoiseBank(ctx, 4, seed);

    // The bed: two looping textures crossfaded by density, a brightness lowpass, a level, a position.
    const tex = bedTextures(ctx.sampleRate, seed);
    this.bedSparse = ctx.createGain();
    this.bedDense = ctx.createGain();
    this.bedSparse.gain.value = 1;
    this.bedDense.gain.value = 0;
    this.bedFilter = ctx.createBiquadFilter();
    this.bedFilter.type = 'lowpass';
    this.bedFilter.frequency.value = 700;
    this.bedFilter.Q.value = -3.01;
    this.bedLevel = ctx.createGain();
    this.bedLevel.gain.value = 0;
    this.bedPanner = ctx.createPanner();
    this.bedPanner.panningModel = 'equalpower';
    this.bedPanner.rolloffFactor = 0; // the bed's level already includes distance
    this.bedSources = [];
    for (const [samples, gain] of [[tex.sparse, this.bedSparse], [tex.dense, this.bedDense]] as const) {
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain).connect(this.bedFilter);
      src.start(0);
      this.bedSources.push(src);
    }
    this.bedFilter.connect(this.bedLevel).connect(this.bedPanner).connect(bed);

    this.ring = new RingVoice(ctx, ring, seed + 3);
    this.ambience = new AmbienceVoice(ctx, ambience, seed + 4);
  }

  get muted(): boolean {
    return this.mutedState;
  }

  /** True once an aftermath duck has started and until beginEvent. */
  eventClosed(when: number = this.ctx.currentTime): boolean {
    return when >= this.closedAtS;
  }

  /** Voices sounding at time t (from the pool's view). */
  activeVoices(t: number = this.ctx.currentTime): number {
    return this.scheduler.activeAt(t);
  }

  /**
   * One body impact at context time `when`. Returns how it was handled, or
   * null if it made no sound (too slow, or the event has closed).
   */
  impact(input: BusImpact, when: number = this.ctx.currentTime): Admission | null {
    if (when >= this.closedAtS) {
      this.stats.dropped++;
      return null;
    }
    const recipe = impactRecipe(input);
    if (recipe.layers.length === 0) {
      this.stats.silent++;
      return null;
    }
    const cfg = this.scheduler.config;
    const d = Math.hypot(input.position[0] - this.listenerPos[0], input.position[1] - this.listenerPos[1], input.position[2] - this.listenerPos[2]);
    const dc = clamp(d, cfg.refDistance, cfg.maxDistance);
    const levelDb = recipe.levelDb + 20 * Math.log10(cfg.refDistance / (cfg.refDistance + cfg.rolloff * (dc - cfg.refDistance)));
    const a = this.scheduler.admit({ timeS: when, levelDb, durationS: recipe.durationS, decayTauS: recipe.decayTauS, speed: input.speed, position: input.position });
    if (a.kind === 'bed') {
      this.stats.folded++;
      this.applyBed(this.scheduler.bed.stateAt(when), when);
      return a;
    }
    const slot = this.slots[a.slot];
    if (slot === undefined) return null;
    if (slot.voice !== null && slot.voice.endS > when) {
      slot.voice.stop(when, this.scheduler.config.stealFadeS);
      this.stats.steals++;
      if (slot.log !== null) {
        slot.log.endS = when;
        slot.log.stolen = true;
      }
    }
    setParam(slot.panner.positionX, input.position[0], when);
    setParam(slot.panner.positionY, input.position[1], when);
    setParam(slot.panner.positionZ, input.position[2], when);
    slot.voice = playImpact(this.ctx, recipe, slot.panner, when, this.bank);
    this.stats.voices++;
    if (this.logVoices) {
      slot.log = { slot: a.slot, startS: when, endS: when + recipe.durationS, levelDb, stolen: false };
      this.voiceLog.push(slot.log);
    }
    return a;
  }

  private applyBed(s: BedState, t: number): void {
    const g = dbToGain(s.levelDb);
    const level = this.bedLevel.gain;
    level.cancelScheduledValues(t);
    level.setTargetAtTime(g, t, 0.03);
    // Between folds the bed decays as the estimator does: amplitude ∝ P^(γ/2) falls with τ·2/γ.
    level.setTargetAtTime(0, t + 0.09, (2 * this.scheduler.config.bedTauS) / this.scheduler.config.bedGamma);
    const x = (s.density * Math.PI) / 2;
    for (const [param, value] of [[this.bedSparse.gain, Math.cos(x)], [this.bedDense.gain, Math.sin(x)]] as const) {
      param.cancelScheduledValues(t);
      param.setTargetAtTime(value, t, 0.25);
      param.setTargetAtTime(param === this.bedSparse.gain ? 1 : 0, t + 0.3, 1);
    }
    const f = 300 + 900 * clamp(s.speed / 20, 0, 1);
    this.bedFilter.frequency.cancelScheduledValues(t);
    this.bedFilter.frequency.setTargetAtTime(f, t, 0.5);
    const p = this.bedPanner;
    for (const [param, v] of [[p.positionX, s.position[0]], [p.positionY, s.position[1]], [p.positionZ, s.position[2]]] as const) {
      param.cancelScheduledValues(t);
      param.setTargetAtTime(v, t, 0.5);
    }
  }

  /** Moves the listener (the camera). Call per frame with the camera pose in the impacts' frame. */
  setListener(pose: ListenerPose, when: number = this.ctx.currentTime): void {
    this.listenerPos = [pose.position[0], pose.position[1], pose.position[2]];
    const l = this.ctx.listener;
    if ((l as Partial<AudioListener>).positionX !== undefined) {
      const values: readonly (readonly [AudioParam, number])[] = [
        [l.positionX, pose.position[0]], [l.positionY, pose.position[1]], [l.positionZ, pose.position[2]],
        [l.forwardX, pose.forward[0]], [l.forwardY, pose.forward[1]], [l.forwardZ, pose.forward[2]],
        [l.upX, pose.up[0]], [l.upY, pose.up[1]], [l.upZ, pose.up[2]],
      ];
      for (const [param, v] of values) setParam(param, v, when);
    } else {
      // Browsers without AudioParam listener attributes (older Firefox).
      l.setPosition(pose.position[0], pose.position[1], pose.position[2]);
      l.setOrientation(pose.forward[0], pose.forward[1], pose.forward[2], pose.up[0], pose.up[1], pose.up[2]);
    }
  }

  /** The ring's visited count (deaths across visited events). */
  setRingCount(count: number, when: number = this.ctx.currentTime): void {
    this.ring.set(count, when);
  }

  /** Ambience (wind), 0..1. */
  setAmbience(level: number, when: number = this.ctx.currentTime, rampS = 2): void {
    this.ambience.set(level, when, rampS);
  }

  /**
   * The event has concluded: hold, then duck impacts and the bed to exact 0.
   * Ring and ambience keep going unless asked (design spec §6: wind and
   * distant ambience remain). Impacts at or after the duck start are dropped
   * until beginEvent.
   */
  aftermath(options: AftermathOptions & { ring?: boolean; ambience?: boolean } = {}, when: number = this.ctx.currentTime): AftermathPlan {
    const plan = aftermathPlan(when, options);
    const fadeS = plan.silentAtS - plan.fadeStartS;
    this.closedAtS = Math.min(this.closedAtS, plan.fadeStartS);
    this.eventLevel.to(0, plan.fadeStartS, fadeS);
    if (options.ring === true) this.ring.silence(plan.fadeStartS, fadeS);
    if (options.ambience === true) this.ambience.silence(plan.fadeStartS, fadeS);
    return plan;
  }

  /** Opens a new event: the duck lifts, the bed starts empty. Restores ring and ambience if the aftermath silenced them. */
  beginEvent(when: number = this.ctx.currentTime): void {
    this.closedAtS = Infinity;
    this.scheduler.bed.reset();
    this.bedLevel.gain.cancelScheduledValues(when);
    this.bedLevel.gain.setValueAtTime(0, when);
    this.eventLevel.to(1, when, 0.05);
    this.ring.restore(when);
    this.ambience.restore(when);
  }

  setMuted(muted: boolean, when: number = this.ctx.currentTime): void {
    this.mutedState = muted;
    this.muteLevel.to(muted ? 0 : 1, when, BUS_LEVELS.muteRampS);
  }

  /** Master volume, 0..1 (after the ceiling, so it can only lower the peak). */
  setVolume(volume: number, when: number = this.ctx.currentTime): void {
    this.volumeLevel.to(clamp(volume, 0, 1), when, 0.05);
  }

  dispose(): void {
    for (const s of this.bedSources) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
    }
    this.ring.dispose();
    this.ambience.dispose();
    this.output.disconnect();
  }
}
