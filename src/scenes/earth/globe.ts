// Stylized Earth, orbital tier (todo M1.3, D-013): a cel-shaded sphere whose
// land/ocean split comes from the baked mask, inked coastlines and borders from
// the BCVL buffers, and an atmosphere rim drawn analytically in the scene
// background. The rim lives in the background on purpose: it then writes no
// depth, so the ink pass draws a line at the planet's limb but none around the
// air, and it costs nothing where the globe covers it.

import {
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  RedFormat,
  SphereGeometry,
  UnsignedByteType,
  Vector3,
  type ColorRepresentation,
} from 'three';
import { Line2NodeMaterial, type Node } from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import {
  Fn,
  PI,
  asin,
  atan,
  attribute,
  cameraProjectionMatrixInverse,
  color,
  dot,
  float,
  max,
  mix,
  mrt,
  normalize,
  packNormalToRGB,
  positionLocal,
  screenUV,
  step,
  texture,
  transformNormalToView,
  uniform,
  vec2,
  vec4,
} from 'three/tsl';
import { createToonMaterial } from '../../render/toon';
import { setInkId } from '../../render/ink';
import { decodeBcvl, unpackMask, type Polylines } from './bcvl';
import { EARTH_RADIUS, lonLatToUnit } from './geo';

import manifestUrl from '../../assets/earth/manifest.json?url';

/** Provisional (style bible §5, §16.4): flat territories, dark graphic void. */
export const EARTH_PALETTE = {
  ocean: 0x1f3d5c,
  land: 0xb59a62,
  coast: 0x0b0b0e,
  border: 0x3a3226,
  space: 0x07070a,
  airInner: 0x9fd2ff,
  airOuter: 0x3d78c9,
  airNight: 0x16233a,
};

export type LineTier = '110m' | '50m';

interface Manifest {
  tiers: Record<LineTier, { coastline: { file: string }; borders: { file: string } }>;
  landMask: { file: string; width: number; height: number };
}

export interface EarthData {
  mask: DataTexture;
  coastline: Record<LineTier, Polylines>;
  borders: Record<LineTier, Polylines>;
}

const assetUrl = (file: string): string => new URL(`../../assets/earth/${file}`, import.meta.url).href;

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`earth: ${url} -> HTTP ${String(res.status)}`);
  return res.arrayBuffer();
}

export async function loadEarthData(): Promise<EarthData> {
  const manifest = (await (await fetch(manifestUrl)).json()) as Manifest;
  const tiers: LineTier[] = ['110m', '50m'];
  const { file, width, height } = manifest.landMask;
  const [maskBits, ...lines] = await Promise.all([
    fetchBuffer(assetUrl(file)),
    ...tiers.flatMap((t) => [fetchBuffer(assetUrl(manifest.tiers[t].coastline.file)), fetchBuffer(assetUrl(manifest.tiers[t].borders.file))]),
  ]);

  const mask = new DataTexture(unpackMask(maskBits, width, height), width, height, RedFormat, UnsignedByteType);
  // Linear + threshold in the shader: smoother coasts than nearest at the same
  // resolution. No mips, so the lon seam's UV jump cannot pick a coarse level.
  mask.magFilter = LinearFilter;
  mask.minFilter = LinearFilter;
  mask.generateMipmaps = false;
  mask.needsUpdate = true;

  const [coast110, borders110, coast50, borders50] = lines.map(decodeBcvl) as [Polylines, Polylines, Polylines, Polylines];
  return {
    mask,
    coastline: { '110m': coast110, '50m': coast50 },
    borders: { '110m': borders110, '50m': borders50 },
  };
}

/** Polylines -> segment pairs on a sphere of `radius`, skipping antimeridian jumps. */
function segmentPositions(lines: Polylines, radius: number): Float32Array {
  const { offsets, lonLat, count } = lines;
  // Bounds were checked by decodeBcvl; indexing below is in range.
  const out = new Float32Array((offsets[count]! - count) * 6);
  const a = new Vector3();
  const b = new Vector3();
  let k = 0;
  for (let i = 0; i < count; i++) {
    for (let p = offsets[i]!; p + 1 < offsets[i + 1]!; p++) {
      const [lonA, latA, lonB, latB] = lonLat.subarray(p * 2, p * 2 + 4) as unknown as [number, number, number, number];
      if (Math.abs(lonB - lonA) > 180) continue;
      lonLatToUnit(lonA, latA, a).multiplyScalar(radius);
      lonLatToUnit(lonB, latB, b).multiplyScalar(radius);
      out[k++] = a.x;
      out[k++] = a.y;
      out[k++] = a.z;
      out[k++] = b.x;
      out[k++] = b.y;
      out[k++] = b.z;
    }
  }
  return out.subarray(0, k);
}

function inkLines(lines: Polylines, color: ColorRepresentation, width: number, inkId: number): LineSegments2 {
  const geometry = new LineSegmentsGeometry();
  // Lifted ~10 km: clears the sphere's chord sag (< 0.5 km at 256 segments)
  // and is far below the ink pass's relative depth threshold.
  geometry.setPositions(segmentPositions(lines, EARTH_RADIUS * 1.0015));
  const material = new Line2NodeMaterial({ color: new Color(color), linewidth: width });
  setInkId(material, inkId, { hero: true });
  // Write the sphere's normal, not the ribbon's, into the ink pass's normal
  // target: otherwise every line reads as a crease and grows a halo.
  const sphereNormal = transformNormalToView(normalize(attribute('instanceStart', 'vec3')));
  material.mrtNode = mrt({ normal: packNormalToRGB(sphereNormal) }).merge(material.mrtNode!);
  return new LineSegments2(geometry, material);
}

export interface Globe {
  group: Group;
  /** Shows one line tier (finer as the camera comes down). */
  setTier: (tier: LineTier) => void;
  /** Per-frame: camera-relative globe centre and sun direction, both view space. */
  updateAtmosphere: (centreView: Vector3, sunView: Vector3) => void;
  /** Assign to scene.backgroundNode. */
  background: Node<'vec4'>;
}

export interface GlobeOptions {
  ramp: DataTexture;
  inkId: number;
  /** Rim thickness as a fraction of the radius. Exaggerated: real air is 0.016. */
  airThickness?: number;
}

export function createGlobe(data: EarthData, options: GlobeOptions): Globe {
  const group = new Group();
  group.name = 'earth';

  const n = normalize(positionLocal);
  const lon = atan(n.z.negate(), n.x);
  const lat = asin(n.y);
  const maskUv = vec2(lon.div(PI.mul(2)).add(0.5), float(0.5).sub(lat.div(PI)));
  const land = step(0.5, texture(data.mask, maskUv).r);
  const surface = createToonMaterial(EARTH_PALETTE.ocean, options.ramp);
  surface.colorNode = mix(color(EARTH_PALETTE.ocean), color(EARTH_PALETTE.land), land);
  setInkId(surface, options.inkId, { hero: true });
  group.add(new Mesh(new SphereGeometry(EARTH_RADIUS, 256, 128), surface));

  const tiers: Record<LineTier, Group> = { '110m': new Group(), '50m': new Group() };
  for (const tier of ['110m', '50m'] as const) {
    tiers[tier].add(
      inkLines(data.borders[tier], EARTH_PALETTE.border, 1, options.inkId),
      inkLines(data.coastline[tier], EARTH_PALETTE.coast, 1.6, options.inkId),
    );
    group.add(tiers[tier]);
  }
  const setTier = (tier: LineTier): void => {
    tiers['110m'].visible = tier === '110m';
    tiers['50m'].visible = tier === '50m';
  };
  setTier('110m');

  const centre = uniform(new Vector3(0, 0, -3 * EARTH_RADIUS));
  const sun = uniform(new Vector3(0, 0, 1));
  const radius = float(EARTH_RADIUS);
  const thickness = float(EARTH_RADIUS * (options.airThickness ?? 0.045));

  const background = Fn(() => {
    // View ray through this pixel (screenUV has y down).
    const ndc = vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(2).sub(1).negate(), 1, 1);
    const far = cameraProjectionMatrixInverse.mul(ndc);
    const dir = normalize(far.xyz.div(far.w));
    // Closest approach of the ray to the centre; behind-camera hits don't count.
    const t = max(dot(centre, dir), 0);
    const closest = dir.mul(t);
    const offset = closest.sub(centre);
    const height = offset.length().sub(radius).div(thickness);
    const lit = dot(normalize(offset), sun);
    // Two hard bands of fixed width; the terminator switches their colour
    // (night keeps a dim outer band only) but never their shape.
    const day = step(-0.15, lit);
    const inner = mix(color(EARTH_PALETTE.airNight), color(EARTH_PALETTE.airInner), day);
    const outer = mix(color(EARTH_PALETTE.airNight), color(EARTH_PALETTE.airOuter), day);
    const rgb = mix(mix(inner, outer, step(0.4, height)), color(EARTH_PALETTE.space), step(1, height));
    return vec4(rgb, 1);
  })();

  return {
    group,
    setTier,
    updateAtmosphere: (centreView, sunView) => {
      centre.value.copy(centreView);
      sun.value.copy(sunView).normalize();
    },
    background,
  };
}
