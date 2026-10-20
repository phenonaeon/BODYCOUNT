// D-015 precision boundary test (todo M1.3b). Emulates the r186 WebGPU vertex
// path: the CPU composes matrixWorld in doubles (chunk centre − eye under the
// floating origin) and uploads it as f32; the shader adds the f32 local vertex.
// We compare against the exact double result while sweeping the eye in 1 cm
// steps. Error that changes from step to step is jitter.
//
// Pass: under 0.1 px of jitter at 1080p and 45° FOV for the globe at
// 40,000 km, 100 km and 1 km, and for a stage-local object at 10 m above Bhopal.
// Usage: npm run earth:precision

import { enuBasis, geodeticToWorld, type Vec3d } from '../../src/camera/geodesy.ts';
import { buildGlobeChunks, maxChordSag, type GlobeChunk } from '../../src/scenes/earth/quadsphere.ts';

const f = Math.fround;
const FOV = (45 * Math.PI) / 180;
const PX = 1080;
const SEGMENTS = 32;

const chunks = buildGlobeChunks(8, SEGMENTS);
const BHOPAL: [number, number] = [77.41, 23.26];
const ground = geodeticToWorld(BHOPAL[0], BHOPAL[1], 0);
const { up, east } = enuBasis(BHOPAL[0], BHOPAL[1]);

const nearest = (p: Vec3d): GlobeChunk =>
  chunks.reduce((best, c) =>
    Math.hypot(c.center[0] - p[0], c.center[1] - p[1], c.center[2] - p[2]) <
    Math.hypot(best.center[0] - p[0], best.center[1] - p[1], best.center[2] - p[2]) ? c : best);

/** Indices of the `count` vertices nearest the eye: the ones that fill the screen. */
function nearestVertices(origin: Vec3d, local: Float32Array, eye: Vec3d, count = 64): number[] {
  const d = (v: number): number => Math.hypot(
    origin[0] + local[v * 3]! - eye[0], origin[1] + local[v * 3 + 1]! - eye[1], origin[2] + local[v * 3 + 2]! - eye[2]);
  return Array.from({ length: local.length / 3 }, (_, v) => v).sort((a, b) => d(a) - d(b)).slice(0, count);
}

/** Per-vertex error vectors (vs exact) in px, for one eye position. */
function errorPx(origin: Vec3d, local: Float32Array, eye: Vec3d, verts: number[]): Vec3d[] {
  // matrixWorld translation in doubles, uploaded as f32.
  const t = [f(origin[0] - eye[0]), f(origin[1] - eye[1]), f(origin[2] - eye[2])];
  const errs: Vec3d[] = [];
  for (const v of verts) {
    const lx = local[v * 3]!;
    const ly = local[v * 3 + 1]!;
    const lz = local[v * 3 + 2]!;
    const gx = f(lx + t[0]!);
    const gy = f(ly + t[1]!);
    const gz = f(lz + t[2]!);
    const ex = origin[0] + lx - eye[0];
    const ey = origin[1] + ly - eye[1];
    const ez = origin[2] + lz - eye[2];
    const dist = Math.hypot(ex, ey, ez);
    const pxPerM = PX / (2 * dist * Math.tan(FOV / 2));
    errs.push([(gx - ex) * pxPerM, (gy - ey) * pxPerM, (gz - ez) * pxPerM]);
  }
  return errs;
}

/**
 * Jitter = how far a vertex's error vector moves as the eye moves by 1 cm.
 * Vectors, not magnitudes: a rounding flip from +q to -q is a jump of 2q.
 */
function jitter(origin: Vec3d, local: Float32Array, eyeBase: Vec3d): number {
  let worst = 0;
  let prev: Vec3d[] | null = null;
  const verts = nearestVertices(origin, local, eyeBase);
  for (let s = 0; s < 200; s++) {
    const d = s * 0.01;
    const eye: Vec3d = [eyeBase[0] + east[0] * d, eyeBase[1] + east[1] * d, eyeBase[2] + east[2] * d];
    const errs = errorPx(origin, local, eye, verts);
    if (prev) {
      for (let i = 0; i < errs.length; i++) {
        const a = errs[i]!;
        const b = prev[i]!;
        worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      }
    }
    prev = errs;
  }
  return worst;
}

let failures = 0;
const report = (label: string, px: number): void => {
  const ok = px < 0.1;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(36)} jitter ${px.toExponential(2)} px`);
};

/**
 * Worst case: points scattered within 100 m of the nadir, stored in the given
 * origin's local frame (what coastline vertices and markers will be). Mesh
 * vertices alone are 40+ km apart and never sit under the camera.
 */
const nadirProbes = (origin: Vec3d): Float32Array => {
  const out = new Float32Array(30);
  for (let i = 0; i < 10; i++) {
    const e = Math.sin(i * 7.31) * 100;
    const n = Math.cos(i * 3.17) * 100;
    const { north } = enuBasis(BHOPAL[0], BHOPAL[1]);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = f(ground[c]! + east[c]! * e + north[c]! * n - origin[c]!);
  }
  return out;
};

for (const altitude of [40_000_000, 100_000, 1_000]) {
  const eye: Vec3d = [ground[0] + up[0] * altitude, ground[1] + up[1] * altitude, ground[2] + up[2] * altitude];
  const chunk = nearest(ground);
  const label = `${(altitude / 1000).toLocaleString()} km`;
  report(`globe mesh @ ${label}`, jitter(chunk.center, chunk.positions, eye));
  report(`chunk-local nadir points @ ${label}`, jitter(chunk.center, nadirProbes(chunk.center), eye));
}

// Pile stage: its own local origin at the event site, vertices within ±50 m.
const stage = new Float32Array(300);
for (let i = 0; i < stage.length; i++) stage[i] = f(Math.sin(i * 12.9898) * 50);
const eye10: Vec3d = [ground[0] + up[0] * 10, ground[1] + up[1] * 10, ground[2] + up[2] * 10];
report('stage-local object @ 10 m', jitter(ground, stage, eye10));

// Control: the same nadir points stored in full ECEF (one unchunked mesh).
const eye1k: Vec3d = [ground[0] + up[0] * 1000, ground[1] + up[1] * 1000, ground[2] + up[2] * 1000];
console.log(`info unchunked nadir points @ 1 km        jitter ${jitter([0, 0, 0], nadirProbes([0, 0, 0]), eye1k).toExponential(2)} px (why we chunk)`);
console.log(`info ${chunks.length} chunks, max chord sag ${maxChordSag(chunks, SEGMENTS).toFixed(1)} m (surface lines lift above this)`);

if (failures > 0) process.exit(1);
console.log('precision boundary test passed');
