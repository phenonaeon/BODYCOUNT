// Audio bus pure-logic test (todo M2 "Web Audio bus", D-016): impact levels
// and recipes (rendered in JS), the voice pool and its stealing rules, the
// impact bed's level/density law, the ring's log scale, the aftermath plan,
// the sound preference and switch (consent.ts), the witness bench's landing
// timing (src/dev/witness/landings.ts), the loopable textures and the output
// ceiling curve.
// No browser: tools/audio/browser.mts renders the real graph offline.
// Usage: node tools/audio/audio.mts   (npm run audio:test)

import { biquad, createRandom, dbToGain, envelopeCurve, filterInPlace, gainToDb, peak, rms, type Samples, type Vec3 } from '../../src/audio/dsp.ts';
import { IMPACT_LIMITS, RECIPE_GAIN, impactLevelDb, impactRecipe, renderRecipe, type ImpactRecipe, type Surface } from '../../src/audio/impact.ts';
import { BED_TEXTURE_RMS, BedEstimator, VOICE_DEFAULTS, VoiceScheduler, bedDensity, bedLevelDb, distanceGain, levelAtListener, synthBedTexture, type SlotState } from '../../src/audio/voices.ts';
import { AFTERMATH_DEFAULTS, RING_DEFAULTS, aftermathPlan, ringFundamentalHz, ringLevelDb } from '../../src/audio/ring.ts';
import { WIND_TEXTURE_RMS, ambienceDb, synthWindTexture } from '../../src/audio/ambience.ts';
import { BUS_LEVELS, ceilingCurve } from '../../src/audio/bus.ts';
import {
  SOUND_STORAGE_KEY, createSoundSwitch, initialSoundChoice, loadSoundChoice, parseSoundChoice, saveSoundChoice, type PreferenceStore, type SoundTarget,
} from '../../src/audio/index.ts';
import { LANDING_DEFAULTS, LandingTracker, ballisticSpeed, predictLanding } from '../../src/dev/witness/landings.ts';

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const info = (what: string): void => console.log(`info ${what}`);
const f1 = (x: number): string => x.toFixed(1);
const f2 = (x: number): string => x.toFixed(2);
const SR = 48_000;
const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** Fraction of a signal's energy below ~200 Hz. */
function lowFraction(x: Samples): number {
  const low = x.slice();
  const c = biquad('lowpass', 200, Math.SQRT1_2, SR);
  filterInPlace(low, c);
  filterInPlace(low, c);
  const total = rms(x) ** 2;
  return total > 0 ? rms(low) ** 2 / total : 0;
}

/** Fraction of a signal's energy above ~1 kHz. */
function highFraction(x: Samples): number {
  const hi = x.slice();
  const c = biquad('highpass', 1000, Math.SQRT1_2, SR);
  filterInPlace(hi, c);
  filterInPlace(hi, c);
  const total = rms(x) ** 2;
  return total > 0 ? rms(hi) ** 2 / total : 0;
}

/** Time (s) by which 90% of the energy has arrived. */
function t90(x: Samples): number {
  let total = 0;
  for (const v of x) total += v * v;
  let acc = 0;
  for (let i = 0; i < x.length; i++) {
    acc += (x[i] ?? 0) ** 2;
    if (acc >= 0.9 * total) return i / SR;
  }
  return x.length / SR;
}

function correlation(a: Samples, b: Samples): number {
  const n = Math.min(a.length, b.length);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

// ---------------------------------------------------------------------------
console.log('# impact level');
{
  check(impactLevelDb(70, 12) === 0, 'reference impact (70 kg, 12 m/s) is 0 dB');
  const masses = [40, 55, 70, 85, 100];
  const speeds = [1, 3, 6, 12, 18, 24];
  let monotone = true;
  for (let i = 1; i < masses.length; i++) monotone &&= impactLevelDb(masses[i] ?? 0, 10) > impactLevelDb(masses[i - 1] ?? 0, 10);
  for (let i = 1; i < speeds.length; i++) monotone &&= impactLevelDb(70, speeds[i] ?? 0) > impactLevelDb(70, speeds[i - 1] ?? 0);
  check(monotone, 'level rises with mass and with speed');
  check(impactLevelDb(70, IMPACT_LIMITS.minSpeedMS * 0.9) === -Infinity && impactLevelDb(0, 10) === -Infinity, `contacts under ${IMPACT_LIMITS.minSpeedMS.toString()} m/s, or massless, are silent`);
  check(impactLevelDb(500, 100) === IMPACT_LIMITS.maxDb && impactLevelDb(30, 0.85) >= IMPACT_LIMITS.minDb, `level clamped to [${IMPACT_LIMITS.minDb.toString()}, ${IMPACT_LIMITS.maxDb.toString()}] dB`);
  info(`levels re reference: 70 kg at 3 / 6 / 20 m/s = ${f1(impactLevelDb(70, 3))} / ${f1(impactLevelDb(70, 6))} / ${f1(impactLevelDb(70, 20))} dB`);
  check(distanceGain(1) === 1 && distanceGain(5) === 1, 'inside the reference distance the gain is 1 (PannerNode inverse model)');
  const d30 = distanceGain(30);
  check(Math.abs(d30 - 5 / (5 + 0.7 * 25)) < 1e-12, `30 m gain matches the inverse model (${f1(gainToDb(d30))} dB)`);
  check(Math.abs(levelAtListener(0, [30, 0, 0], [0, 0, 0]) - gainToDb(d30)) < 1e-9, 'level at listener = source level + distance attenuation');
}

// ---------------------------------------------------------------------------
console.log('\n# impact recipes');
const recipe = (mass: number, speed: number, surface: Surface, seed: number): ImpactRecipe => impactRecipe({ mass, speed, surface, seed });
{
  check(JSON.stringify(recipe(70, 12, 'pile', 7)) === JSON.stringify(recipe(70, 12, 'pile', 7)), 'same inputs, same recipe');
  const all: ImpactRecipe[] = [];
  for (let s = 0; s < 1000; s++) for (const surface of ['ground', 'pile'] as const) all.push(recipe(40 + (s % 7) * 9, 1 + (s % 23), surface, s));
  let rulesOk = true;
  let maxLayers = 0, maxDur = 0, maxQ = 0;
  for (const r of all) {
    maxLayers = Math.max(maxLayers, r.layers.length);
    maxDur = Math.max(maxDur, r.durationS);
    for (const l of r.layers) {
      if (l.filter === 'bandpass') maxQ = Math.max(maxQ, l.q);
      if (l.filter !== 'bandpass' && l.q > 0.75) rulesOk = false;
      if (l.filter === 'lowpass' && l.freqHz < 30) rulesOk = false;
    }
  }
  check(rulesOk && maxQ <= IMPACT_LIMITS.maxBandQ, `no tonal layers: noise only, bandpass Q ≤ ${IMPACT_LIMITS.maxBandQ.toString()} (max ${f2(maxQ)}), lowpass/highpass unresonant`);
  check(maxLayers <= IMPACT_LIMITS.maxLayers, `≤ ${IMPACT_LIMITS.maxLayers.toString()} layers per impact (max ${maxLayers.toString()})`);
  check(maxDur <= 2, `every impact ends within 2 s (max ${f2(maxDur)} s)`);
  const env = envelopeCurve(0.003, 0.1, 0.5);
  check(env[0] === 0 && env[env.length - 1] === 0 && Math.abs(peak(env) - 1) < 0.05, 'envelopes start and end at exact 0 and peak at 1');

  // Variation: the same body and speed, 300 seeds → no two recipes alike.
  const same = Array.from({ length: 300 }, (_, s) => recipe(70, 12, 'pile', s));
  const vec = (r: ImpactRecipe): number[] => r.layers.flatMap((l) => [l.atS, l.tauS, l.freqHz, l.gain, l.q]);
  let minDist = Infinity;
  for (let i = 0; i < same.length; i++) {
    for (let j = i + 1; j < same.length; j++) {
      const a = vec(same[i] as ImpactRecipe), b = vec(same[j] as ImpactRecipe);
      if (a.length !== b.length) continue;
      let d = 0;
      for (let k = 0; k < a.length; k++) d = Math.max(d, Math.abs((a[k] ?? 0) - (b[k] ?? 0)) / Math.max(1e-9, Math.abs(a[k] ?? 0)));
      minDist = Math.min(minDist, d);
    }
  }
  check(minDist > 0.005, `300 seeds of one body and speed: every pair differs by > 0.5% in some parameter (min ${(minDist * 100).toFixed(1)}%)`);

  // Secondary contacts are irregular: inter-onset gaps have a high coefficient of variation.
  const gaps: number[] = [];
  for (let s = 0; s < 2000; s++) {
    const onsets = recipe(70, 18, 'pile', s).layers.filter((l) => l.role === 'shift').map((l) => l.atS);
    for (let i = 1; i < onsets.length; i++) gaps.push((onsets[i] ?? 0) - (onsets[i - 1] ?? 0));
  }
  const gm = mean(gaps);
  const cv = Math.sqrt(mean(gaps.map((g) => (g - gm) ** 2))) / gm;
  check(gaps.length > 500 && cv > 0.6, `secondary contacts are not a pulse: inter-onset CV ${f2(cv)} over ${gaps.length.toString()} gaps (a grid would be ~0)`);
}

console.log('\n# impact renders (JS)');
{
  const renders = (mass: number, speed: number, surface: Surface, n = 24, base = 0): Samples[] => Array.from({ length: n }, (_, s) => renderRecipe(recipe(mass, speed, surface, base + s), SR));
  const ref = renders(70, 12, 'ground');
  const refPeakDb = mean(ref.map((x) => gainToDb(peak(x))));
  check(refPeakDb > -16 && refPeakDb < -8, `reference ground impact peaks at ${f1(refPeakDb)} dBFS at the reference distance (target ≈ -12; RECIPE_GAIN ${RECIPE_GAIN.toString()})`);
  const refPile = renders(70, 12, 'pile');
  info(`reference pile impact peaks at ${f1(mean(refPile.map((x) => gainToDb(peak(x)))))} dBFS`);
  const loud = renders(110, 26, 'ground');
  const loudPeak = Math.max(...loud.map((x) => peak(x)));
  check(gainToDb(loudPeak) < -1, `loudest plausible impact (110 kg at 26 m/s) at the reference distance peaks at ${f1(gainToDb(loudPeak))} dBFS, before the limiter`);
  let finite = true, tailsQuiet = true;
  for (const x of [...ref, ...refPile, ...loud]) {
    for (const v of x) if (!Number.isFinite(v)) finite = false;
    if (Math.abs(x[x.length - 1] ?? 1) > 1e-5 * peak(x) || peak(x, x.length - Math.round(0.002 * SR)) > 1.6e-2 * peak(x)) tailsQuiet = false;
  }
  check(finite, 'renders are finite');
  check(tailsQuiet, 'every render ends in silence: last sample < -100 dB, last 2 ms < -36 dB re its peak (layers decay to -40 dB, then ramp to 0)');

  const light = mean(renders(50, 12, 'pile', 30, 100).map(lowFraction));
  const heavy = mean(renders(95, 12, 'pile', 30, 100).map(lowFraction));
  check(heavy > light, `heavier is darker: energy below 200 Hz ${(light * 100).toFixed(0)}% at 50 kg → ${(heavy * 100).toFixed(0)}% at 95 kg`);
  const slow = renders(70, 4, 'ground', 30, 200);
  const fast = renders(70, 20, 'ground', 30, 200);
  const hiSlow = mean(slow.map(highFraction)), hiFast = mean(fast.map(highFraction));
  check(hiFast > 1.5 * hiSlow, `faster is brighter: energy above 1 kHz ${(hiSlow * 100).toFixed(2)}% at 4 m/s → ${(hiFast * 100).toFixed(2)}% at 20 m/s`);
  check(mean(fast.map((x) => rms(x))) > 2 * mean(slow.map((x) => rms(x))), 'faster is louder (RMS more than doubles from 4 to 20 m/s)');
  const tg = mean(ref.map(t90)), tp = mean(refPile.map(t90));
  check(tp > 1.3 * tg, `a pile impact lasts longer than a ground impact (90% energy by ${(tg * 1000).toFixed(0)} ms vs ${(tp * 1000).toFixed(0)} ms)`);
  const a = renderRecipe(recipe(70, 12, 'pile', 1), SR), b = renderRecipe(recipe(70, 12, 'pile', 1), SR);
  check(a.length === b.length && a.every((v, i) => v === b[i]), 'same seed renders sample-identical');
  const cors: number[] = [];
  for (let s = 0; s < 40; s++) cors.push(Math.abs(correlation(renderRecipe(recipe(70, 12, 'pile', 1000 + s), SR), renderRecipe(recipe(70, 12, 'pile', 2000 + s), SR))));
  // Two independent noise bursts low-passed near 60-160 Hz over ~0.2 s have only a few dozen degrees
  // of freedom, so chance correlation sits around 0.1-0.2; a reused waveform would read near 1.
  check(Math.max(...cors) < 0.5 && mean(cors) < 0.3, `different seeds share no waveform: |correlation| mean ${f2(mean(cors))}, max ${f2(Math.max(...cors))} over 40 pairs (identical = 1)`);
}

// ---------------------------------------------------------------------------
console.log('\n# voice pool');
interface Hit { t: number; mass: number; speed: number; surface: Surface; position: Vec3 }
/** 1,000 impacts over 10 s, rate rising linearly from 20/s to 180/s, scattered 3-40 m from the listener. */
function storm(seed: number, n = 1000, seconds = 10): Hit[] {
  const rnd = createRandom(seed);
  const hits: Hit[] = [];
  // Inverse-CDF of a linearly rising rate r(t) = a + b t over [0, T] with n events.
  const a = 20, b = 16;
  const total = a * seconds + (b * seconds * seconds) / 2;
  for (let i = 0; i < n; i++) {
    const q = ((i + rnd()) / n) * total;
    const t = (-a + Math.sqrt(a * a + 2 * b * q)) / b;
    const r = 3 + 37 * Math.sqrt(rnd());
    const th = rnd() * 2 * Math.PI;
    hits.push({ t, mass: 45 + 50 * rnd(), speed: 3 + 17 * rnd(), surface: rnd() < 0.7 ? 'pile' : 'ground', position: [r * Math.cos(th), 0.5 + 3 * rnd(), r * Math.sin(th)] });
  }
  return hits;
}
function runPool(hits: readonly Hit[]): { decisions: string[]; maxActive: number; folded: number; steals: number; stealViolations: number; bedFirst: number[]; bedSecond: number[]; sched: VoiceScheduler } {
  const sched = new VoiceScheduler();
  const listener: Vec3 = [0, 1.6, 0];
  const slotsShadow: (SlotState | null)[] = new Array<SlotState | null>(VOICE_DEFAULTS.cap).fill(null);
  const decisions: string[] = [];
  let maxActive = 0, folded = 0, steals = 0, stealViolations = 0;
  /** Bed power sampled every 0.25 s, in the first and second halves of the run. */
  const bedFirst: number[] = [], bedSecond: number[] = [];
  let nextGrid = 0.25;
  hits.forEach((h, i) => {
    const r = impactRecipe({ mass: h.mass, speed: h.speed, surface: h.surface, seed: i });
    const levelDb = levelAtListener(r.levelDb, h.position, listener);
    const before = slotsShadow.map((s) => (s === null ? null : { ...s }));
    const streamDb = sched.streamDbAt(h.t);
    while (nextGrid <= h.t) {
      (nextGrid < 5 ? bedFirst : bedSecond).push(sched.bed.stateAt(nextGrid).power);
      nextGrid += 0.25;
    }
    const a = sched.admit({ timeS: h.t, levelDb, durationS: r.durationS, decayTauS: r.decayTauS, speed: h.speed, position: h.position });
    if (a.kind === 'voice') {
      if (a.stolen !== null) {
        steals++;
        const old = before[a.slot];
        if (old === null || old === undefined) stealViolations++;
        else {
          if (h.t - old.startS < VOICE_DEFAULTS.minHoldS) stealViolations++;
          if (!(levelDb > VoiceScheduler.currentDb(old, h.t) + VOICE_DEFAULTS.stealMarginDb)) stealViolations++;
          if (!(levelDb >= streamDb + VOICE_DEFAULTS.prominenceDb)) stealViolations++;
        }
      } else {
        const old = before[a.slot];
        if (old !== null && old !== undefined && old.endS > h.t) stealViolations++;
      }
      slotsShadow[a.slot] = { startS: h.t, endS: h.t + r.durationS, levelDb, decayTauS: r.decayTauS };
      decisions.push(`v${a.slot.toString()}${a.stolen === null ? '' : 's'}`);
    } else {
      folded++;
      decisions.push(`b${a.reason[0] ?? ''}`);
    }
    maxActive = Math.max(maxActive, sched.activeAt(h.t), sched.activeAt(h.t + 0.001));
  });
  return { decisions, maxActive, folded, steals, stealViolations, bedFirst, bedSecond, sched };
}
{
  const hits = storm(42);
  const run = runPool(hits);
  check(run.maxActive <= VOICE_DEFAULTS.cap, `1,000 impacts over 10 s (20 → 180 per s): at most ${run.maxActive.toString()} voices sound at once (cap ${VOICE_DEFAULTS.cap.toString()})`);
  let sampledMax = 0;
  for (let t = 0; t <= 11; t += 0.005) sampledMax = Math.max(sampledMax, run.sched.activeAt(t));
  check(sampledMax <= VOICE_DEFAULTS.cap, `sampled every 5 ms the pool never exceeds ${VOICE_DEFAULTS.cap.toString()} (max ${sampledMax.toString()})`);
  info(`voices ${(1000 - run.folded).toString()} (steals ${run.steals.toString()}), folded into the bed ${run.folded.toString()}`);
  check(run.folded > 300, 'above the cap, most impacts fold into the bed');
  check(run.stealViolations === 0, 'every steal was by an impact ≥ 6 dB above the stream mean, of a voice ≥ 60 ms old and ≥ 3 dB quieter now; no busy slot was overwritten');
  const again = runPool(hits);
  check(again.decisions.join() === run.decisions.join(), 'the pool is deterministic: the same stream gives the same decisions');
  const pFirst = 10 * Math.log10(mean(run.bedFirst)), pSecond = 10 * Math.log10(mean(run.bedSecond));
  check(pSecond > pFirst + 3, `bed power tracks the rate: mean ${f1(pFirst)} dB (0-5 s, ~60/s) → ${f1(pSecond)} dB (5-10 s, ~140/s)`);

  // The witness load today: Bhopal's peak is 27 releases in 3.5 s (tasks/witness-design-2026-11-03.md).
  const bhopalPeak = storm(7, 80, 10).map((h, i) => ({ ...h, t: (i + 0.5) * (3.5 / 27) }));
  const bp = runPool(bhopalPeak);
  check(bp.folded === 0 && bp.steals === 0, `at Bhopal's peak rate (27 per 3.5 s) every impact is its own voice (max ${bp.maxActive.toString()} at once, none folded)`);

  // Targeted rules.
  const full = new VoiceScheduler();
  for (let i = 0; i < 16; i++) full.admit({ timeS: 0, levelDb: -30, durationS: 2, decayTauS: 0.1, speed: 5, position: [30, 0, 0] });
  const early = full.admit({ timeS: 0.03, levelDb: 0, durationS: 1, decayTauS: 0.1, speed: 15, position: [2, 0, 0] });
  check(early.kind === 'bed', 'within the 60 ms hold no voice is stolen, even by a loud impact');
  const loudNear = full.admit({ timeS: 0.2, levelDb: 0, durationS: 1, decayTauS: 0.1, speed: 15, position: [2, 0, 0] });
  check(loudNear.kind === 'voice' && loudNear.stolen !== null, 'a loud near impact steals from a full pool of quiet far voices');
  const pool2 = new VoiceScheduler();
  for (let i = 0; i < 16; i++) pool2.admit({ timeS: 0, levelDb: 0, durationS: 2, decayTauS: 0.5, speed: 15, position: [2, 0, 0] });
  const faint = pool2.admit({ timeS: 0.1, levelDb: -20, durationS: 1, decayTauS: 0.1, speed: 4, position: [40, 0, 0] });
  check(faint.kind === 'bed' && faint.reason === 'full', 'a faint far impact folds into the bed when the pool is full of loud voices');
  const later = pool2.admit({ timeS: 2.5, levelDb: -20, durationS: 1, decayTauS: 0.1, speed: 4, position: [40, 0, 0] });
  check(later.kind === 'voice' && later.stolen === null && later.slot === 0, 'once voices end, a free slot is taken without stealing (lowest index first)');
  const pool3 = new VoiceScheduler();
  for (let i = 0; i < 16; i++) pool3.admit({ timeS: 0, levelDb: -10, durationS: 2, decayTauS: 0.1, speed: 10, position: [10, 0, 0] });
  for (let i = 0; i < 40; i++) pool3.admit({ timeS: 0.2 + i * 0.005, levelDb: -6, durationS: 1, decayTauS: 0.1, speed: 10, position: [10, 0, 0] });
  const ordinary = pool3.admit({ timeS: 0.45, levelDb: -4, durationS: 1, decayTauS: 0.1, speed: 10, position: [10, 0, 0] });
  check(ordinary.kind === 'bed', `an ordinary impact in a dense stream folds even when louder than a fading voice (stream mean ${f1(pool3.streamDbAt(0.45))} dB)`);
  const quiet = new VoiceScheduler().admit({ timeS: 0, levelDb: -70, durationS: 1, decayTauS: 0.1, speed: 1, position: [900, 0, 0] });
  check(quiet.kind === 'bed' && quiet.reason === 'quiet', `impacts under ${VOICE_DEFAULTS.floorDb.toString()} dB at the listener never take a voice`);
}

console.log('\n# impact bed');
{
  const steady = (rate: number): number => {
    const bed = new BedEstimator();
    let t = 0;
    while (t < 6) {
      bed.add(t, 0, 10, [0, 0, 0]);
      t += 1 / rate;
    }
    return bed.stateAt(t).levelDb;
  };
  const rates = [2, 5, 20, 80, 320, 1280];
  const levels = rates.map(steady);
  check(levels.every((l, i) => i === 0 || l >= (levels[i - 1] ?? -Infinity)), `bed level rises with rate: ${rates.map((r, i) => `${r.toString()}/s ${f1(levels[i] ?? NaN)}`).join(', ')} dB`);
  const slope = (levels[3] ?? 0) - (levels[2] ?? 0);
  const expected = 10 * VOICE_DEFAULTS.bedGamma * Math.log10(4);
  check(Math.abs(slope - expected) < 0.8, `×4 rate adds ${f1(slope)} dB (law: 10·γ·log10 4 = ${f1(expected)} dB; physical power sum would be 6.0)`);
  check(Math.max(...levels) <= VOICE_DEFAULTS.bedMaxDb, `bed never exceeds its ceiling ${VOICE_DEFAULTS.bedMaxDb.toString()} dB`);
  check(bedLevelDb(0) === -Infinity, 'empty bed is silent (-∞ dB)');
  check(bedDensity(5) === 0 && bedDensity(VOICE_DEFAULTS.denseRate * 2) === 1 && bedDensity(40) > 0 && bedDensity(40) < bedDensity(80), 'density: sparse below 12/s, dense above 120/s, monotone between');
  const bed = new BedEstimator();
  for (let i = 0; i < 100; i++) bed.add(i * 0.01, 0, 10, [0, 0, 0]);
  const p0 = bed.stateAt(0.99).power;
  const p1 = bed.stateAt(0.99 + 10 * VOICE_DEFAULTS.bedTauS).power;
  check(p1 < 1e-4 * p0, `the bed empties: 10 τ after the last fold power is ${(p1 / p0).toExponential(1)} of its peak`);
  const nearFar = new BedEstimator();
  nearFar.add(0, 0, 18, [2, 0, 0]);
  for (let i = 1; i < 20; i++) nearFar.add(i * 0.01, -30, 4, [40, 0, 0]);
  const s = nearFar.stateAt(0.2);
  check(s.position[0] < 21, `bed position is energy-weighted: one loud near fold outweighs 19 faint far ones (x = ${f1(s.position[0])} m)`);
}

// ---------------------------------------------------------------------------
console.log('\n# ring and aftermath');
{
  const counts = [1, 10, 1_000, 20_000, 1e6, 1e8, 1_816_114_332, 2e9];
  const lv = counts.map(ringLevelDb);
  check(ringLevelDb(0) === -Infinity && ringLevelDb(0.5) === -Infinity, 'ring is silent at a count of 0');
  check(lv.every((l, i) => i === 0 || l > (lv[i - 1] ?? Infinity)), 'ring level rises with the visited count');
  check(Math.abs((lv[0] ?? 0) - RING_DEFAULTS.minDb) < 1e-9 && Math.abs((lv[lv.length - 1] ?? 0) - RING_DEFAULTS.maxDb) < 1e-9, `ring spans ${RING_DEFAULTS.minDb.toString()} dB (1 death) to ${RING_DEFAULTS.maxDb.toString()} dB (2 billion)`);
  info(`ring: Bhopal 20,000 → ${f1(ringLevelDb(20_000))} dB at ${f1(ringFundamentalHz(20_000))} Hz; corpus total 1.82 billion → ${f1(ringLevelDb(1_816_114_332))} dB at ${f1(ringFundamentalHz(1_816_114_332))} Hz`);
  const decadeStep = ringLevelDb(1e6) - ringLevelDb(1e5);
  check(Math.abs(decadeStep - (ringLevelDb(1e8) - ringLevelDb(1e7))) < 0.01, `log scale: every decade adds the same ${f2(decadeStep)} dB`);
  check(ringFundamentalHz(0) === RING_DEFAULTS.highHz && ringFundamentalHz(2e9) === RING_DEFAULTS.lowHz, 'ring pitch sinks from 34 Hz to 27 Hz as the count grows');
  const plan = aftermathPlan(10);
  check(plan.fadeStartS === 10 + AFTERMATH_DEFAULTS.holdS && Math.abs(plan.silentAtS - (10 + AFTERMATH_DEFAULTS.holdS + AFTERMATH_DEFAULTS.fadeS)) < 1e-12, `aftermath: hold ${AFTERMATH_DEFAULTS.holdS.toString()} s, then silent ${AFTERMATH_DEFAULTS.fadeS.toString()} s later (t+${f1(plan.silentAtS - 10)} s)`);
  check(aftermathPlan(0, { holdS: 0, fadeS: 0 }).silentAtS === 0, 'aftermath with no hold and no fade is immediate');
}

console.log('\n# preference');
check(parseSoundChoice(null) === 'off' && parseSoundChoice('') === 'off' && parseSoundChoice('yes') === 'off', 'sound defaults to off (missing or unrecognised)');
check(parseSoundChoice(' ON ') === 'on' && parseSoundChoice('off') === 'off', 'stored "on" / "off" parse');
{
  const memory = new Map<string, string>();
  const store: PreferenceStore = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
  const broken: PreferenceStore = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  check(loadSoundChoice(null) === 'off' && loadSoundChoice(store) === 'off' && loadSoundChoice(broken) === 'off', 'no store, an empty store or a blocked one: off');
  saveSoundChoice('on', store);
  let threw = false;
  try {
    saveSoundChoice('on', broken);
  } catch {
    threw = true;
  }
  check(memory.get(SOUND_STORAGE_KEY) === 'on' && loadSoundChoice(store) === 'on' && !threw, `saved under "${SOUND_STORAGE_KEY}" and read back; a blocked store never throws`);
  const q = (s: string): URLSearchParams => new URLSearchParams(s);
  const init = (s: string): string => {
    const r = initialSoundChoice(q(s), store);
    return `${r.choice}${r.autostart ? '+autostart' : ''}`;
  };
  check(init('') === 'on' && init('sound=0') === 'off' && init('sound=off') === 'off', 'a page starts from the stored choice; ?sound=0 overrides it');
  memory.set(SOUND_STORAGE_KEY, 'off');
  check(init('sound=1') === 'on' && memory.get(SOUND_STORAGE_KEY) === 'off', '?sound=1 turns it on for the visit without saving');
  memory.set(SOUND_STORAGE_KEY, 'on');
  check(init('auto=1') === 'off' && init('auto=1&sound=1') === 'on+autostart' && init('sound=1') === 'on', 'an unattended run is silent unless ?sound=1, and only then starts without a gesture');

  // The switch, against a fake bus and a fake page.
  const fake = (): SoundTarget & { resumes: number; muted: boolean } => {
    const f = { resumes: 0, muted: false, resume: () => { f.resumes++; return Promise.resolve(true); }, setMuted: (m: boolean) => { f.muted = m; } };
    return f;
  };
  const page = new EventTarget();
  const off = fake();
  const sw = createSoundSwitch(off, { initial: 'off', store, gestureTarget: page });
  page.dispatchEvent(new Event('pointerdown'));
  check(off.resumes === 0 && off.muted && !sw.audible, 'off: muted, and a gesture starts nothing');
  sw.set(true);
  check(off.resumes === 1 && !off.muted && sw.audible && memory.get(SOUND_STORAGE_KEY) === 'on', 'the toggle on starts sound inside its own gesture, unmuted, and saves "on"');
  sw.hold('paused', true);
  sw.hold('presentation', true);
  sw.hold('paused', false);
  check(off.muted && !sw.audible, 'a hold mutes; it stays muted while any hold remains');
  sw.hold('presentation', false);
  check(!off.muted && sw.audible && sw.choice === 'on', 'holds released: audible again, the choice unchanged');
  sw.set(false);
  check(off.muted && memory.get(SOUND_STORAGE_KEY) === 'off', 'the toggle off mutes and saves "off"');

  const on = fake();
  const sw2 = createSoundSwitch(on, { initial: 'on', store: null, gestureTarget: page });
  check(on.resumes === 0 && !on.muted, 'stored "on": unmuted, but nothing starts without a gesture');
  page.dispatchEvent(new Event('keydown'));
  page.dispatchEvent(new Event('pointerdown'));
  check(on.resumes === 1 && sw2.choice === 'on', 'the first key or pointer press anywhere starts it, once');
  const early = fake();
  const sw3 = createSoundSwitch(early, { initial: 'on', store: null, gestureTarget: page });
  sw3.set(false);
  page.dispatchEvent(new Event('pointerdown'));
  check(early.resumes === 0 && early.muted, 'turned off before any gesture: the armed start is dropped');
  sw2.dispose();
  sw3.dispose();
}

// ---------------------------------------------------------------------------
console.log('\n# witness landings (src/dev/witness/landings.ts)');
{
  const g = LANDING_DEFAULTS.gravity;
  const flat = (): number => 0;
  const drop = predictLanding([0, 5, 0], [0, 0, 0], flat);
  const tDrop = Math.sqrt((2 * (5 - LANDING_DEFAULTS.touchdownY)) / g);
  check(Math.abs(drop.delayS - tDrop) < 1e-12 && Math.abs(drop.speed - g * tDrop) < 1e-9 && drop.surface === 'ground' && drop.position[1] === 0, `a 5 m drop lands in ${f2(drop.delayS)} s at ${f2(drop.speed)} m/s, on the ground`);
  const thrown = predictLanding([0, 3, 0], [4, 2, 0], (x) => (x > 2 ? 1.5 : 0));
  const tUp = (2 + Math.sqrt(4 + 2 * g * (3 - 1.5 - LANDING_DEFAULTS.touchdownY))) / g;
  check(Math.abs(thrown.delayS - tUp) < 1e-12 && thrown.surface === 'pile' && Math.abs(thrown.position[0] - 4 * tUp) < 1e-12 && thrown.position[1] === 1.5,
    `thrown sideways, it lands on the surface under its landing point, not its start (${f2(thrown.delayS)} s, x ${f2(thrown.position[0])} m, pile)`);
  check(Math.abs(thrown.speed - ballisticSpeed([4, 2, 0], tUp)) < 1e-12 && thrown.speed > Math.hypot(4, 2), 'landing speed is the ballistic speed at touchdown (faster than at the handoff)');
  check(predictLanding([0, 0.1, 0], [0, -3, 0], flat).delayS === 0, 'a trunk already at the surface lands at once');

  const tr = new LandingTracker({ maxWatched: 2 });
  const v: [number, number, number] = [0, -4, 0];
  tr.add(0, 10, v, predictLanding([0, 3, 0], v, flat), false);
  const t0 = tr.update(10.1);
  const due0 = 10 + predictLanding([0, 3, 0], v, flat).delayS;
  const t1 = tr.update(due0);
  check(t0.impacts.length === 0 && t1.impacts.length === 1 && t1.impacts[0]?.source === 'predicted' && t1.impacts[0].timeS === due0 && tr.pending === 0,
    `unwatched: one impact when sim time reaches the predicted landing (t+${f2(due0 - 10)} s)`);
  check(t1.impacts[0]?.mass === LANDING_DEFAULTS.soundMassKg && t1.impacts[0].ordinal === 0, `impacts carry a person's mass (${LANDING_DEFAULTS.soundMassKg.toString()} kg, not the gray box's 8.15) and ordinal 0`);

  tr.add(1, 20, v, predictLanding([0, 3, 0], v, flat), true);
  const graze = tr.contact(1, 20.05, 20.1, 0.5 * LANDING_DEFAULTS.trunkMassKg * LANDING_DEFAULTS.minSpeedMS, [0, 0.2, 0], 'pile');
  check(graze === null && tr.stats.grazes === 1 && tr.pending === 1, 'a graze below the audible speed is not a landing');
  const land = tr.contact(1, 20.3, 20.35, 6 * LANDING_DEFAULTS.trunkMassKg, [0.1, 0.2, 0], 'pile');
  check(land?.source === 'contact' && Math.abs(land.speed - ballisticSpeed(v, 0.3)) < 1e-12 && land.timeS === 20.3 && land.surface === 'pile' && land.position[0] === 0.1,
    `watched: the first strong trunk contact is the landing, at the solver's place and time, at the free-flight speed then (${f2(land?.speed ?? NaN)} m/s)`);
  const soon = tr.contact(1, 20.35, 20.4, 3 * LANDING_DEFAULTS.trunkMassKg, [0, 0, 0], 'pile');
  const later = tr.contact(1, 20.7, 20.75, 30 * LANDING_DEFAULTS.trunkMassKg, [0, 0, 0], 'ground');
  check(soon === null && later?.source === 'secondary' && later.ordinal === 1 && later.speed === land?.speed && later.surface === 'ground',
    'a second contact within the gap is muffled; a later strong one is a secondary, never faster than the landing');
  const lateHit = tr.contact(1, 20.9, 20.9 + LANDING_DEFAULTS.maxLateS + 0.05, 5 * LANDING_DEFAULTS.trunkMassKg, [0, 0, 0], 'pile');
  check(lateHit === null && tr.stats.late === 1, `an event arriving more than ${LANDING_DEFAULTS.maxLateS.toString()} s late makes no sound`);
  const watchEnd = tr.update(20.3 + LANDING_DEFAULTS.watchAfterLandingS);
  check(watchEnd.unwatch.length === 1 && watchEnd.unwatch[0] === 1 && tr.watched === 0 && !tr.isWatched(1), `the watch ends ${LANDING_DEFAULTS.watchAfterLandingS.toString()} s after the landing`);

  tr.add(2, 30, v, predictLanding([0, 3, 0], v, flat), true);
  tr.add(3, 30, v, predictLanding([0, 3, 0], v, flat), true);
  tr.add(4, 30, v, predictLanding([0, 3, 0], v, flat), true);
  check(tr.watched === 2 && tr.isWatched(2) && tr.isWatched(3) && !tr.isWatched(4), 'the watch set is capped (here 2): the next lands by prediction');
  const dueW = 30 + predictLanding([0, 3, 0], v, flat).delayS;
  const atDue = tr.update(dueW);
  const afterGrace = tr.update(dueW + LANDING_DEFAULTS.fallbackGraceS);
  check(atDue.impacts.length === 1 && atDue.impacts[0]?.ragdoll === 4 && afterGrace.impacts.length === 2 && afterGrace.impacts.every((i) => i.source === 'fallback'),
    `watched with no contact by the predicted landing + ${LANDING_DEFAULTS.fallbackGraceS.toString()} s: lands by prediction (fallback)`);
  check(tr.drop(2) && !tr.drop(2) && tr.watched === 1, 'drop (frozen) releases its watch, once');

  const rapier = tr.landedNow(5, 40, 9, [1, 0.3, 2], true);
  check(rapier.source === 'rapier' && rapier.speed === 9 && rapier.surface === 'ground' && tr.pending === 0 && tr.isWatched(5), 'a Rapier ground contact strikes at once, and its tumble is still watched');
  check(tr.contact(5, 40.05, 40.06, 20 * LANDING_DEFAULTS.trunkMassKg, [0, 0, 0], 'ground') === null, 'the pile solver picking up that same ground contact is not a second impact');
}

// ---------------------------------------------------------------------------
console.log('\n# textures and ceiling');
{
  let t0 = performance.now();
  const dense = synthBedTexture({ sampleRate: SR, seconds: 13.1, grainsPerS: 110, seed: 2 });
  const denseMs = performance.now() - t0;
  const sparse = synthBedTexture({ sampleRate: SR, seconds: 9.7, grainsPerS: 14, seed: 1 });
  t0 = performance.now();
  const wind = synthWindTexture({ sampleRate: SR, seconds: 23.3, seed: 0x77 });
  const windMs = performance.now() - t0;
  info(`render cost at 48 kHz: dense bed 13.1 s in ${denseMs.toFixed(0)} ms, wind 23.3 s in ${windMs.toFixed(0)} ms (once per context)`);
  const again = synthBedTexture({ sampleRate: SR, seconds: 9.7, grainsPerS: 14, seed: 1 });
  check(sparse.every((v, i) => v === again[i]), 'bed texture is deterministic in its seed');
  for (const [name, x, target] of [['sparse bed', sparse, BED_TEXTURE_RMS], ['dense bed', dense, BED_TEXTURE_RMS], ['wind', wind, WIND_TEXTURE_RMS]] as const) {
    let meanStep = 0;
    for (let i = 1; i < x.length; i++) meanStep += Math.abs((x[i] ?? 0) - (x[i - 1] ?? 0));
    meanStep /= x.length - 1;
    const seam = Math.abs((x[0] ?? 0) - (x[x.length - 1] ?? 0));
    check(Math.abs(rms(x) - target) < 1e-4 && seam < 6 * meanStep + 1e-6, `${name}: RMS ${rms(x).toFixed(3)}, crest ${f1(gainToDb(peak(x) / rms(x)))} dB, loop seam step ${seam.toExponential(1)} (typical step ${meanStep.toExponential(1)})`);
  }
  check(ambienceDb(0) === -Infinity && ambienceDb(1) === -6 && ambienceDb(0.5) < ambienceDb(0.8), 'ambience: 0 is silent, 1 is -6 dB, monotone');

  const ceiling = dbToGain(BUS_LEVELS.ceilingDb);
  const curve = ceilingCurve(ceiling, BUS_LEVELS.ceilingKnee);
  const mid = (curve.length - 1) / 2;
  let monotone = true;
  for (let i = 1; i < curve.length; i++) if ((curve[i] ?? 0) < (curve[i - 1] ?? 0)) monotone = false;
  const at = (x: number): number => curve[Math.round(((x + 1) / 2) * (curve.length - 1))] ?? NaN;
  check(curve[mid] === 0 && monotone, 'ceiling curve: 0 → exactly 0, monotone');
  check(Math.abs(at(0.5) - 0.5) < 1e-3 && Math.abs(at(-0.3) + 0.3) < 1e-3, `ceiling curve is the identity below ${BUS_LEVELS.ceilingKnee.toString()}`);
  check(peak(curve) <= ceiling && gainToDb(peak(curve)) < -1, `ceiling curve tops out at ${f2(gainToDb(peak(curve)))} dBFS (< -1 dBFS, inputs beyond ±1 clamp to the ends)`);
}

console.log(`\n${failures === 0 ? 'all audio checks passed' : `${failures.toString()} FAILED`}`);
if (failures > 0) process.exit(1);
