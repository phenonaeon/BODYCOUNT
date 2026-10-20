// Bakes Natural Earth (via world-atlas TopoJSON, public domain data) into the
// compact binaries the stylized Earth draws from (todo M1.3, D-013):
//
//   src/assets/earth/coastline-{110m,50m}.bin   polylines (lon/lat degrees)
//   src/assets/earth/borders-{110m,50m}.bin     interior country borders
//   src/assets/earth/land-mask-2048x1024.bin    1-bit equirectangular land mask
//   src/assets/earth/manifest.json              counts and provenance
//
// Polyline format "BCVL" v1, little-endian:
//   u32 magic 0x4c564342 ('BCVL'), u32 version, u32 polylines, u32 points,
//   u32[polylines + 1] point offsets, f32[points * 2] lon/lat pairs.
// Mask format: row-major from lat +90 (north) down, lon -180 rightward,
// 8 pixels per byte, most significant bit first.
//
// 10m is deliberately not shipped globally: it is for event-space framing and
// will be cut per region when M1.3/M2 need it.
//
// Usage: node tools/earth/build-vectors.mjs

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature, mesh } from 'topojson-client';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'src', 'assets', 'earth');
const require = createRequire(import.meta.url);
const atlasDir = dirname(require.resolve('world-atlas/package.json'));
const atlasVersion = JSON.parse(readFileSync(join(atlasDir, 'package.json'), 'utf8')).version;

const MAGIC = 0x4c564342;
const VERSION = 1;
const MASK_W = 2048;
const MASK_H = 1024;

const loadTopo = (name) => JSON.parse(readFileSync(join(atlasDir, `${name}.json`), 'utf8'));

/** MultiLineString coordinates -> BCVL buffer. */
function encodePolylines(lines) {
  const kept = lines.filter((l) => l.length >= 2);
  const points = kept.reduce((n, l) => n + l.length, 0);
  const headerWords = 4 + kept.length + 1;
  const buf = new ArrayBuffer(headerWords * 4 + points * 2 * 4);
  const u32 = new Uint32Array(buf, 0, headerWords);
  const f32 = new Float32Array(buf, headerWords * 4);
  u32[0] = MAGIC;
  u32[1] = VERSION;
  u32[2] = kept.length;
  u32[3] = points;
  let offset = 0;
  let k = 0;
  kept.forEach((line, i) => {
    u32[4 + i] = offset;
    for (const [lon, lat] of line) {
      f32[k++] = lon;
      f32[k++] = lat;
    }
    offset += line.length;
  });
  u32[4 + kept.length] = offset;
  return { bytes: new Uint8Array(buf), polylines: kept.length, points };
}

/**
 * Wraps a longitude step into (-180, 180]: world-atlas rings are not cut at
 * the antimeridian (Chukotka, Fiji, Antarctica jump from -180 to +180).
 */
const wrapStep = (d) => d - 360 * Math.round(d / 360);

/**
 * Rings in unwrapped longitude, so antimeridian-crossing rings are contiguous.
 * A ring whose unwrapped longitude advances a full turn encircles a pole
 * (Antarctica); it is closed through that pole so it bounds a planar area.
 */
function unwrapRing(ring) {
  const out = [[ring[0][0], ring[0][1]]];
  let lat = ring[0][1];
  for (let i = 1; i < ring.length; i++) {
    out.push([out[i - 1][0] + wrapStep(ring[i][0] - ring[i - 1][0]), ring[i][1]]);
    lat += ring[i][1];
  }
  const turn = out[out.length - 1][0] - out[0][0];
  if (Math.abs(turn) > 180) {
    const pole = lat / ring.length < 0 ? -90 : 90;
    out.push([out[out.length - 1][0], pole], [out[0][0], pole], out[0]);
  }
  return out;
}

/**
 * Scanline fill of land polygons into a bit-packed equirectangular mask. Each
 * ring toggles (XOR) the spans inside it, so holes cancel and rings need no
 * shared parity; spans wrap around the antimeridian.
 */
function rasterizeLand(geoJson) {
  const rings = [];
  const geometries = geoJson.type === 'FeatureCollection' ? geoJson.features.map((f) => f.geometry) : [geoJson.geometry];
  for (const geometry of geometries) {
    const polys = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
    for (const poly of polys) for (const ring of poly) rings.push(unwrapRing(ring));
  }

  const bits = new Uint8Array((MASK_W * MASK_H) / 8);
  const xs = [];
  for (let row = 0; row < MASK_H; row++) {
    const lat = 90 - ((row + 0.5) / MASK_H) * 180;
    for (const ring of rings) {
      xs.length = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [lonA, latA] = ring[j];
        const [lonB, latB] = ring[i];
        if ((latA > lat) === (latB > lat)) continue;
        xs.push(lonA + ((lat - latA) / (latB - latA)) * (lonB - lonA));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const c0 = Math.ceil(((xs[i] + 180) / 360) * MASK_W - 0.5);
        const c1 = Math.min(Math.floor(((xs[i + 1] + 180) / 360) * MASK_W - 0.5), c0 + MASK_W - 1);
        for (let c = c0; c <= c1; c++) {
          const p = row * MASK_W + (((c % MASK_W) + MASK_W) % MASK_W);
          bits[p >> 3] ^= 0x80 >> (p & 7);
        }
      }
    }
  }
  // Area-weighted (cos lat): equirect rows near the poles cover little ground.
  let land = 0;
  let total = 0;
  for (let row = 0; row < MASK_H; row++) {
    const w = Math.cos((90 - ((row + 0.5) / MASK_H) * 180) * (Math.PI / 180));
    let n = 0;
    for (let c = row * (MASK_W / 8); c < (row + 1) * (MASK_W / 8); c++) for (let k = 0; k < 8; k++) n += (bits[c] >> k) & 1;
    land += n * w;
    total += MASK_W * w;
  }
  return { bits, landFraction: land / total };
}

mkdirSync(outDir, { recursive: true });
const manifest = {
  source: `Natural Earth via world-atlas@${atlasVersion} (public domain data, ISC packaging)`,
  format: 'BCVL v1 polylines (lon/lat deg); 1-bit equirectangular mask, MSB first, row 0 = north',
  tiers: {},
};

for (const tier of ['110m', '50m']) {
  const land = loadTopo(`land-${tier}`);
  const countries = loadTopo(`countries-${tier}`);
  const coast = encodePolylines(mesh(land, land.objects.land).coordinates);
  const borders = encodePolylines(mesh(countries, countries.objects.countries, (a, b) => a !== b).coordinates);
  writeFileSync(join(outDir, `coastline-${tier}.bin`), coast.bytes);
  writeFileSync(join(outDir, `borders-${tier}.bin`), borders.bytes);
  manifest.tiers[tier] = {
    coastline: { file: `coastline-${tier}.bin`, polylines: coast.polylines, points: coast.points, bytes: coast.bytes.length },
    borders: { file: `borders-${tier}.bin`, polylines: borders.polylines, points: borders.points, bytes: borders.bytes.length },
  };
  console.log(`${tier}: coastline ${coast.points} pts / ${coast.polylines} lines, borders ${borders.points} pts / ${borders.polylines} lines`);
}

const land50 = loadTopo('land-50m');
const { bits, landFraction } = rasterizeLand(feature(land50, land50.objects.land));
const maskFile = `land-mask-${MASK_W}x${MASK_H}.bin`;
writeFileSync(join(outDir, maskFile), bits);
manifest.landMask = { file: maskFile, width: MASK_W, height: MASK_H, source: 'land-50m', landFraction: +landFraction.toFixed(4) };
console.log(`land mask ${MASK_W}x${MASK_H}: ${(landFraction * 100).toFixed(1)}% of surface area is land (Earth: ~29%)`);

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${outDir}`);
