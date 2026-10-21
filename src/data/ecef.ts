// GPS -> ECEF on the WGS84 ellipsoid (metres, doubles). Axes: +X at lat 0 / lon 0,
// +Y at lat 0 / lon 90E, +Z to the north pole. Everything placed on the Earth
// goes through here, so tombstones, coastlines and the globe agree to the metre.

export const WGS84_A = 6378137;
export const WGS84_F = 1 / 298.257223563;
export const WGS84_B = WGS84_A * (1 - WGS84_F);
export const WGS84_E2 = WGS84_F * (2 - WGS84_F);

const DEG = Math.PI / 180;

export type Vec3d = [number, number, number];

export function geodeticToEcef(latDeg: number, lonDeg: number, altitude = 0, out: Vec3d = [0, 0, 0]): Vec3d {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  out[0] = (n + altitude) * cosLat * Math.cos(lon);
  out[1] = (n + altitude) * cosLat * Math.sin(lon);
  out[2] = (n * (1 - WGS84_E2) + altitude) * sinLat;
  return out;
}

/** Inverse of geodeticToEcef (Bowring, one iteration: sub-millimetre below 10,000 km). */
export function ecefToGeodetic(x: number, y: number, z: number): { lat: number; lon: number; altitude: number } {
  const p = Math.hypot(x, y);
  const ep2 = WGS84_E2 / (1 - WGS84_E2);
  const theta = Math.atan2(z * WGS84_A, p * WGS84_B);
  const lat = Math.atan2(z + ep2 * WGS84_B * Math.sin(theta) ** 3, p - WGS84_E2 * WGS84_A * Math.cos(theta) ** 3);
  const sinLat = Math.sin(lat);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  // Near the poles p/cos(lat) degenerates; use the z form there.
  const altitude = Math.abs(sinLat) < 0.9 ? p / Math.cos(lat) - n : z / sinLat - n * (1 - WGS84_E2);
  return { lat: lat / DEG, lon: Math.atan2(y, x) / DEG, altitude };
}

/**
 * Approximate subsolar point (NOAA low-precision solar position, ~0.01 deg):
 * where the sun is overhead at `date`. Drives the terminator.
 */
export function subsolarPoint(date: Date): { lat: number; lon: number } {
  const days = date.getTime() / 86400000 - 10957.5; // since J2000.0 (2000-01-01 12:00 UTC)
  const meanLon = (280.46 + 0.9856474 * days) * DEG;
  const anomaly = (357.528 + 0.9856003 * days) * DEG;
  const eclipticLon = meanLon + (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * DEG;
  const obliquity = (23.439 - 0.0000004 * days) * DEG;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLon));
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLon), Math.cos(eclipticLon));
  const gmst = (280.46061837 + 360.98564736629 * days) * DEG;
  const lon = (((rightAscension - gmst) / DEG + 540) % 360) - 180;
  return { lat: declination / DEG, lon };
}
