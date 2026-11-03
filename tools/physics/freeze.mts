// Freeze-tier policy test (todo M1.1d). No GPU: the rule and the records only.
// Usage: npm run physics:freeze

import { FreezeTracker, POSE_STRIDE, freezeRecord, recordPosition, type PartSample } from '../../src/physics/avbd/freeze.ts';

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};

const still: PartSample = { velocity: [0.01, 0, 0], angularVelocity: [0, 0.1, 0] };
const moving: PartSample = { velocity: [0.3, 0, 0], angularVelocity: [0, 0, 0] };
const spinning: PartSample = { velocity: [0, 0, 0], angularVelocity: [0, 0, 2] };
const ragdoll = (part: PartSample, odd: PartSample = part): PartSample[] => [odd, ...Array.from({ length: 9 }, () => part)];
const DT = 0.5; // the gate samples every 30 steps

// Calm from t=0: frozen at the first sample with hold seconds behind it, not before.
{
  const tr = new FreezeTracker<number>({ hold: 2, ageCap: 100 });
  tr.register(1, 0);
  const at: number[] = [];
  for (let t = 0; t <= 5; t += DT) if (tr.update(t, new Map([[1, ragdoll(still)]])).length) at.push(t);
  check(at.length === 1 && at[0] === 2, `calm ragdoll freezes once, after hold (at t=${at.join(',')})`);
  check(tr.active === 0, 'frozen ragdoll is no longer tracked');
}

// A single moving sample restarts the hold.
{
  const tr = new FreezeTracker<number>({ hold: 2, ageCap: 100 });
  tr.register(1, 0);
  let frozenAt = -1;
  for (let t = 0; t <= 6; t += DT) {
    const parts = t === 1.5 ? ragdoll(still, moving) : ragdoll(still);
    if (tr.update(t, new Map([[1, parts]])).length) frozenAt = t;
  }
  check(frozenAt === 4, `one fast part at t=1.5 restarts the hold (frozen at t=${frozenAt})`);
}

// One part over the speed or spin line keeps the whole ragdoll active.
{
  const tr = new FreezeTracker<number>({ hold: 1, ageCap: 100 });
  tr.register(1, 0);
  tr.register(2, 0);
  let n = 0;
  for (let t = 0; t <= 5; t += DT) n += tr.update(t, new Map([[1, ragdoll(still, moving)], [2, ragdoll(still, spinning)]])).length;
  check(n === 0, 'a fast part or a spinning part keeps its ragdoll active');
}

// The age cap freezes a ragdoll that never calms, measured from its own spawn.
{
  const tr = new FreezeTracker<number>({ hold: 1, ageCap: 10 });
  tr.register(1, 0);
  tr.register(2, 4);
  const got: [number, number, string][] = [];
  for (let t = 0; t <= 20; t += DT) for (const d of tr.update(t, new Map([[1, ragdoll(moving)], [2, ragdoll(moving)]]))) got.push([d.group, t, d.reason]);
  check(JSON.stringify(got) === JSON.stringify([[1, 10, 'age'], [2, 14, 'age']]), `age cap from each spawn time (${JSON.stringify(got)})`);
}

// A calm ragdoll past its hold reports 'still' even when it is also past the cap.
{
  const tr = new FreezeTracker<number>({ hold: 1, ageCap: 1 });
  tr.register(1, 0);
  tr.update(0, new Map([[1, ragdoll(still)]]));
  const d = tr.update(1, new Map([[1, ragdoll(still)]]));
  check(d.length === 1 && d[0]!.reason === 'still', "'still' wins over 'age' when both hold");
}

// Unregistered or missing groups are ignored; a missed sample does not reset the hold.
{
  const tr = new FreezeTracker<number>({ hold: 1, ageCap: 100 });
  tr.register(1, 0);
  const a = tr.update(0, new Map([[1, ragdoll(still)], [99, ragdoll(still)]]));
  const b = tr.update(0.5, new Map());
  const c = tr.update(1, new Map([[1, ragdoll(still)]]));
  check(a.length === 0 && b.length === 0 && c.length === 1 && c[0]!.group === 1, 'unknown groups ignored, missing samples keep state');
}

// Bad rules and double registration throw.
{
  let threw = 0;
  for (const rule of [{ speed: 0 }, { spin: -1 }, { hold: -1 }, { ageCap: 0 }, { speed: Number.NaN }]) {
    try { new FreezeTracker(rule); } catch { threw++; }
  }
  const tr = new FreezeTracker<number>();
  try { tr.register(1, 0); tr.register(1, 0); } catch { threw++; }
  check(threw === 6, `bad rules and double registration throw (${threw}/6)`);
}

// Records keep every part's pose in part order.
{
  const parts = Array.from({ length: 10 }, (_, i) => ({ position: [i, i + 0.5, -i] as const, rotation: [0, 0, Math.sin(i), Math.cos(i)] as const }));
  const r = freezeRecord({ group: 7, reason: 'still' }, 12.5, parts);
  const ok = r.poses.length === 10 * POSE_STRIDE && r.group === 7 && r.frozenAt === 12.5
    && parts.every((p, i) => recordPosition(r, i).every((v, k) => Math.abs(v - p.position[k]!) < 1e-6)
      && Math.abs(r.poses[i * POSE_STRIDE + 6]! - p.rotation[3]) < 1e-6);
  check(ok, 'record round-trips 10 part poses');
}

if (failures) {
  console.error(`${failures} freeze check(s) failed`);
  process.exit(1);
}
console.log('freeze policy verified');
