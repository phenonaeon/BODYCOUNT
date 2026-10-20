// node --test (npm test).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { clusterEvents, eventMagnitude, greatCircleKm } from './cluster.ts';
import { parseCorpus } from './parse.ts';

const read = (name: string): string => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
const { events } = parseCorpus(read('BODYCOUNT-taxonomy.md'), read('BODYCOUNT-timeline.md'));

test('great-circle distances', () => {
  // US Capitol -> IMF HQ, both in the corpus.
  assert.ok(Math.abs(greatCircleKm({ lat: 38.8899, lon: -77.0091 }, { lat: 38.899, lon: -77.042 }) - 3.0) < 0.2);
  // London -> Paris.
  assert.ok(Math.abs(greatCircleKm({ lat: 51.5074, lon: -0.1278 }, { lat: 48.8566, lon: 2.3522 }) - 343.6) < 1);
  assert.equal(greatCircleKm({ lat: 10, lon: 20 }, { lat: 10, lon: 20 }), 0);
});

test('every event lands in exactly one cluster', () => {
  const clusters = clusterEvents(events);
  const seen = clusters.flatMap((c) => c.events.map((e) => e.id));
  assert.equal(seen.length, events.length);
  assert.equal(new Set(seen).size, events.length);
});

test('clusters are anchored on and ordered by the deadliest member', () => {
  for (const c of clusterEvents(events)) {
    const mags = c.events.map((e) => eventMagnitude(e) ?? -1);
    assert.deepEqual(mags, [...mags].sort((a, b) => b - a));
    assert.equal(c.id, c.events[0]!.id);
    assert.deepEqual(c.gps, c.events[0]!.gps);
    assert.equal(c.peak, eventMagnitude(c.events[0]!));
  }
});

test('Washington legislative seats collapse into one site', () => {
  const capitol = events.filter((e) => e.gps.lat === 38.8899 && e.gps.lon === -77.0091);
  assert.ok(capitol.length >= 2);
  const holding = clusterEvents(events).filter((c) => c.events.some((e) => capitol.includes(e)));
  assert.equal(holding.length, 1);
});

test('members are reachable from the anchor within the radius chain', () => {
  const radius = 25;
  for (const c of clusterEvents(events, radius)) {
    for (const e of c.events) {
      assert.ok(c.events.some((o) => o !== e && greatCircleKm(o.gps, e.gps) <= radius) || c.events.length === 1);
    }
  }
});
