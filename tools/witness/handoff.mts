// Rapier → pile handoff logic test (todo M1.5): the gray-box ragdoll layout
// that both worlds build from, the Rapier → pile state mapping, the posed
// constructor's plan, joint anchor and strain maths, and the pile surface
// grid the promotion trigger reads. Node only: Rapier and three-avbd are not
// loaded here (no node_modules); the bench (src/dev/witness) runs them.
// Usage: node tools/witness/handoff.mts

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARM_HALF, HEAD_RADIUS, JOINTS, LEG_HALF, MASS, PARTS, PART_NAMES, TRUNK_HALF,
  anchorSlip, facingYaw, heroSample, jointAnchors, maxPartSpeed, mulQuat, normalizeQuat, partFromRapier,
  poseStrain, posedRagdollPlan, rigidParts, rotateVec, turnAngle, yawQuat, type PartState,
} from '../../src/physics/rapier/ragdollLayout.ts';
import { PileSurface } from '../../src/scenes/witness/pileSurface.ts';
import { LAUNCH_DEFAULTS, PILE_SHAPE, pileHeightAt, planLaunches } from '../../src/scenes/witness/ballistic.ts';
import { PROMOTION_DEFAULTS, minPromoteHeight, promotionTrigger, type HeroPhase, type Quat, type Vec3 } from '../../src/physics/promotion.ts';
import { createRandom } from '../../src/scenes/witness/rng.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const info = (what: string): void => console.log(`info ${what}`);
const dist = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const random = createRandom(12345);
const randomQuat = (): Quat => normalizeQuat([random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5]);
const randomVec = (scale: number): Vec3 => [(random() - 0.5) * 2 * scale, (random() - 0.5) * 2 * scale, (random() - 0.5) * 2 * scale];
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
console.log('# layout mirrors src/physics/avbd/ragdoll.ts');
{
  const src = readFileSync(join(root, 'src', 'physics', 'avbd', 'ragdoll.ts'), 'utf8');
  const vec = (name: string): number[] | null => {
    const m = new RegExp(`export const ${name}: Vec3 = \\[([^\\]]+)\\]`).exec(src);
    return m ? m[1]!.split(',').map(Number) : null;
  };
  const same = (a: readonly number[] | null, b: readonly number[]): boolean => a !== null && a.length === b.length && a.every((v, i) => v === b[i]);
  check(same(vec('TRUNK_HALF'), TRUNK_HALF) && same(vec('ARM_HALF'), ARM_HALF) && same(vec('LEG_HALF'), LEG_HALF), 'half extents match (trunk, arm, leg)');
  check(new RegExp(`export const HEAD_RADIUS = ${HEAD_RADIUS};`).test(src), `head radius ${HEAD_RADIUS} matches`);
  const massText = /const MASS = \{([^}]+)\}/.exec(src)?.[1] ?? '';
  const masses = Object.fromEntries([...massText.matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
  check(JSON.stringify(masses) === JSON.stringify(MASS), `part masses match (${JSON.stringify(masses)})`);
  const partsText = /export const RAGDOLL_PARTS = \[([^\]]+)\]/.exec(src)?.[1] ?? '';
  const parts = [...partsText.matchAll(/'(\w+)'/g)].map((m) => m[1]);
  check(JSON.stringify(parts) === JSON.stringify(PART_NAMES), 'part order matches RAGDOLL_PARTS');
  const bodiesText = /return \{ bodies: \[([^\]]+)\]/.exec(src)?.[1] ?? '';
  check(bodiesText.replace(/\s/g, '') === 'trunk,head,lUpper,lFore,rUpper,rFore,lThigh,lShin,rThigh,rShin', 'Ragdoll.bodies order is trunk, head, then limbs (the order PARTS uses)');
  for (const line of [
    'const shoulderY = TRUNK_HALF[1] * 0.58;', 'const shoulderX = TRUNK_HALF[0] + 0.06;', 'const hipY = -TRUNK_HALF[1] + 0.22;', 'const hipX = 0.17;',
    "solver.addJoint(trunk, head, { kind: 'fixed', anchorA: [0, TRUNK_HALF[1], 0], anchorB: [0, -HEAD_RADIUS, 0] });",
    'limb(trunk, lUpper, [-shoulderX, shoulderY, 0], [0, ARM_HALF[1], 0]),', 'limb(lUpper, lFore, [0, -ARM_HALF[1], 0], [0, ARM_HALF[1], 0]),',
    'limb(trunk, rUpper, [shoulderX, shoulderY, 0], [0, ARM_HALF[1], 0]),', 'limb(rUpper, rFore, [0, -ARM_HALF[1], 0], [0, ARM_HALF[1], 0]),',
    'limb(trunk, lThigh, [-hipX, hipY, 0], [0, LEG_HALF[1], 0]),', 'limb(lThigh, lShin, [0, -LEG_HALF[1], 0], [0, LEG_HALF[1], 0]),',
    'limb(trunk, rThigh, [hipX, hipY, 0], [0, LEG_HALF[1], 0]),', 'limb(rThigh, rShin, [0, -LEG_HALF[1], 0], [0, LEG_HALF[1], 0]),',
    'box(ARM_HALF, [side * shoulderX, shoulderY - ARM_HALF[1], 0], DENSITY.upperArm),', 'box(ARM_HALF, [side * shoulderX, shoulderY - 3 * ARM_HALF[1], 0], DENSITY.forearm),',
    'box(LEG_HALF, [side * hipX, hipY - LEG_HALF[1], 0], DENSITY.thigh),', 'box(LEG_HALF, [side * hipX, hipY - 3 * LEG_HALF[1], 0], DENSITY.shin),',
  ]) check(src.includes(line), `ragdoll.ts still has: ${line}`);

  const volume = PARTS.reduce((s, p) => s + p.mass / p.density, 0);
  check(Math.abs(volume - PILE_SHAPE.bodyVolume) < 5e-4, `body volume ${volume.toFixed(4)} m³ = ballistic.ts's ${PILE_SHAPE.bodyVolume}`);
  const mass = PARTS.reduce((s, p) => s + p.mass, 0);
  check(Math.abs(mass - 8.15) < 1e-9, `total mass ${mass.toFixed(2)} kg`);
  const rest = rigidParts([0, 0, 0], [0, 0, 0, 1]);
  const lowest = Math.min(...rest.map((s, i) => s.position[1] - PARTS[i]!.half[1]));
  check(Math.abs(lowest + LAUNCH_DEFAULTS.launchHeight) < 1e-12, `feet are ${(-lowest).toFixed(2)} m below the trunk centre (ballistic.ts launchHeight)`);
  check(PARTS.filter((p) => p.shape === 'box').length === 9 && PARTS[1]!.shape === 'sphere', '9 boxes and the head sphere');
  check(JOINTS.length === 9 && JOINTS.filter((j) => j.limb).length === 8 && !JOINTS[0]!.limb, '9 joints: a rigid neck and 8 limbs');
}

// ---------------------------------------------------------------------------
console.log('\n# quaternion maths');
{
  let worst = 0;
  for (let k = 0; k < 200; k++) {
    const a = randomQuat(), b = randomQuat(), v = randomVec(3);
    // (a·b) v = a (b v)
    worst = Math.max(worst, dist(rotateVec(mulQuat(a, b), v), rotateVec(a, rotateVec(b, v))));
    // rotation keeps length
    worst = Math.max(worst, Math.abs(Math.hypot(...rotateVec(a, v)) - Math.hypot(...v)));
  }
  check(worst < 1e-12, `composition and length preserved (worst ${worst.toExponential(2)})`);
  check(dist(rotateVec(yawQuat(Math.PI / 2), [0, 0, 1]), [1, 0, 0]) < 1e-12, 'yaw +90° turns +Z to +X');
  check(Math.abs(turnAngle(yawQuat(0.3), yawQuat(1.0)) - 0.7) < 1e-12, 'turn between yaws is their difference');
  const q = randomQuat();
  check(turnAngle(q, [-q[0], -q[1], -q[2], -q[3]]) < 1e-7, 'q and -q are the same turn');
  let facing = 0;
  for (const from of [[20, 1.94, 0], [-3, 1.94, 17], [9, 1.94, -14]] as Vec3[]) {
    const front = rotateVec(yawQuat(facingYaw(from)), [0, 0, 1]);
    const toward: Vec3 = [-from[0], 0, -from[2]];
    const n = Math.hypot(...toward);
    facing = Math.max(facing, dist(front, [toward[0] / n, 0, toward[2] / n]));
  }
  check(facing < 1e-12, 'facingYaw turns the body front (+Z) toward the pile');
  let threw = false;
  try { normalizeQuat([0, 0, 0, 0]); } catch { threw = true; }
  check(threw, 'a zero quaternion is an error, not the identity');
}

// ---------------------------------------------------------------------------
console.log('\n# launch pose: rigid, joints unstrained');
{
  let gap = 0, turn = 0, slip = 0;
  for (let k = 0; k < 100; k++) {
    const parts = rigidParts(randomVec(20), randomQuat(), randomVec(20), randomVec(1.5));
    const s = poseStrain(parts);
    gap = Math.max(gap, s.maxGap);
    turn = Math.max(turn, s.maxTurn);
    slip = Math.max(slip, s.maxSlip);
  }
  check(gap < 1e-12 && turn < 1e-7 && slip < 1e-12, `random rigid poses: anchor gap ${gap.toExponential(1)} m, turn ${turn.toExponential(1)} rad, slip ${slip.toExponential(1)} m/s`);

  // The Bhopal launches as the bench spawns them.
  const launches = planLaunches(489);
  let worstSpeed = 0;
  let worstStrain = 0;
  for (const l of launches) {
    const parts = rigidParts(l.from, yawQuat(facingYaw(l.from)), l.velocity, l.angularVelocity);
    worstSpeed = Math.max(worstSpeed, maxPartSpeed(parts) - l.launchSpeed);
    const s = poseStrain(parts);
    worstStrain = Math.max(worstStrain, s.maxGap, s.maxSlip);
    if (Math.abs(parts[0]!.position[1] - LAUNCH_DEFAULTS.launchHeight) > 1e-12) worstStrain = Infinity;
  }
  check(worstStrain < 1e-12, 'all 489 Bhopal launches start standing with joints unstrained');
  check(worstSpeed <= LAUNCH_DEFAULTS.maxSpin * 2, `tumble adds at most ${worstSpeed.toFixed(2)} m/s at the limb tips over the trunk's launch speed`);
  const tipFastest = Math.max(...launches.map((l) => maxPartSpeed(rigidParts(l.from, yawQuat(facingYaw(l.from)), l.velocity, l.angularVelocity))));
  check(tipFastest < LAUNCH_DEFAULTS.rapierSpeedCap, `fastest part at launch ${tipFastest.toFixed(1)} m/s, under Rapier's ${LAUNCH_DEFAULTS.rapierSpeedCap} m/s cap`);
}

// ---------------------------------------------------------------------------
console.log('\n# Rapier → pile state mapping');
{
  const p = partFromRapier({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0, w: 2 }, { x: 4, y: 5, z: 6 }, { x: 7, y: 8, z: 9 });
  check(p.position.join() === '1,2,3' && p.velocity.join() === '4,5,6' && p.angularVelocity.join() === '7,8,9', 'translation, linvel and angvel copy across unchanged (same frame, same units)');
  check(p.rotation.join() === '0,0,0,1', 'rotation copies as [x, y, z, w], normalized');
  let threw = false;
  try { partFromRapier({ x: Number.NaN, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }); } catch { threw = true; }
  check(threw, 'a NaN from Rapier is refused before it reaches the pile');

  const parts = rigidParts([2, 9, -1], yawQuat(0.4), [3, -12, 1], [0.5, 0, -0.2]);
  const sample = heroSample(parts, 4.5, false);
  check(sample.position === parts[0]!.position && sample.velocity === parts[0]!.velocity && sample.timeS === 4.5, 'the promotion sample is the trunk (part 0)');
  threw = false;
  try { heroSample(parts.slice(0, 9), 0, false); } catch { threw = true; }
  check(threw, 'a hero missing a part is an error');

  // Posed plan: every part keeps its own state; joints as addRagdoll makes them.
  const plan = posedRagdollPlan(parts, 'plastic', 40);
  check(plan.bodies.length === 10 && plan.bodies.every((b, i) => b.part === PARTS[i]), 'plan bodies in PART order (trunk, head, limbs: added contiguously)');
  let copied = 0;
  plan.bodies.forEach((b, i) => {
    const s = parts[i]!;
    if (dist(b.position, s.position) === 0 && dist(b.velocity, s.velocity) === 0 && dist(b.angularVelocity, s.angularVelocity) === 0 && turnAngle(b.rotation, s.rotation) < 1e-7 && b.position !== s.position) copied++;
  });
  check(copied === 10, 'each pile part takes its own Rapier pose, velocity and spin (copied, not aliased)');
  check(plan.joints[0]!.kind === 'fixed' && plan.joints[0]!.yieldForce === undefined, 'the neck is rigid (fixed, no yield)');
  check(plan.joints.slice(1).every((j) => j.kind === 'fixed' && j.yieldForce === 40), 'the 8 limbs are plastic fixed joints at the yield force');
  check(plan.joints.every((j, i) => j.a === JOINTS[i]!.a && j.b === JOINTS[i]!.b && j.anchorA === JOINTS[i]!.anchorA && j.anchorB === JOINTS[i]!.anchorB), 'joint pairs and anchors are the layout\'s, in ragdoll.ts order');
  const ball = posedRagdollPlan(parts, 'ball', 40);
  check(ball.joints[0]!.kind === 'fixed' && ball.joints.slice(1).every((j) => j.kind === 'ball' && j.yieldForce === undefined), "joints 'ball': free limbs, rigid neck");
}

// ---------------------------------------------------------------------------
console.log('\n# posed-ragdoll joint anchor maths');
{
  // A forearm swung 30° about its elbow (a 'ball' hero mid-flight): the elbow stays joined, the turn is 30°.
  const parts = rigidParts([0, 8, 0], yawQuat(1.1), [0, 0, 0], [0, 0, 0]);
  const elbow = JOINTS[2]!;
  const [anchor] = jointAnchors(parts, elbow);
  const bend = mulQuat([Math.sin(15 * DEG), 0, 0, Math.cos(15 * DEG)], parts[3]!.rotation);
  // The forearm centre hangs from the elbow by its half-length, along the forearm's own -Y.
  const hang = (q: Quat): Vec3 => {
    const d = rotateVec(q, [0, -elbow.anchorB[1], 0]);
    return [anchor[0] + d[0], anchor[1] + d[1], anchor[2] + d[2]];
  };
  check(dist(hang(parts[3]!.rotation), parts[3]!.position) < 1e-12, 'forearm centre sits one half-length below the elbow anchor');
  const swung: PartState[] = parts.map((p, i) => (i === 3 ? { ...p, rotation: bend, position: hang(bend) } : p));
  const s = poseStrain(swung);
  check(s.maxGap < 1e-12, `swung about the elbow: anchors still meet (${s.maxGap.toExponential(1)} m)`);
  check(Math.abs(s.maxTurn - 30 * DEG) < 1e-9, `turn the pile's identity-rest joint would pull back: ${(s.maxTurn / DEG).toFixed(3)}°`);
  // A stretched joint (Rapier solver error) shows as a gap.
  const stretched: PartState[] = parts.map((p, i) => (i === 7 ? { ...p, position: [p.position[0], p.position[1] - 0.02, p.position[2]] } : p));
  check(Math.abs(poseStrain(stretched).maxGap - 0.02) < 1e-12, 'a 2 cm knee stretch reads as a 2 cm gap');
  // Spinning rigidly: zero slip; a limb with its own spin slips.
  const spinning = rigidParts([0, 8, 0], randomQuat(), [1, 2, 3], [0.8, -0.4, 1.2]);
  check(JOINTS.every((j) => anchorSlip(spinning, j) < 1e-12), 'a rigidly tumbling body: every anchor moves the same on both sides');
  // Upright, the elbow anchor is straight up the forearm (+Y), so extra spin about x moves it at 2 × half-length.
  const upright = rigidParts([0, 8, 0], [0, 0, 0, 1], [1, 2, 3], [0.8, -0.4, 1.2]);
  const flail: PartState[] = upright.map((p, i) => (i === 5 ? { ...p, angularVelocity: [p.angularVelocity[0] + 2, p.angularVelocity[1], p.angularVelocity[2]] } : p));
  const slip = anchorSlip(flail, JOINTS[4]!);
  check(Math.abs(slip - 2 * ARM_HALF[1]) < 1e-9, `upright forearm spinning 2 rad/s faster about x: elbow slip ${slip.toFixed(3)} m/s = 2 × half-length`);
}

// ---------------------------------------------------------------------------
console.log('\n# pile surface grid');
{
  const g = new PileSurface(0.5, 48);
  check(g.heightNear(0, 0) === 0 && g.heightNear(30, -20) === 0, 'empty: bare ground (0)');
  g.add(2, 1.2, -3, 0.76);
  check(Math.abs(g.heightNear(2, -3, 0) - 1.96) < 1e-6, 'a part raises its cell to centre + bound');
  check(Math.abs(g.heightNear(3.4, -3, 1.5) - 1.96) < 1e-6, 'a query disc reaching it sees it');
  check(g.heightNear(5.5, -3, 1.5) === 0, 'a query disc well clear of it does not');
  g.add(2, 0.5, -3, 0.2);
  check(Math.abs(g.heightNear(2, -3, 0) - 1.96) < 1e-6, 'a lower part under a higher one keeps the top');
  g.add(100, 9, 0, 0.5);
  check(g.heightNear(47.9, 0, 1) === 0 && g.count === 2, 'a body off the grid is ignored, not clamped onto the edge');
  g.clear();
  check(g.heightNear(2, -3, 1) === 0 && g.count === 0, 'clear resets to ground');

  // Errs high: a bound always covers the part's real top, at any rotation.
  let low = 0;
  for (let k = 0; k < 200; k++) {
    const parts = rigidParts(randomVec(10).map((v, i) => (i === 1 ? Math.abs(v) + 2 : v)) as Vec3, randomQuat());
    const s = new PileSurface();
    parts.forEach((p, i) => s.add(p.position[0], p.position[1], p.position[2], PARTS[i]!.bound));
    // The highest box corner / sphere top of every part.
    parts.forEach((p, i) => {
      const part = PARTS[i]!;
      const corners: Vec3[] = part.shape === 'sphere' ? [[0, part.radius, 0]] : [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Vec3 => [x * part.half[0], y * part.half[1], z * part.half[2]])));
      for (const c of corners) {
        const w = rotateVec(p.rotation, c);
        const top = p.position[1] + (part.shape === 'sphere' ? part.radius : w[1]);
        low = Math.max(low, top - s.heightNear(p.position[0] + (part.shape === 'sphere' ? 0 : w[0]), p.position[2] + (part.shape === 'sphere' ? 0 : w[2]), 0));
      }
    });
  }
  check(low <= 1e-6, `the grid never sits below a part's real top (worst ${low.toExponential(1)} m)`);

  // A pile taller than the cone: the trigger reads the higher surface and hands off earlier.
  const flying: Extract<HeroPhase, { kind: 'flight' }> = { kind: 'flight', dueS: 0, launchedS: 0, plannedFlightS: 3.5 };
  const n = 100;
  const cone = pileHeightAt(0, n);
  const real = new PileSurface();
  real.add(0, cone + 1.5, 0, 0.76);
  const y = cone + PROMOTION_DEFAULTS.promoteHeight + 1;
  const sample = { timeS: 2, position: [0.3, y, 0.2] as Vec3, rotation: [0, 0, 0, 1] as Quat, velocity: [0, -12, 0] as Vec3, angularVelocity: [0, 0, 0] as Vec3, contact: false };
  const surface = Math.max(cone, real.heightNear(0.3, 0.2));
  check(promotionTrigger(flying, sample, cone) === null && promotionTrigger(flying, sample, surface) === 'near-pile',
    `trunk ${(y - cone).toFixed(2)} m over the cone, ${(y - surface).toFixed(2)} m over the real top: the grid hands it off`);
  const floor = minPromoteHeight(LAUNCH_DEFAULTS.maxLandingSpeed, LAUNCH_DEFAULTS.launchHeight);
  info(`promoteHeight ${PROMOTION_DEFAULTS.promoteHeight} m vs safe floor ${floor.toFixed(2)} m: ${(PROMOTION_DEFAULTS.promoteHeight - floor).toFixed(2)} m margin for the grid's 30-step lag`);
}

if (failures > 0) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nhandoff logic verified');
