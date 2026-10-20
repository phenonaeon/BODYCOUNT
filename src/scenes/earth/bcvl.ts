// Decoders for the baked Natural Earth binaries (tools/earth/build-vectors.mjs,
// todo M1.3). Formats are documented there; this side only validates and views.

const MAGIC = 0x4c564342; // 'BCVL'
const VERSION = 1;

export interface Polylines {
  /** offsets[i]..offsets[i + 1] are polyline i's point indices; length = count + 1. */
  offsets: Uint32Array;
  /** lon/lat degree pairs. */
  lonLat: Float32Array;
  count: number;
}

export function decodeBcvl(buffer: ArrayBuffer): Polylines {
  const [magic, version, count, points] = new Uint32Array(buffer, 0, 4) as unknown as [number, number, number, number];
  if (magic !== MAGIC) throw new Error('BCVL: bad magic');
  if (version !== VERSION) throw new Error(`BCVL: unsupported version ${String(version)}`);
  const headerWords = 4 + count + 1;
  const expected = headerWords * 4 + points * 8;
  if (buffer.byteLength !== expected) throw new Error(`BCVL: ${String(buffer.byteLength)} bytes, expected ${String(expected)}`);
  const offsets = new Uint32Array(buffer, 16, count + 1);
  if (offsets[count] !== points) throw new Error('BCVL: offset table does not end at point count');
  return { offsets, lonLat: new Float32Array(buffer, headerWords * 4, points * 2), count };
}

/** 1-bit mask (MSB first, row 0 = north) -> one byte per pixel, 0 or 255. */
export function unpackMask(bits: ArrayBuffer, width: number, height: number): Uint8Array {
  const src = new Uint8Array(bits);
  if (src.length * 8 !== width * height) throw new Error(`mask: ${String(src.length)} bytes for ${String(width)}x${String(height)}`);
  const out = new Uint8Array(width * height);
  for (let p = 0; p < out.length; p++) out[p] = (src[p >> 3]! >> (7 - (p & 7))) & 1 ? 255 : 0;
  return out;
}
