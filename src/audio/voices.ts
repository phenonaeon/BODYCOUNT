// Impact voice pool and the impact bed (D-016: "an impact-bed collapse above
// ~16 voices"). Pure scheduling over plain numbers: no Web Audio, no clock.
// Time is whatever the caller passes (context seconds), so a run is a pure
// function of its impact stream and node can test it (tools/audio/audio.mts).
//
// THE POOL. At most `cap` impacts sound as individual voices, each in its
// own slot with its own HRTF panner (bus.ts). Every impact is ranked by its
// level *at the listener*: source level (impact.ts, from mass and speed)
// plus distance attenuation (the same inverse law the PannerNodes use).
// - A free slot (its last voice has ended) takes the impact.
// - If every slot is busy, a voice may be stolen, but only by an impact that
//   stands out from the stream: at least `prominenceDb` above the stream's
//   recent mean level (energy mean over all impacts, time constant
//   `streamTauS`). Without that rule a dense stream steals constantly, every
//   voice is cut to its transient, and nothing collapses into the bed: a
//   hail of truncated clicks, the opposite of mass.
//   The victim is the quietest voice *now* (its level decayed from its peak
//   along the body layer's time constant); it is stolen only if the new
//   impact is louder than it by `stealMarginDb` and it has sounded for at
//   least `minHoldS` (so no transient is ever cut off). Ties go to the
//   lowest slot index: the run is deterministic.
// - Otherwise the impact folds into the bed. So above the cap the near and
//   the loud stay individual and placed; the rest become the bed.
// Impacts below `floorDb` at the listener fold straight into the bed.
//
// THE BED ("a thousand of them"). Above the cap, individual impacts stop
// being individually audible anyway: they fuse into a texture. The bed is
// that texture (two looping, procedurally rendered buffers, see
// `synthBedTexture`), and its level and density track the folded impacts:
// - power P(t): every folded impact adds its energy at the listener,
//   10^(L/10), and the sum decays with time constant `bedTauS`. In steady
//   state P = rate × mean energy, the physical sum of incoherent sources.
// - level: bedRefDb + 10·γ·log10(P), capped at bedMaxDb. γ = 1 would be the
//   physical power sum; γ < 1 compresses it so ten times as many bodies is
//   heavier, not merely louder. γ is an aesthetic call (see the design note).
// - density: the rate R(t) (same leaky integrator over counts) crossfades
//   from a sparse texture (discrete thuds) to a dense one (a continuous mass)
//   on a log scale between `sparseRate` and `denseRate`.
// - brightness: a running mean of folded impact speeds sets the bed's
//   lowpass, so a slow heap is darker than a hail.
//
// No rhythm anywhere: the bed textures are Poisson processes, and the pool
// imposes no grid on when voices start.

import { clamp, createRandom, biquad, filterInPlace, mixSeed, normaliseRms, seamlessLoop, whiteNoise, type Samples, type Vec3 } from './dsp.ts';

export const VOICE_DEFAULTS = {
  /** D-016: "~16 voices". Each is an HRTF panner; mobile presets may lower it. */
  cap: 16,
  /** A new impact steals a voice only if it is this much louder than the voice is now. */
  stealMarginDb: 3,
  /** A voice is never stolen before it has sounded this long (keeps every transient whole). */
  minHoldS: 0.06,
  /** Only an impact this far above the stream's recent mean level may steal. */
  prominenceDb: 6,
  /** Time constant of the stream's running level (s). */
  streamTauS: 1,
  /** Crossfade inside a slot when a voice is stolen. */
  stealFadeS: 0.012,
  /** Impacts quieter than this at the listener never take a voice. */
  floorDb: -60,
  /** PannerNode 'inverse' model, mirrored by `distanceGain`. */
  refDistance: 5,
  rolloff: 0.7,
  maxDistance: 10_000,
  /** Bed leaky-integrator time constant (s). */
  bedTauS: 0.6,
  /** Bed level for one reference impact per second at the reference distance, dB re the texture's unit RMS. */
  bedRefDb: -24,
  /** Loudness exponent: 1 = physical power sum; < 1 compresses (heavier, not louder). */
  bedGamma: 0.7,
  /** Ceiling on the bed level, dB. */
  bedMaxDb: -4,
  /** Folded impacts per second at which the bed is all sparse texture... */
  sparseRate: 12,
  /** ...and all dense texture. */
  denseRate: 120,
  /** Running-mean time constant for bed brightness and position (s). */
  bedSmoothS: 1.5,
} as const;

export type VoiceConfig = { -readonly [K in keyof typeof VOICE_DEFAULTS]: number };

/** Gain of the PannerNode 'inverse' distance model at distance d (Web Audio spec). */
export function distanceGain(d: number, config: Partial<VoiceConfig> = {}): number {
  const c = { ...VOICE_DEFAULTS, ...config };
  const dc = clamp(d, c.refDistance, c.maxDistance);
  return c.refDistance / (c.refDistance + c.rolloff * (dc - c.refDistance));
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Level of an impact at the listener: source level plus distance attenuation, dB. */
export function levelAtListener(sourceDb: number, source: Vec3, listener: Vec3, config: Partial<VoiceConfig> = {}): number {
  return sourceDb + 20 * Math.log10(distanceGain(distance(source, listener), config));
}

/** What the pool needs to know about one impact. */
export interface VoiceRequest {
  readonly timeS: number;
  /** Level at the listener, dB re the reference impact at the reference distance. */
  readonly levelDb: number;
  readonly durationS: number;
  /** How fast its perceived level decays (the recipe's body-layer τ). */
  readonly decayTauS: number;
  /** For the bed's brightness. */
  readonly speed: number;
  /** For the bed's position. */
  readonly position: Vec3;
}

export interface SlotState {
  readonly startS: number;
  endS: number;
  readonly levelDb: number;
  readonly decayTauS: number;
}

export type Admission =
  | { readonly kind: 'voice'; readonly slot: number; readonly stolen: SlotState | null }
  | { readonly kind: 'bed'; readonly reason: 'full' | 'quiet' };

/** The bed's state at an instant, as the bus applies it. */
export interface BedState {
  /** Folded energy per second at the listener (reference impacts per second). */
  readonly power: number;
  /** Folded impacts per second. */
  readonly rate: number;
  /** Bed level, dB (-Infinity when nothing has folded). */
  readonly levelDb: number;
  /** 0 = sparse texture, 1 = dense texture. */
  readonly density: number;
  /** Running mean of folded impact speeds, m/s. */
  readonly speed: number;
  /** Running mean of folded impact positions. */
  readonly position: Vec3;
}

/** Bed level for a folded power, dB. */
export function bedLevelDb(power: number, config: Partial<VoiceConfig> = {}): number {
  const c = { ...VOICE_DEFAULTS, ...config };
  if (!(power > 1e-9)) return -Infinity;
  return Math.min(c.bedMaxDb, c.bedRefDb + 10 * c.bedGamma * Math.log10(power));
}

/** Sparse → dense crossfade for a folded rate, in [0, 1]. */
export function bedDensity(rate: number, config: Partial<VoiceConfig> = {}): number {
  const c = { ...VOICE_DEFAULTS, ...config };
  if (!(rate > c.sparseRate)) return 0;
  return clamp(Math.log(rate / c.sparseRate) / Math.log(c.denseRate / c.sparseRate), 0, 1);
}

/** Leaky integrators over folded impacts: power, rate, and running means. */
export class BedEstimator {
  private readonly c: VoiceConfig;
  private power = 0;
  private rate = 0;
  private speed = 0;
  private pos: [number, number, number] = [0, 0, 0];
  private started = false;
  private lastS = 0;

  constructor(config: Partial<VoiceConfig> = {}) {
    this.c = { ...VOICE_DEFAULTS, ...config };
  }

  /** Folds one impact in at time t (at the listener, dB). Times slightly out of order are treated as simultaneous. */
  add(t: number, levelDb: number, speed: number, position: Vec3): BedState {
    this.decayTo(t);
    const e = 10 ** (levelDb / 10);
    this.power += e / this.c.bedTauS;
    this.rate += 1 / this.c.bedTauS;
    if (!this.started) {
      this.speed = speed;
      this.pos = [position[0], position[1], position[2]];
      this.started = true;
    } else {
      // Energy-weighted running mean, so a loud near impact moves the bed more than a faint one.
      const w = clamp(e / (e + this.power * this.c.bedSmoothS), 0.002, 0.5);
      this.speed += (speed - this.speed) * w;
      for (let k = 0; k < 3; k++) this.pos[k] = (this.pos[k] ?? 0) + ((position[k] ?? 0) - (this.pos[k] ?? 0)) * w;
    }
    return this.stateAt(t);
  }

  stateAt(t: number): BedState {
    const k = Math.exp(-Math.max(0, t - this.lastS) / this.c.bedTauS);
    const power = this.power * k;
    const rate = this.rate * k;
    return {
      power,
      rate,
      levelDb: bedLevelDb(power, this.c),
      density: bedDensity(rate, this.c),
      speed: this.speed,
      position: [this.pos[0], this.pos[1], this.pos[2]],
    };
  }

  reset(): void {
    this.power = 0;
    this.rate = 0;
    this.started = false;
  }

  private decayTo(t: number): void {
    if (t > this.lastS) {
      const k = Math.exp(-(t - this.lastS) / this.c.bedTauS);
      this.power *= k;
      this.rate *= k;
      this.lastS = t;
    }
  }
}

/** The voice pool. One instance per bus; deterministic in its request stream. */
export class VoiceScheduler {
  readonly config: VoiceConfig;
  readonly bed: BedEstimator;
  private readonly slots: (SlotState | null)[];
  private streamEnergy = 0;
  private streamCount = 0;
  private streamLastS = 0;

  constructor(config: Partial<VoiceConfig> = {}) {
    this.config = { ...VOICE_DEFAULTS, ...config };
    if (!(this.config.cap >= 1)) throw new Error('voice cap must be at least 1');
    this.slots = new Array<SlotState | null>(Math.floor(this.config.cap)).fill(null);
    this.bed = new BedEstimator(this.config);
  }

  /** Level of a sounding voice at time t, dB: its peak minus 8.69 dB per decay time constant. */
  static currentDb(slot: SlotState, t: number): number {
    if (t >= slot.endS) return -Infinity;
    return slot.levelDb - (8.686 * Math.max(0, t - slot.startS)) / slot.decayTauS;
  }

  /** Voices sounding at time t. */
  activeAt(t: number): number {
    let n = 0;
    for (const s of this.slots) if (s !== null && s.startS <= t && t < s.endS) n++;
    return n;
  }

  /** Energy-mean level of the recent stream, dB (-Infinity before any impact). */
  streamDbAt(t: number): number {
    const k = Math.exp(-Math.max(0, t - this.streamLastS) / this.config.streamTauS);
    const count = this.streamCount * k;
    return count > 1e-6 ? 10 * Math.log10((this.streamEnergy * k) / count) : -Infinity;
  }

  private track(t: number, levelDb: number): void {
    if (t > this.streamLastS) {
      const k = Math.exp(-(t - this.streamLastS) / this.config.streamTauS);
      this.streamEnergy *= k;
      this.streamCount *= k;
      this.streamLastS = t;
    }
    this.streamEnergy += 10 ** (levelDb / 10);
    this.streamCount += 1;
  }

  admit(req: VoiceRequest): Admission {
    const t = req.timeS;
    const streamDb = this.streamDbAt(t);
    this.track(t, req.levelDb);
    if (!(req.levelDb > this.config.floorDb)) {
      this.bed.add(t, req.levelDb, req.speed, req.position);
      return { kind: 'bed', reason: 'quiet' };
    }
    const fresh: SlotState = { startS: t, endS: t + req.durationS, levelDb: req.levelDb, decayTauS: req.decayTauS };
    let victim = -1;
    let victimDb = Infinity;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s === null || s === undefined || s.endS <= t) {
        this.slots[i] = fresh;
        return { kind: 'voice', slot: i, stolen: null };
      }
      if (t - s.startS < this.config.minHoldS) continue;
      const db = VoiceScheduler.currentDb(s, t);
      if (db < victimDb) {
        victimDb = db;
        victim = i;
      }
    }
    const old = this.slots[victim];
    const prominent = req.levelDb >= streamDb + this.config.prominenceDb;
    if (prominent && victim >= 0 && old !== null && old !== undefined && req.levelDb > victimDb + this.config.stealMarginDb) {
      old.endS = t;
      this.slots[victim] = fresh;
      return { kind: 'voice', slot: victim, stolen: old };
    }
    this.bed.add(t, req.levelDb, req.speed, req.position);
    return { kind: 'bed', reason: 'full' };
  }

  /** Frees every slot and empties the bed and the stream (a new event). */
  reset(): void {
    this.slots.fill(null);
    this.bed.reset();
    this.streamEnergy = 0;
    this.streamCount = 0;
  }
}

// ---------------------------------------------------------------------------
// Bed textures: rendered once, in JS, at graph build time; looped by the bus.

export interface BedTextureOptions {
  readonly sampleRate: number;
  readonly seconds: number;
  /** Mean grains per second (a Poisson process: no pulse). */
  readonly grainsPerS: number;
  readonly seed: number;
}

/** RMS every bed texture is normalised to: the bed's unit level. */
export const BED_TEXTURE_RMS = 0.1;

/**
 * A loopable texture of many body impacts fused together. Grains arrive as
 * a Poisson process with mostly-quiet, sometimes-loud amplitudes; each
 * drives three envelopes (low body, wet middle, slow heap rumble) that
 * shape white noise before it is filtered, so onsets are soft-edged, not
 * clicks. Cheap: O(samples), about 20 ms for 13 s at 48 kHz.
 */
export function synthBedTexture(o: BedTextureOptions): Samples {
  const length = Math.round(o.seconds * o.sampleRate);
  const fade = Math.round(0.5 * o.sampleRate);
  const n = length + fade;
  const rnd = createRandom(mixSeed(o.seed, 0xbed));
  const kLow = Math.exp(-1 / (0.12 * o.sampleRate));
  const kMid = Math.exp(-1 / (0.04 * o.sampleRate));
  const kSettle = Math.exp(-1 / (0.45 * o.sampleRate));
  const low = whiteNoise(n, mixSeed(o.seed, 1));
  const mid = whiteNoise(n, mixSeed(o.seed, 2));
  const settle = whiteNoise(n, mixSeed(o.seed, 3));
  let eLow = 0;
  let eMid = 0;
  let eSettle = 0;
  let next = (-Math.log(1 - rnd() * 0.999) / o.grainsPerS) * o.sampleRate;
  for (let i = 0; i < n; i++) {
    while (i >= next) {
      const a = 0.3 + 0.7 * rnd() ** 2;
      eLow += a;
      eMid += a * (0.4 + 0.6 * rnd());
      eSettle += a * 0.15;
      next += (-Math.log(1 - rnd() * 0.999) / o.grainsPerS) * o.sampleRate;
    }
    low[i] = (low[i] ?? 0) * eLow;
    mid[i] = (mid[i] ?? 0) * eMid;
    settle[i] = (settle[i] ?? 0) * eSettle;
    eLow *= kLow;
    eMid *= kMid;
    eSettle *= kSettle;
  }
  const lp = biquad('lowpass', 140, Math.SQRT1_2, o.sampleRate);
  filterInPlace(low, lp);
  filterInPlace(low, lp);
  filterInPlace(mid, biquad('bandpass', 380, 1, o.sampleRate));
  const slp = biquad('lowpass', 200, Math.SQRT1_2, o.sampleRate);
  filterInPlace(settle, slp);
  filterInPlace(settle, slp);
  normaliseRms(low, 1);
  normaliseRms(mid, 1);
  normaliseRms(settle, 1);
  const mixed = new Float32Array(n);
  for (let i = 0; i < n; i++) mixed[i] = (low[i] ?? 0) + 0.35 * (mid[i] ?? 0) + 0.4 * (settle[i] ?? 0);
  const looped = seamlessLoop(mixed, length, fade);
  normaliseRms(looped, BED_TEXTURE_RMS);
  return looped;
}
