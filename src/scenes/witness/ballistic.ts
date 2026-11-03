// Ballistic launch for the witness sequence (todo M1.5; design spec §4: bodies
// are "violently flung upward" and "arc ballistically" onto the pile). Pure
// doubles in stage-local metres (stage.ts: +Y up, gravity along -Y), seeded,
// no three.js. Node-tested in tools/witness/witness.mts.
//
// GEOMETRY. The pile grows at the stage origin. Bodies launch from an annulus
// of ground around it, sized off the final pile so no launch point is ever
// buried, and are aimed at a disc on the pile that grows with the count.
// Each launch picks an apex (seeded), then solves the exact parabola from the
// launch point through the apex to the aim point on the pile surface:
//   vy = sqrt(2 g (apex - y0)),  T = sqrt(2 (apex - y0) / g) + sqrt(2 (apex - y1) / g),
//   horizontal velocity = horizontal distance / T.
//
// SPEED LIMITS. Two different ceilings, and the second is the binding one:
// - Rapier 0.20's speed cap, 400 units/s per substep (tasks/soa-2026-09-23.md;
//   could not be re-checked against the changelog here, the network is
//   blocked). Units are metres. Launch speeds are ~20 m/s, so it never binds.
// - The pile's impact speed. three-avbd runs one substep at 1/60 s (D-021) and
//   collides discretely. A body landing at v moves v/60 m per step; 20 m/s is
//   0.33 m, about one gray-box trunk depth (0.32 m). Faster risks parts passing
//   through each other at impact. This is a stated hypothesis, not a measured
//   limit (D-014's 30 m/s rain ran on the old fork at 4 substeps): the gate's
//   bombardment test on three-avbd should confirm or move it.
// The peak in-flight speed is at launch (the lowest point); the landing speed
// is checked separately because the pile sees it.
//
// IN FLIGHT. Heroes fly with zero linear damping. D-019's heavy damping is a
// pile property; on a hero it would shorten every arc.

import type { Vec3d } from '../../camera/geodesy.ts';
import { createRandom, hashSeed } from './rng.ts';

export const GRAVITY = 9.81;

/**
 * Cone model of the pile footprint (until the M1.1e heightfield exists).
 * Volume per body is the gray-box ragdoll's (src/physics/avbd/ragdoll.ts):
 * trunk 0.311 + head 0.045 + arms 0.090 + legs 0.238 = 0.684 m^3. It is about
 * ten times a real body; the M2 hero body (~0.07 m^3) shrinks the pile, so this
 * stays a parameter. With packing 0.5 and repose 20°, 500 gray-box ragdolls
 * make a cone 12.2 m in radius and 4.4 m high; the D-014 gate pile was 2-3.5 m
 * high at 12-27° repose, the same order.
 */
export const PILE_SHAPE = {
  bodyVolume: 0.684,
  packing: 0.5,
  reposeDeg: 20,
  /** Footprint never smaller than this, so the first bodies have somewhere to aim. */
  minRadius: 1.5,
} as const;

export interface PileShape {
  bodyVolume: number;
  packing: number;
  reposeDeg: number;
  minRadius: number;
}

/** Footprint radius (m) of a cone of n bodies at the angle of repose. */
export function pileRadius(n: number, shape: PileShape = PILE_SHAPE): number {
  const volume = (Math.max(0, n) * shape.bodyVolume) / shape.packing;
  const tan = Math.tan((shape.reposeDeg * Math.PI) / 180);
  return Math.max(shape.minRadius, Math.cbrt((3 * volume) / (Math.PI * tan)));
}

/** Surface height (m) of the n-body cone at horizontal distance r from its centre. */
export function pileHeightAt(r: number, n: number, shape: PileShape = PILE_SHAPE): number {
  if (n <= 0) return 0;
  const radius = pileRadius(n, shape);
  return Math.max(0, radius - r) * Math.tan((shape.reposeDeg * Math.PI) / 180);
}

export const LAUNCH_DEFAULTS = {
  g: GRAVITY,
  /**
   * Trunk-centre height at launch: standing, feet on the ground. The gray-box
   * ragdoll's feet are 1.94 m below its trunk centre (ragdoll.ts sizes).
   */
  launchHeight: 1.94,
  /** Trunk centre at landing sits this far above the pile surface (a body lying on it). */
  restHeight: 0.3,
  /** Apex range of the trunk centre above the ground. */
  apexMin: 13,
  apexMax: 19,
  /** The apex is at least this far above both ends of the arc. */
  clearance: 1,
  /** Launch annulus: starts this far outside the final pile, and is this wide. */
  annulusGap: 3,
  annulusWidth: 12,
  /** Aim disc radius as a fraction of the current pile radius. */
  aimFraction: 0.6,
  /** Tumble rate cap (rad/s). D-019: heavy and slow, never fast flailing. */
  maxSpin: 1.5,
  /** Pile impact ceiling (m/s): see SPEED LIMITS above. Unverified hypothesis. */
  maxLandingSpeed: 20,
  /** Rapier 0.20's per-substep speed cap (m/s), from the 2026-09-23 SOA survey. */
  rapierSpeedCap: 400,
  seed: 0,
} as const;

export type LaunchConfig = { -readonly [K in keyof typeof LAUNCH_DEFAULTS]: number };

export interface Launch {
  readonly index: number;
  /** Trunk centre at launch, stage-local. */
  readonly from: Vec3d;
  /** Trunk centre at landing, on the pile surface + restHeight. */
  readonly target: Vec3d;
  /** Horizontal radius of the aim disc this target was drawn from. */
  readonly aimRadius: number;
  readonly velocity: Vec3d;
  readonly angularVelocity: Vec3d;
  /** Trunk-centre apex height (m). */
  readonly apex: number;
  readonly flightS: number;
  readonly launchSpeed: number;
  readonly landingSpeed: number;
  /** Launch under the Rapier cap and landing under the impact ceiling. */
  readonly withinCaps: boolean;
}

export interface BallisticSolution {
  velocity: Vec3d;
  flightS: number;
  landingVelocity: Vec3d;
}

/** The parabola from `from` through apex height `apexY` down to `to`, under gravity g along -Y. Null if the apex is below either end. */
export function solveBallistic(from: Readonly<Vec3d>, to: Readonly<Vec3d>, apexY: number, g: number = GRAVITY): BallisticSolution | null {
  const up = apexY - from[1];
  const down = apexY - to[1];
  if (!(up >= 0 && down >= 0 && g > 0)) return null;
  const vy = Math.sqrt(2 * g * up);
  const flightS = Math.sqrt((2 * up) / g) + Math.sqrt((2 * down) / g);
  if (!(flightS > 0)) return null;
  const vx = (to[0] - from[0]) / flightS;
  const vz = (to[2] - from[2]) / flightS;
  return { velocity: [vx, vy, vz], flightS, landingVelocity: [vx, vy - g * flightS, vz] };
}

/** Position on a ballistic arc t seconds after launch (the analytic integral). */
export function ballisticAt(from: Readonly<Vec3d>, velocity: Readonly<Vec3d>, t: number, g: number = GRAVITY, out: Vec3d = [0, 0, 0]): Vec3d {
  out[0] = from[0] + velocity[0] * t;
  out[1] = from[1] + velocity[1] * t - 0.5 * g * t * t;
  out[2] = from[2] + velocity[2] * t;
  return out;
}

const norm = (v: Readonly<Vec3d>): number => Math.hypot(v[0], v[1], v[2]);

/**
 * Launch for body `index` of `total`. `landedBefore` is how many bodies the
 * pile holds when this one arrives (the emission index is a fair proxy).
 */
export function planLaunch(
  index: number,
  landedBefore: number,
  total: number,
  config: Partial<LaunchConfig> = {},
  shape: PileShape = PILE_SHAPE,
): Launch {
  const c: LaunchConfig = { ...LAUNCH_DEFAULTS, ...config };
  const random = createRandom(hashSeed('launch', (c.seed * 0x9e3779b1 + index) >>> 0));

  // Launch point: area-uniform in the annulus outside the final pile.
  const inner = pileRadius(total, shape) + c.annulusGap;
  const outer = inner + c.annulusWidth;
  const ra = Math.sqrt(inner * inner + random() * (outer * outer - inner * inner));
  const aa = random() * 2 * Math.PI;
  const from: Vec3d = [ra * Math.cos(aa), c.launchHeight, ra * Math.sin(aa)];

  // Aim point: area-uniform in a disc on the current pile.
  const aimRadius = Math.max(shape.minRadius, c.aimFraction * pileRadius(landedBefore, shape));
  const rt = aimRadius * Math.sqrt(random());
  const at = random() * 2 * Math.PI;
  const target: Vec3d = [rt * Math.cos(at), 0, rt * Math.sin(at)];
  target[1] = pileHeightAt(rt, landedBefore, shape) + c.restHeight;

  // Tumble: a random axis, a slow rate.
  const ux = random() * 2 - 1;
  const phi = random() * 2 * Math.PI;
  const s = Math.sqrt(1 - ux * ux);
  const spin = random() * c.maxSpin;
  const angularVelocity: Vec3d = [ux * spin, s * Math.cos(phi) * spin, s * Math.sin(phi) * spin];

  // Apex: seeded within range, then the nearest apex (in 0.25 m steps) that keeps both speeds under their ceilings.
  const floor = Math.max(c.apexMin, from[1] + c.clearance, target[1] + c.clearance);
  const ceiling = Math.max(floor, c.apexMax);
  const wanted = floor + random() * (ceiling - floor);
  const fits = (apex: number): { sol: BallisticSolution; ok: boolean } | null => {
    const sol = solveBallistic(from, target, apex, c.g);
    if (sol === null) return null;
    return { sol, ok: norm(sol.velocity) <= c.rapierSpeedCap && norm(sol.landingVelocity) <= c.maxLandingSpeed };
  };
  let apex = wanted;
  let found = fits(wanted);
  for (let step = 1; found !== null && !found.ok; step++) {
    const lower = wanted - 0.25 * step;
    const higher = wanted + 0.25 * step;
    if (lower < floor && higher > ceiling) break;
    const tryLower = lower >= floor ? fits(lower) : null;
    if (tryLower?.ok === true) { apex = lower; found = tryLower; break; }
    const tryHigher = higher <= ceiling ? fits(higher) : null;
    if (tryHigher?.ok === true) { apex = higher; found = tryHigher; break; }
  }
  if (found === null) throw new Error(`no ballistic arc for body ${index.toString()}`);
  const { sol, ok } = found;
  return {
    index,
    from,
    target,
    aimRadius,
    velocity: sol.velocity,
    angularVelocity,
    apex,
    flightS: sol.flightS,
    launchSpeed: norm(sol.velocity),
    landingSpeed: norm(sol.landingVelocity),
    withinCaps: ok,
  };
}

/** Launches for a whole run of `total` bodies, in emission order. */
export function planLaunches(total: number, config: Partial<LaunchConfig> = {}, shape: PileShape = PILE_SHAPE): Launch[] {
  return Array.from({ length: total }, (_, i) => planLaunch(i, i, total, config, shape));
}
