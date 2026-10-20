// Browser loader for the Natural Earth bake. The binaries are fetched as
// separate cacheable assets (vite assetsInlineLimit: 0), then decoded with the
// same functions tools/earth/verify.mts tests in node.

import manifest from '../../assets/earth/manifest.json';
import borders110 from '../../assets/earth/borders-110m.bin?url';
import borders50 from '../../assets/earth/borders-50m.bin?url';
import coast110 from '../../assets/earth/coastline-110m.bin?url';
import coast50 from '../../assets/earth/coastline-50m.bin?url';
import sdfUrl from '../../assets/earth/coast-sdf-4096x2048.bin?url';
import maskUrl from '../../assets/earth/land-mask-2048x1024.bin?url';
import { decodeBcvl, decodeCoastSdf, decodeLandMask, type CoastSdf, type LandMask, type Polylines } from './bcvl.ts';

export type EarthTier = '110m' | '50m';

export interface EarthData {
  /** 1-bit land mask, for CPU lookups. */
  mask: LandMask;
  /** Signed distance to the coast: the globe's fill. */
  coastSdf: CoastSdf;
  coastline: Record<EarthTier, Polylines>;
  borders: Record<EarthTier, Polylines>;
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`earth data: ${url} → HTTP ${res.status.toString()}`);
  return res.arrayBuffer();
}

export async function loadEarthData(): Promise<EarthData> {
  const [m, sdf, c110, c50, b110, b50] = await Promise.all(
    [maskUrl, sdfUrl, coast110, coast50, borders110, borders50].map(fetchBytes),
  );
  const { width, height } = manifest.landMask;
  const cs = manifest.coastSdf;
  return {
    mask: decodeLandMask(m!, width, height),
    coastSdf: decodeCoastSdf(sdf!, cs.width, cs.height, cs.rangeTexels),
    coastline: { '110m': decodeBcvl(c110!, 'coastline-110m'), '50m': decodeBcvl(c50!, 'coastline-50m') },
    borders: { '110m': decodeBcvl(b110!, 'borders-110m'), '50m': decodeBcvl(b50!, 'borders-50m') },
  };
}
