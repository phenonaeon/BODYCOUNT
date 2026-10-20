// Verifies the Earth bake through the runtime decoders (todo M1.3a):
// manifest counts, the land fraction, and known land/ocean points.
// Usage: npm run earth:verify

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeBcvl, decodeLandMask, isLand } from '../../src/data/earth/bcvl.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'assets', 'earth');
const read = (file: string): ArrayBuffer => {
  const b = readFileSync(join(dir, file));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

interface Entry { file: string; polylines: number; points: number }
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as {
  tiers: Record<string, { coastline: Entry; borders: Entry }>;
  landMask: { file: string; width: number; height: number; landFraction: number };
};

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

for (const [tier, sets] of Object.entries(manifest.tiers)) {
  for (const entry of [sets.coastline, sets.borders]) {
    const p = decodeBcvl(read(entry.file), entry.file);
    check(p.lineCount === entry.polylines && p.pointCount === entry.points,
      `${tier} ${entry.file}: ${p.lineCount} lines / ${p.pointCount} pts`);
  }
}

const m = manifest.landMask;
const mask = decodeLandMask(read(m.file), m.width, m.height);
check(Math.abs(mask.landFraction - m.landFraction) < 1e-4, `land fraction ${(mask.landFraction * 100).toFixed(2)}%`);

// Pixel share oversamples the poles; weight rows by cos(lat) for true area.
let landArea = 0;
let totalArea = 0;
for (let row = 0; row < mask.height; row++) {
  const w = Math.cos((((row + 0.5) / mask.height) * 180 - 90) * (Math.PI / 180));
  for (let col = 0; col < mask.width; col++) {
    totalArea += w;
    if (mask.pixels[row * mask.width + col] === 255) landArea += w;
  }
}
const areaFraction = landArea / totalArea;
check(areaFraction > 0.285 && areaFraction < 0.3, `land area ${(areaFraction * 100).toFixed(2)}% (Earth: 29.2%)`);

// [lon, lat, land?] — interiors well away from any coast at 2048x1024 (~20 km px).
const probes: [string, number, number, boolean][] = [
  ['Bhopal', 77.41, 23.26, true],
  ['Sahara', 10, 23, true],
  ['Siberia', 100, 62, true],
  ['Brazil interior', -50, -10, true],
  ['Antarctica', 0, -85, true],
  ['Kansas', -98, 38.5, true],
  ['Mid-Pacific', -150, 0, false],
  ['South Atlantic', -20, -30, false],
  ['Indian Ocean', 80, -20, false],
  ['Gulf of Guinea (0,0)', 0, 0, false],
];
for (const [name, lon, lat, land] of probes) {
  check(isLand(mask, lon, lat) === land, `${name} is ${land ? 'land' : 'ocean'}`);
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('earth bake verified');
