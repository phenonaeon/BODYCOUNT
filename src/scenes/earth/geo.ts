// Earth frame. Scene space is Y-up, so ECEF (Z-up) is rotated -90° about X:
// scene (x, y, z) = ECEF (X, Z, -Y). Lon 0 / lat 0 is +x, the north pole +y,
// lon +90° is -z. One rotation, applied here only, so M1.4's GPS placement and
// the globe's mask lookup cannot disagree. Units are metres; the sphere is the
// WGS84 mean radius (no flattening at M1).

import { Vector3 } from 'three';

export const EARTH_RADIUS = 6_371_008.8;

const DEG = Math.PI / 180;

export function lonLatToUnit(lonDeg: number, latDeg: number, target = new Vector3()): Vector3 {
  const lon = lonDeg * DEG;
  const lat = latDeg * DEG;
  const c = Math.cos(lat);
  return target.set(c * Math.cos(lon), Math.sin(lat), -c * Math.sin(lon));
}

/** Scene-space position of a surface point raised `altitude` metres. */
export function lonLatToScene(lonDeg: number, latDeg: number, altitude = 0, target = new Vector3()): Vector3 {
  return lonLatToUnit(lonDeg, latDeg, target).multiplyScalar(EARTH_RADIUS + altitude);
}
