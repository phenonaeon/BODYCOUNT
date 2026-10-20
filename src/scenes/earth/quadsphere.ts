// WGS84 quadsphere, chunked around local centres (todo M1.3b/c, D-015).
// Pure math, no three.js: tools/earth/precision.mts tests these exact arrays.
//
// The six cube faces are each split into `chunksPerFace`² chunks of
// `segments`² quads. A tangent warp evens out the cell size. Each vertex is
// placed on the ellipsoid by treating the warped cube direction as its geodetic
// normal, so normals are exact and lon/lat fall straight out in the shader.
// Positions are stored relative to the chunk centre: small numbers, f32-safe.

import { geodeticToWorld, WGS84_B, type Vec3d } from '../../camera/geodesy.ts';

export interface GlobeChunk {
  readonly face: number;
  readonly i: number;
  readonly j: number;
  /** Chunk centre on the ellipsoid, world metres (double). */
  readonly center: Vec3d;
  /** Vertex positions relative to `center`, metres. */
  readonly positions: Float32Array;
  /** Geodetic unit normals (world axes). */
  readonly normals: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
  /** Bounding radius about `center`, metres. */
  readonly radius: number;
}

// Face frames in world axes (Y-up): [normal, uAxis, vAxis].
const FACES: [Vec3d, Vec3d, Vec3d][] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

const DEG = 180 / Math.PI;

/** Cube-face coordinates (s, t in [-1, 1]) → geodetic unit normal (world axes). */
function faceDirection(face: number, s: number, t: number): Vec3d {
  const [n, u, v] = FACES[face]!;
  const a = Math.tan((s * Math.PI) / 4);
  const b = Math.tan((t * Math.PI) / 4);
  const x = n[0] + a * u[0] + b * v[0];
  const y = n[1] + a * u[1] + b * v[1];
  const z = n[2] + a * u[2] + b * v[2];
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
}

/** Geodetic unit normal (world axes) for a lon/lat in degrees. */
export function normalAt(lonDeg: number, latDeg: number, out: Vec3d = [0, 0, 0]): Vec3d {
  const lon = lonDeg / DEG;
  const lat = latDeg / DEG;
  out[0] = Math.cos(lat) * Math.cos(lon);
  out[1] = Math.sin(lat);
  out[2] = -Math.cos(lat) * Math.sin(lon);
  return out;
}

/**
 * Index into buildGlobeChunks()'s array of the chunk containing a direction:
 * the exact inverse of faceDirection's tangent warp.
 */
export function chunkIndexOf(dir: Vec3d, chunksPerFace: number): number {
  let face = 0;
  let best = -Infinity;
  for (let f = 0; f < 6; f++) {
    const n = FACES[f]![0];
    const d = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2];
    if (d > best) { best = d; face = f; }
  }
  const [, u, v] = FACES[face]!;
  const a = (dir[0] * u[0] + dir[1] * u[1] + dir[2] * u[2]) / best;
  const b = (dir[0] * v[0] + dir[1] * v[1] + dir[2] * v[2]) / best;
  const cell = (x: number): number =>
    Math.min(chunksPerFace - 1, Math.max(0, Math.floor(((Math.atan(x) * 4) / Math.PI + 1) * 0.5 * chunksPerFace)));
  return (face * chunksPerFace + cell(b)) * chunksPerFace + cell(a);
}

/** Geodetic normal (world axes) → surface point on the ellipsoid, plus height. */
export function surfaceAt(normal: Vec3d, height = 0, out: Vec3d = [0, 0, 0]): Vec3d {
  // world = (X, Z, -Y) of ECEF, so lat = asin(world.y), lon = atan2(-world.z, world.x).
  const lat = Math.asin(Math.max(-1, Math.min(1, normal[1]))) * DEG;
  const lon = Math.atan2(-normal[2], normal[0]) * DEG;
  return geodeticToWorld(lon, lat, height, out);
}

export function buildGlobeChunks(chunksPerFace = 8, segments = 32): GlobeChunk[] {
  const chunks: GlobeChunk[] = [];
  const side = segments + 1;
  const vertexCount = side * side;
  const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(segments * segments * 6);
  let k = 0;
  for (let y = 0; y < segments; y++) {
    for (let x = 0; x < segments; x++) {
      const a = y * side + x;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      // Counter-clockwise seen from outside (u × v = face normal).
      indices[k++] = a; indices[k++] = b; indices[k++] = c;
      indices[k++] = b; indices[k++] = d; indices[k++] = c;
    }
  }

  const p: Vec3d = [0, 0, 0];
  for (let face = 0; face < 6; face++) {
    for (let j = 0; j < chunksPerFace; j++) {
      for (let i = 0; i < chunksPerFace; i++) {
        const s0 = -1 + (2 * i) / chunksPerFace;
        const t0 = -1 + (2 * j) / chunksPerFace;
        const span = 2 / chunksPerFace;
        const center = surfaceAt(faceDirection(face, s0 + span / 2, t0 + span / 2));
        const positions = new Float32Array(vertexCount * 3);
        const normals = new Float32Array(vertexCount * 3);
        let radius = 0;
        for (let y = 0; y <= segments; y++) {
          for (let x = 0; x <= segments; x++) {
            const n = faceDirection(face, s0 + (span * x) / segments, t0 + (span * y) / segments);
            surfaceAt(n, 0, p);
            const o = (y * side + x) * 3;
            const dx = p[0] - center[0];
            const dy = p[1] - center[1];
            const dz = p[2] - center[2];
            positions[o] = dx; positions[o + 1] = dy; positions[o + 2] = dz;
            normals[o] = n[0]; normals[o + 1] = n[1]; normals[o + 2] = n[2];
            radius = Math.max(radius, Math.hypot(dx, dy, dz));
          }
        }
        chunks.push({ face, i, j, center, positions, normals, indices, radius });
      }
    }
  }
  return chunks;
}

/**
 * Worst-case depth of a mesh chord below the true surface: the longest edge
 * L sags L² / 8R. Lines and markers on the surface lift at least this much.
 */
export function maxChordSag(chunks: readonly GlobeChunk[], segments: number): number {
  let longest = 0;
  const side = segments + 1;
  for (const c of chunks) {
    const pos = c.positions;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const o = (y * side + x) * 3;
        for (const step of [3, side * 3, side * 3 + 3]) {
          if ((step !== side * 3 && x === segments) || (step !== 3 && y === segments)) continue;
          const q = o + step;
          longest = Math.max(longest, Math.hypot(pos[q]! - pos[o]!, pos[q + 1]! - pos[o + 1]!, pos[q + 2]! - pos[o + 2]!));
        }
      }
    }
  }
  return (longest * longest) / (8 * 6356752.3);
}

/**
 * True when a chunk (centre + bounding radius) lies wholly beyond the horizon
 * seen from `eye`: frustum culling cannot know that the far side of the planet
 * is hidden. Uses the polar radius (the larger horizon angle) plus a small margin,
 * so it never culls anything visible.
 */
export function beyondHorizon(center: Vec3d, radius: number, eye: { x: number; y: number; z: number }): boolean {
  const d = Math.hypot(eye.x, eye.y, eye.z);
  if (d <= WGS84_B) return false;
  const c = Math.hypot(center[0], center[1], center[2]);
  const cosAngle = (center[0] * eye.x + center[1] * eye.y + center[2] * eye.z) / (c * d);
  const angle = Math.acos(Math.max(-1, Math.min(1, cosAngle)));
  const horizon = Math.acos(WGS84_B / d);
  const chunkAngle = Math.asin(Math.min(1, radius / c));
  return angle - chunkAngle > horizon + 0.01;
}
