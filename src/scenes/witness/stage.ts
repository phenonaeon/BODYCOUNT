// Ground stage frame (todo M1.5, D-015). The globe is not a 10 m surface (its
// chord sag is 80 m), so a witness stage carries its own local origin: a flat
// east/up/south frame tangent to the WGS84 ellipsoid at the event's GPS.
// Physics (Rapier heroes, the AVBD pile) and stage geometry live in this
// frame, in metres, Y up, with gravity along local -Y.
//
// Local axes, three.js style (right-handed, Y up):
//   +X = east, +Y = up (the ellipsoid normal), +Z = south (so -Z is north).
//
// Pure doubles, no three.js import, so node can test it (tools/witness/).
// To draw: put a Group under FloatingOrigin.world with position = origin and
// quaternion = stageQuaternion(stage); three composes origin - eye in doubles
// on the CPU, exactly as the tombstones do.
//
// Validity: the frame is flat. A point d metres out sits d^2 / 2R below the
// tangent plane on the real ellipsoid (0.2 mm at 50 m, 3 mm at 200 m), and
// local up drifts from the true normal by d / R (6e-6 rad at 40 m). A pile
// stage is tens of metres across, so both are far below anything visible.

import { enuBasis, geodeticToWorld, worldToGeodetic, type Vec3d } from '../../camera/geodesy.ts';
import type { EventRecord } from '../../data/parse.ts';

export interface Stage {
  readonly eventId: string | null;
  /** Geodetic anchor of the local origin (degrees, metres above the ellipsoid). */
  readonly lon: number;
  readonly lat: number;
  readonly height: number;
  /** Local origin in world metres (double). */
  readonly origin: Vec3d;
  /** World-axis unit vectors of local +X, +Y and +Z. */
  readonly east: Vec3d;
  readonly up: Vec3d;
  readonly south: Vec3d;
}

/**
 * A stage anchored at a geodetic point. Height 0 is the ellipsoid, which is
 * the surface the globe draws; real ground elevation arrives with regional
 * terrain (M2).
 */
export function stageAt(lonDeg: number, latDeg: number, height = 0, eventId: string | null = null): Stage {
  const { east, north, up } = enuBasis(lonDeg, latDeg);
  return {
    eventId,
    lon: lonDeg,
    lat: latDeg,
    height,
    origin: geodeticToWorld(lonDeg, latDeg, height),
    east,
    up,
    south: [-north[0], -north[1], -north[2]],
  };
}

/**
 * The stage for an event, at the event's own GPS (the true site, not the
 * tombstone's fanned position: fanning only separates co-located stones).
 */
export function stageFromEvent(event: Pick<EventRecord, 'id' | 'gps'>, height = 0): Stage {
  return stageAt(event.gps.lon, event.gps.lat, height, event.id);
}

/** Stage-local metres → world metres. */
export function localToWorld(stage: Stage, local: Readonly<Vec3d>, out: Vec3d = [0, 0, 0]): Vec3d {
  const [x, y, z] = local;
  const { origin: o, east: e, up: u, south: s } = stage;
  out[0] = o[0] + e[0] * x + u[0] * y + s[0] * z;
  out[1] = o[1] + e[1] * x + u[1] * y + s[1] * z;
  out[2] = o[2] + e[2] * x + u[2] * y + s[2] * z;
  return out;
}

/** World metres → stage-local metres (the basis is orthonormal, so the inverse is the transpose). */
export function worldToLocal(stage: Stage, world: Readonly<Vec3d>, out: Vec3d = [0, 0, 0]): Vec3d {
  const dx = world[0] - stage.origin[0];
  const dy = world[1] - stage.origin[1];
  const dz = world[2] - stage.origin[2];
  const { east: e, up: u, south: s } = stage;
  out[0] = e[0] * dx + e[1] * dy + e[2] * dz;
  out[1] = u[0] * dx + u[1] * dy + u[2] * dz;
  out[2] = s[0] * dx + s[1] * dy + s[2] * dz;
  return out;
}

/** Stage-local direction → world direction (no translation). */
export function localDirToWorld(stage: Stage, dir: Readonly<Vec3d>, out: Vec3d = [0, 0, 0]): Vec3d {
  const { east: e, up: u, south: s } = stage;
  out[0] = e[0] * dir[0] + u[0] * dir[1] + s[0] * dir[2];
  out[1] = e[1] * dir[0] + u[1] * dir[1] + s[1] * dir[2];
  out[2] = e[2] * dir[0] + u[2] * dir[1] + s[2] * dir[2];
  return out;
}

/** Stage-local point → geodetic [lonDeg, latDeg, height above the ellipsoid]. */
export function localToGeodetic(stage: Stage, local: Readonly<Vec3d>): Vec3d {
  return worldToGeodetic(localToWorld(stage, local));
}

/**
 * Rotation from stage-local to world axes as a unit quaternion [x, y, z, w]
 * (three.js order). The rotation matrix's columns are east, up, south.
 */
export function stageQuaternion(stage: Stage): [number, number, number, number] {
  const m00 = stage.east[0], m01 = stage.up[0], m02 = stage.south[0];
  const m10 = stage.east[1], m11 = stage.up[1], m12 = stage.south[1];
  const m20 = stage.east[2], m21 = stage.up[2], m22 = stage.south[2];
  const trace = m00 + m11 + m22;
  // Shepperd's method: branch on the largest diagonal term for stability.
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}
