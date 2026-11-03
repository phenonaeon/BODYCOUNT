// Procedural impact synthesis (D-016; todo M2 "impact layers"; design spec
// open question "what does a body hitting a pile of bodies sound like?").
//
// NO SAMPLES. An impact is a recipe of filtered-noise layers, each with an
// attack and an exponential decay. The recipe is pure data from (mass, speed,
// surface, seed); `renderRecipe` renders it in JS (node tests, bed texture)
// and `playImpact` plays the same recipe through Web Audio nodes.
//
// WHAT A BODY SOUNDS LIKE, as layers (all noise; there are no oscillators):
//   slap   short band of 1.4-2 kHz noise: skin and cloth meeting a surface.
//          Brighter and louder with speed.
//   flesh  a broad band around 330-380 Hz, tens of ms: the wet middle.
//   body   lowpassed noise around 125-160 Hz: the mass arriving.
//   sub    lowpassed noise around 60-75 Hz: weight felt in the chest.
//   ground only:
//   grit   highpassed noise: dirt displaced.
//   limb   1-2 later contacts (an arm, the legs) at irregular offsets.
//   pile only:
//   cloth  slow-onset high band: fabric dragging over fabric.
//   settle slow-onset low rumble, ~1 s: the heap giving under the new weight.
//   shift  1-3 later low contacts: bodies underneath being pushed.
//   bone   rare, very quiet, short band at ~2 kHz (pile, fast impacts only).
// A pile impact is softer on top and longer underneath than a ground impact:
// bodies absorb, then the heap moves.
//
// NO DRUMS, NO "BONK". A kick drum is a pitched sine sweeping down; a cartoon
// bonk is a clear resonance at a few hundred Hz with a ringing tail. Neither
// can occur here: there are no tonal sources, bandpass Q stays ≤ 2.5 (a few
// ms of ring at most), and nothing sweeps in pitch. tools/audio/audio.mts
// checks these as rules. Secondary contacts land at random (exponential)
// offsets, so no impact has a pulse inside it.
//
// NO REPETITION. Every numeric parameter is jittered per seed; the node path
// reads noise from a bank of long buffers at a seeded offset; the JS path
// draws fresh seeded noise per layer. Same seed, same impact; different
// seeds never share a waveform.
//
// LEVEL. Loudness follows impact energy E = ½ m v² on a compressed law:
// 8 dB per decade of energy re a 70 kg body at 12 m/s, clamped to
// [-40, +6] dB. Mass also lowers the bands and lengthens the decays
// (size ∝ m^⅓). These numbers are starting points for a listening pass, not
// findings (see tasks/audio-design-2026-11-03.md).

import { biquad, clamp, createRandom, curveAt, dbToGain, envelopeCurve, filterInPlace, mixSeed, webAudioQ, whiteNoise, type FilterType, type Samples } from './dsp.ts';

export type Surface = 'ground' | 'pile';

export type LayerRole = 'slap' | 'flesh' | 'body' | 'sub' | 'grit' | 'limb' | 'cloth' | 'settle' | 'shift' | 'bone';

export interface NoiseLayer {
  readonly role: LayerRole;
  /** Onset after the impact's start, s. */
  readonly atS: number;
  readonly attackS: number;
  /** Exponential decay time constant, s. */
  readonly tauS: number;
  /** attackS + DECAY_TAUS · tauS. */
  readonly durationS: number;
  /** Peak gain of the envelope, before noise-bandwidth compensation. */
  readonly gain: number;
  readonly filter: FilterType;
  readonly freqHz: number;
  /** Linear Q (0.7071 = Butterworth for lowpass/highpass). */
  readonly q: number;
  /** Number of identical biquad sections in series. */
  readonly order: 1 | 2;
  /** In [0, 1): picks the noise buffer and the offset into it (node path) or salts the noise (JS path). */
  readonly noise: number;
}

export interface ImpactInput {
  /** kg. */
  readonly mass: number;
  /** Closing speed at contact, m/s. */
  readonly speed: number;
  readonly surface: Surface;
  readonly seed: number;
}

export interface ImpactRecipe extends ImpactInput {
  /** Source level re the reference impact (70 kg at 12 m/s), dB, before distance. */
  readonly levelDb: number;
  readonly layers: readonly NoiseLayer[];
  /** End of the last layer, s. */
  readonly durationS: number;
  /** The body layer's decay: how fast the impact's perceived level falls (voice stealing). */
  readonly decayTauS: number;
}

export const IMPACT_REFERENCE = { massKg: 70, speedMS: 12 } as const;

export const IMPACT_LIMITS = {
  /** Contacts slower than this make no sound (resting contact jitter). */
  minSpeedMS: 0.8,
  minDb: -40,
  maxDb: 6,
  /** dB per decade of impact energy. 10 would be energy-proportional; 8 compresses the range. */
  levelSlopeDb: 8,
  maxLayers: 10,
  /** Highest bandpass Q a recipe may use (anything higher starts to ring as a pitch). */
  maxBandQ: 2.5,
} as const;

/** Envelope length in decay time constants: 4.6 τ ≈ -40 dB, then a final segment to exact 0. */
export const DECAY_TAUS = 4.6;

/**
 * Overall recipe gain, calibrated in node (tools/audio/audio.mts) so the
 * reference impact on the ground peaks near -12 dBFS at the reference
 * distance, before the impacts bus and the limiter.
 */
export const RECIPE_GAIN = 0.14;

/** Source level of an impact re the reference impact, dB. */
export function impactLevelDb(mass: number, speed: number): number {
  if (!(mass > 0) || !(speed >= IMPACT_LIMITS.minSpeedMS)) return -Infinity;
  const energy = (mass / IMPACT_REFERENCE.massKg) * (speed / IMPACT_REFERENCE.speedMS) ** 2;
  return clamp(IMPACT_LIMITS.levelSlopeDb * Math.log10(energy), IMPACT_LIMITS.minDb, IMPACT_LIMITS.maxDb);
}

/** The impact's synthesis recipe. Deterministic in its inputs. Speeds below minSpeedMS give an empty recipe. */
export function impactRecipe(input: ImpactInput): ImpactRecipe {
  const levelDb = impactLevelDb(input.mass, input.speed);
  if (levelDb === -Infinity) return { ...input, levelDb, layers: [], durationS: 0, decayTauS: 0.1 };
  const rnd = createRandom(mixSeed(input.seed, input.surface === 'pile' ? 0x9e11 : 0x6a07));
  /** x jittered by ±amount (uniform, relative). */
  const j = (x: number, amount: number): number => x * (1 + amount * (2 * rnd() - 1));
  const between = (lo: number, hi: number): number => lo + (hi - lo) * rnd();
  /** Exponential waiting time with this mean: irregular, never a grid. */
  const gap = (mean: number): number => -mean * Math.log(1 - rnd() * 0.999);

  const mu = clamp((input.mass / IMPACT_REFERENCE.massKg) ** (1 / 3), 0.6, 1.5);
  const bright = clamp(Math.sqrt(input.speed / IMPACT_REFERENCE.speedMS), 0.35, 1.35);
  const level = dbToGain(levelDb) * RECIPE_GAIN;
  const layers: NoiseLayer[] = [];
  const add = (role: LayerRole, p: { atS?: number; attackS: number; tauS: number; gain: number; filter: FilterType; freqHz: number; q: number; order: 1 | 2 }): void => {
    const atS = p.atS ?? 0;
    layers.push({
      role,
      atS,
      attackS: p.attackS,
      tauS: p.tauS,
      durationS: p.attackS + DECAY_TAUS * p.tauS,
      gain: p.gain * level,
      filter: p.filter,
      freqHz: p.freqHz,
      q: p.q,
      order: p.order,
      noise: rnd(),
    });
  };
  const BW = Math.SQRT1_2;

  if (input.surface === 'ground') {
    add('slap', { attackS: 0.0006, tauS: j(0.005, 0.3), gain: j(0.3, 0.2) * bright * bright, filter: 'bandpass', freqHz: j(1700, 0.2) * bright, q: j(0.9, 0.2), order: 1 });
    add('flesh', { attackS: j(0.0015, 0.3), tauS: j(0.032, 0.2) * mu, gain: j(0.55, 0.15), filter: 'bandpass', freqHz: j(380, 0.15) / mu, q: j(1.1, 0.2), order: 1 });
    add('body', { attackS: j(0.0025, 0.3), tauS: j(0.075, 0.2) * mu, gain: j(1, 0.1), filter: 'lowpass', freqHz: j(160, 0.12) / mu, q: BW, order: 2 });
    add('sub', { attackS: j(0.005, 0.3), tauS: j(0.11, 0.2) * mu, gain: j(0.9, 0.15), filter: 'lowpass', freqHz: j(75, 0.1) / mu, q: BW, order: 2 });
    add('grit', { attackS: 0.001, tauS: j(0.035, 0.4), gain: j(0.1, 0.3) * bright, filter: 'highpass', freqHz: j(2800, 0.25), q: BW, order: 1 });
    const limbs = 1 + (rnd() < 0.45 ? 1 : 0);
    let at = 0.04;
    for (let k = 0; k < limbs; k++) {
      at += gap(0.09);
      add('limb', { atS: at, attackS: j(0.002, 0.3), tauS: j(0.03, 0.3), gain: between(0.25, 0.45) * 0.7 ** k, filter: 'lowpass', freqHz: j(280, 0.2) / mu, q: BW, order: 2 });
    }
  } else {
    add('slap', { attackS: 0.0006, tauS: j(0.004, 0.3), gain: j(0.14, 0.2) * bright * bright, filter: 'bandpass', freqHz: j(1400, 0.2) * bright, q: j(0.8, 0.2), order: 1 });
    add('flesh', { attackS: j(0.002, 0.3), tauS: j(0.05, 0.2) * mu, gain: j(0.5, 0.15), filter: 'bandpass', freqHz: j(330, 0.15) / mu, q: j(1, 0.2), order: 1 });
    add('body', { attackS: j(0.003, 0.3), tauS: j(0.11, 0.2) * mu, gain: j(1, 0.1), filter: 'lowpass', freqHz: j(125, 0.12) / mu, q: BW, order: 2 });
    add('sub', { attackS: j(0.006, 0.3), tauS: j(0.17, 0.2) * mu, gain: j(0.85, 0.15), filter: 'lowpass', freqHz: j(62, 0.1) / mu, q: BW, order: 2 });
    add('cloth', { attackS: between(0.03, 0.06), tauS: between(0.12, 0.2), gain: j(0.05, 0.3) * bright, filter: 'bandpass', freqHz: j(2300, 0.25), q: j(0.7, 0.2), order: 1 });
    add('settle', { atS: between(0.03, 0.09), attackS: between(0.08, 0.14), tauS: between(0.16, 0.26) * mu, gain: j(0.16, 0.2) * mu, filter: 'lowpass', freqHz: j(230, 0.2), q: BW, order: 2 });
    const shifts = Math.min(3, 1 + Math.floor(rnd() * (1 + 2 * bright)));
    let at = 0.05;
    let firstShift = 0;
    for (let k = 0; k < shifts; k++) {
      at += gap(0.11);
      if (k === 0) firstShift = at;
      add('shift', { atS: at, attackS: j(0.003, 0.3), tauS: j(0.045, 0.3) * mu, gain: j(0.38, 0.2) * 0.65 ** k, filter: 'lowpass', freqHz: j(240, 0.25) / mu, q: BW, order: 2 });
    }
    if (input.speed >= 8 && rnd() < 0.12 * bright * bright) {
      add('bone', { atS: firstShift + 0.002, attackS: 0.0004, tauS: 0.0035, gain: 0.05, filter: 'bandpass', freqHz: j(2100, 0.2), q: 2.2, order: 1 });
    }
  }

  const durationS = layers.reduce((m, l) => Math.max(m, l.atS + l.durationS), 0);
  const body = layers.find((l) => l.role === 'body');
  return { ...input, levelDb, layers, durationS, decayTauS: body?.tauS ?? 0.1 };
}

/**
 * Gain that brings white noise in [-1, 1) through this layer's filter to
 * roughly the same RMS whatever the band, so `gain` means loudness rather
 * than bandwidth. Uses the filters' equivalent noise bandwidths; exact
 * enough for a level, and identical in both render paths.
 */
export function bandCompensation(layer: Pick<NoiseLayer, 'filter' | 'freqHz' | 'q' | 'order'>, sampleRate: number): number {
  const nyquist = sampleRate / 2;
  const f = clamp(layer.freqHz, 1, nyquist - 1);
  let enbw: number;
  switch (layer.filter) {
    case 'lowpass':
      enbw = layer.order === 1 ? 1.11 * f : 0.833 * f;
      break;
    case 'highpass':
      enbw = nyquist - f;
      break;
    case 'bandpass':
      enbw = (Math.PI * f) / (2 * layer.q * layer.order);
      break;
  }
  return 1 / Math.sqrt(clamp(enbw / nyquist, 1e-5, 1));
}

/** The layer's envelope curve with its peak gain and band compensation applied. */
export function layerCurve(layer: NoiseLayer, sampleRate: number): Samples {
  const curve = envelopeCurve(layer.attackS, layer.tauS, layer.durationS);
  const g = layer.gain * bandCompensation(layer, sampleRate);
  for (let i = 0; i < curve.length; i++) curve[i] = (curve[i] ?? 0) * g;
  return curve;
}

/** Renders a recipe to mono samples in JS (node tests, bed texture). Deterministic in recipe.seed. */
export function renderRecipe(recipe: ImpactRecipe, sampleRate: number): Samples {
  const out = new Float32Array(Math.ceil(recipe.durationS * sampleRate) + 1);
  recipe.layers.forEach((layer, index) => {
    const n = Math.ceil(layer.durationS * sampleRate);
    const buf = whiteNoise(n, mixSeed(recipe.seed, 0x51ed + index + Math.floor(layer.noise * 65536)));
    const c = biquad(layer.filter, layer.freqHz, layer.q, sampleRate);
    for (let k = 0; k < layer.order; k++) filterInPlace(buf, c);
    const curve = layerCurve(layer, sampleRate);
    const start = Math.round(layer.atS * sampleRate);
    for (let i = 0; i < n && start + i < out.length; i++) {
      out[start + i] = (out[start + i] ?? 0) + (buf[i] ?? 0) * curveAt(curve, layer.durationS, i / sampleRate);
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Web Audio playback. Nothing below runs at import time, so node can import
// this module for the pure functions above.

/** Seconds of noise in each bank buffer: longer than any layer, so a seeded offset always fits. */
export const NOISE_BANK_SECONDS = 3;

/** A bank of seeded white-noise buffers that every impact voice reads from at its own offset. */
export function createNoiseBank(ctx: BaseAudioContext, count = 4, seed = 0x0b0d1e5): AudioBuffer[] {
  const bank: AudioBuffer[] = [];
  const length = Math.round(NOISE_BANK_SECONDS * ctx.sampleRate);
  for (let i = 0; i < count; i++) {
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    buffer.copyToChannel(whiteNoise(length, mixSeed(seed, i)), 0);
    bank.push(buffer);
  }
  return bank;
}

export interface PlayingImpact {
  /** All layers sum here; the caller connects it (to a slot's panner). */
  readonly output: GainNode;
  readonly startS: number;
  readonly endS: number;
  /** Fades the impact out over fadeS from atS and stops its sources (voice stealing). */
  stop(atS: number, fadeS: number): void;
}

/** Schedules one impact at `when` (context seconds) into `destination`. */
export function playImpact(ctx: BaseAudioContext, recipe: ImpactRecipe, destination: AudioNode, when: number, bank: readonly AudioBuffer[]): PlayingImpact {
  const output = ctx.createGain();
  output.connect(destination);
  const sources: AudioBufferSourceNode[] = [];
  let last: AudioBufferSourceNode | null = null;
  let lastEnd = when;
  for (const layer of recipe.layers) {
    const buffer = bank[Math.floor(layer.noise * 4096) % Math.max(1, bank.length)];
    if (buffer === undefined) break;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    let node: AudioNode = src;
    for (let k = 0; k < layer.order; k++) {
      const f = ctx.createBiquadFilter();
      f.type = layer.filter;
      f.frequency.value = layer.freqHz;
      f.Q.value = webAudioQ(layer.filter, layer.q);
      node.connect(f);
      node = f;
    }
    const env = ctx.createGain();
    env.gain.value = 0;
    const t0 = when + layer.atS;
    env.gain.setValueCurveAtTime(layerCurve(layer, ctx.sampleRate), t0, layer.durationS);
    node.connect(env);
    env.connect(output);
    const offset = ((layer.noise * 65536) % 1) * Math.max(0, buffer.duration - layer.durationS - 0.01);
    src.start(t0, offset, layer.durationS);
    sources.push(src);
    if (t0 + layer.durationS >= lastEnd) {
      lastEnd = t0 + layer.durationS;
      last = src;
    }
  }
  const release = (): void => output.disconnect();
  if (last === null) release();
  else last.onended = release;
  let endS = lastEnd;
  return {
    output,
    startS: when,
    get endS() {
      return endS;
    },
    stop(atS: number, fadeS: number): void {
      const at = Math.max(atS, when);
      output.gain.cancelScheduledValues(at);
      output.gain.setValueAtTime(1, at);
      output.gain.linearRampToValueAtTime(0, at + fadeS);
      for (const s of sources) s.stop(at + fadeS);
      endS = Math.min(endS, at + fadeS);
    },
  };
}
