// Camera moves to a site picked from the site index (M2). A globe click picks
// a stone that is already on screen, so it never moves the camera. A site-index
// pick names any of 103 sites, most of them out of view, so the camera goes to
// the site: straight down over it, heading kept, altitude held between
// SITE_VIEW_MIN_ALT and SITE_VIEW_MAX_ALT so the stone and its lit accomplice
// arcs (D-011) are in frame.
//
// With camera flights allowed (motion budget `cameraFlights`, not paused) the
// move is a short flight: the ground point follows the great circle, the
// altitude follows a log-space arc that climbs for long hops, eased in and out,
// at most FLIGHT_MAX_S. Otherwise (reduced motion, still, number, paused) the
// page cuts straight to `siteView`. Pure: node tests it (tools/ui/journalism.mts).

import { WGS84_A } from './geodesy.ts';

/** A site pick never leaves the camera lower than this (m): the stone's region is in frame. */
export const SITE_VIEW_MIN_ALT = 3_000_000;
/** ...or higher than this (m): the exit altitude, a whole hemisphere. */
export const SITE_VIEW_MAX_ALT = 20_000_000;
/** Flight duration: a base plus a share per radian of ground arc, capped. Under 5 s (SC 2.2.2). */
export const FLIGHT_MIN_S = 0.8;
export const FLIGHT_S_PER_RAD = 0.6;
export const FLIGHT_MAX_S = 2.6;

export interface OrbitPose {
  lon: number;
  lat: number;
  altitude: number;
  tilt: number;
  heading: number;
}

/** The view a site pick ends on. */
export function siteView(from: OrbitPose, site: { lon: number; lat: number }): OrbitPose {
  return {
    lon: site.lon,
    lat: site.lat,
    altitude: Math.min(SITE_VIEW_MAX_ALT, Math.max(SITE_VIEW_MIN_ALT, from.altitude)),
    tilt: 0,
    heading: from.heading,
  };
}

type Vec3 = [number, number, number];
const RAD = Math.PI / 180;
const unit = (lon: number, lat: number): Vec3 => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Ground arc between two poses (rad). */
export function groundAngle(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  return Math.acos(Math.min(1, Math.max(-1, dot(unit(a.lon, a.lat), unit(b.lon, b.lat)))));
}

function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const omega = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
  if (omega < 1e-9) return a;
  if (Math.PI - omega < 1e-6) {
    // Antipodes: every great circle joins them; go through a point a quarter turn from a.
    const axis: Vec3 = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const k = dot(axis, a);
    const p: Vec3 = [axis[0] - k * a[0], axis[1] - k * a[1], axis[2] - k * a[2]];
    const n = Math.hypot(...p);
    const mid: Vec3 = [p[0] / n, p[1] / n, p[2] / n];
    return t < 0.5 ? slerp(a, mid, t * 2) : slerp(mid, b, t * 2 - 1);
  }
  const s = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / s;
  const wb = Math.sin(t * omega) / s;
  return [wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]];
}

export interface OrbitFlight {
  readonly from: OrbitPose;
  readonly to: OrbitPose;
  /** Seconds. */
  readonly duration: number;
  /** Highest altitude on the way (m). */
  readonly peak: number;
}

export function planFlight(from: OrbitPose, to: OrbitPose): OrbitFlight {
  const angle = groundAngle(from, to);
  const duration = Math.min(FLIGHT_MAX_S, FLIGHT_MIN_S + FLIGHT_S_PER_RAD * angle);
  // Long hops climb until about the arc's length is in view, never above the exit altitude.
  const peak = Math.max(from.altitude, to.altitude, Math.min(SITE_VIEW_MAX_ALT, angle * WGS84_A));
  return { from, to, duration, peak };
}

/** Pose `elapsed` seconds into the flight; `done` once it has landed (the pose is then exactly `to`). */
export function flightPose(f: OrbitFlight, elapsed: number): { pose: OrbitPose; done: boolean } {
  const u = Math.min(1, Math.max(0, elapsed / f.duration));
  if (u >= 1) return { pose: { ...f.to }, done: true };
  const e = u * u * (3 - 2 * u);
  const g = slerp(unit(f.from.lon, f.from.lat), unit(f.to.lon, f.to.lat), e);
  const la = Math.log(f.from.altitude);
  const lb = Math.log(f.to.altitude);
  const lp = Math.log(f.peak);
  // Quadratic Bezier in log altitude whose midpoint is the peak (a straight blend when there is no climb).
  const c = lp > Math.max(la, lb) ? 2 * lp - (la + lb) / 2 : (la + lb) / 2;
  const altitude = Math.exp((1 - e) ** 2 * la + 2 * e * (1 - e) * c + e ** 2 * lb);
  const dh = Math.atan2(Math.sin(f.to.heading - f.from.heading), Math.cos(f.to.heading - f.from.heading));
  return {
    pose: {
      lon: Math.atan2(g[1], g[0]) / RAD,
      lat: Math.asin(Math.min(1, Math.max(-1, g[2]))) / RAD,
      altitude,
      tilt: f.from.tilt + (f.to.tilt - f.from.tilt) * e,
      heading: f.from.heading + dh * e,
    },
    done: false,
  };
}
