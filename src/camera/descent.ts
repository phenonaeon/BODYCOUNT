// Orbital ↔ ground camera flights (todo M1.3 "orbital↔ground camera", design
// spec §3, deep dive §6, ARCHITECTURE camera/, D-015). Pure doubles, no
// three.js: node tests it (tools/app/descent.mts) against the exact code the
// app runs. The thin three glue is flightRig.ts.
//
// A flight moves the camera between two ANCHORS. An anchor is what a view is
// about, not where the eye is:
//   focus     the geodetic point kept in view (lon, lat, height above the ellipsoid);
//   distance  eye to focus (m);
//   tilt, heading  the look direction in the orbit controller's convention
//             (orbitController.ts), measured in the ENU frame at the eye's own
//             nadir: tilt 0 = straight down, pi/2 = the horizon; heading
//             clockwise from north.
// The eye is wherever the look ray from the focus, run backwards `distance`,
// ends: eye = focus - distance * look(tilt, heading at the eye's nadir). That
// is a fixed point (the look depends on where the eye is); it converges in a
// few iterations because the ENU frame turns by only d/R per metre the eye
// moves (`poseFromAnchor`). Using the controller's own convention means a
// flight starts and ends on the controller's exact camera basis: no roll pop.
//
// THE PATH. Each anchor component is eased in its own window of the path
// parameter v (0 = the high end, 1 = the low end), by smootherstep, the
// quintic Bezier with control values (0, 0, 0, 1, 1, 1):
//   focus lon/lat   slerp of the geodetic normals   v in [0, 0.6]  (travel while high)
//   focus height    lerp                            v in [0, 0.5]
//   distance        log-space lerp                  v in [0, 1]    (altitude eased in log space)
//   heading         shortest-arc lerp               v in [0, 0.7]
//   tilt            lerp                            v in [0.35, 1] (horizon-looking only near the ground)
// Every window starts and ends with zero first and second derivatives, so a
// flight leaves and arrives at rest and the camera is C2 along the way.
//
// REVERSIBLE. The path is defined from its high end (larger distance) to its
// low end, whichever way it is flown: a descent runs v = s, the ascent over
// the same two anchors runs v = 1 - s and retraces it exactly.
//
// NEVER BELOW GROUND. The eye is `distance` back along a ray that looks down
// or level (tilt <= pi/2) from a focus at or above the ellipsoid, so it sits
// above the focus's tangent plane, which lies above the convex ellipsoid. The
// focus height reaches the ground view's eye height (1.7 m) by v = 0.5, before
// the distance gets small. The test samples it.
//
// PRECISION. Everything here is doubles. The app writes the result into the
// orbit controller's state, and FloatingOrigin moves the world, never the
// camera (D-015): 20,000 km and 1.7 m are the same code path. Near and far
// follow altitude (`clipPlanes`); reversed-Z keeps far cheap.

import { enuBasis, geodeticToWorld, worldToGeodetic, WGS84_A, WGS84_B, type Vec3d } from './geodesy.ts';

/** A camera pose in the orbit controller's terms (structurally its OrbitState). */
export interface CameraPose {
  lon: number;
  lat: number;
  /** Eye height above the ellipsoid (m). */
  altitude: number;
  tilt: number;
  heading: number;
}

export interface FlightAnchor {
  /** Focus (degrees, metres above the ellipsoid). */
  readonly lon: number;
  readonly lat: number;
  readonly height: number;
  /** Eye to focus (m), > 0. */
  readonly distance: number;
  /** At the eye's nadir, the controller's convention (radians). */
  readonly tilt: number;
  readonly heading: number;
}

/** The witness bench's camera (src/dev/witness/main.ts): eye height, 48 m south of the pile, looking north. */
export const GROUND_VIEW = {
  eyeHeight: 1.7,
  /** Metres from the eye back from the focus (the pile's centre). */
  standoff: 48,
  /** Looking toward the focus: 0 = north. */
  heading: 0,
} as const;

export type GroundView = { -readonly [K in keyof typeof GROUND_VIEW]: number };

/** Easing windows (fractions of the path parameter v, high end 0 → low end 1). */
export const PATH_WINDOWS = {
  focusEnd: 0.6,
  heightEnd: 0.5,
  headingEnd: 0.7,
  tiltStart: 0.35,
} as const;

/** Vertical field of view (degrees): the earth bench's 45 in orbit, the witness bench's 55 on the ground. */
export const FOV = { orbit: 45, ground: 55, orbitAbove: 10_000, groundBelow: 50 } as const;

/** Near plane floor (m) at eye height: the witness bench's camera. */
export const GROUND_NEAR = 0.25;

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

const dot = (a: Readonly<Vec3d>, b: Readonly<Vec3d>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Quintic smootherstep on [0, 1]: zero first and second derivatives at both ends. */
export function smootherstep(x: number): number {
  const u = clamp01(x);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/** Smootherstep of v over the window [a, b]. */
export function windowed(v: number, a: number, b: number): number {
  return smootherstep((v - a) / (b - a));
}

/** Wraps an angle to (-pi, pi]. */
export function wrapPi(a: number): number {
  const w = a - TAU * Math.floor((a + Math.PI) / TAU);
  return w === -Math.PI ? Math.PI : w;
}

/** The controller's look direction at (lon, lat) for tilt and heading (world axes, unit). */
export function lookDirection(lonDeg: number, latDeg: number, tilt: number, heading: number, out: Vec3d = [0, 0, 0]): Vec3d {
  const { east, north, up } = enuBasis(lonDeg, latDeg);
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  // fwd = north·cos h + east·sin h; look = -up·cos t + fwd·sin t.
  out[0] = -up[0] * ct + (north[0] * ch + east[0] * sh) * st;
  out[1] = -up[1] * ct + (north[1] * ch + east[1] * sh) * st;
  out[2] = -up[2] * ct + (north[2] * ch + east[2] * sh) * st;
  return out;
}

/** Eye position (world metres) of a pose. */
export function poseEye(p: CameraPose): Vec3d {
  return geodeticToWorld(p.lon, p.lat, p.altitude);
}

/** Smallest positive t with origin + t·dir on the WGS84 ellipsoid, or null when the ray misses it. */
export function rayEllipsoid(origin: Readonly<Vec3d>, dir: Readonly<Vec3d>): number | null {
  // World +Y is the polar axis: scale it by a/b and the ellipsoid becomes a sphere of radius a.
  const k = WGS84_A / WGS84_B;
  const o: Vec3d = [origin[0], origin[1] * k, origin[2]];
  const d: Vec3d = [dir[0], dir[1] * k, dir[2]];
  const a = dot(d, d);
  const b = 2 * dot(o, d);
  const c = dot(o, o) - WGS84_A * WGS84_A;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t0 = (-b - s) / (2 * a);
  const t1 = (-b + s) / (2 * a);
  if (t0 > 0) return t0;
  return t1 > 0 ? t1 : null;
}

/**
 * The anchor of a pose. The focus is where the look ray meets the ellipsoid,
 * or `distance` along it when given. A ray that misses the planet (a level
 * ground view, or a view past the limb) gets a focus in the air, the larger
 * of the altitude and the ground view's standoff along the ray, so the eye is
 * still exact and a ground view keeps its 48 m focus.
 */
export function anchorFromPose(p: CameraPose, distance?: number): FlightAnchor {
  const eye = poseEye(p);
  const look = lookDirection(p.lon, p.lat, p.tilt, p.heading);
  const d = Math.max(1, distance ?? rayEllipsoid(eye, look) ?? Math.max(GROUND_VIEW.standoff, p.altitude));
  const focus = worldToGeodetic([eye[0] + d * look[0], eye[1] + d * look[1], eye[2] + d * look[2]]);
  return { lon: focus[0], lat: focus[1], height: focus[2], distance: d, tilt: p.tilt, heading: p.heading };
}

/** Newton steps for `poseFromAnchor` (it stops early once converged); the residual is tested. */
export const ANCHOR_ITERATIONS = 8;

/**
 * The camera pose for an anchor (see the header). Solves eye = T(eye) with
 * T(C) = focus - distance * look(tilt, heading at C's nadir). Plain
 * iteration contracts only by about distance / |eye| per step (0.76 for a
 * tilted view from 20,000 km: hundreds of steps), so this takes Newton steps
 * on G(C) = C - T(C) in world metres, with a finite-difference Jacobian.
 * T depends on C's direction only, so I - dT/dC stays well conditioned.
 */
export function poseFromAnchor(a: FlightAnchor): CameraPose {
  const focus = geodeticToWorld(a.lon, a.lat, a.height);
  const d = a.distance;
  const look: Vec3d = [0, 0, 0];
  const T = (c: Readonly<Vec3d>, out: Vec3d): Vec3d => {
    const g = worldToGeodetic([c[0], c[1], c[2]]);
    lookDirection(g[0], g[1], a.tilt, a.heading, look);
    out[0] = focus[0] - d * look[0];
    out[1] = focus[1] - d * look[1];
    out[2] = focus[2] - d * look[2];
    return out;
  };
  // First guess: tilt and heading read in the focus's own frame, exact for
  // tilt 0 (the eye is up the focus's normal) and close whenever d << R.
  lookDirection(a.lon, a.lat, a.tilt, a.heading, look);
  const c: Vec3d = [focus[0] - d * look[0], focus[1] - d * look[1], focus[2] - d * look[2]];
  const t0: Vec3d = [0, 0, 0];
  const tk: Vec3d = [0, 0, 0];
  const tol = 1e-9 * Math.max(1, d);
  for (let i = 0; i < ANCHOR_ITERATIONS; i++) {
    T(c, t0);
    const g: Vec3d = [c[0] - t0[0], c[1] - t0[1], c[2] - t0[2]];
    if (Math.hypot(g[0], g[1], g[2]) <= tol) break;
    // Jacobian of G = I - dT/dC, by forward differences (h ≈ 1e-7 of the eye's radius).
    const h = 1e-7 * Math.hypot(c[0], c[1], c[2]);
    // Columns of dT/dC by forward differences, then J = I - dT/dC (row-major).
    const col = (dx: number, dy: number, dz: number): Vec3d => {
      T([c[0] + dx, c[1] + dy, c[2] + dz], tk);
      return [(tk[0] - t0[0]) / h, (tk[1] - t0[1]) / h, (tk[2] - t0[2]) / h];
    };
    const cx = col(h, 0, 0);
    const cy = col(0, h, 0);
    const cz = col(0, 0, h);
    const j = [1 - cx[0], -cy[0], -cz[0], -cx[1], 1 - cy[1], -cz[1], -cx[2], -cy[2], 1 - cz[2]];
    const step = solve3(j, g);
    if (!step) {
      // Singular (never seen): fall back to a plain fixed-point step.
      c[0] = t0[0];
      c[1] = t0[1];
      c[2] = t0[2];
      continue;
    }
    c[0] -= step[0];
    c[1] -= step[1];
    c[2] -= step[2];
  }
  const [lon, lat, altitude] = worldToGeodetic(c);
  return { lon, lat, altitude, tilt: a.tilt, heading: a.heading };
}

/** Solves the 3×3 system m·x = b (row-major m) by Cramer's rule; null when singular. */
function solve3(m: readonly number[], b: Readonly<Vec3d>): Vec3d | null {
  const [a00 = 0, a01 = 0, a02 = 0, a10 = 0, a11 = 0, a12 = 0, a20 = 0, a21 = 0, a22 = 0] = m;
  const det = a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
  if (!(Math.abs(det) > 1e-12)) return null;
  const [b0, b1, b2] = b;
  return [
    (b0 * (a11 * a22 - a12 * a21) - a01 * (b1 * a22 - a12 * b2) + a02 * (b1 * a21 - a11 * b2)) / det,
    (a00 * (b1 * a22 - a12 * b2) - b0 * (a10 * a22 - a12 * a20) + a02 * (a10 * b2 - b1 * a20)) / det,
    (a00 * (a11 * b2 - b1 * a21) - a01 * (a10 * b2 - b1 * a20) + b0 * (a10 * a21 - a11 * a20)) / det,
  ];
}

/** World distance (m) between the eye of `p` and the eye an anchor solves to: the fixed point's residual. */
export function anchorResidual(a: FlightAnchor, p: CameraPose = poseFromAnchor(a)): number {
  const focus = geodeticToWorld(a.lon, a.lat, a.height);
  const look = lookDirection(p.lon, p.lat, p.tilt, p.heading);
  const eye = poseEye(p);
  return Math.hypot(focus[0] - a.distance * look[0] - eye[0], focus[1] - a.distance * look[1] - eye[1], focus[2] - a.distance * look[2] - eye[2]);
}

/**
 * The ground view of a site: the eye `standoff` metres back from the focus
 * along the view heading, at eye height, looking level at the focus at eye
 * height. For the witness stage (stage.ts) this is local (0, 1.7, 48) looking
 * north, the bench's camera.
 */
export function groundPose(lonDeg: number, latDeg: number, view: Readonly<GroundView> = GROUND_VIEW): CameraPose {
  const { east, north } = enuBasis(lonDeg, latDeg);
  const focus = geodeticToWorld(lonDeg, latDeg, view.eyeHeight);
  const ch = Math.cos(view.heading);
  const sh = Math.sin(view.heading);
  const back = view.standoff;
  const eye: Vec3d = [
    focus[0] - back * (north[0] * ch + east[0] * sh),
    focus[1] - back * (north[1] * ch + east[1] * sh),
    focus[2] - back * (north[2] * ch + east[2] * sh),
  ];
  const [lon, lat, altitude] = worldToGeodetic(eye);
  // The heading at the eye differs from the focus's by the meridian convergence
  // over `standoff` (3e-6 rad at 48 m): re-aim exactly at the focus.
  const e2 = enuBasis(lon, lat);
  const to: Vec3d = [focus[0] - eye[0], focus[1] - eye[1], focus[2] - eye[2]];
  const heading = Math.atan2(dot(to, e2.east), dot(to, e2.north));
  return { lon, lat, altitude, tilt: Math.PI / 2, heading };
}

/** The ground view as an anchor: focus on the site at eye height, `standoff` away. */
export function groundAnchor(lonDeg: number, latDeg: number, view: Readonly<GroundView> = GROUND_VIEW): FlightAnchor {
  return anchorFromPose(groundPose(lonDeg, latDeg, view), view.standoff);
}

/** Straight down on a site from `altitude` (the orbit view: the earth bench's exit is 20,000 km). */
export function nadirAnchor(lonDeg: number, latDeg: number, altitude: number, heading = 0): FlightAnchor {
  return { lon: lonDeg, lat: latDeg, height: 0, distance: altitude, tilt: 0, heading };
}

/** A view of a site from `distance` away at `tilt` (the aerial waypoint, the lift-off view). */
export function obliqueAnchor(lonDeg: number, latDeg: number, distance: number, tilt: number, heading = 0): FlightAnchor {
  return { lon: lonDeg, lat: latDeg, height: 0, distance, tilt, heading };
}

/** Unit geodetic normal (world axes) at lon/lat; lat = asin(n.y), lon = atan2(-n.z, n.x). */
function normalOf(lonDeg: number, latDeg: number): Vec3d {
  return enuBasis(lonDeg, latDeg).up;
}

function slerpNormals(a: Vec3d, b: Vec3d, w: number): Vec3d {
  const c = Math.min(1, Math.max(-1, dot(a, b)));
  const omega = Math.acos(c);
  if (omega < 1e-12) return [a[0], a[1], a[2]];
  if (Math.PI - omega < 1e-9) {
    // Antipodal: any great circle will do; take the one through the poles (or the equator at a pole).
    const axis: Vec3d = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const p = dot(axis, a);
    const perp: Vec3d = [axis[0] - p * a[0], axis[1] - p * a[1], axis[2] - p * a[2]];
    const l = Math.hypot(perp[0], perp[1], perp[2]);
    const c1 = Math.cos(Math.PI * w);
    const s1 = Math.sin(Math.PI * w) / l;
    return [a[0] * c1 + perp[0] * s1, a[1] * c1 + perp[1] * s1, a[2] * c1 + perp[2] * s1];
  }
  const s = Math.sin(omega);
  const sa = Math.sin((1 - w) * omega) / s;
  const sb = Math.sin(w * omega) / s;
  return [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb];
}

/** The anchor at path parameter v (0 = hi, 1 = lo). */
export function pathAnchor(hi: FlightAnchor, lo: FlightAnchor, v: number): FlightAnchor {
  const wf = windowed(v, 0, PATH_WINDOWS.focusEnd);
  const wh = windowed(v, 0, PATH_WINDOWS.heightEnd);
  const wd = smootherstep(v);
  const wg = windowed(v, 0, PATH_WINDOWS.headingEnd);
  const wt = windowed(v, PATH_WINDOWS.tiltStart, 1);
  let lon: number;
  let lat: number;
  if (wf <= 0) {
    lon = hi.lon;
    lat = hi.lat;
  } else if (wf >= 1) {
    lon = lo.lon;
    lat = lo.lat;
  } else {
    const n = slerpNormals(normalOf(hi.lon, hi.lat), normalOf(lo.lon, lo.lat), wf);
    const l = Math.hypot(n[0], n[1], n[2]);
    lat = Math.asin(Math.min(1, Math.max(-1, n[1] / l))) / DEG;
    lon = Math.atan2(-n[2], n[0]) / DEG;
  }
  return {
    lon,
    lat,
    height: hi.height + (lo.height - hi.height) * wh,
    distance: Math.exp(Math.log(hi.distance) + (Math.log(lo.distance) - Math.log(hi.distance)) * wd),
    tilt: hi.tilt + (lo.tilt - hi.tilt) * wt,
    heading: hi.heading + wrapPi(lo.heading - hi.heading) * wg,
  };
}

/** A planned flight between two anchors, flown in `duration` seconds. */
export interface Flight {
  readonly from: FlightAnchor;
  readonly to: FlightAnchor;
  /** The path's high and low ends (larger and smaller distance). */
  readonly hi: FlightAnchor;
  readonly lo: FlightAnchor;
  /** True when the flight runs from the low end up (an ascent): v = 1 - s. */
  readonly ascending: boolean;
  readonly duration: number;
}

export function planFlight(from: FlightAnchor, to: FlightAnchor, duration: number): Flight {
  const ascending = to.distance > from.distance;
  return { from, to, hi: ascending ? to : from, lo: ascending ? from : to, ascending, duration: Math.max(0, duration) };
}

/** Path parameter for flight progress s in [0, 1]. */
export function flightParameter(f: Flight, s: number): number {
  const u = clamp01(s);
  return f.ascending ? 1 - u : u;
}

/** Progress (0..1) after `t` seconds; a zero-length flight is a cut. */
export function flightProgress(f: Flight, t: number): number {
  return f.duration <= 0 ? 1 : clamp01(t / f.duration);
}

export function flightAnchorAt(f: Flight, s: number): FlightAnchor {
  const u = clamp01(s);
  // Exact endpoints: the start is the pose the camera was in.
  if (u <= 0) return f.from;
  if (u >= 1) return f.to;
  return pathAnchor(f.hi, f.lo, flightParameter(f, u));
}

export function flightPoseAt(f: Flight, s: number): CameraPose {
  return poseFromAnchor(flightAnchorAt(f, s));
}

/** Vertical field of view (degrees) for an eye altitude: log-eased from orbit to ground. */
export function fovForAltitude(altitude: number): number {
  const lo = Math.log(FOV.groundBelow);
  const hi = Math.log(FOV.orbitAbove);
  const w = smootherstep((Math.log(Math.max(1e-3, altitude)) - lo) / (hi - lo));
  return FOV.ground + (FOV.orbit - FOV.ground) * w;
}

/**
 * Clip planes for an eye altitude. Near is 1% of altitude (the controller's
 * rule) with the witness bench's 0.25 m floor at eye height; far reaches past
 * the far limb and the ring. Reversed-Z (D-015) keeps the ratio cheap.
 */
export function clipPlanes(altitude: number): { near: number; far: number } {
  return { near: Math.max(GROUND_NEAR, altitude * 0.01), far: Math.max(1, altitude) + 2.2 * WGS84_A };
}
