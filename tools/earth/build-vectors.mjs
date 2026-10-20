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
 * Spherical ring -> planar equirectangular edge set for even-odd fill.
 * An edge with |dlon| > 180 crosses the antimeridian. It is cut at the map
 * edge into two stubs, and the points where the ring touches each map edge are
 * closed with vertical seams: paired in latitude order, and with the nearer
 * pole added when a ring crosses an odd number of times (it encircles that
 * pole, as Antarctica does). Dropping crossing edges outright, as v1 of this
 * bake did, left unpaired crossings: Chukotka's rows mis-filled and the
 * Antarctic cap came out as ocean.
 */
function planarEdges(ring) {
  const edges = [];
  const touches = { [-180]: [], [180]: [] };
  for (let i = 1; i < ring.length; i++) {
    const [lonA, latA] = ring[i - 1];
    const [lonB, latB] = ring[i];
    if (Math.abs(lonB - lonA) <= 180) {
      edges.push([lonA, latA, lonB, latB]);
      continue;
    }
    const sideA = lonA > 0 ? 180 : -180;
    const t = (sideA - lonA) / (lonB + 2 * sideA - lonA);
    const lat = latA + t * (latB - latA);
    edges.push([lonA, latA, sideA, lat], [-sideA, lat, lonB, latB]);
    touches[sideA].push(lat);
    touches[-sideA].push(lat);
  }
  const meanLat = ring.reduce((sum, c) => sum + c[1], 0) / ring.length;
  for (const side of [-180, 180]) {
    const ys = touches[side];
    if (ys.length % 2 === 1) ys.push(meanLat < 0 ? -90 : 90);
    ys.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ys.length; k += 2) edges.push([side, ys[k], side, ys[k + 1]]);
  }
  return edges;
}

/** Even-odd scanline fill of land polygons into a bit-packed equirectangular mask. */
function rasterizeLand(geoJson) {
  const edges = [];
  const geometries = geoJson.type === 'FeatureCollection' ? geoJson.features.map((f) => f.geometry) : [geoJson.geometry];
  for (const geometry of geometries) {
    const polys = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
    for (const poly of polys) {
      for (const ring of poly) {
        // topojson's pole closure is a zero-height ring at +-89.999; it bounds nothing.
        const lats = ring.map((c) => c[1]);
        if (Math.max(...lats) - Math.min(...lats) < 1e-6) continue;
        edges.push(...planarEdges(ring));
      }
    }
  }

  const bits = new Uint8Array((MASK_W * MASK_H) / 8);
  const xs = [];
  for (let row = 0; row < MASK_H; row++) {
    const lat = 90 - ((row + 0.5) / MASK_H) * 180;
    xs.length = 0;
    for (const [lonA, latA, lonB, latB] of edges) {
      if ((latA > lat) === (latB > lat)) continue;
      xs.push(lonA + ((lat - latA) / (latB - latA)) * (lonB - lonA));
    }
    xs.sort((a, b) => a - b);
    if (xs.length % 2 === 1) throw new Error(`row ${row}: odd crossing count ${xs.length}`);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil(((xs[i] + 180) / 360) * MASK_W - 0.5));
      const c1 = Math.min(MASK_W - 1, Math.floor(((xs[i + 1] + 180) / 360) * MASK_W - 0.5));
      for (let col = c0; col <= c1; col++) {
        const p = row * MASK_W + col;
        bits[p >> 3] |= 0x80 >> (p & 7);
      }
    }
  }
  let land = 0;
  for (const b of bits) for (let k = 0; k < 8; k++) land += (b >> k) & 1;
  return { bits, landFraction: land / (MASK_W * MASK_H) };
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
console.log(`land mask ${MASK_W}x${MASK_H}: ${(landFraction * 100).toFixed(1)}% land (Earth: ~29%)`);

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${outDir}`);
