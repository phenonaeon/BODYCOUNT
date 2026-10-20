// WGS84 geodesy in doubles (todo M1.3b, D-015). No three.js import, so node
// can run the precision boundary test (tools/earth/precision.mts) against the
// exact code the app uses.
//
// World axes are ECEF remapped to three.js's Y-up: world = (X, Z, -Y), so
// +Y is the north pole, +X is (lon 0, lat 0), and -Z is lon +90°E.
// Right-handedness is preserved. Units are metres.

export const WGS84_A = 6378137.0;
export const WGS84_F = 1 / 298.257223563;
export const WGS84_B = WGS84_A * (1 - WGS84_F);
const E2 = WGS84_F * (2 - WGS84_F);

const DEG = Math.PI / 180;

export type Vec3d = [number, number, number];

/** Geodetic lon/lat (degrees), height above the ellipsoid (m) → world (m). */
export function geodeticToWorld(lonDeg: number, latDeg: number, height = 0, out: Vec3d = [0, 0, 0]): Vec3d {
  const lon = lonDeg * DEG;
  const lat = latDeg * DEG;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const n = WGS84_A / Math.sqrt(1 - E2 * sinLat * sinLat);
  const xe = (n + height) * cosLat * Math.cos(lon);
  const ye = (n + height) * cosLat * Math.sin(lon);
  const ze = (n * (1 - E2) + height) * sinLat;
  out[0] = xe;
  out[1] = ze;
  out[2] = -ye;
  return out;
}

/** World (m) → geodetic [lonDeg, latDeg, height]. Bowring's method, sub-mm on Earth. */
export function worldToGeodetic(p: Vec3d): Vec3d {
  const xe = p[0];
  const ye = -p[2];
  const ze = p[1];
  const r = Math.hypot(xe, ye);
  const ep2 = (WGS84_A * WGS84_A - WGS84_B * WGS84_B) / (WGS84_B * WGS84_B);
  const theta = Math.atan2(ze * WGS84_A, r * WGS84_B);
  const lat = Math.atan2(
    ze + ep2 * WGS84_B * Math.sin(theta) ** 3,
    r - E2 * WGS84_A * Math.cos(theta) ** 3,
  );
  const sinLat = Math.sin(lat);
  const n = WGS84_A / Math.sqrt(1 - E2 * sinLat * sinLat);
  const height = Math.abs(lat) < Math.PI / 4
    ? r / Math.cos(lat) - n
    : ze / sinLat - n * (1 - E2);
  return [Math.atan2(ye, xe) / DEG, lat / DEG, height];
}

/** Local east/north/up unit vectors (world axes) at a geodetic location. */
export function enuBasis(lonDeg: number, latDeg: number): { east: Vec3d; north: Vec3d; up: Vec3d } {
  const lon = lonDeg * DEG;
  const lat = latDeg * DEG;
  const sl = Math.sin(lon);
  const cl = Math.cos(lon);
  const sp = Math.sin(lat);
  const cp = Math.cos(lat);
  // ECEF vectors, then remapped (x, y, z) → (x, z, -y).
  const remap = (x: number, y: number, z: number): Vec3d => [x, z, -y];
  return {
    east: remap(-sl, cl, 0),
    north: remap(-sp * cl, -sp * sl, cp),
    up: remap(cp * cl, cp * sl, sp),
  };
}
