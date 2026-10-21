// Runtime readers for the baked Natural Earth assets (tools/earth/build-vectors.mjs).
// Formats are defined there; these readers validate rather than trust them, so a
// stale or truncated asset fails loudly at load instead of drawing garbage.

const BCVL_MAGIC = 0x4c564342;
const BCVL_VERSION = 1;

/** Polylines as one flat lon/lat array; line i spans points offsets[i]..offsets[i+1]. */
export interface Polylines {
  offsets: Uint32Array;
  lonLat: Float32Array;
}

export function parseBcvl(buffer: ArrayBuffer): Polylines {
  if (buffer.byteLength < 20) throw new Error(`BCVL: ${buffer.byteLength.toString()} bytes is shorter than the header`);
  const view = new DataView(buffer);
  const word = (i: number): number => view.getUint32(i * 4, true);
  if (word(0) !== BCVL_MAGIC) throw new Error('BCVL: bad magic');
  if (word(1) !== BCVL_VERSION) throw new Error(`BCVL: unsupported version ${word(1).toString()}`);
  const lines = word(2);
  const points = word(3);
  const headerWords = 4 + lines + 1;
  const expected = headerWords * 4 + points * 8;
  if (buffer.byteLength !== expected) {
    throw new Error(`BCVL: ${buffer.byteLength.toString()} bytes, header implies ${expected.toString()}`);
  }
  // Copies, not views: the file is little-endian and the copy keeps that explicit.
  const offsets = new Uint32Array(lines + 1);
  for (let i = 0; i <= lines; i++) offsets[i] = word(4 + i);
  if (offsets[0] !== 0 || offsets[lines] !== points) throw new Error('BCVL: offsets do not span the point array');
  for (let i = 0; i < lines; i++) {
    if (offsets[i + 1]! - offsets[i]! < 2) throw new Error(`BCVL: line ${i.toString()} has fewer than 2 points`);
  }
  const lonLat = new Float32Array(points * 2);
  for (let i = 0; i < points * 2; i++) lonLat[i] = view.getFloat32(headerWords * 4 + i * 4, true);
  return { offsets, lonLat };
}

/** Bit-packed equirectangular mask (MSB first, row 0 = north) to one byte per pixel, 0 or 255. */
export function unpackMask(bits: Uint8Array, width: number, height: number): Uint8Array {
  if (bits.length * 8 !== width * height) {
    throw new Error(`mask: ${bits.length.toString()} bytes for ${width.toString()}x${height.toString()}`);
  }
  const out = new Uint8Array(width * height);
  for (let p = 0; p < out.length; p++) out[p] = (bits[p >> 3]! >> (7 - (p & 7))) & 1 ? 255 : 0;
  return out;
}

export interface EarthManifest {
  tiers: Record<string, { coastline: { file: string }; borders: { file: string } }>;
  landMask: { file: string; width: number; height: number };
}
