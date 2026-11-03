// Coastline and border ink (todo M1.3d, D-013): vector Natural Earth drawn as
// screen-width lines over the toon globe.
//
// - On the true ellipsoid surface, subdivided along great circles until their
//   own chords sag at most LINE_SAG (segments run up to 633 km in the 110m
//   data). The globe's chords lie inside that surface, so a line can only be
//   hidden by its own sag; the overlay composite's tolerance covers exactly
//   that. A geometric lift instead showed as parallax: lines floating off the
//   coast at grazing, low-altitude views.
// - Bucketed into the globe's chunks, stored relative to each chunk centre:
//   the same f32-safe local origins tools/earth/precision.mts measures.
// - Rendered as the ink pipeline's overlay pass (depth-tested against the
//   scene in the composite), not in the main pass. Inside the main pass they
//   would themselves be outlined by the edge detector.
// - Two tiers: 110m from orbit, 50m below `swapAltitude`. At the swap a pixel
//   spans ~8 km, coarser than the difference between tiers, so it does not pop.

import { Color, Group, type ColorRepresentation } from 'three';
import { Line2NodeMaterial } from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Vec3d } from '../../camera/geodesy.ts';
import type { Polylines } from '../../data/earth/bcvl.ts';
import type { EarthData, EarthTier } from '../../data/earth/load.ts';
import { beyondHorizon, buildGlobeChunks, chunkIndexOf, normalAt, surfaceAt } from './quadsphere.ts';

const EARTH_R = 6371008.8;
/** Max chord sag of a line segment below the surface, metres. */
export const LINE_SAG = 5;
/** Overlay tolerance for surface lines (ink.ts overlayTolerance). */
export const SURFACE_LINE_TOLERANCE = { metres: 2 * LINE_SAG, relative: 1e-5, pixels: 2.5 } as const;

export interface LineStyle {
  color: ColorRepresentation;
  /** Pixels. */
  width: number;
}

export const LINE_STYLES = {
  coast: { color: 0x0b0b0e, width: 1.6 },
  border: { color: 0x4a3d24, width: 1.0 },
} as const satisfies Record<string, LineStyle>;

/** Great-circle subdivision, chunk-bucketed segment pairs (world → chunk-local). */
function bucketSegments(
  lines: Polylines,
  centers: readonly Vec3d[],
  chunksPerFace: number,
  maxSegment: number,
): { perChunk: number[][]; count: number } {
  const perChunk: number[][] = centers.map(() => []);
  let count = 0;
  const na: Vec3d = [0, 0, 0];
  const nb: Vec3d = [0, 0, 0];
  const n: Vec3d = [0, 0, 0];
  const mid: Vec3d = [0, 0, 0];
  const pa: Vec3d = [0, 0, 0];
  const pb: Vec3d = [0, 0, 0];
  const lerpDir = (t: number, out: Vec3d, omega: number): Vec3d => {
    // Slerp between unit normals; plain lerp once they are nearly parallel.
    const s = Math.sin(omega);
    const wa = s > 1e-9 ? Math.sin((1 - t) * omega) / s : 1 - t;
    const wb = s > 1e-9 ? Math.sin(t * omega) / s : t;
    out[0] = na[0] * wa + nb[0] * wb;
    out[1] = na[1] * wa + nb[1] * wb;
    out[2] = na[2] * wa + nb[2] * wb;
    const len = Math.hypot(out[0], out[1], out[2]);
    out[0] /= len; out[1] /= len; out[2] /= len;
    return out;
  };
  for (let li = 0; li < lines.lineCount; li++) {
    for (let k = lines.offsets[li]!; k + 1 < lines.offsets[li + 1]!; k++) {
      normalAt(lines.lonLat[2 * k]!, lines.lonLat[2 * k + 1]!, na);
      normalAt(lines.lonLat[2 * k + 2]!, lines.lonLat[2 * k + 3]!, nb);
      const omega = Math.acos(Math.min(1, na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]));
      const pieces = Math.max(1, Math.ceil((omega * EARTH_R) / maxSegment));
      surfaceAt(na, 0, pa);
      for (let p = 1; p <= pieces; p++) {
        surfaceAt(lerpDir(p / pieces, n, omega), 0, pb);
        const chunk = chunkIndexOf(lerpDir((p - 0.5) / pieces, mid, omega), chunksPerFace);
        const c = centers[chunk]!;
        perChunk[chunk]!.push(
          pa[0] - c[0], pa[1] - c[1], pa[2] - c[2],
          pb[0] - c[0], pb[1] - c[1], pb[2] - c[2],
        );
        pa[0] = pb[0]; pa[1] = pb[1]; pa[2] = pb[2];
        count++;
      }
    }
  }
  return { perChunk, count };
}

/** One drawable set: polylines plus the material they are inked with. */
export interface LineSet {
  lines: Polylines;
  material: Line2NodeMaterial;
}

export interface LineLayer {
  /** Add to a floating-origin root in the overlay scene. */
  readonly group: Group;
  /** Shows the tier for this altitude and hides fine buckets beyond the horizon. */
  update: (altitude: number, eye: { x: number; y: number; z: number }) => void;
  /** Frees the GPU geometry (materials are the caller's). Remove `group` first. */
  dispose: () => void;
  readonly stats: { segments: { coarse: number; fine: number }; objects: number };
}

export function lineMaterial(style: LineStyle): Line2NodeMaterial {
  const m = new Line2NodeMaterial({ color: new Color(style.color), linewidth: style.width, worldUnits: false });
  m.depthWrite = true;
  return m;
}

/**
 * Surface lines in two tiers. `fine` is shown below `swapAltitude` on the
 * globe's chunk origins (f32-safe down to ground level, horizon-culled).
 * `coarse` is shown above it on one origin per cube face, since a pixel there
 * spans kilometres. Pass the same sets to both when there is a single detail level.
 */
export function createLineLayer(
  tiers: { coarse: readonly LineSet[]; fine: readonly LineSet[] },
  options: { chunksPerFace?: number; swapAltitude?: number; name?: string } = {},
): LineLayer {
  const swapAltitude = options.swapAltitude ?? 8_000_000;
  // Chord sag L²/8R ≤ LINE_SAG.
  const maxSegment = Math.sqrt(8 * EARTH_R * LINE_SAG);
  const fineChunks = options.chunksPerFace ?? 8;

  const group = new Group();
  group.name = options.name ?? 'surface-lines';
  const groups = { coarse: new Group(), fine: new Group() };
  const segments = { coarse: 0, fine: 0 };
  let objects = 0;
  const cullable: { obj: LineSegments2; center: Vec3d; radius: number }[] = [];
  const geometries: LineSegmentsGeometry[] = [];
  for (const tier of ['coarse', 'fine'] as const) {
    const perFace = tier === 'fine' ? fineChunks : 1;
    const centers = buildGlobeChunks(perFace, 1).map((c) => c.center);
    for (const { lines, material } of tiers[tier]) {
      const { perChunk, count } = bucketSegments(lines, centers, perFace, maxSegment);
      segments[tier] += count;
      perChunk.forEach((positions, i) => {
        if (positions.length === 0) return;
        const geometry = new LineSegmentsGeometry().setPositions(new Float32Array(positions));
        geometries.push(geometry);
        const obj = new LineSegments2(geometry, material);
        const c = centers[i]!;
        obj.position.set(c[0], c[1], c[2]);
        groups[tier].add(obj);
        if (tier === 'fine') {
          let radius = 0;
          for (let k = 0; k < positions.length; k += 3) radius = Math.max(radius, Math.hypot(positions[k]!, positions[k + 1]!, positions[k + 2]!));
          cullable.push({ obj, center: c, radius });
        }
        objects++;
      });
    }
    group.add(groups[tier]);
  }

  return {
    group,
    update: (altitude, eye) => {
      const showFine = altitude < swapAltitude;
      groups.fine.visible = showFine;
      groups.coarse.visible = !showFine;
      if (showFine) for (const b of cullable) b.obj.visible = !beyondHorizon(b.center, b.radius, eye);
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
    },
    stats: { segments, objects },
  };
}

/** Natural Earth coastlines and borders: 110m from orbit, 50m below the swap. */
export function createSurfaceLines(data: EarthData, options: { chunksPerFace?: number; swapAltitude?: number } = {}): LineLayer {
  const coast = lineMaterial(LINE_STYLES.coast);
  const border = lineMaterial(LINE_STYLES.border);
  const sets = (tier: EarthTier): LineSet[] => [
    { lines: data.borders[tier], material: border },
    { lines: data.coastline[tier], material: coast },
  ];
  return createLineLayer({ coarse: sets('110m'), fine: sets('50m') }, { ...options, name: 'surface-lines' });
}
