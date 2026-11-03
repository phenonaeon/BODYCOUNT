// Ambience: distant wind (deep dive §7 "ambient distant wind that persists
// into the globe scene"; design spec §6 "only wind on cloth and distant
// ambient remain"). One loopable texture rendered in JS at graph build time,
// on its own bus, untouched by the aftermath duck unless asked.
//
// Gusts come from smoothed random steps, not an LFO, so there is no period
// to hear. Pure synthesis above the line; Web Audio below it.

import { biquad, clamp, createRandom, dbToGain, filterInPlace, mixSeed, normaliseRms, seamlessLoop, whiteNoise, type Samples } from './dsp.ts';
import { ParamLevel } from './param.ts';

export const WIND_TEXTURE_RMS = 0.1;

export interface WindTextureOptions {
  readonly sampleRate: number;
  readonly seconds: number;
  readonly seed: number;
}

/** A loopable wind texture: lowpassed noise under a slow, irregular gust envelope, plus a little airy band. */
export function synthWindTexture(o: WindTextureOptions): Samples {
  const length = Math.round(o.seconds * o.sampleRate);
  const fade = Math.round(2 * o.sampleRate);
  const n = length + fade;
  const rnd = createRandom(mixSeed(o.seed, 0x3d));
  // Gust envelope: a new random target every 0.6-3 s, approached with a 1.2 s time constant.
  const gust = new Float32Array(n);
  const k = Math.exp(-1 / (1.2 * o.sampleRate));
  let g = 0.5;
  let target = 0.5;
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i >= next) {
      target = 0.25 + 0.75 * rnd() ** 1.5;
      next = i + Math.round((0.6 + 2.4 * rnd()) * o.sampleRate);
    }
    g = target + (g - target) * k;
    gust[i] = g;
  }
  const body = whiteNoise(n, mixSeed(o.seed, 1));
  const lp = biquad('lowpass', 380, Math.SQRT1_2, o.sampleRate);
  filterInPlace(body, lp);
  filterInPlace(body, lp);
  const air = whiteNoise(n, mixSeed(o.seed, 2));
  filterInPlace(air, biquad('bandpass', 900, 0.6, o.sampleRate));
  normaliseRms(body, 1);
  normaliseRms(air, 1);
  const mixed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const gi = gust[i] ?? 0;
    mixed[i] = (body[i] ?? 0) * gi + 0.12 * (air[i] ?? 0) * gi * gi;
  }
  const looped = seamlessLoop(mixed, length, fade);
  normaliseRms(looped, WIND_TEXTURE_RMS);
  return looped;
}

/** Ambience level for a 0..1 setting, dB: 0 is silence, 1 is -6 dB re the texture. */
export function ambienceDb(level: number): number {
  if (!(level > 0)) return -Infinity;
  return -36 + 30 * clamp(level, 0, 1);
}

// ---------------------------------------------------------------------------

const textureCache = new Map<string, Samples>();

function windTexture(sampleRate: number, seed: number): Samples {
  const key = `${sampleRate.toString()}:${seed.toString()}`;
  let t = textureCache.get(key);
  if (t === undefined) {
    t = synthWindTexture({ sampleRate, seconds: 23.3, seed });
    textureCache.set(key, t);
  }
  return t;
}

export class AmbienceVoice {
  private readonly source: AudioBufferSourceNode;
  private readonly level: ParamLevel;
  private setting = 0;

  constructor(ctx: BaseAudioContext, destination: AudioNode, seed = 0x77) {
    const texture = windTexture(ctx.sampleRate, seed);
    const buffer = ctx.createBuffer(1, texture.length, ctx.sampleRate);
    buffer.copyToChannel(texture, 0);
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    const gain = ctx.createGain();
    this.level = new ParamLevel(gain.gain, 0);
    this.source.connect(gain).connect(destination);
    this.source.start(0);
  }

  /** 0..1; glides over rampS. */
  set(level: number, when: number, rampS = 2): void {
    this.setting = clamp(level, 0, 1);
    this.level.to(dbToGain(ambienceDb(this.setting)), when, rampS);
  }

  silence(fadeStartS: number, fadeS: number): void {
    this.level.to(0, fadeStartS, fadeS);
  }

  restore(when: number, rampS = 2): void {
    this.level.to(dbToGain(ambienceDb(this.setting)), when, rampS);
  }

  dispose(): void {
    try {
      this.source.stop();
    } catch {
      // already stopped
    }
    this.source.disconnect();
  }
}
