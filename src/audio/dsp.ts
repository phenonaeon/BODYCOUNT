// Pure DSP helpers for the audio bus (D-016; todo M2 "Web Audio bus"). No Web
// Audio objects, no DOM, no three.js: node runs this file directly
// (tools/audio/audio.mts), and the bed and wind textures are rendered with it
// into AudioBuffers at graph build time.
//
// The biquad maths follows the Web Audio spec's BiquadFilterNode formulas
// (the RBJ cookbook), so a recipe rendered here in JS and the same recipe
// played through BiquadFilterNodes describe the same filter. One difference
// is deliberate and lives in one place (`webAudioQ`): for lowpass and
// highpass the node's Q is in dB, while recipes carry a linear Q.
//
// The seeded generator is a copy of scenes/witness/rng.ts (mulberry32 and
// FNV-1a). It is copied, not imported, so audio/ does not depend on a scene.

/** A position or direction in the listener's frame: metres, right-handed, +Y up (stage-local for the witness scene). */
export type Vec3 = readonly [number, number, number];

/** Samples or a curve, ArrayBuffer-backed as AudioBuffer.copyToChannel and setValueCurveAtTime require. */
export type Samples = Float32Array<ArrayBuffer>;

export const dbToGain = (db: number): number => (db === -Infinity || db < -300 ? 0 : 10 ** (db / 20));
export const gainToDb = (gain: number): number => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);
export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** FNV-1a 32-bit hash of a string, mixed with a numeric salt (same as scenes/witness/rng.ts). */
export function hashSeed(text: string, salt = 0): number {
  let h = 0x811c9dc5 ^ (salt >>> 0);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Combines two 32-bit seeds into one (a murmur3-style finaliser over a ^ b·φ). */
export function mixSeed(a: number, b: number): number {
  let h = (a ^ Math.imul(b >>> 0, 0x9e3779b1)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32: a small, fast 32-bit generator returning numbers in [0, 1). */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White noise in [-1, 1), seeded. */
export function whiteNoise(length: number, seed: number): Samples {
  const rnd = createRandom(seed);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = rnd() * 2 - 1;
  return out;
}

export type FilterType = 'lowpass' | 'highpass' | 'bandpass';

/** Normalised biquad (a0 = 1). */
export interface Biquad {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

/**
 * Coefficients for one biquad section, per the Web Audio spec. `q` is linear
 * for every type here (0.7071 is Butterworth for lowpass and highpass).
 */
export function biquad(type: FilterType, freqHz: number, q: number, sampleRate: number): Biquad {
  const f = clamp(freqHz, 1, sampleRate / 2 - 1);
  const w0 = (2 * Math.PI * f) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(1e-4, q));
  const a0 = 1 + alpha;
  let b0: number, b1: number, b2: number;
  switch (type) {
    case 'lowpass':
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      break;
    case 'highpass':
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      break;
    case 'bandpass':
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      break;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/** The value for BiquadFilterNode.Q given a recipe's linear q: dB for lowpass/highpass, linear for bandpass (Web Audio spec). */
export function webAudioQ(type: FilterType, q: number): number {
  return type === 'bandpass' ? q : 20 * Math.log10(Math.max(1e-4, q));
}

/** Runs one biquad section over `buf` in place (transposed direct form II). */
export function filterInPlace(buf: Float32Array, c: Biquad): void {
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i] ?? 0;
    const y = c.b0 * x + z1;
    z1 = c.b1 * x - c.a1 * y + z2;
    z2 = c.b2 * x - c.a2 * y;
    buf[i] = y;
  }
}

/**
 * Attack-then-exponential-decay envelope as a curve for
 * AudioParam.setValueCurveAtTime over `durationS`. It starts at 0, peaks at
 * 1 after `attackS`, decays with time constant `tauS`, and ends at exactly 0
 * so a layer never leaves a residue. The point count adapts so the attack is
 * at least one segment long (setValueCurveAtTime interpolates linearly).
 */
export function envelopeCurve(attackS: number, tauS: number, durationS: number): Samples {
  const step = Math.min(attackS, tauS / 4);
  const n = clamp(Math.ceil(durationS / Math.max(1e-5, step)) + 2, 16, 2048);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i * durationS) / (n - 1);
    out[i] = t < attackS ? t / attackS : Math.exp(-(t - attackS) / tauS);
  }
  out[0] = 0;
  out[n - 1] = 0;
  return out;
}

/** Value of a setValueCurveAtTime curve at time t in [0, durationS] (linear interpolation, as the node does). */
export function curveAt(curve: Float32Array, durationS: number, t: number): number {
  if (t <= 0 || t >= durationS) return 0;
  const x = (t / durationS) * (curve.length - 1);
  const k = Math.floor(x);
  const f = x - k;
  return (curve[k] ?? 0) * (1 - f) + (curve[k + 1] ?? 0) * f;
}

/**
 * Makes `rendered` (length ≥ length + fade) loop seamlessly at `length`: the
 * tail past `length` is cross-faded (equal power) into the head, so sample
 * length-1 is followed naturally by sample 0.
 */
export function seamlessLoop(rendered: Float32Array, length: number, fade: number): Samples {
  if (rendered.length < length + fade) throw new Error('seamlessLoop: render the loop plus its fade');
  const out = rendered.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const p = (i + 0.5) / fade;
    out[i] = (rendered[i] ?? 0) * Math.sin((Math.PI / 2) * p) + (rendered[length + i] ?? 0) * Math.cos((Math.PI / 2) * p);
  }
  return out;
}

export function rms(buf: Float32Array, from = 0, to = buf.length): number {
  let s = 0;
  for (let i = from; i < to; i++) s += (buf[i] ?? 0) ** 2;
  return to > from ? Math.sqrt(s / (to - from)) : 0;
}

export function peak(buf: Float32Array, from = 0, to = buf.length): number {
  let p = 0;
  for (let i = from; i < to; i++) p = Math.max(p, Math.abs(buf[i] ?? 0));
  return p;
}

/** Scales `buf` in place so its RMS is `target`; returns the gain applied. */
export function normaliseRms(buf: Float32Array, target: number): number {
  const r = rms(buf);
  const g = r > 0 ? target / r : 0;
  for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] ?? 0) * g;
  return g;
}
