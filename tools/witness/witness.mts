// Witness skeleton logic test (todo M1.5), on the real corpus: the Bhopal
// stage frame, the emission schedule, ballistic launches and the Rapier → AVBD
// promotion policy, run end to end without a browser.
// Usage: npm run witness:test (also runs tools/witness/handoff.mts at the end)

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WGS84_A, WGS84_B, worldToGeodetic, type Vec3d } from '../../src/camera/geodesy.ts';
import { parseCorpus } from '../../src/data/parse.ts';
import { placeMarkers } from '../../src/scenes/earth/placement.ts';
import { localDirToWorld, localToGeodetic, localToWorld, stageFromEvent, stageQuaternion, worldToLocal } from '../../src/scenes/witness/stage.ts';
import { EMISSION_DEFAULTS, peakReleases, planEmission, type CountedEmission } from '../../src/scenes/witness/emission.ts';
import { GRAVITY, LAUNCH_DEFAULTS, ballisticAt, pileHeightAt, pileRadius, planLaunches, type Launch } from '../../src/scenes/witness/ballistic.ts';
import {
  EMPTY_LEDGER, PROMOTION_DEFAULTS, admitHero, freeze, minPromoteHeight, promotionTrigger, stepHero,
  type HeroPhase, type HeroSample, type Ledger, type PromotionConfig, type PromotionReason,
} from '../../src/physics/promotion.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const corpus = parseCorpus(
  readFileSync(join(root, 'BODYCOUNT-taxonomy.md'), 'utf8'),
  readFileSync(join(root, 'BODYCOUNT-timeline.md'), 'utf8'),
);

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const info = (what: string): void => console.log(`info ${what}`);
const dist = (a: Readonly<Vec3d>, b: Readonly<Vec3d>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a: Readonly<Vec3d>, b: Readonly<Vec3d>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Readonly<Vec3d>, b: Readonly<Vec3d>): Vec3d => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

check(corpus.errors.length === 0, `corpus parses clean (${corpus.events.length} events, ${corpus.rows.length} timeline rows)`);
const bhopal = corpus.events.find((e) => e.id === 'bhopal-1984');
if (bhopal === undefined) {
  console.log('FAIL bhopal-1984 missing from the corpus');
  process.exit(1);
}

// ---------------------------------------------------------------------------
console.log('\n# stage frame');
const stage = stageFromEvent(bhopal);
{
  const [lon, lat, h] = worldToGeodetic(stage.origin);
  const dn = (lat - bhopal.gps.lat) * 111_320;
  const de = (lon - bhopal.gps.lon) * 111_320 * Math.cos((bhopal.gps.lat * Math.PI) / 180);
  const err = Math.hypot(dn, de, h);
  check(err < 1e-3, `Bhopal origin decodes to its GPS (${bhopal.gps.lat}, ${bhopal.gps.lon}): ${(err * 1000).toExponential(2)} mm`);

  let worst = 0;
  const probes: Vec3d[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [12.5, 4.4, -7.25], [-40, 2, 35], [150, 30, -150], [1000, -5, 1000]];
  for (const p of probes) worst = Math.max(worst, dist(worldToLocal(stage, localToWorld(stage, p)), p));
  check(worst < 1e-3, `local → world → local round-trip worst ${(worst * 1000).toExponential(2)} mm (out to 1.4 km)`);

  // Ellipsoid normal from the gradient of x²/a² + y²/a² + z²/b² (ECEF), remapped to world axes (x, z, -y).
  const xe = stage.origin[0], ye = -stage.origin[2], ze = stage.origin[1];
  const g: Vec3d = [xe / WGS84_A ** 2, ye / WGS84_A ** 2, ze / WGS84_B ** 2];
  const gl = Math.hypot(...g);
  const normal: Vec3d = [g[0] / gl, g[2] / gl, -g[1] / gl];
  // |n × up| = sin(angle); acos(n · up) cannot resolve below ~1.5e-8 rad in doubles.
  const angle = Math.asin(Math.min(1, Math.hypot(...cross(normal, stage.up))));
  check(angle < 1e-9, `local up is the ellipsoid normal (${angle.toExponential(2)} rad)`);

  const ortho = Math.max(Math.abs(dot(stage.east, stage.up)), Math.abs(dot(stage.up, stage.south)), Math.abs(dot(stage.south, stage.east)),
    Math.abs(Math.hypot(...stage.east) - 1), Math.abs(Math.hypot(...stage.up) - 1), Math.abs(Math.hypot(...stage.south) - 1));
  check(ortho < 1e-12, 'basis is orthonormal');
  check(dist(cross(stage.east, stage.up), stage.south) < 1e-12, 'basis is right-handed (east × up = south)');
  const northward = localToGeodetic(stage, [0, 0, -100]);
  const eastward = localToGeodetic(stage, [100, 0, 0]);
  check(northward[1] > bhopal.gps.lat && Math.abs(northward[0] - bhopal.gps.lon) < 1e-9, 'local -Z is north');
  check(eastward[0] > bhopal.gps.lon && Math.abs(eastward[1] - bhopal.gps.lat) < 1e-6, 'local +X is east');

  // Quaternion: rotates local axes onto the basis.
  const [qx, qy, qz, qw] = stageQuaternion(stage);
  const rotate = (v: Vec3d): Vec3d => {
    const t = cross([qx, qy, qz], v).map((c) => 2 * c) as Vec3d;
    const u = cross([qx, qy, qz], t);
    return [v[0] + qw * t[0] + u[0], v[1] + qw * t[1] + u[1], v[2] + qw * t[2] + u[2]];
  };
  const qErr = Math.max(dist(rotate([1, 0, 0]), stage.east), dist(rotate([0, 1, 0]), stage.up), dist(rotate([0, 0, 1]), stage.south));
  check(qErr < 1e-12 && Math.abs(Math.hypot(qx, qy, qz, qw) - 1) < 1e-12, `stage quaternion maps local axes onto the basis (${qErr.toExponential(2)})`);
  check(dist(localDirToWorld(stage, [0, 1, 0]), stage.up) < 1e-15, 'local directions rotate without translation');

  for (const d of [50, 200]) {
    const [, , hh] = localToGeodetic(stage, [d, 0, 0]);
    info(`the flat stage ${d} m from its origin sits ${(hh * 1000).toFixed(2)} mm above the ellipsoid (curvature)`);
  }
  const stone = placeMarkers(corpus.events).find((m) => m.kind === 'primary' && corpus.events[m.event]?.id === 'bhopal-1984');
  if (stone !== undefined) info(`Bhopal tombstone stands ${dist(stone.world, stage.origin).toFixed(2)} m from the stage origin (fanning)`);
}

// ---------------------------------------------------------------------------
console.log('\n# emission schedule');
const planned = planEmission(bhopal, corpus.rows);
if (planned.kind !== 'counted') {
  console.log('FAIL Bhopal has a count in the corpus but planned as uncounted');
  process.exit(1);
}
const plan: CountedEmission = planned;
{
  const sum = plan.bodies.reduce((s, b) => s + b.deaths, 0);
  check(plan.count === 20000 && plan.low === 15000 && plan.high === 25000, `Bhopal count from the corpus: ${plan.count} (range ${plan.low}–${plan.high})`);
  check(plan.bodies.length <= EMISSION_DEFAULTS.cap, `${plan.bodies.length} bodies under the cap of ${EMISSION_DEFAULTS.cap}`);
  check(sum === plan.count, `body deaths sum to the count exactly (${sum})`);
  const count = plan.bodies.filter((b) => !b.identifiedLife);
  const last = count[count.length - 1];
  check(count.slice(0, -1).every((b) => b.deaths === plan.deathsPerBody) && last !== undefined && last.deaths <= plan.deathsPerBody && last.deaths > 0,
    `1 body = ${plan.deathsPerBody} deaths (last body ${last?.deaths ?? '?'})`);

  const first = plan.bodies[0];
  check(first !== undefined && first.identifiedLife && first.deaths === 1 && first.releaseS === 0 && first.year === null,
    'body 0 is the identified life: alone at t=0, one death, no invented date');
  check(plan.bodies.filter((b) => b.identifiedLife).length === 1 && plan.individual.status === 'unsourced', 'exactly one identified life, marked unsourced (no name invented)');
  check(count.every((b) => b.releaseS >= plan.openerS && b.releaseS <= plan.openerS + plan.durationS), `the count releases after the ${plan.openerS} s opener, within ${plan.durationS} s`);
  check(count.every((b, i) => i === 0 || b.releaseS >= (count[i - 1]?.releaseS ?? 0)), 'releases keep emission order');

  check(plan.shape.source === 'timeline' && plan.shape.rowsUsed === 4, `pacing follows Bhopal's ${plan.shape.rowsUsed} timeline rows (${plan.shape.startYear}–${plan.shape.endYear})`);
  const ratio = (plan.shape.timelineSum ?? 0) / plan.count;
  info(`timeline interpolated sum ${Math.round(plan.shape.timelineSum ?? 0)} vs taxonomy mid ${plan.count} (×${ratio.toFixed(2)}): shape scaled to the taxonomy; CORPUS INCONSISTENCY to review`);
  const night = count.filter((b) => (b.year ?? 0) < 1985);
  const nightEnd = Math.max(...night.map((b) => b.releaseS));
  info(`1984 holds ${night.length}/${count.length} count bodies (${((100 * night.length) / count.length).toFixed(1)}%), released by t=${nightEnd.toFixed(1)} s`);
  const flight = 3.5;
  info(`peak releases in any ${flight} s window: ${peakReleases(count, flight)} (≈ peak heroes in flight; Tier 0 cap ${PROMOTION_DEFAULTS.heroCap})`);

  const again = planEmission(bhopal, corpus.rows);
  check(JSON.stringify(again) === JSON.stringify(plan), 'same event + seed replays the identical schedule');
  const other = planEmission(bhopal, corpus.rows, { seed: 7 });
  check(other.kind === 'counted' && other.bodies.some((b, i) => b.releaseS !== plan.bodies[i]?.releaseS), 'a different seed moves the releases');

  const linear = planEmission(bhopal, corpus.rows, { warp: 0 });
  if (linear.kind === 'counted') {
    const n0 = linear.bodies.filter((b) => !b.identifiedLife && (b.year ?? 0) < 1985);
    info(`warp 0 (calendar-linear) would release the 1984 bodies within ${(Math.max(...n0.map((b) => b.releaseS)) - linear.openerS).toFixed(1)} s`);
  }

  // The whole corpus: every counted event sums to its count under the cap; every uncounted one emits nothing.
  let counted = 0;
  let uncounted = 0;
  let oneToOne = 0;
  let bad = 0;
  for (const e of corpus.events) {
    const p = planEmission(e, corpus.rows);
    if (p.kind === 'uncounted') {
      uncounted++;
      if (p.bodies.length !== 0 || e.mid !== null || e.low !== null || e.high !== null) bad++;
      continue;
    }
    counted++;
    if (p.deathsPerBody === 1) oneToOne++;
    if (p.bodies.reduce((s, b) => s + b.deaths, 0) !== p.count || p.bodies.length > EMISSION_DEFAULTS.cap) bad++;
  }
  check(bad === 0, `all ${counted} counted events sum exactly under the cap; all ${uncounted} uncounted events emit no bodies (D-020)`);
  info(`${oneToOne} counted events fit 1:1 under the cap of ${EMISSION_DEFAULTS.cap}`);
  const unknown = corpus.events.find((e) => e.mid === null && e.low === null && e.high === null);
  if (unknown !== undefined) {
    const p = planEmission(unknown, corpus.rows);
    check(p.kind === 'uncounted' && p.note === 'Count not established in the sources', `${unknown.id}: uncounted, no emission total invented`);
  }
}

// ---------------------------------------------------------------------------
console.log('\n# ballistic launch');
const launches = planLaunches(plan.bodies.length);
{
  let worstHit = 0;
  let outsideDisc = 0;
  let outsidePile = 0;
  let buried = 0;
  for (const l of launches) {
    worstHit = Math.max(worstHit, dist(ballisticAt(l.from, l.velocity, l.flightS), l.target));
    if (Math.hypot(l.target[0], l.target[2]) > l.aimRadius + 1e-9) outsideDisc++;
    if (l.index > 0 && Math.hypot(l.target[0], l.target[2]) > pileRadius(l.index)) outsidePile++;
    if (Math.hypot(l.from[0], l.from[2]) <= pileRadius(plan.bodies.length)) buried++;
  }
  check(worstHit < 1e-9, `analytic integration lands every body on its target (worst ${worstHit.toExponential(2)} m)`);
  check(outsideDisc === 0, 'every target lies in its aim disc');
  check(outsidePile === 0, 'every target after the first lies on the pile footprint at that count');
  check(buried === 0, `every launch point is outside the final pile (radius ${pileRadius(plan.bodies.length).toFixed(1)} m)`);
  check(launches.every((l) => l.withinCaps), `all ${launches.length} launches within caps`);
  const maxLaunch = Math.max(...launches.map((l) => l.launchSpeed));
  const maxLand = Math.max(...launches.map((l) => l.landingSpeed));
  check(maxLaunch <= LAUNCH_DEFAULTS.rapierSpeedCap, `max launch speed ${maxLaunch.toFixed(1)} m/s ≤ Rapier cap ${LAUNCH_DEFAULTS.rapierSpeedCap} m/s (${((100 * maxLaunch) / LAUNCH_DEFAULTS.rapierSpeedCap).toFixed(1)}%)`);
  check(maxLand <= LAUNCH_DEFAULTS.maxLandingSpeed, `max landing speed ${maxLand.toFixed(1)} m/s ≤ ${LAUNCH_DEFAULTS.maxLandingSpeed} m/s (${(maxLand / 60).toFixed(2)} m per 1/60 s step)`);
  const spins = Math.max(...launches.map((l) => Math.hypot(...l.angularVelocity)));
  check(spins <= LAUNCH_DEFAULTS.maxSpin, `tumble ≤ ${LAUNCH_DEFAULTS.maxSpin} rad/s (max ${spins.toFixed(2)})`);
  const flights = launches.map((l) => l.flightS);
  const apexes = launches.map((l) => l.apex);
  info(`flight ${Math.min(...flights).toFixed(2)}–${Math.max(...flights).toFixed(2)} s, apex ${Math.min(...apexes).toFixed(1)}–${Math.max(...apexes).toFixed(1)} m, launch ${Math.min(...launches.map((l) => l.launchSpeed)).toFixed(1)}–${maxLaunch.toFixed(1)} m/s`);
  const again = planLaunches(plan.bodies.length);
  check(JSON.stringify(again) === JSON.stringify(launches), 'launches replay identically');

  // Rapier integrates semi-implicit Euler at 1/60 s: how far does that land from the analytic target?
  let drift = 0;
  for (const l of launches) {
    const dt = 1 / 60;
    const p: Vec3d = [...l.from];
    const v: Vec3d = [...l.velocity];
    const steps = Math.round(l.flightS / dt);
    for (let k = 0; k < steps; k++) {
      v[1] -= GRAVITY * dt;
      p[0] += v[0] * dt;
      p[1] += v[1] * dt;
      p[2] += v[2] * dt;
    }
    drift = Math.max(drift, dist(p, ballisticAt(l.from, l.velocity, steps * dt)));
  }
  info(`semi-implicit Euler at 1/60 s drifts ≤ ${drift.toFixed(2)} m from the analytic arc by landing (aim discs are metres wide)`);
}

// ---------------------------------------------------------------------------
console.log('\n# promotion policy');
{
  const reach = LAUNCH_DEFAULTS.launchHeight;
  const floor = minPromoteHeight(LAUNCH_DEFAULTS.maxLandingSpeed, reach);
  check(PROMOTION_DEFAULTS.promoteHeight >= floor, `promoteHeight ${PROMOTION_DEFAULTS.promoteHeight} m ≥ safe floor ${floor.toFixed(2)} m (reach ${reach} m + 2 steps at ${LAUNCH_DEFAULTS.maxLandingSpeed} m/s)`);

  const flying: Extract<HeroPhase, { kind: 'flight' }> = { kind: 'flight', dueS: 0, launchedS: 0, plannedFlightS: 3 };
  const s = (y: number, vy: number, t = 1, contact = false): HeroSample => ({ timeS: t, position: [0, y, 0], rotation: [0, 0, 0, 1], velocity: [0, vy, 0], angularVelocity: [0, 0, 0], contact });
  check(promotionTrigger(flying, s(10, -5), 0) === null, 'high and falling: stays a hero');
  check(promotionTrigger(flying, s(2.5, 5), 0) === null, 'low but rising (just launched): stays a hero');
  check(promotionTrigger(flying, s(6.9, -5), 4) === 'near-pile', 'falling within promoteHeight of the pile surface: near-pile');
  check(promotionTrigger(flying, s(9, -1, 1, true), 0) === 'contact', 'Rapier contact: promoted');
  check(promotionTrigger(flying, s(50, 1, 4.3), 0) === 'timeout', 'past planned × 1.25 + 0.5 s: timeout');
  check(promotionTrigger(flying, s(50, 1, 4.2), 0) === null, 'just before the timeout: still a hero');

  const full: Ledger = { inFlight: 0, pileActive: PROMOTION_DEFAULTS.avbdBudget };
  const queued: HeroPhase = { kind: 'queued', dueS: 1 };
  check(admitHero(queued, full, 2, 3).phase.kind === 'queued', 'pile budget full: the hero waits on the ground');
  check(admitHero(queued, { inFlight: PROMOTION_DEFAULTS.heroCap, pileActive: 0 }, 2, 3).phase.kind === 'queued', 'hero cap full: waits');
  check(admitHero(queued, EMPTY_LEDGER, 0.5, 3).phase.kind === 'queued', 'not yet due: waits');
  const go = admitHero(queued, EMPTY_LEDGER, 2, 3);
  check(go.phase.kind === 'flight' && go.ledger.inFlight === 1, 'capacity and due: launches, reserving a pile slot');
  const landed = stepHero(go.phase, go.ledger, s(3, -10, 4), 1);
  check(landed.phase.kind === 'promoted' && landed.ledger.inFlight === 0 && landed.ledger.pileActive === 1, 'promotion moves the reservation into the pile');
  if (landed.phase.kind === 'promoted') {
    const h = landed.phase.handoff;
    check(h.root[1] === 3 && h.velocity[1] === -10 && h.rotation[3] === 1, 'handoff carries trunk position, rotation and velocity');
  }

  // End to end: Bhopal's schedule through launches, a fixed 1/60 s loop and the pile cone.
  const run = (label: string, config: Partial<PromotionConfig>, freezeAfterS: number | null): void => {
    const dt = PROMOTION_DEFAULTS.dt;
    let ledger: Ledger = EMPTY_LEDGER;
    const phases: HeroPhase[] = plan.bodies.map((b) => ({ kind: 'queued', dueS: b.releaseS }));
    const frozen = new Array<boolean>(phases.length).fill(false);
    const reasons: Record<PromotionReason, number> = { 'near-pile': 0, contact: 0, timeout: 0 };
    let inPile = 0;
    let maxInFlight = 0;
    let maxReserved = 0;
    let minClearance = Infinity;
    let maxDelay = 0;
    let lastPromotion = 0;
    let budgetBroken = false;
    for (let k = 1; k < 600 * 60 && inPile < phases.length; k++) {
      const t = k * dt;
      // Rapier step result for every hero in flight, then promotion.
      phases.forEach((phase, i) => {
        if (phase.kind !== 'flight') return;
        const l = launches[i] as Launch;
        const tau = t - phase.launchedS;
        const p = ballisticAt(l.from, l.velocity, tau);
        const vy = l.velocity[1] - GRAVITY * tau;
        const sample: HeroSample = { timeS: t, position: p, rotation: [0, 0, 0, 1], velocity: [l.velocity[0], vy, l.velocity[2]], angularVelocity: l.angularVelocity, contact: vy < 0 && p[1] <= reach };
        const next = stepHero(phase, ledger, sample, pileHeightAt(Math.hypot(p[0], p[2]), inPile), config);
        phases[i] = next.phase;
        ledger = next.ledger;
        if (next.phase.kind === 'promoted') {
          inPile++;
          reasons[next.phase.reason]++;
          minClearance = Math.min(minClearance, next.phase.clearance);
          lastPromotion = t;
        }
      });
      // Freeze tier stand-in: a ragdoll leaves the active pile freezeAfterS after landing.
      if (freezeAfterS !== null) {
        phases.forEach((phase, i) => {
          if (phase.kind === 'promoted' && !frozen[i] && t - phase.promotedS >= freezeAfterS) {
            frozen[i] = true;
            ledger = freeze(ledger);
          }
        });
      }
      // Admit in emission order; a blocked hero holds the line behind it.
      for (let i = 0; i < phases.length; i++) {
        const phase = phases[i];
        if (phase === undefined || phase.kind !== 'queued') continue;
        if (phase.dueS > t) break;
        const next = admitHero(phase, ledger, t, (launches[i] as Launch).flightS, config);
        if (next.phase.kind !== 'flight') break;
        phases[i] = next.phase;
        ledger = next.ledger;
        maxDelay = Math.max(maxDelay, t - phase.dueS);
      }
      maxInFlight = Math.max(maxInFlight, ledger.inFlight);
      maxReserved = Math.max(maxReserved, ledger.inFlight + ledger.pileActive);
      const c = { ...PROMOTION_DEFAULTS, ...config };
      if (ledger.inFlight > c.heroCap || ledger.inFlight + ledger.pileActive > c.avbdBudget) budgetBroken = true;
    }
    const c = { ...PROMOTION_DEFAULTS, ...config };
    check(inPile === phases.length, `${label}: all ${phases.length} bodies reach the pile (last at t=${lastPromotion.toFixed(1)} s)`);
    check(!budgetBroken, `${label}: never over ${c.heroCap} heroes or ${c.avbdBudget} pile slots (peaks ${maxInFlight} / ${maxReserved})`);
    check(reasons['near-pile'] === phases.length, `${label}: every handoff is near-pile (contact ${reasons.contact}, timeout ${reasons.timeout})`);
    check(minClearance >= reach, `${label}: every handoff clears the pile by ≥ the body's reach (min ${minClearance.toFixed(2)} m)`);
    info(`${label}: worst wait on the ground ${maxDelay.toFixed(2)} s`);
  };
  run('default budget, no freeze tier', {}, null);
  run('budget 64 + freeze after 6 s', { avbdBudget: 64 }, 6);
}

if (failures > 0) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nwitness skeleton logic verified');

// The handoff layer (Rapier hero layout, posed constructor, pile surface) rides
// on the same CI step: `npm run witness:test` runs both files.
console.log('\n=== tools/witness/handoff.mts ===');
await import('./handoff.mts');
