// Marker placement test (todo M1.4a), run on the real corpus.
// Usage: npm run earth:markers

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { geodeticToWorld, worldToGeodetic } from '../../src/camera/geodesy.ts';
import { parseCorpus } from '../../src/data/parse.ts';
import { markerPose, PULSE_GAIN, QUIVER, STILL_UNCOUNTED_TILT, tickMarkerClock } from '../../src/scenes/earth/markerMotion.ts';
import { APPROACH_ENTER_M, APPROACH_EXIT_M, accompliceArcs, approachedEvent, eventCount, placeMarkers, pulseHz } from '../../src/scenes/earth/placement.ts';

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
check(pulseHz(null) === 0, 'an event without a count has no beat (it quivers, D-020)');
check(pulseHz(1e3) < pulseHz(1e6) && pulseHz(1e6) < pulseHz(1e8), 'pulse rises with count');
const noCount = events.filter((e) => eventCount(e) === null).map((e) => e.id);
console.log(`info ${noCount.length} events without a count (quiver): ${noCount.join(', ')}`);

// Motion switch (M2 reduced motion, D-020): pulse and quiver with motion on;
// nothing moves with it off, and uncounted stones hold a static mark.
{
  const times = Array.from({ length: 400 }, (_, i) => i * 0.0173);
  const counted = events.map((e) => pulseHz(eventCount(e))).filter((f) => f > 0);
  const phases = events.map((_, i) => (i * 0.618034) % 1);
  let pulseOk = true;
  let stillCountedOk = true;
  let quiverMax = 0;
  const quiverDistinct = new Set<number>();
  let stillUncountedOk = true;
  for (const [i, f] of counted.entries()) {
    const ph = phases[i]!;
    // Just after a beat onset, where (t·f + ph) % 1 = 0.001: the stone is at its peak.
    const peak = markerPose(f, ph, (1.001 - ph) / f, true);
    if (Math.abs(peak.scale - (1 + PULSE_GAIN)) > 0.002 || peak.roll !== 0) pulseOk = false;
    for (const t of times) {
      const p = markerPose(f, ph, t, true);
      if (p.scale < 1 || p.scale > 1 + PULSE_GAIN + 1e-12 || p.roll !== 0) pulseOk = false;
      const s = markerPose(f, ph, t, false);
      if (s.scale !== 1 || s.roll !== 0) stillCountedOk = false;
    }
  }
  for (const ph of phases.slice(0, 14)) {
    for (const t of times) {
      const q = markerPose(0, ph, t, true);
      if (q.scale !== 1) pulseOk = false;
      quiverMax = Math.max(quiverMax, Math.abs(q.roll));
      quiverDistinct.add(Math.round(q.roll * 1e6));
      const s = markerPose(0, ph, t, false);
      if (s.scale !== 1 || s.roll !== STILL_UNCOUNTED_TILT) stillUncountedOk = false;
    }
  }
  check(pulseOk, `motion on: counted stones beat to ${(1 + PULSE_GAIN).toFixed(2)}× with no roll`);
  check(quiverMax > 0.5 * QUIVER && quiverMax <= QUIVER && quiverDistinct.size > 100, `motion on: uncounted stones quiver (peak ${quiverMax.toFixed(3)} rad <= ${QUIVER.toString()})`);
  check(stillCountedOk, 'motion off: counted stones stand still (scale 1, no roll)');
  check(stillUncountedOk && STILL_UNCOUNTED_TILT !== 0, `motion off: uncounted stones hold a static mark (roll ${STILL_UNCOUNTED_TILT.toString()} rad, provisional)`);
  check(STILL_UNCOUNTED_TILT > QUIVER, 'the static mark exceeds the quiver peak (reads as set, not as a frozen tremor)');
  const out = { scale: 9, roll: 9 };
  check(markerPose(0.5, 0.25, 3, false, out) === out && out.scale === 1 && out.roll === 0, 'markerPose writes into out (no per-frame allocation)');
  const clock = { time: 0, last: null as number | null };
  tickMarkerClock(clock, 10, true);
  tickMarkerClock(clock, 11.5, true);
  const held = tickMarkerClock(clock, 20, false);
  const resumed = tickMarkerClock(clock, 20.25, true);
  check(held === 1.5 && resumed === 1.75, 'marker clock holds while paused or still, resumes without a jump');
}

// Approach lighting (D-011): nearest primary inside the enter radius; held to the exit radius.
{
  const bhopal = events.findIndex((e) => /bhopal/i.test(e.id));
  const b = events[bhopal]!.gps;
  const above = (km: number) => geodeticToWorld(b.lon, b.lat, km * 1000);
  const mid = (APPROACH_ENTER_M + APPROACH_EXIT_M) / 2000;
  check(bhopal >= 0 && approachedEvent(markers, above(1), null) === bhopal, 'eye 1 km over Bhopal approaches Bhopal');
  check(approachedEvent(markers, above(mid), null) === null, `${mid} km up, nothing lit yet: not approached`);
  check(approachedEvent(markers, above(mid), bhopal) === bhopal, `${mid} km up, already lit: stays lit (hysteresis)`);
  check(approachedEvent(markers, above(APPROACH_EXIT_M / 1000 + 50), bhopal) === null, 'past the exit radius: unlit');
  check(approachedEvent(markers, above(20_000), null) === null, 'orbit approaches nothing');
  const capitolIds = new Set(capitol.map((p) => p.event));
  const near = capitol[0]!;
  const eye = geodeticToWorld(near.lon, near.lat, 50);
  check(approachedEvent(markers, eye, null) === near.event && capitolIds.has(near.event), 'inside the Capitol fan, the stone under the eye wins');
}

if (failures > 0) process.exit(1);
console.log('marker placement verified');
