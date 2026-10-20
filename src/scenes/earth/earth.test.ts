// node --test (npm test). Checks the baked Earth assets through the runtime
// decoders: the mask fixes of 2026-10-20 (antimeridian rings, polar closure)
// are pinned here by sample points.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodeBcvl, unpackMask } from './bcvl.ts';
import { lonLatToUnit } from './geo.ts';

const asset = (file: string): ArrayBuffer => {
  const b = readFileSync(new URL(`../../assets/earth/${file}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const manifest = JSON.parse(readFileSync(new URL('../../assets/earth/manifest.json', import.meta.url), 'utf8')) as {
  tiers: Record<string, Record<'coastline' | 'borders', { file: string; polylines: number; points: number }>>;
  landMask: { file: string; width: number; height: number; landFraction: number };
};

test('BCVL buffers decode to the manifest counts', () => {
  for (const tier of Object.values(manifest.tiers)) {
    for (const entry of [tier.coastline, tier.borders]) {
      const lines = decodeBcvl(asset(entry.file));
      assert.equal(lines.count, entry.polylines);
      assert.equal(lines.lonLat.length, entry.points * 2);
      for (const v of lines.lonLat) assert.ok(Number.isFinite(v) && Math.abs(v) <= 180);
    }
  }
});

test('BCVL rejects corrupt buffers', () => {
  const good = asset(manifest.tiers['110m']!.coastline.file);
  const badMagic = good.slice(0);
  new Uint32Array(badMagic)[0] = 0;
  assert.throws(() => decodeBcvl(badMagic), /magic/);
  assert.throws(() => decodeBcvl(good.slice(0, good.byteLength - 8)), /bytes/);
});

test('mask unpacks MSB first, row 0 north', () => {
  const px = unpackMask(new Uint8Array([0x80, 0x01]).buffer, 16, 1);
  assert.equal(px[0], 255);
  assert.equal(px[1], 0);
  assert.equal(px[15], 255);
});

const { file, width, height, landFraction } = manifest.landMask;
const mask = unpackMask(asset(file), width, height);
const isLand = (lon: number, lat: number): boolean => {
  const col = Math.min(width - 1, Math.floor(((lon + 180) / 360) * width));
  const row = Math.min(height - 1, Math.floor(((90 - lat) / 180) * height));
  return mask[row * width + col] === 255;
};

test('mask samples: continents, oceans, poles, antimeridian', () => {
  const land: [string, number, number][] = [
    ['Sahara', 10, 23],
    ['Bhopal', 77.41, 23.28],
    ['Siberia (old streak band)', 100, 75],
    ['Canadian Arctic (old streak band)', -100, 72],
    ['Chukotka west of 180', 175, 66],
    ['Chukotka east of 180', -175, 66],
    ['Antarctic interior', 0, -80],
    ['South Pole (old empty rows)', 120, -89.95],
  ];
  const ocean: [string, number, number][] = [
    ['mid-Pacific', -150, 0],
    ['mid-Atlantic', -30, 10],
    ['North Pole', 0, 89.95],
    ['Arctic Ocean', 0, 86],
    ['Southern Ocean', -100, -60],
  ];
  for (const [name, lon, lat] of land) assert.ok(isLand(lon, lat), `${name} should be land`);
  for (const [name, lon, lat] of ocean) assert.ok(!isLand(lon, lat), `${name} should be ocean`);
});

test('mask land fraction is area-weighted and near Earth', () => {
  assert.ok(landFraction > 0.27 && landFraction < 0.31, String(landFraction));
});

test('Earth frame: lon 0 lat 0 is +x, north pole +y, lon 90E is -z', () => {
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-12;
  const p0 = lonLatToUnit(0, 0);
  const pn = lonLatToUnit(0, 90);
  const pe = lonLatToUnit(90, 0);
  assert.ok(near(p0.x, 1) && near(p0.y, 0) && near(p0.z, 0));
  assert.ok(near(pn.y, 1));
  assert.ok(near(pe.z, -1) && near(pe.x, 0));
});
