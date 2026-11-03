// The orbital ring's orbit and the transfer up into it (todo M1.6, design
// spec §7, style bible §16.3). Pure doubles, no three.js, so node can test it
// (tools/ring/ring.mts) against the exact code the app runs.
//
// The ring is a circular orbit at ~500 km. Its plane is a choice (see
// tasks/ring-design-2026-11-03.md): `ringOverSite` puts it directly over the
// first witness site, on the plane a due-east launch from there reaches with
// no plane change; `equatorialRing` is the Saturn read.
//
// Simplifications, all deliberate:
// - The ring is fixed in the Earth frame. The app's globe does not rotate, so
//   there is no inertial frame to speak of: no sidereal drift, no J2 nodal
//   precession, no Earth-rotation boost at launch.
// - The transfer is kinematic, not integrated. It is shaped like a powered
//   ascent (vertical lift-off, pitch-over, circularisation) and lands on the
//   ring with continuous position and velocity, but nothing integrates thrust
//   or drag. A body is not a rocket; the path only has to be an honest
//   orbit-insertion *shape*, not a flight plan.
// - μ is real, so the ring's speed and period are real (7.61 km/s, 94.6 min).
//
// Ring coordinates. Every point is (r, φ, β): geocentric distance, angle
// along the ring from e1 toward e2, and angle out of the ring plane toward
// `normal`. world = r·(cos β·(cos φ·e1 + sin φ·e2) + sin β·normal).
// The transfer and the ring flow (ring.ts) are both written in these
// coordinates, which is what makes the hand-off exact.

import { enuBasis, geodeticToWorld, WGS84_A, type Vec3d } from '../../camera/geodesy.ts';

/** Earth's gravitational parameter (m³/s², IERS/WGS84 value). */
export const MU_EARTH = 3.986004418e14;
/** Ring altitude above the equatorial radius (m): the scale anchor (§16.3). */
export const RING_ALTITUDE = 500_000;
/** Nominal ascent duration (s) for a site on the ring plane: real LEO ascents take 8–10 min. */
export const NOMINAL_ASCENT = 600;

export interface RingOrbit {
  /** Orbit radius (m) from the Earth's centre. */
  readonly radius: number;
  /** Mean motion (rad/s), √(μ/r³). */
  readonly omega: number;
  /** Seconds per revolution. */
  readonly period: number;
  /** Orbital speed (m/s). */
  readonly speed: number;
  /** Circumference (m). */
  readonly circumference: number;
  /** Ring-plane basis (world axes, unit). φ = 0 at e1, φ = π/2 at e2; travel is e1 → e2. */
  readonly e1: Vec3d;
  readonly e2: Vec3d;
  /** e1 × e2: the orbit's angular-momentum direction. */
  readonly normal: Vec3d;
  /** Angle (rad) between `normal` and the north pole (+Y). */
  readonly inclination: number;
}

const dot = (a: Vec3d, b: Vec3d): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3d, b: Vec3d): Vec3d => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: Vec3d): Vec3d => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A circular orbit of `radius` in the plane with angular momentum along `normal`, φ = 0 toward `e1`. */
export function circularOrbit(radius: number, normal: Vec3d, e1: Vec3d): RingOrbit {
  const n = normalize(normal);
  // Project e1 into the plane so the basis is orthonormal whatever was passed.
  const a = normalize([e1[0] - n[0] * dot(e1, n), e1[1] - n[1] * dot(e1, n), e1[2] - n[2] * dot(e1, n)]);
  const b = cross(n, a);
  const omega = Math.sqrt(MU_EARTH / radius ** 3);
  return {
    radius,
    omega,
    period: (2 * Math.PI) / omega,
    speed: omega * radius,
    circumference: 2 * Math.PI * radius,
    e1: a,
    e2: b,
    normal: n,
    inclination: Math.acos(Math.min(1, Math.max(-1, n[1]))),
  };
}

/** Equatorial, prograde (eastward), φ = 0 over lon 0. */
export function equatorialRing(altitude = RING_ALTITUDE): RingOrbit {
  return circularOrbit(WGS84_A + altitude, [0, 1, 0], [1, 0, 0]);
}

/**
 * The plane a due-east launch from (lon, lat) reaches with no plane change:
 * it passes directly over the site (φ = 0 is the site's zenith) at its
 * northernmost or southernmost point, inclination = the site's geocentric
 * latitude. The first witness site gets the cheapest honest orbit, and the
 * ring crosses its sky.
 */
export function ringOverSite(lonDeg: number, latDeg: number, altitude = RING_ALTITUDE): RingOrbit {
  const site = normalize(geodeticToWorld(lonDeg, latDeg, 0));
  const { east } = enuBasis(lonDeg, latDeg);
  return circularOrbit(WGS84_A + altitude, cross(site, east), site);
}

// ---------------------------------------------------------------------------
// Ring coordinates

/** A point and its rates in ring coordinates. Rates are per second. */
export interface RingState {
  r: number;
  rDot: number;
  phi: number;
  phiDot: number;
  beta: number;
  betaDot: number;
}

/** Ring coordinates → world metres. */
export function ringToWorld(orbit: RingOrbit, r: number, phi: number, beta: number, out: Vec3d = [0, 0, 0]): Vec3d {
  const cb = Math.cos(beta);
  const sb = Math.sin(beta);
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const { e1, e2, normal: n } = orbit;
  for (let k = 0; k < 3; k++) out[k] = r * (cb * (cp * e1[k]! + sp * e2[k]!) + sb * n[k]!);
  return out;
}

/** Velocity (m/s, world axes) of a ring-coordinate state. */
export function ringVelocity(orbit: RingOrbit, s: RingState, out: Vec3d = [0, 0, 0]): Vec3d {
  const cb = Math.cos(s.beta);
  const sb = Math.sin(s.beta);
  const cp = Math.cos(s.phi);
  const sp = Math.sin(s.phi);
  const { e1, e2, normal: n } = orbit;
  for (let k = 0; k < 3; k++) {
    const p = cp * e1[k]! + sp * e2[k]!; // in-plane radial
    const t = -sp * e1[k]! + cp * e2[k]!; // along-track
    const u = cb * p + sb * n[k]!;
    const dBeta = -sb * p + cb * n[k]!;
    out[k] = s.rDot * u + s.r * (s.betaDot * dBeta + s.phiDot * cb * t);
  }
  return out;
}

/** World metres → ring coordinates (φ in (-π, π]). */
export function worldToRing(orbit: RingOrbit, p: Vec3d): { r: number; phi: number; beta: number } {
  const r = Math.hypot(p[0], p[1], p[2]);
  return {
    r,
    phi: Math.atan2(dot(p, orbit.e2), dot(p, orbit.e1)),
    beta: Math.asin(Math.min(1, Math.max(-1, dot(p, orbit.normal) / r))),
  };
}

// ---------------------------------------------------------------------------
// Transfer: witness site → ring

export interface TransferOptions {
  /** Smallest downrange angle (rad). Default ω·NOMINAL_ASCENT/2 (≈ 19°, ≈ 2,300 km). */
  minDownrange?: number;
  /**
   * Downrange per radian of plane change. A site off the ring plane needs a
   * dogleg; spreading it over more downrange keeps the heading within ~45° of
   * along-track (1.5 → peak sideways/forward slope of 1). Default 1.5.
   */
  headingRatio?: number;
}

export interface TransferPlan {
  readonly orbit: RingOrbit;
  /** Launch and hand-off times (s). */
  readonly t0: number;
  readonly t1: number;
  readonly duration: number;
  /** Launch point in ring coordinates (the site on the WGS84 surface). */
  readonly r0: number;
  readonly phi0: number;
  readonly beta0: number;
  /** Downrange angle (rad) and the ring angle of the hand-off, φ0 + downrange. */
  readonly downrange: number;
  readonly phi1: number;
}

export function planTransfer(
  orbit: RingOrbit,
  site: { lon: number; lat: number },
  launchTime: number,
  options: TransferOptions = {},
): TransferPlan {
  const p = geodeticToWorld(site.lon, site.lat, 0);
  const { r, phi, beta } = worldToRing(orbit, p);
  const minDownrange = options.minDownrange ?? (orbit.omega * NOMINAL_ASCENT) / 2;
  const downrange = Math.max(minDownrange, (options.headingRatio ?? 1.5) * Math.abs(beta));
  // With T = 2Θ/ω the along-ring angle is exactly Θ·s² for a nominal rate:
  // constant tangential angular acceleration from a vertical lift-off.
  const duration = (2 * downrange) / orbit.omega;
  return {
    orbit,
    t0: launchTime,
    t1: launchTime + duration,
    duration,
    r0: r,
    phi0: phi,
    beta0: beta,
    downrange,
    phi1: phi + downrange,
  };
}

/** Where the transfer must land: the ring flow's state at the hand-off (φ is the plan's φ1). */
export interface TransferEnd {
  r: number;
  rDot: number;
  phiDot: number;
  beta: number;
  betaDot: number;
}

/** The bare ring: radius r, no radial or out-of-plane motion, nominal rate. */
export function circularEnd(orbit: RingOrbit): TransferEnd {
  return { r: orbit.radius, rDot: 0, phiDot: orbit.omega, beta: 0, betaDot: 0 };
}

/**
 * Transfer state at time t (clamped to [t0, t1]). Each ring coordinate is a
 * cubic Hermite in s = (t - t0)/T:
 * - r: lifts off at 1.5·Δr/T (steep, then flattening: monotone for any end
 *   rate the ring flow produces) and lands at the end's r and ṙ.
 * - φ: starts with zero along-track rate (vertical lift-off), lands at φ1 with
 *   the end's rate. For the nominal rate this is exactly φ0 + Θ·s².
 * - β: the plane-change dogleg, from the site's β0 to the end's β, with zero
 *   rate at lift-off and the end's rate at hand-off.
 * Matching values and rates at s = 1 makes position and velocity continuous
 * with the ring flow.
 */
export function transferState(plan: TransferPlan, end: TransferEnd, t: number): RingState {
  const T = plan.duration;
  const s = Math.min(1, Math.max(0, (t - plan.t0) / T));
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const d00 = 6 * s2 - 6 * s;
  const d10 = 3 * s2 - 4 * s + 1;
  const d01 = -6 * s2 + 6 * s;
  const d11 = 3 * s2 - 2 * s;
  const m0r = 1.5 * (end.r - plan.r0);
  const m1r = end.rDot * T;
  const m1p = end.phiDot * T;
  const m1b = end.betaDot * T;
  const inFlight = t > plan.t0 && t < plan.t1 ? 1 : 0; // rates are zero on the pad and taken over by the ring after
  return {
    r: plan.r0 * h00 + m0r * h10 + end.r * h01 + m1r * h11,
    rDot: inFlight * ((plan.r0 * d00 + m0r * d10 + end.r * d01 + m1r * d11) / T),
    phi: plan.phi0 + plan.downrange * h01 + m1p * h11,
    phiDot: inFlight * ((plan.downrange * d01 + m1p * d11) / T),
    beta: plan.beta0 * h00 + end.beta * h01 + m1b * h11,
    betaDot: inFlight * ((plan.beta0 * d00 + end.beta * d01 + m1b * d11) / T),
  };
}
