// Orbital ↔ ground camera test (todo M1.3 "orbital↔ground camera", M1 exit):
// the flights of the Bhopal thread, sampled densely, against the properties
// the camera needs: exact ends, continuity, never below ground, altitude
// eased in log space, the focus kept on the look ray, reversibility, clip
// planes that hold the view, and f32 precision at both ends (D-015).
// Pure doubles; no browser. Usage: node tools/app/descent.mts

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { geodeticToWorld, type Vec3d } from '../../src/camera/geodesy.ts';
import {
  FOV, GROUND_NEAR, GROUND_VIEW, anchorFromPose, anchorResidual, clipPlanes, flightAnchorAt, flightPoseAt, fovForAltitude, groundAnchor,
  groundPose, lookDirection, nadirAnchor, obliqueAnchor, pathAnchor, planFlight, poseEye, poseFromAnchor, rayEllipsoid, smootherstep,
  type CameraPose, type Flight, type FlightAnchor,
} from '../../src/camera/descent.ts';
import { APP_VIEWS, legTarget } from '../../src/app/views.ts';
import { parseCorpus } from '../../src/data/parse.ts';
import { localToWorld, stageFromEvent } from '../../src/scenes/witness/stage.ts';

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
const angle = (a: Readonly<Vec3d>, b: Readonly<Vec3d>): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (Math.hypot(...a) * Math.hypot(...b)))));
const lookOf = (p: CameraPose): Vec3d => lookDirection(p.lon, p.lat, p.tilt, p.heading);
const fmtM = (m: number): string => (Math.abs(m) >= 10_000 ? `${(m / 1000).toFixed(1)} km` : Math.abs(m) >= 1 ? `${m.toFixed(3)} m` : `${(m * 1000).toFixed(3)} mm`);

const bhopal = corpus.events.find((e) => e.id === 'bhopal-1984');
if (!bhopal) {
  console.log('FAIL bhopal-1984 missing');
  process.exit(1);
}
const site = bhopal.gps;
const stage = stageFromEvent(bhopal);

// ---------------------------------------------------------------------------
console.log('\n# basics');
check(smootherstep(0) === 0 && smootherstep(1) === 1 && Math.abs(smootherstep(0.5) - 0.5) < 1e-15, 'smootherstep ends and midpoint');
{
  const h = 1e-6;
  const d0 = smootherstep(h) / h;
  const d1 = (1 - smootherstep(1 - h)) / h;
  check(d0 < 1e-9 && d1 < 1e-9, 'smootherstep leaves and arrives at rest');
}
{
  const eye = geodeticToWorld(site.lon, site.lat, 1000);
  const t = rayEllipsoid(eye, lookDirection(site.lon, site.lat, 0, 0));
  check(t !== null && Math.abs(t - 1000) < 1e-6, `straight down from 1 km meets the ellipsoid at ${t === null ? '-' : fmtM(t)}`);
  check(rayEllipsoid(eye, lookDirection(site.lon, site.lat, Math.PI / 2 + 0.2, 0)) === null, 'a ray looking up misses');
}

console.log('\n# anchors round-trip to their poses');
{
  const poses: [string, CameraPose][] = [
    ['orbit 20,000 km over Bhopal', { lon: site.lon, lat: site.lat, altitude: 20_000_000, tilt: 0, heading: 0 }],
    ['orbit 20,000 km, tilted 1.2 toward the limb', { lon: 10, lat: 40, altitude: 20_000_000, tilt: 1.2, heading: 2 }],
    ['regional 1,500 km, tilt 0.6', { lon: -70, lat: -30, altitude: 1_500_000, tilt: 0.6, heading: -1 }],
    ['50 km, tilt 1.0', { lon: 139.7, lat: 35.7, altitude: 50_000, tilt: 1, heading: 0.3 }],
    ['1 km nadir near a pole', { lon: 0, lat: 89.5, altitude: 1000, tilt: 0, heading: 1 }],
  ];
  for (const [name, p] of poses) {
    const a = anchorFromPose(p);
    const q = poseFromAnchor(a);
    const err = dist(poseEye(p), poseEye(q));
    check(err < 1e-6 * p.altitude + 1e-3 && q.tilt === p.tilt && q.heading === p.heading, `${name}: eye back within ${fmtM(err)}`);
  }
  const g = groundPose(site.lon, site.lat);
  const want = localToWorld(stage, [0, GROUND_VIEW.eyeHeight, GROUND_VIEW.standoff]);
  check(dist(poseEye(g), want) < 1e-3, `ground view eye = the witness bench camera, stage local (0, 1.7, 48): ${fmtM(dist(poseEye(g), want))}`);
  const pile = localToWorld(stage, [0, GROUND_VIEW.eyeHeight, 0]);
  const ang = angle(lookOf(g), [pile[0] - want[0], pile[1] - want[1], pile[2] - want[2]]);
  // Level at the eye; the stage's tangent plane is tipped by 48 m / R = 7.5e-6 rad from the eye's (0.4 mm at the pile).
  check(ang < 1e-5, `ground view looks level at the pile's centre: ${ang.toExponential(2)} rad off (the curvature over 48 m)`);
  check(g.tilt === Math.PI / 2 && Math.abs(g.altitude - GROUND_VIEW.eyeHeight) < 1e-3, `horizon-looking at eye height (alt ${fmtM(g.altitude)})`);
  const ga = groundAnchor(site.lon, site.lat);
  const back = poseFromAnchor(ga);
  check(dist(poseEye(back), want) < 1e-3 && anchorResidual(ga, back) < 1e-6, `ground anchor solves to the same eye (${fmtM(dist(poseEye(back), want))})`);
  const level = anchorFromPose(g);
  check(Math.abs(level.distance - GROUND_VIEW.standoff) < 1e-9, `a level ground view, with no hint, keeps its ${GROUND_VIEW.standoff} m focus (the ray never meets the ground)`);
}

// ---------------------------------------------------------------------------
interface LegStats {
  minAlt: number;
  maxAlt: number;
  maxStep: number;
  maxTurn: number;
  maxLogStep: number;
  maxResidualRel: number;
  monotone: boolean;
  worstNearRatio: number;
  endErr: number;
  startErr: number;
}

const N = 4000;
function sampleLeg(f: Flight, fromPose: CameraPose | null, direction: 'down' | 'up' | 'any'): LegStats {
  const s: LegStats = { minAlt: Infinity, maxAlt: -Infinity, maxStep: 0, maxTurn: 0, maxLogStep: 0, maxResidualRel: 0, monotone: true, worstNearRatio: 0, endErr: 0, startErr: 0 };
  let prev: CameraPose | null = null;
  for (let i = 0; i <= N; i++) {
    const a = flightAnchorAt(f, i / N);
    const p = poseFromAnchor(a);
    s.minAlt = Math.min(s.minAlt, p.altitude);
    s.maxAlt = Math.max(s.maxAlt, p.altitude);
    s.maxResidualRel = Math.max(s.maxResidualRel, anchorResidual(a, p) / a.distance);
    // The near plane must stay well inside the distance to the focus.
    s.worstNearRatio = Math.max(s.worstNearRatio, clipPlanes(p.altitude).near / a.distance);
    if (prev) {
      // Step relative to the local scale (altitude): a smooth path moves a bounded share of it per sample.
      s.maxStep = Math.max(s.maxStep, dist(poseEye(p), poseEye(prev)) / Math.max(1, Math.min(p.altitude, prev.altitude)));
      s.maxTurn = Math.max(s.maxTurn, angle(lookOf(p), lookOf(prev)));
      s.maxLogStep = Math.max(s.maxLogStep, Math.abs(Math.log(p.altitude) - Math.log(prev.altitude)));
      const tol = 1e-3;
      if (direction === 'down' && p.altitude > prev.altitude + tol) s.monotone = false;
      if (direction === 'up' && p.altitude < prev.altitude - tol) s.monotone = false;
    }
    prev = p;
  }
  const end = poseFromAnchor(f.to);
  const last = flightPoseAt(f, 1);
  s.endErr = dist(poseEye(end), poseEye(last));
  if (fromPose) s.startErr = dist(poseEye(fromPose), poseEye(flightPoseAt(f, 0)));
  return s;
}

console.log('\n# the Bhopal thread: approach, descent, lift, ascent');
const orbitPose: CameraPose = { lon: site.lon, lat: site.lat, altitude: 20_000_000, tilt: 0, heading: 0 };
const legs: [string, Flight, CameraPose | null, 'down' | 'up' | 'any'][] = [];
{
  const start = anchorFromPose(orbitPose);
  const aerial = legTarget('approach', site);
  const ground = legTarget('descend', site);
  const lift = legTarget('transfer', site);
  const orbit = legTarget('ascend', site);
  legs.push(['approach (20,000 km → aerial)', planFlight(start, aerial, 4), orbitPose, 'down']);
  legs.push(['descend (aerial → 1.7 m)', planFlight(aerial, ground, 6), null, 'down']);
  legs.push(['transfer lift (1.7 m → lift view)', planFlight(ground, lift, 8), groundPose(site.lon, site.lat), 'up']);
  legs.push(['ascend (lift view → 20,000 km)', planFlight(lift, orbit, 6), null, 'up']);
  const fromFar: CameraPose = { lon: site.lon - 180 + 1e-3, lat: -site.lat, altitude: 20_000_000, tilt: 0.3, heading: 2.5 };
  legs.push(['approach from the far side of the planet', planFlight(anchorFromPose(fromFar), aerial, 4), fromFar, 'any']);
  const tiltedLow: CameraPose = { lon: site.lon + 3, lat: site.lat + 2, altitude: 8000, tilt: 1.4, heading: -2 };
  legs.push(['approach from a low, tilted user view', planFlight(anchorFromPose(tiltedLow), aerial, 4), tiltedLow, 'any']);
  const midDescent = flightPoseAt(planFlight(aerial, ground, 6), 0.73);
  legs.push(['ascend from mid-descent (an Exit)', planFlight(anchorFromPose(midDescent), orbit, 6), midDescent, 'up']);
  const lookAround: CameraPose = { ...groundPose(site.lon, site.lat), tilt: Math.PI / 2 + 0.4, heading: 1.1 };
  legs.push(['ascend from the ground, looking up and east (look-around)', planFlight(anchorFromPose(lookAround, GROUND_VIEW.standoff), orbit, 6), lookAround, 'any']);

  for (const [name, f, from, dir] of legs) {
    const s = sampleLeg(f, from, dir);
    console.log(`  ${name}`);
    info(`  alt ${fmtM(s.minAlt)} … ${fmtM(s.maxAlt)}; per-sample: eye step ≤ ${s.maxStep.toExponential(2)} × alt, turn ≤ ${s.maxTurn.toExponential(2)} rad, Δln(alt) ≤ ${s.maxLogStep.toExponential(2)}`);
    check(s.minAlt > 0 && (name.startsWith('descend') || name.startsWith('transfer') || name.includes('ground') ? s.minAlt >= GROUND_VIEW.eyeHeight - 1e-3 : true), `  never below ground${name.startsWith('descend') ? ' (nor below eye height)' : ''}: min ${fmtM(s.minAlt)}`);
    check(s.startErr < 1e-6 * Math.max(1, from?.altitude ?? 1) + 1e-3 && s.endErr < 1e-6, `  exact ends: start ${fmtM(s.startErr)}, end ${fmtM(s.endErr)}`);
    check(s.maxStep < 0.05 && s.maxTurn < 0.01, `  continuous: no jumps in position or orientation over ${N} samples`);
    check(s.maxLogStep < 0.02, `  altitude eased in log space (largest Δln per 1/${N} = ${s.maxLogStep.toFixed(4)})`);
    check(s.maxResidualRel < 1e-6, `  focus on the look ray (worst residual ${s.maxResidualRel.toExponential(2)} × distance)`);
    check(s.worstNearRatio <= 0.02, `  near plane ≤ 2% of the focus distance (worst ${s.worstNearRatio.toFixed(4)})`);
    if (dir !== 'any') check(s.monotone, `  altitude ${dir === 'down' ? 'never rises' : 'never falls'} (1 mm tolerance)`);
  }
}

console.log('\n# reversible: the ascent retraces the descent');
{
  const aerial = legTarget('approach', site);
  const ground = legTarget('descend', site);
  const down = planFlight(aerial, ground, 6);
  const up = planFlight(ground, aerial, 6);
  let worst = 0;
  for (let i = 0; i <= 200; i++) {
    const s = i / 200;
    worst = Math.max(worst, dist(poseEye(flightPoseAt(down, s)), poseEye(flightPoseAt(up, 1 - s))));
  }
  check(worst < 1e-6, `descent at s and ascent at 1 - s coincide (worst ${fmtM(worst)})`);
  const a = pathAnchor(aerial, ground, 0.37);
  const b = pathAnchor(aerial, ground, 0.37);
  check(JSON.stringify(a) === JSON.stringify(b), 'the path is a pure function of its two anchors');
}

console.log('\n# field of view and clip planes');
{
  check(fovForAltitude(20_000_000) === FOV.orbit && fovForAltitude(GROUND_VIEW.eyeHeight) === FOV.ground, `fov ${FOV.orbit}° in orbit, ${FOV.ground}° on the ground (the two benches)`);
  let mono = true;
  for (let h = 10; h < 1e5; h *= 1.05) if (fovForAltitude(h * 1.05) > fovForAltitude(h) + 1e-12) mono = false;
  check(mono, 'fov narrows monotonically with altitude');
  const g = clipPlanes(GROUND_VIEW.eyeHeight);
  check(g.near === GROUND_NEAR, `near ${g.near} m at eye height (the witness bench camera)`);
  // The lowest ray of the ground view meets the ground well past the near plane.
  const half = (FOV.ground / 2) * (Math.PI / 180);
  const groundHit = GROUND_VIEW.eyeHeight / Math.tan(half);
  check(groundHit > 4 * g.near, `the ground enters the ground view at ${fmtM(groundHit)} (near ${g.near} m)`);
  const o = clipPlanes(20_000_000);
  check(o.near === 200_000 && o.far > 20_000_000 + 2 * 6378137, `orbit: near ${fmtM(o.near)}, far ${fmtM(o.far)} (past the far limb)`);
  // Reversed-Z float depth: precision is relative, so the ratio is what matters; log it.
  info(`far/near: ground ${(g.far / g.near).toExponential(2)}, orbit ${(o.far / o.near).toFixed(1)} (reversed-Z depth32float, D-015)`);
  // The ring at 500 km stays inside far from the ground.
  check(g.far > 500_000 + 6378137, 'from the ground, far reaches the ring and the far side of the planet');
}

console.log('\n# precision (D-015): eye-relative f32 at both ends');
{
  const f32 = (v: Vec3d): Vec3d => [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];
  const g = groundPose(site.lon, site.lat);
  const eye = poseEye(g);
  // What the GPU sees for the stage origin (pile centre): (origin - eye) in doubles, then f32.
  const rel: Vec3d = [stage.origin[0] - eye[0], stage.origin[1] - eye[1], stage.origin[2] - eye[2]];
  const err = dist(f32(rel), rel);
  check(err < 1e-5, `ground: stage origin 48 m away, eye-relative f32 error ${fmtM(err)}`);
  // Naive (no floating origin): ECEF in f32.
  const naive = dist(f32(stage.origin), stage.origin);
  info(`without the floating origin the same point carries ${fmtM(naive)} of f32 error (why D-015 exists)`);
  check(naive > 0.05, 'the floating origin is load-bearing at eye height');
  const o = poseEye(orbitPose);
  const relO: Vec3d = [stage.origin[0] - o[0], stage.origin[1] - o[1], stage.origin[2] - o[2]];
  const errO = dist(f32(relO), relO);
  check(errO / 20_000_000 < 1e-7, `orbit: 20,000 km away, f32 error ${fmtM(errO)} (${(errO / 20_000_000).toExponential(1)} relative, sub-pixel)`);
}

console.log('\n# every corpus site has a sane thread');
{
  let worst = Infinity;
  let worstId = '';
  let bad = 0;
  for (const e of corpus.events) {
    const s = e.gps;
    const fl = [
      planFlight(anchorFromPose({ lon: s.lon, lat: s.lat, altitude: 20_000_000, tilt: 0, heading: 0 }), legTarget('approach', s), 4),
      planFlight(legTarget('approach', s), legTarget('descend', s), 6),
      planFlight(legTarget('descend', s), legTarget('transfer', s), 8),
      planFlight(legTarget('transfer', s), legTarget('ascend', s), 6),
    ];
    for (const f of fl) {
      for (let i = 0; i <= 400; i++) {
        const p = flightPoseAt(f, i / 400);
        if (p.altitude < worst) {
          worst = p.altitude;
          worstId = e.id;
        }
        if (!(p.altitude > 0) || !Number.isFinite(p.lon) || !Number.isFinite(p.lat)) bad++;
      }
    }
  }
  check(bad === 0, `${corpus.events.length} sites × 4 legs: no non-finite or underground pose`);
  check(worst >= GROUND_VIEW.eyeHeight - 1e-3, `lowest eye on any leg: ${fmtM(worst)} (${worstId})`);
}

console.log('\n# views');
{
  const aerial = APP_VIEWS.aerial;
  check(aerial.distance < 250_000, `the aerial view (${fmtM(aerial.distance)}) is inside the approach-lighting radius (250 km, D-011)`);
  const n = nadirAnchor(site.lon, site.lat, 20_000_000);
  const o = obliqueAnchor(site.lon, site.lat, 1000, 0.5);
  check(n.tilt === 0 && o.tilt === 0.5 && n.height === 0, 'nadir and oblique anchors');
  const t: FlightAnchor = legTarget('ascend', site);
  check(t.distance === APP_VIEWS.orbit.altitude && t.tilt === 0, `the way home: straight down from ${fmtM(t.distance)} on the site`);
}

console.log(failures === 0 ? '\nALL CHECKS PASS' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
