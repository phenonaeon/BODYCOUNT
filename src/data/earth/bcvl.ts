// Decoders for the Natural Earth bake (tools/earth/build-vectors.mjs, todo M1.3a).
// Pure functions over bytes: no fetch, no DOM, so node can verify them against
// the manifest (tools/earth/verify.mts). Malformed data throws; a stylized Earth
// drawn from silently-wrong geography would be a journalism failure.

export const BCVL_MAGIC = 0x4c564342; // 'BCVL'
export const BCVL_VERSION = 1;

export class EarthDataError extends Error {
  override name = 'EarthDataError';
}

/** Polylines in lon/lat degrees; line i spans points [offsets[i], offsets[i + 1]). */
export interface Polylines {
  readonly offsets: Uint32Array;
  /** Interleaved lon, lat (degrees). */
  readonly lonLat: Float32Array;
  readonly lineCount: number;
  readonly pointCount: number;
}

export function decodeBcvl(buffer: ArrayBuffer, label = 'BCVL'): Polylines {
  const fail = (why: string): never => {
    throw new EarthDataError(`${label}: ${why}`);
  };
  if (buffer.byteLength < 20) fail(`too short (${buffer.byteLength.toString()} bytes)`);
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== BCVL_MAGIC) fail('bad magic');
  const version = view.getUint32(4, true);
  if (version !== BCVL_VERSION) fail(`unsupported version ${version.toString()}`);
  const lineCount = view.getUint32(8, true);
  const pointCount = view.getUint32(12, true);
  const headerWords = 4 + lineCount + 1;
  const expected = headerWords * 4 + pointCount * 8;
  if (buffer.byteLength !== expected) {
    fail(`size ${buffer.byteLength.toString()} != expected ${expected.toString()}`);
  }

  const offsets = new Uint32Array(buffer, 16, lineCount + 1);
  if (offsets[0] !== 0 || offsets[lineCount] !== pointCount) fail('offsets do not span the point array');
  for (let i = 0; i < lineCount; i++) {
    if (offsets[i + 1]! - offsets[i]! < 2) fail(`line ${i.toString()} has fewer than 2 points`);
  }

  const lonLat = new Float32Array(buffer, headerWords * 4, pointCount * 2);
  for (let k = 0; k < lonLat.length; k += 2) {
    const lon = lonLat[k]!;
    const lat = lonLat[k + 1]!;
    if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) fail(`point ${(k / 2).toString()} out of range`);
  }
  return { offsets, lonLat, lineCount, pointCount };
}

/** Equirectangular land mask: row 0 = north, column 0 = lon -180. */
export interface LandMask {
  readonly width: number;
  readonly height: number;
  /** One byte per pixel, 255 = land, 0 = ocean. Ready for an R8 texture. */
  readonly pixels: Uint8Array;
  readonly landFraction: number;
}

/** Unpacks the 1-bit (MSB-first) mask into one byte per pixel. */
export function decodeLandMask(bits: ArrayBuffer, width: number, height: number): LandMask {
  if (bits.byteLength * 8 !== width * height) {
    throw new EarthDataError(`land mask: ${bits.byteLength.toString()} bytes != ${width.toString()}x${height.toString()} bits`);
  }
  const src = new Uint8Array(bits);
  const pixels = new Uint8Array(width * height);
  let land = 0;
  for (let p = 0; p < pixels.length; p++) {
    const on = (src[p >> 3]! >> (7 - (p & 7))) & 1;
    pixels[p] = on * 255;
    land += on;
  }
  return { width, height, pixels, landFraction: land / pixels.length };
}

/** Nearest-pixel land lookup, for tests and CPU-side placement checks. */
export function isLand(mask: LandMask, lonDeg: number, latDeg: number): boolean {
  const col = Math.min(mask.width - 1, Math.max(0, Math.floor(((lonDeg + 180) / 360) * mask.width)));
  const row = Math.min(mask.height - 1, Math.max(0, Math.floor(((90 - latDeg) / 180) * mask.height)));
  return mask.pixels[row * mask.width + col] === 255;
}

/** R8 signed distance to the coast (bake: tools/earth/build-vectors.mjs). */
export interface CoastSdf {
  readonly width: number;
  readonly height: number;
  /** 128 + d * 127 / rangeTexels; land positive, row 0 = north. */
  readonly texels: Uint8Array;
  readonly rangeTexels: number;
}

export function decodeCoastSdf(bytes: ArrayBuffer, width: number, height: number, rangeTexels: number): CoastSdf {
  if (bytes.byteLength !== width * height) {
    throw new EarthDataError(`coast SDF: ${bytes.byteLength.toString()} bytes != ${width.toString()}x${height.toString()}`);
  }
  return { width, height, texels: new Uint8Array(bytes), rangeTexels };
}

/** Bilinear signed distance (texels) at lon/lat, sampled as the GPU does (wrapping in lon). */
export function sampleCoastSdf(sdf: CoastSdf, lonDeg: number, latDeg: number): number {
  const x = ((lonDeg + 180) / 360) * sdf.width - 0.5;
  const y = Math.min(sdf.height - 1, Math.max(0, ((90 - latDeg) / 180) * sdf.height - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const y1 = Math.min(sdf.height - 1, y0 + 1);
  const at = (cx: number, cy: number): number => {
    const v = sdf.texels[cy * sdf.width + (((cx % sdf.width) + sdf.width) % sdf.width)]!;
    return ((v - 128) * sdf.rangeTexels) / 127;
  };
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
  const bottom = at(x0, y1) * (1 - fx) + at(x0 + 1, y1) * fx;
  return top * (1 - fy) + bottom * fy;
}
