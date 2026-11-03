// The orbital ring's bodies: slot allocation, braided strands, shepherding
// fields, tumble and the entry from a transfer (todo M1.6, design spec §7,
// style bible §16.3). Pure doubles, no three.js, node-tested by
// tools/ring/ring.mts. Rendering is ringLayer.ts.
//
// SCALE (the §16.3 anchor, made exact). The ring is measured in deaths laid
// head to toe, single file, at BODY_LENGTH = 1.7 m. One lap at 500 km is
// `slotsPerLap` ≈ 25.42 million slots. Death number i (0-based, in visit
// order) owns slot i, forever:
//   lap L = ⌊i / N⌋, j = i − L·N, strand s = j mod S, slot angle α = j·Δα
// with N = slotsPerLap and Δα = 2π/N. So the ring's filled arc is always the
// true count at 1:1 (fill = total/N laps); laps that wrap become new braided
// tubes stacked outward, like growth rings. Bhopal's 20,000 is 34 km of arc;
// the corpus's 1.8 billion is ~71 laps.
//
// DRAWING (log-compressed, ringLayer.ts and legend.ts). A view draws one
// figure per u = 10ⁿ deaths: figure m stands at slot m·u. Changing n never
// moves a figure, it only adds or removes the ones in between (the levels are
// nested), and the arc stays 1:1. S is coprime with 10, so every level still
// cycles through every strand.
//
// THE FLOW, per slot i at time t (seconds). This is the formula to mirror in
// TSL; every term is O(1) in i, with no state:
//   h_k      = hash01(i, k)                         (lowbias32, see hash01)
//   α        = (j + A_JIT·(2h_0 − 1))·Δα
//   χ        = α + slosh_s(α, t)                     (co-moving angle)
//   slosh_s  = (D_s/R)·sin(Ω_s·t + K_s·α + P_s)     (strands drift past each other)
//   θ        = χ + ω·t                               (world angle along the ring)
//   ψ        = Φ(χ) + Ω_tw·t + 2π·s/S                (the strand's place in the braid)
//   ρ        = L·lapGap + ρ_c(χ) + b·B(χ)·cos ψ + J·(2h_1 − 1)
//   ν        =            ν_c(χ) + a·B(χ)·sin ψ + J·(2h_2 − 1)
//   world    = (R + ρ)·(cos θ·e1 + sin θ·e2) + ν·normal
// Φ (braid twist), B (braid breathing), ρ_c and ν_c (centreline meanders)
// are the hidden shepherding fields: fixed sums of sines with integer
// wavenumbers, so they close around the lap. They ride with the ring (functions
// of χ, not θ), the way Saturn's shepherd moons orbit with the ringlets they
// confine. A field standing still in space would not do: bodies crossing a
// 240 m braid twist at 7.6 km/s would whirl 32 times a second. In the
// co-moving frame they change only as fast as the slosh and the slow braid
// rotation Ω_tw move them. No n-body anywhere.
//
// GPU precision (for the TSL port). f32 cannot hold j (> 2²⁴), R·cos θ at
// ECEF scale, or K·θ. Evaluate relative to a reference slot j_ref near the
// camera, with the CPU passing (in doubles, reduced mod 2π): θ_ref, ω·t, each
// field's phase at θ_ref, and P_ref − eye. Then Δθ is small, and
// P − eye = (P_ref − eye) + R·((cos Δθ − 1)·p̂_ref + sin Δθ·t̂_ref) + offsets,
// with cos Δθ − 1 = −2 sin²(Δθ/2). Every term is small and exact enough.
//
// SEPARATION, by construction (verified numerically in the test):
// - same strand: ≥ S slots apart along the track (≈ 11.9 m);
// - other strand, same lap: points on the braid ellipse ≥ 2π/S apart in
//   phase, chord ≥ 2·b·B_min·sin(π/S) − jitter;
// - other lap: lapGap exceeds the tube's radial extent plus a body;
// - the tube's centreline is clear of every strand, so a body phasing in
//   along it passes through the river without touching a settled body.

import { planTransfer, ringToWorld, transferState, type RingOrbit, type TransferEnd, type TransferOptions, type TransferPlan } from './orbit.ts';
import type { Vec3d } from '../../camera/geodesy.ts';
import type { EventRecord } from '../../data/parse.ts';
import { eventCount } from '../earth/placement.ts';

/** Head to toe (m): the scale anchor's body (§16.3). */
export const BODY_LENGTH = 1.7;
/** Strands per lap. Must be coprime with 10 so every 10ⁿ level samples every strand. */
export const STRANDS = 7;

/** Authored field constants. Lengths in metres, wavelengths along the ring. */
export const RING_FIELDS = {
  /** Braid tube semi-axes: radial b, out-of-plane a (a ≥ b: a ribbon that braids up close). */
  tubeRadial: 4.2,
  tubeNormal: 8,
  /** Braid twist: one full turn of the strands every this many metres, plus irregularity. */
  twistWavelength: 240,
  twistWobble: [[3100, 0.9, 0.3], [7700, 0.5, 2.1]] as readonly (readonly [number, number, number])[],
  /** Breathing B(θ) = 1 + Σ amp·sin(...), so B ∈ [0.75, 1.25]. */
  breathing: [[1900, 0.18, 1.3], [5300, 0.07, 0.4]] as readonly (readonly [number, number, number])[],
  /** Centreline meanders: [wavelength m, amplitude m, phase]. */
  radialMeander: [[19000, 6, 0.2], [4300, 2.5, 1.9]] as readonly (readonly [number, number, number])[],
  normalMeander: [[23000, 18, 0.7], [6100, 7, 2.6]] as readonly (readonly [number, number, number])[],
  /** Radial gap between laps (m). Must exceed 2·b·B_max + 2·J + BODY_LENGTH. */
  lapGap: 14,
  /** Per-body jitter: cross-section (m per axis) and along-track (fraction of a slot). */
  jitter: 0.25,
  alongJitter: 0.2,
  /** The whole braid turns slowly about the tube's centre: one turn per this many seconds. */
  twistPeriod: 1500,
  /** Strand slosh: amplitude (m), period (s), wavelength (m): bounded along-track drift. */
  sloshAmplitude: 25,
  sloshPeriod: 900,
  sloshWavelength: 57000,
} as const;

/** Tumble rates (rad/s): space-frozen bodies turn slowly, never spin fast. */
export const TUMBLE_MIN = 0.04;
export const TUMBLE_MAX = 0.45;

/** Phasing after hand-off: how long (s) a body drifts along the tube centre into its slot (about two orbits). */
export const PHASING_TIME = 11_400;

export interface RingLayout {
  readonly orbit: RingOrbit;
  readonly strands: number;
  /** Slots in one lap: a multiple of `strands`, ≈ circumference / BODY_LENGTH. */
  readonly slotsPerLap: number;
  /** 2π / slotsPerLap. */
  readonly slotAngle: number;
  /** Integer wavenumbers (per lap) for the fields, derived from RING_FIELDS. */
  readonly twistTurns: number;
  readonly sloshWaves: number;
}

const TAU = 2 * Math.PI;

export function createRingLayout(orbit: RingOrbit): RingLayout {
  const strands = STRANDS;
  const slotsPerLap = strands * Math.floor(orbit.circumference / (BODY_LENGTH * strands));
  return {
    orbit,
    strands,
    slotsPerLap,
    slotAngle: TAU / slotsPerLap,
    twistTurns: Math.round(orbit.circumference / RING_FIELDS.twistWavelength),
    sloshWaves: Math.round(orbit.circumference / RING_FIELDS.sloshWavelength),
  };
}

// ---------------------------------------------------------------------------
// Hash (mirrors in WGSL/TSL as u32 ops)

/** lowbias32 (C. Wellons): a good 32-bit integer hash, cheap on a GPU. */
export function lowbias32(x: number): number {
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** Uniform in [0, 1) for slot index i (< 2³²) and a small salt. */
export function hash01(i: number, salt: number): number {
  return lowbias32((i ^ Math.imul(salt + 1, 0x9e3779b9)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// Slots

export interface Slot {
  lap: number;
  /** Index within the lap, 0 ≤ j < slotsPerLap. */
  j: number;
  strand: number;
  /** Slot angle α (rad) in the ring's co-moving frame, before slosh. */
  alpha: number;
}

export function slotOf(layout: RingLayout, i: number): Slot {
  const lap = Math.floor(i / layout.slotsPerLap);
  const j = i - lap * layout.slotsPerLap;
  const strand = j % layout.strands;
  const alpha = (j + RING_FIELDS.alongJitter * (2 * hash01(i, 0) - 1)) * layout.slotAngle;
  return { lap, j, strand, alpha };
}

const sumSines = (layout: RingLayout, terms: readonly (readonly [number, number, number])[], theta: number): number => {
  let v = 0;
  for (const [wavelength, amp, phase] of terms) v += amp * Math.sin(Math.round(layout.orbit.circumference / wavelength) * theta + phase);
  return v;
};
const sumSinesD = (layout: RingLayout, terms: readonly (readonly [number, number, number])[], theta: number): number => {
  let v = 0;
  for (const [wavelength, amp, phase] of terms) {
    const k = Math.round(layout.orbit.circumference / wavelength);
    v += amp * k * Math.cos(k * theta + phase);
  }
  return v;
};

/** Along-track slosh (rad) of a strand at slot angle α. Bounded by sloshAmplitude/R. */
function slosh(layout: RingLayout, strand: number, alpha: number, t: number): number {
  const amp = (RING_FIELDS.sloshAmplitude * (0.6 + 0.4 * hash01(strand, 101))) / layout.orbit.radius;
  const rate = TAU / (RING_FIELDS.sloshPeriod * (0.7 + 0.6 * hash01(strand, 102)));
  return amp * Math.sin(rate * t + layout.sloshWaves * alpha + TAU * hash01(strand, 103));
}
function sloshRate(layout: RingLayout, strand: number, alpha: number, t: number): number {
  const amp = (RING_FIELDS.sloshAmplitude * (0.6 + 0.4 * hash01(strand, 101))) / layout.orbit.radius;
  const rate = TAU / (RING_FIELDS.sloshPeriod * (0.7 + 0.6 * hash01(strand, 102)));
  return amp * rate * Math.cos(rate * t + layout.sloshWaves * alpha + TAU * hash01(strand, 103));
}
/** Largest |slosh| (rad), for padding window queries. */
const maxSlosh = (layout: RingLayout): number => RING_FIELDS.sloshAmplitude / layout.orbit.radius;

/** World angle θ (rad, unwrapped) of slot i at time t, settled. */
export function slotTheta(layout: RingLayout, i: number, t: number): number {
  const { strand, alpha } = slotOf(layout, i);
  return alpha + layout.orbit.omega * t + slosh(layout, strand, alpha, t);
}

const wrap2pi = (x: number): number => x - TAU * Math.floor(x / TAU);
const wrapPi = (x: number): number => x - TAU * Math.floor((x + Math.PI) / TAU);

/** Tube centreline of a lap at co-moving angle χ = θ − ωt: radial offset from R and out-of-plane offset (m). */
export function centreline(layout: RingLayout, lap: number, chi: number): { rho: number; nu: number } {
  const th = wrap2pi(chi);
  return {
    rho: lap * RING_FIELDS.lapGap + sumSines(layout, RING_FIELDS.radialMeander, th),
    nu: sumSines(layout, RING_FIELDS.normalMeander, th),
  };
}

/** A slot's offset from its lap's centreline at co-moving angle χ and time t (m): the braid plus jitter. */
export function strandOffset(layout: RingLayout, i: number, strand: number, chi: number, t: number): { rho: number; nu: number } {
  const th = wrap2pi(chi);
  const turn = (TAU * t) / RING_FIELDS.twistPeriod;
  const twist = layout.twistTurns * th + sumSines(layout, RING_FIELDS.twistWobble, th) + (turn - TAU * Math.floor(turn / TAU));
  const psi = twist + (TAU * strand) / layout.strands;
  const breath = 1 + sumSines(layout, RING_FIELDS.breathing, th);
  const J = RING_FIELDS.jitter;
  return {
    rho: RING_FIELDS.tubeRadial * breath * Math.cos(psi) + J * (2 * hash01(i, 1) - 1),
    nu: RING_FIELDS.tubeNormal * breath * Math.sin(psi) + J * (2 * hash01(i, 2) - 1),
  };
}

// ---------------------------------------------------------------------------
// Entry: transfer → phasing → slot

/** How one body reaches the ring: its transfer and the phasing that follows. */
export interface Entry {
  readonly plan: TransferPlan;
  readonly end: TransferEnd;
  /** Phase (rad) the body must make up after the hand-off, in (-π, π]. */
  readonly phaseLag: number;
  /** End of phasing: the body is in its slot from here on. */
  readonly settled: number;
}

const smootherstep = (x: number): number => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (u * 6 - 15) + 10);
};

/**
 * Plans slot i's way up from a site. The transfer lands on the lap's tube
 * centreline (fields included) with the slot's own along-track rate, so the
 * hand-off is continuous; the body then drifts along the centreline into its
 * slot (phase lag → 0 over `PHASING_TIME`) and steps out into its strand at
 * the end. Every blend starts with zero first and second derivatives.
 */
export function planEntry(
  layout: RingLayout,
  i: number,
  site: { lon: number; lat: number },
  launchTime: number,
  options: TransferOptions = {},
): Entry {
  const plan = planTransfer(layout.orbit, site, launchTime, options);
  const { lap, strand, alpha } = slotOf(layout, i);
  const t1 = plan.t1;
  const thetaSlot = alpha + layout.orbit.omega * t1 + slosh(layout, strand, alpha, t1);
  const chiDot = sloshRate(layout, strand, alpha, t1);
  const phiDot = layout.orbit.omega + chiDot;
  // The centreline at the hand-off angle, as an (r, β) state with rates. The
  // fields ride with the ring, so they change only at the co-moving rate χ̇.
  const th = wrap2pi(plan.phi1 - layout.orbit.omega * t1);
  const rc = layout.orbit.radius + lap * RING_FIELDS.lapGap + sumSines(layout, RING_FIELDS.radialMeander, th);
  const nc = sumSines(layout, RING_FIELDS.normalMeander, th);
  const rcDot = sumSinesD(layout, RING_FIELDS.radialMeander, th) * chiDot;
  const ncDot = sumSinesD(layout, RING_FIELDS.normalMeander, th) * chiDot;
  const r = Math.hypot(rc, nc);
  const end: TransferEnd = {
    r,
    rDot: (rc * rcDot + nc * ncDot) / r,
    phiDot,
    beta: Math.atan2(nc, rc),
    betaDot: (rc * ncDot - nc * rcDot) / (r * r),
  };
  return { plan, end, phaseLag: wrapPi(plan.phi1 - thetaSlot), settled: t1 + PHASING_TIME };
}

/**
 * The earliest launch at or after `after` whose hand-off meets slot i as it
 * comes round, so the body barely has to phase (only the strand's slosh is
 * left). Consecutive slots pass a point 1.7 m / 7.6 km/s ≈ 0.22 ms apart, so
 * an event launched in slot order leaves its site as one continuous river.
 */
export function launchForSlot(layout: RingLayout, i: number, site: { lon: number; lat: number }, after: number, options: TransferOptions = {}): number {
  const probe = planTransfer(layout.orbit, site, 0, options); // duration and φ1 do not depend on the launch time
  const { alpha } = slotOf(layout, i);
  const omega = layout.orbit.omega;
  // t1 = (φ1 − α + 2πk)/ω for the smallest k with t1 − T ≥ after.
  const k = Math.ceil(((after + probe.duration) * omega - (probe.phi1 - alpha)) / TAU);
  return (probe.phi1 - alpha + TAU * k) / omega - probe.duration;
}

/** Where body i is at time t (world metres). `entry` null means it has always been in its slot. */
export function bodyPosition(layout: RingLayout, i: number, t: number, entry: Entry | null = null, out: Vec3d = [0, 0, 0]): Vec3d {
  const orbit = layout.orbit;
  if (entry && t < entry.plan.t1) {
    const s = transferState(entry.plan, entry.end, t);
    return ringToWorld(orbit, s.r, s.phi, s.beta, out);
  }
  const { lap, strand, alpha } = slotOf(layout, i);
  let chi = alpha + slosh(layout, strand, alpha, t);
  let w = 1;
  if (entry && t < entry.settled) {
    const u = (t - entry.plan.t1) / (entry.settled - entry.plan.t1);
    chi += entry.phaseLag * (1 - smootherstep(u));
    w = smootherstep((u - 0.6) / 0.4); // drift on the centreline first, then step out into the strand
  }
  const theta = chi + orbit.omega * t;
  const c = centreline(layout, lap, chi);
  let rho = c.rho;
  let nu = c.nu;
  if (w > 0) {
    const o = strandOffset(layout, i, strand, chi, t);
    rho += w * o.rho;
    nu += w * o.nu;
  }
  const R = orbit.radius + rho;
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  for (let k = 0; k < 3; k++) out[k] = R * (ct * orbit.e1[k]! + st * orbit.e2[k]!) + nu * orbit.normal[k]!;
  return out;
}

/** Is body i still on its way in at time t? */
export const inFlight = (entry: Entry | null, t: number): boolean => entry !== null && t >= entry.plan.t0 && t < entry.settled;

// ---------------------------------------------------------------------------
// Tumble: every body its own slow spin, frozen in space (§16.3)

/** Unit quaternion [x, y, z, w] of body i at time t: a fixed axis, rate and phase per body. */
export function bodyTumble(i: number, t: number, out: [number, number, number, number] = [0, 0, 0, 1]): [number, number, number, number] {
  const z = 2 * hash01(i, 10) - 1;
  const az = TAU * hash01(i, 11);
  const rxy = Math.sqrt(Math.max(0, 1 - z * z));
  const rate = (TUMBLE_MIN + (TUMBLE_MAX - TUMBLE_MIN) * hash01(i, 12)) * (hash01(i, 13) < 0.5 ? -1 : 1);
  const half = 0.5 * (TAU * hash01(i, 14) + rate * t);
  const s = Math.sin(half);
  out[0] = rxy * Math.cos(az) * s;
  out[1] = rxy * Math.sin(az) * s;
  out[2] = z * s;
  out[3] = Math.cos(half);
  return out;
}

/** Which of `poses` frozen poses body i holds. */
export const bodyPose = (i: number, poses: number): number => Math.floor(hash01(i, 20) * poses);

// ---------------------------------------------------------------------------
// Allocation: who owns which slots

export interface VisitedEvent {
  /** Index into the corpus's events. */
  readonly event: number;
  readonly id: string;
  readonly name: string;
  /** Deaths, from the corpus (eventCount); null when the sources give none (D-020). */
  readonly count: number | null;
}

export interface Contribution {
  readonly event: number;
  readonly id: string;
  readonly name: string;
  /** First slot and number of slots (= deaths). */
  readonly start: number;
  readonly count: number;
}

export interface RingAllocation {
  /** Slots in use = deaths with an established count, in visit order. */
  readonly total: number;
  readonly contributions: readonly Contribution[];
  /** Visited events with no established count: they add nothing to the ring, and are listed as such. */
  readonly unknown: readonly VisitedEvent[];
}

/** Visited events, in visit order, with the corpus's central figure (mid, else high, else low). */
export function visitEvents(events: readonly EventRecord[], order: readonly number[]): VisitedEvent[] {
  return order.map((event) => {
    const e = events[event]!;
    return { event, id: e.id, name: e.name, count: eventCount(e) };
  });
}

/**
 * Deterministic: the same visit order always gives the same slots. Counts are
 * rounded to whole deaths (the corpus's figures already are). An unknown
 * count adds no slots: it is not zero, it is not established (D-020).
 */
export function allocate(visited: readonly VisitedEvent[]): RingAllocation {
  const contributions: Contribution[] = [];
  const unknown: VisitedEvent[] = [];
  let total = 0;
  for (const v of visited) {
    if (v.count === null) {
      unknown.push(v);
      continue;
    }
    const count = Math.max(0, Math.round(v.count));
    if (count === 0) continue;
    contributions.push({ event: v.event, id: v.id, name: v.name, start: total, count });
    total += count;
  }
  return { total, contributions, unknown };
}

/** The event that owns slot i and the death's index within it, or null past the end. O(log events). */
export function slotOwner(alloc: RingAllocation, i: number): { contribution: Contribution; local: number } | null {
  if (i < 0 || i >= alloc.total) return null;
  const list = alloc.contributions;
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid]!.start <= i) lo = mid;
    else hi = mid - 1;
  }
  const contribution = list[lo]!;
  return { contribution, local: i - contribution.start };
}

/** Full laps' worth of the ring filled: total / slotsPerLap. */
export const ringFill = (layout: RingLayout, total: number): number => total / layout.slotsPerLap;

// ---------------------------------------------------------------------------
// Windows and level of detail

export interface SlotRange {
  /** Half-open [start, end) of slot indices. */
  start: number;
  end: number;
}

/**
 * Slot ranges that can lie within ±halfAngle of world angle θ at time t, over
 * every filled lap. A superset: padded by the largest slosh and jitter.
 * O(laps), independent of how many slots there are.
 */
export function slotsNear(layout: RingLayout, total: number, theta: number, halfAngle: number, t: number): SlotRange[] {
  const N = layout.slotsPerLap;
  const laps = Math.ceil(total / N);
  const out: SlotRange[] = [];
  const pad = maxSlosh(layout) + (RING_FIELDS.alongJitter + 1) * layout.slotAngle;
  const half = halfAngle + pad;
  const pieces: [number, number][] = [];
  if (half >= Math.PI) pieces.push([0, N]);
  else {
    const a = wrap2pi(theta - layout.orbit.omega * t - half);
    const lo = Math.floor(a / layout.slotAngle);
    const hi = lo + Math.ceil((2 * half) / layout.slotAngle) + 1;
    if (hi <= N) pieces.push([lo, hi]);
    else pieces.push([lo, N], [0, Math.min(N, hi - N)]);
  }
  for (let L = 0; L < laps; L++) {
    for (const [a, b] of pieces) {
      const start = L * N + a;
      const end = Math.min(total, L * N + b);
      if (end > start) out.push({ start, end });
    }
  }
  return out;
}

/**
 * Deaths per drawn figure, 10ⁿ: the smallest power of ten that keeps the draw
 * within `cap` and keeps figures of `figureMetres` from overlapping along the
 * track, given `lapsInView` laps stacked under the same arc (laps are
 * metres apart radially, so from far away they share the arc).
 */
export function figureUnit(opts: { slotsInView: number; cap: number; figureMetres: number; lapsInView: number }): number {
  const byCap = opts.slotsInView / Math.max(1, opts.cap);
  const bySpacing = (Math.max(1, opts.lapsInView) * opts.figureMetres) / BODY_LENGTH;
  const need = Math.max(1, byCap, bySpacing);
  // Guard against log10 landing a hair above an exact power of ten.
  return 10 ** Math.max(0, Math.ceil(Math.log10(need) - 1e-12));
}
