// Marker placement test (todo M1.4a), run on the real corpus.
// Usage: npm run earth:markers

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldToGeodetic } from '../../src/camera/geodesy.ts';
import { parseCorpus } from '../../src/data/parse.ts';
import { accompliceArcs, eventCount, placeMarkers, pulseHz } from '../../src/scenes/earth/placement.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const corpus = parseCorpus(
  readFileSync(join(root, 'BODYCOUNT-taxonomy.md'), 'utf8'),
  readFileSync(join(root, 'BODYCOUNT-timeline.md'), 'utf8'),
);
const events = corpus.events;
const markers = placeMarkers(events);

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

const accomplices = events.reduce((n, e) => n + e.accomplices.length, 0);
const primaries = markers.filter((m) => m.kind === 'primary');
check(primaries.length === events.length, `${primaries.length} primaries for ${events.length} events`);
check(markers.length - primaries.length === accomplices, `${markers.length - primaries.length} accomplice markers for ${accomplices} accomplices`);
check(events.every((_, i) => primaries.some((p) => p.event === i)), 'every event has exactly its primary');

// Placement round-trip: world position decodes back to the placed lon/lat.
let worst = 0;
for (const m of markers) {
  const [lon, lat, h] = worldToGeodetic(m.world);
  const dn = (lat - m.lat) * 111_320;
  const de = (((lon - m.lon + 540) % 360) - 180) * 111_320 * Math.cos((m.lat * Math.PI) / 180);
  worst = Math.max(worst, Math.hypot(dn, de, h));
}
check(worst < 0.01, `placement round-trip worst ${(worst * 1000).toFixed(3)} mm`);

// Fan: displacement from the source GPS stays small, and no two markers coincide.
const distM = (a: { lon: number; lat: number }, b: { lon: number; lat: number }): number => {
  const p = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * p) / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(((b.lon - a.lon) * p) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
};
let maxShift = 0;
for (const p of primaries) maxShift = Math.max(maxShift, distM(p, events[p.event]!.gps));
check(maxShift < 2000, `largest fan displacement of a primary ${maxShift.toFixed(0)} m (< 2 km)`);
let minGap = Infinity;
for (let i = 0; i < markers.length; i++) for (let j = i + 1; j < markers.length; j++) minGap = Math.min(minGap, distM(markers[i]!, markers[j]!));
check(minGap >= 119, `closest pair of markers ${minGap.toFixed(0)} m apart (>= 120 m)`);
const capitol = primaries.filter((p) => distM(events[p.event]!.gps, { lat: 38.8899, lon: -77.0091 }) < 1000);
console.log(`info ${capitol.length} primaries at the US Capitol`);

// Arcs: one per accomplice, from its primary.
const arcs = accompliceArcs(markers);
check(arcs.lineCount === accomplices, `${arcs.lineCount} arcs`);

// Pulse: monotone in count, within the designed band.
const hz = events.filter((e) => eventCount(e) !== null).map((e) => pulseHz(eventCount(e)));
check(Math.min(...hz) >= 0.25 && Math.max(...hz) <= 1.5, `pulse ${Math.min(...hz).toFixed(2)}–${Math.max(...hz).toFixed(2)} Hz`);
check(pulseHz(null) === 0, 'an event without a count stands still (unknown is not small)');
check(pulseHz(1e3) < pulseHz(1e6) && pulseHz(1e6) < pulseHz(1e8), 'pulse rises with count');
const noCount = events.filter((e) => eventCount(e) === null).map((e) => e.id);
console.log(`info ${noCount.length} events without a count (no pulse): ${noCount.join(', ')}`);

if (failures > 0) process.exit(1);
console.log('marker placement verified');
