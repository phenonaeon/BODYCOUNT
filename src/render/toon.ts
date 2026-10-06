// Cel shading (D-018, style bible §4.1): hard light bands, no smooth falloff.
// MeshToonNodeMaterial reads its lighting through a nearest-filtered ramp, so
// the band count and levels live entirely in the ramp texture. Requires three
// r186+: earlier ToonLightingModel used a camera-dependent normal, which made
// the terminator band slide as the camera moved.

import { Color, DataTexture, NearestFilter, RedFormat, UnsignedByteType, type ColorRepresentation } from 'three';
import { MeshToonNodeMaterial } from 'three/webgpu';

/** Shadow / mid / highlight. Levels are the light intensity each band shows. */
export const DEFAULT_BANDS: readonly number[] = [0.32, 0.68, 1.0];

export function createToonRamp(bands: readonly number[] = DEFAULT_BANDS): DataTexture {
  const data = new Uint8Array(bands.map((level) => Math.round(Math.min(Math.max(level, 0), 1) * 255)));
  const ramp = new DataTexture(data, bands.length, 1, RedFormat, UnsignedByteType);
  ramp.minFilter = NearestFilter;
  ramp.magFilter = NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

export function createToonMaterial(color: ColorRepresentation, ramp: DataTexture): MeshToonNodeMaterial {
  return new MeshToonNodeMaterial({ color: new Color(color), gradientMap: ramp });
}
