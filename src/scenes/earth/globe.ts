// Toon globe (todo M1.3c, D-013, style bible §5, §16). Flat land/ocean colour
// territories, banded by the toon ramp so the terminator is a hard edge, never
// a photographic falloff. No imagery anywhere.
//
// Land/ocean is the zero contour of a signed-distance field baked from the
// vector coast, so the fill follows the inked coastline between texels instead
// of stair-stepping on a binary mask (tools/earth/verify.mts measures the
// fit). It is looked up per fragment from the geodetic normal, so there are no
// UV seams and no per-chunk textures. Chunks come from quadsphere.ts and sit in
// the floating-origin world at their double-precision centres.

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  RedFormat,
  RepeatWrapping,
  ClampToEdgeWrapping,
  UnsignedByteType,
  type ColorRepresentation,
} from 'three';
import { MeshToonNodeMaterial } from 'three/webgpu';
import { asin, atan, attribute, float, fwidth, mix, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { CoastSdf } from '../../data/earth/bcvl.ts';
import { setInkId } from '../../render/ink.ts';
import { createToonRamp } from '../../render/toon.ts';
import { beyondHorizon, buildGlobeChunks, maxChordSag } from './quadsphere.ts';

/** Ink ID for the planet: one silhouette, drawn as hero (black) ink. */
export const GLOBE_INK_ID = 4000;

export const GLOBE_PALETTE = {
  ocean: 0x2c5b94,
  land: 0xb9a36b,
} as const;

/**
 * The toon lookup is N·L·0.5+0.5 over equal-width texels, so these four put
 * band edges at N·L = -1/2, 0, +1/2. The hard terminator lands on the true one
 * (N·L = 0), where the atmosphere rim also switches. Three bands would put the
 * visible edge at N·L = -1/3, lighting a third of the night side. Night keeps
 * legible colour; the day reads in two bands.
 */
export const GLOBE_BANDS: readonly number[] = [0.2, 0.2, 0.75, 1.0];

export interface GlobeOptions {
  ocean?: ColorRepresentation;
  land?: ColorRepresentation;
  chunksPerFace?: number;
  segments?: number;
}

export interface Globe {
  readonly group: Group;
  readonly material: MeshToonNodeMaterial;
  /** Worst depth (m) of the mesh's chords below the true surface. */
  readonly chordSag: number;
  setColors: (ocean: ColorRepresentation, land: ColorRepresentation) => void;
  /** Per frame: hides chunks beyond the horizon. `eye` is in world metres. */
  update: (eye: { x: number; y: number; z: number }) => void;
}

function sdfTexture(sdf: CoastSdf): DataTexture {
  const tex = new DataTexture(sdf.texels, sdf.width, sdf.height, RedFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

export function createGlobe(sdf: CoastSdf, options: GlobeOptions = {}): Globe {
  const segments = options.segments ?? 32;
  const chunks = buildGlobeChunks(options.chunksPerFace ?? 8, segments);

  const ocean = uniform(new Color(options.ocean ?? GLOBE_PALETTE.ocean));
  const land = uniform(new Color(options.land ?? GLOBE_PALETTE.land));
  const material = new MeshToonNodeMaterial({ gradientMap: createToonRamp(GLOBE_BANDS) });

  // Geodetic normal → equirectangular UV (row 0 = north, u = 0 at lon -180).
  const n = attribute<'vec3'>('normal', 'vec3').normalize();
  const lon = atan(n.z.negate(), n.x);
  const lat = asin(n.y.clamp(-1, 1));
  const uv = vec2(lon.div(Math.PI * 2).add(0.5), float(0.5).sub(lat.div(Math.PI)));
  // R8 stores 128 + d·127/range: the coast is at 128/255. Antialiased over one screen pixel.
  const distance = texture(sdfTexture(sdf), uv).r.sub(128 / 255);
  const edge = fwidth(distance).max(1e-5);
  const isLand = smoothstep(edge.negate(), edge, distance);
  material.colorNode = mix(ocean, land, isLand);
  setInkId(material, GLOBE_INK_ID, { hero: true });

  const group = new Group();
  group.name = 'globe';
  const culled: { mesh: Mesh; center: [number, number, number]; radius: number }[] = [];
  for (const c of chunks) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(c.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(c.normals, 3));
    geometry.setIndex(new BufferAttribute(c.indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.position.set(c.center[0], c.center[1], c.center[2]);
    mesh.name = `globe-${c.face.toString()}-${c.i.toString()}-${c.j.toString()}`;
    group.add(mesh);
    culled.push({ mesh, center: c.center, radius: c.radius });
  }

  return {
    group,
    material,
    chordSag: maxChordSag(chunks, segments),
    update: (eye) => {
      for (const c of culled) c.mesh.visible = !beyondHorizon(c.center, c.radius, eye);
    },
    setColors: (o, l) => {
      ocean.value.set(o);
      land.value.set(l);
    },
  };
}
