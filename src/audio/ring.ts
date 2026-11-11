// The ring's sub-bass and the aftermath silence (D-016; todo M2 "ring
// sub-bass", "aftermath silence"; deep dive §9; design spec §6).
//
// RING. "A slow, sub-audible bass tone, felt more than heard, like sitting
// under a wind turbine" (deep dive §9). Its level follows the count the ring
// holds, the deaths across visited events (the same figure the ring legend
// shows), on a log scale: 0 is silence; Bhopal's 20,000 sits near the middle;
// the corpus total (1.82 billion) is the top. The pitch sinks a little as
// the count grows (34 → 27 Hz), so the ring gets heavier, not just louder.
// - A sine at f, plus a quiet sine at 2f so laptop and phone speakers, which
//   reproduce nothing at 30 Hz, carry at least an implication of it.
// - Lowpassed noise under 45 Hz: pressure, not pitch.
// - A slow drift in level from two incommensurate LFOs (16 s and 10 s
//   periods). It never repeats on a felt period, so it is not a pulse.
//   (A real turbine's blade-pass thump would be a rhythm; we leave it out.)
//
// AFTERMATH. Design spec §6: when the event concludes, emission stops, the
// pile settles, "only wind on cloth and distant ambient remain", and the
// silence lands before anything else happens. `aftermathPlan` gives the
// schedule: hold (the last impacts finish naturally), then a linear duck of
// the event bus (impacts + bed) to exact 0. The bus drops impacts that arrive
// after the duck starts until the next event begins.

import { clamp, dbToGain, mixSeed, whiteNoise } from './dsp.ts';
import { ParamLevel } from './param.ts';

export const RING_DEFAULTS = {
  /** Top of the log scale: above the corpus central total (1,816,114,332 over 89 counted events). */
  maxCount: 2e9,
  /** Level at a count of 1, dB. */
  minDb: -42,
  /** Level at maxCount, dB. */
  maxDb: -14,
  highHz: 34,
  lowHz: 27,
  /** The 2f partial, dB re the fundamental. */
  octaveDb: -14,
  /** The sub-45 Hz noise, dB re the fundamental's RMS. */
  rumbleDb: -10,
  /** Level and pitch changes glide over these (a swell, never a step). */
  levelRampS: 3,
  pitchRampS: 6,
  /** Depth of the slow level drift (linear, each LFO). */
  driftDepth: 0.12,
  driftHz: [0.061, 0.097],
} as const;

/** Position of a count on the ring's log scale, in [0, 1]. */
export function ringPosition(count: number, maxCount: number = RING_DEFAULTS.maxCount): number {
  if (!(count > 0)) return 0;
  return clamp(Math.log10(1 + count) / Math.log10(1 + maxCount), 0, 1);
}

/** Ring level for a visited count, dB; -Infinity (silence) at 0. Monotone in the count. */
export function ringLevelDb(count: number): number {
  if (!(count >= 1)) return -Infinity;
  const p = ringPosition(count);
  const p1 = ringPosition(1);
  return RING_DEFAULTS.minDb + ((RING_DEFAULTS.maxDb - RING_DEFAULTS.minDb) * (p - p1)) / (1 - p1);
}

export function ringFundamentalHz(count: number): number {
  return RING_DEFAULTS.highHz + (RING_DEFAULTS.lowHz - RING_DEFAULTS.highHz) * ringPosition(count);
}

export const AFTERMATH_DEFAULTS = {
  /** Let the last impacts and the bed finish before the duck starts (s). */
  holdS: 0.8,
  /** Duck length (s): linear to exact 0. */
  fadeS: 2.4,
} as const;

export interface AftermathOptions {
  holdS?: number;
  fadeS?: number;
}

export interface AftermathPlan {
  /** Context time the duck starts; impacts at or after it are dropped. */
  readonly fadeStartS: number;
  /** Context time from which the event bus is digitally silent. */
  readonly silentAtS: number;
}

export function aftermathPlan(nowS: number, options: AftermathOptions = {}): AftermathPlan {
  const holdS = Math.max(0, options.holdS ?? AFTERMATH_DEFAULTS.holdS);
  const fadeS = Math.max(0, options.fadeS ?? AFTERMATH_DEFAULTS.fadeS);
  return { fadeStartS: nowS + holdS, silentAtS: nowS + holdS + fadeS };
}

// ---------------------------------------------------------------------------
// Web Audio. Nothing below runs at import time.

/** The ring drone: built once, silent (gain exactly 0) until a count is set. */
export class RingVoice {
  private readonly ctx: BaseAudioContext;
  private readonly fundamental: OscillatorNode;
  private readonly octave: OscillatorNode;
  private readonly sources: AudioScheduledSourceNode[];
  private readonly level: ParamLevel;
  private count = 0;

  constructor(ctx: BaseAudioContext, destination: AudioNode, seed = 0x5b) {
    this.ctx = ctx;
    const level = ctx.createGain();
    this.level = new ParamLevel(level.gain, 0);
    level.connect(destination);

    const drift = ctx.createGain();
    drift.gain.value = 1;
    drift.connect(level);

    const f = RING_DEFAULTS.highHz;
    this.fundamental = ctx.createOscillator();
    this.fundamental.frequency.value = f;
    this.fundamental.connect(drift);

    this.octave = ctx.createOscillator();
    this.octave.frequency.value = 2 * f;
    const octaveGain = ctx.createGain();
    octaveGain.gain.value = dbToGain(RING_DEFAULTS.octaveDb);
    this.octave.connect(octaveGain).connect(drift);

    // Noise under 45 Hz, scaled to the fundamental's RMS (0.707) plus rumbleDb.
    const seconds = 7.3;
    const noise = ctx.createBuffer(1, Math.round(seconds * ctx.sampleRate), ctx.sampleRate);
    noise.copyToChannel(whiteNoise(noise.length, mixSeed(seed, 0x41)), 0);
    const rumble = ctx.createBufferSource();
    rumble.buffer = noise;
    rumble.loop = true;
    const lp1 = ctx.createBiquadFilter();
    const lp2 = ctx.createBiquadFilter();
    for (const lp of [lp1, lp2]) {
      lp.type = 'lowpass';
      lp.frequency.value = 45;
      lp.Q.value = -3.01;
    }
    const rumbleRms = Math.sqrt(1 / 3) * Math.sqrt((0.833 * 45) / (ctx.sampleRate / 2));
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = (Math.SQRT1_2 / rumbleRms) * dbToGain(RING_DEFAULTS.rumbleDb);
    rumble.connect(lp1).connect(lp2).connect(rumbleGain).connect(drift);

    const lfos: OscillatorNode[] = [];
    for (const hz of RING_DEFAULTS.driftHz) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = hz;
      const depth = ctx.createGain();
      depth.gain.value = RING_DEFAULTS.driftDepth;
      lfo.connect(depth).connect(drift.gain);
      lfos.push(lfo);
    }

    this.sources = [this.fundamental, this.octave, rumble, ...lfos];
    for (const s of this.sources) s.start(0);
  }

  /** Sets the visited count (deaths in the ring) at `when`; the level and pitch glide there. */
  set(count: number, when: number = this.ctx.currentTime): void {
    this.count = Math.max(0, count);
    const db = ringLevelDb(this.count);
    this.level.to(dbToGain(db), when, RING_DEFAULTS.levelRampS);
    const f = ringFundamentalHz(this.count);
    this.fundamental.frequency.setTargetAtTime(f, when, RING_DEFAULTS.pitchRampS / 3);
    this.octave.frequency.setTargetAtTime(2 * f, when, RING_DEFAULTS.pitchRampS / 3);
  }

  get visited(): number {
    return this.count;
  }

  /** Ramps to silence (aftermath with `ring: true`). */
  silence(fadeStartS: number, fadeS: number): void {
    this.level.to(0, fadeStartS, fadeS);
  }

  /** Restores the level for the current count. */
  restore(when: number, rampS: number = RING_DEFAULTS.levelRampS): void {
    this.level.to(dbToGain(ringLevelDb(this.count)), when, rampS);
  }

  dispose(): void {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
      s.disconnect();
    }
  }
}
