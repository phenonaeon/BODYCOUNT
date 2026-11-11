// Hero body (M2 draft) logic test: the procedural mesh, its skinning to the 10
// physics parts, per-person variation and the pose maths, with no browser.
// Usage: node tools/body/body.mts

import {
  ARM_HALF, BODIES_PER_RAGDOLL, HEAD_RADIUS, LEG_HALF, LIMB_JOINTS, NECK_JOINT, PART_OFFSETS, RAGDOLL_PARTS, TRUNK_HALF,
  type V3,
} from '../../src/physics/avbd/ragdollShape.ts';
import { PART, buildBodyGeometry, jointBetween, type BodyGeometryData } from '../../src/render/body/bodyGeometry.ts';
import { KEY_POSES, PART_PARENT, euler, posePerson, qrotate, restPoses, skinPositions } from '../../src/render/body/bodyPose.ts';
import {
  BODY_VARIANTS, HAIR_STYLES, HEIGHT_RANGE, TOP_STYLES, ZONE, ZONE_COUNT, personFromSeed, personWithVariant, variantShape,
} from '../../src/render/body/bodyVariation.ts';

let failures = 0;
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures++;
};
const info = (what: string): void => console.log(`info ${what}`);
const f = (x: number, d = 3): string => x.toFixed(d);

const shapes = Array.from({ length: BODY_VARIANTS }, (_, v) => variantShape(v));
const bodies: BodyGeometryData[] = shapes.map((s) => buildBodyGeometry(s));
const vertex = (g: BodyGeometryData, i: number): V3 => [g.position[3 * i] ?? NaN, g.position[3 * i + 1] ?? NaN, g.position[3 * i + 2] ?? NaN];

// ---------------------------------------------------------------------------
console.log('\n# triangle budget (todo M2: ~2k tris)');
{
  const tris = bodies.map((g) => g.triangleCount);
  const mean = tris.reduce((a, b) => a + b, 0) / tris.length;
  check(Math.min(...tris) >= 1500 && Math.max(...tris) <= 2500, `every variant within 1500..2500 triangles (min ${Math.min(...tris)}, max ${Math.max(...tris)})`);
  check(Math.abs(mean - 2000) <= 250, `mean ${f(mean, 0)} triangles is within 250 of 2000`);
  check(bodies.every((g) => g.vertexCount < 65536 && g.index.length === g.triangleCount * 3), 'indices are Uint16 and three per triangle');
  info(`vertices ${Math.min(...bodies.map((g) => g.vertexCount))}..${Math.max(...bodies.map((g) => g.vertexCount))}`);
  const g0 = bodies[0];
  if (g0) info(`variant 0 pieces: ${g0.pieces.map((p) => `${p.name} ${p.triangleCount}`).join(', ')}`);
}

// ---------------------------------------------------------------------------
console.log('\n# mesh integrity');
{
  let degenerate = 0;
  let badIndex = 0;
  let minArea = Infinity;
  let openEdges = 0;
  let misWound = 0;
  let inward = 0;
  let closedPieces = 0;
  let badNormal = 0;
  let mixedZone = 0;
  let nan = 0;
  for (const g of bodies) {
    for (const x of g.position) if (!Number.isFinite(x)) nan++;
    for (let i = 0; i < g.vertexCount; i++) {
      const l = Math.hypot(g.normal[3 * i] ?? 0, g.normal[3 * i + 1] ?? 0, g.normal[3 * i + 2] ?? 0);
      if (Math.abs(l - 1) > 1e-3) badNormal++;
    }
    for (const piece of g.pieces) {
      const edges = new Map<string, number>();
      /** Directed edges: +1 one way, -1 the other. A consistently wound closed surface sums to 0. */
      const directed = new Map<string, number>();
      const key = (i: number): string => vertex(g, i).map((c) => Math.round(c * 1e5)).join(',');
      let volume = 0;
      for (let t = piece.firstTriangle; t < piece.firstTriangle + piece.triangleCount; t++) {
        const ids = [g.index[3 * t] ?? -1, g.index[3 * t + 1] ?? -1, g.index[3 * t + 2] ?? -1];
        if (ids.some((i) => i < 0 || i >= g.vertexCount)) { badIndex++; continue; }
        const [a, b, c] = ids.map((i) => vertex(g, i)) as [V3, V3, V3];
        const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const area = Math.hypot(n[0], n[1], n[2]) / 2;
        minArea = Math.min(minArea, area);
        if (area < 1e-7) degenerate++;
        volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
        const zones = ids.map((i) => g.zone[i]);
        if (zones.some((z) => z !== piece.zone)) mixedZone++;
        const keys = ids.map(key);
        for (let k = 0; k < 3; k++) {
          const p = keys[k] ?? '';
          const q = keys[(k + 1) % 3] ?? '';
          const e = p < q ? `${p}|${q}` : `${q}|${p}`;
          edges.set(e, (edges.get(e) ?? 0) + 1);
          directed.set(e, (directed.get(e) ?? 0) + (p < q ? 1 : -1));
        }
      }
      if (piece.closed) {
        closedPieces++;
        for (const count of edges.values()) if (count !== 2) openEdges++;
        for (const sum of directed.values()) if (sum !== 0) misWound++;
        if (volume <= 0) inward++;
      }
    }
  }
  check(nan === 0, 'every position is finite');
  check(badIndex === 0, 'every index is in range');
  check(degenerate === 0, `no degenerate triangles (smallest area ${minArea.toExponential(2)} m²)`);
  check(openEdges === 0, `every closed piece is watertight once welded (${closedPieces} pieces, ${openEdges} open edges)`);
  check(misWound === 0, `every closed piece is wound consistently: no face turned inside out (${misWound} edges disagree)`);
  check(inward === 0, 'every closed piece faces outward (positive volume)');
  check(badNormal === 0, 'every normal is unit length');
  check(mixedZone === 0, 'palette zone is constant over every triangle');
  const zonesUsed = new Set<number>();
  for (const g of bodies) for (const z of g.zone) zonesUsed.add(z);
  check([...zonesUsed].every((z) => Number.isInteger(z) && z >= 0 && z < ZONE_COUNT), `zones are 0..${ZONE_COUNT - 1}`);
  check([ZONE.skin, ZONE.top, ZONE.bottom, ZONE.hair].every((z) => zonesUsed.has(z)), 'skin, top, bottom and hair zones all appear');
}

// ---------------------------------------------------------------------------
console.log('\n# skinning to the 10 physics parts');
/** Parts joined by a ragdoll joint (plus the two thighs: a skirt hangs across both). */
const adjacent = new Set<string>([`${PART.thighL}|${PART.thighR}`]);
for (const j of [NECK_JOINT, ...LIMB_JOINTS]) adjacent.add(`${Math.min(j.a, j.b)}|${Math.max(j.a, j.b)}`);
{
  let badPart = 0;
  let badWeight = 0;
  let badPair = 0;
  let badLocal = 0;
  let badArm = 0;
  let blended = 0;
  let total = 0;
  const usedParts = new Set<number>();
  for (const g of bodies) {
    for (let i = 0; i < g.vertexCount; i++) {
      total++;
      const a = g.skinPart[2 * i] ?? -1;
      const b = g.skinPart[2 * i + 1] ?? -1;
      const w = g.skinWeight[i] ?? NaN;
      if (![a, b].every((p) => Number.isInteger(p) && p >= 0 && p < BODIES_PER_RAGDOLL)) { badPart++; continue; }
      usedParts.add(a);
      usedParts.add(b);
      // Two weights, w and 1 - w: they sum to 1 when w is in [0, 1].
      if (!(w >= 0 && w <= 1) || Math.abs(w + (1 - w) - 1) > 1e-6 || (a === b && w !== 1)) badWeight++;
      if (a !== b) {
        blended++;
        if (!adjacent.has(`${Math.min(a, b)}|${Math.max(a, b)}`)) badPair++;
      }
      const p = vertex(g, i);
      const oa = PART_OFFSETS[a] ?? [NaN, NaN, NaN];
      const ob = PART_OFFSETS[b] ?? [NaN, NaN, NaN];
      for (let k = 0; k < 3; k++) {
        if (Math.abs((g.skinLocalA[3 * i + k] ?? NaN) - ((p[k] ?? 0) - (oa[k] ?? 0))) > 1e-6) badLocal++;
        if (Math.abs((g.skinLocalB[3 * i + k] ?? NaN) - ((p[k] ?? 0) - (ob[k] ?? 0))) > 1e-6) badLocal++;
      }
      const pivot = a === b ? null : jointBetween(a, b);
      for (let k = 0; k < 3; k++) {
        const want = pivot ? (p[k] ?? 0) - (pivot[k] ?? 0) : 0;
        if (Math.abs((g.skinArm[3 * i + k] ?? NaN) - want) > 1e-6) badArm++;
      }
    }
  }
  check(badPart === 0, 'every vertex names two valid parts (0..9)');
  check(badWeight === 0, 'weights lie in [0, 1] and sum to 1; rigid vertices carry weight 1');
  check(badPair === 0, 'blended vertices span two parts joined by a ragdoll joint');
  check(badLocal === 0, 'part-local offsets equal rest position minus the part\'s rest centre');
  check(badArm === 0, 'joint arms equal rest position minus the joint between the two parts (zero when rigid)');
  check(usedParts.size === BODIES_PER_RAGDOLL, `all ${BODIES_PER_RAGDOLL} parts carry vertices`);
  info(`${f((100 * blended) / total, 1)}% of vertices are blended across a joint`);
}

// ---------------------------------------------------------------------------
console.log('\n# render body against the physics part shapes');
{
  // How far a vertex lies outside the collision shape of the part that carries most of it.
  const TOLERANCE = 0.1;
  const half = (part: number): V3 => (part === PART.trunk ? TRUNK_HALF : part >= PART.thighL ? LEG_HALF : ARM_HALF);
  const worst = new Array<number>(BODIES_PER_RAGDOLL).fill(0);
  const fill = new Array<number>(BODIES_PER_RAGDOLL).fill(0);
  let worstPiece = '';
  let worstAll = 0;
  for (const g of bodies) {
    const pieceOf = new Array<string>(g.vertexCount).fill('');
    for (const piece of g.pieces) {
      for (let t = piece.firstTriangle; t < piece.firstTriangle + piece.triangleCount; t++) {
        for (let k = 0; k < 3; k++) pieceOf[g.index[3 * t + k] ?? 0] = piece.name;
      }
    }
    for (let i = 0; i < g.vertexCount; i++) {
      const w = g.skinWeight[i] ?? 1;
      const useA = w >= 0.5;
      const part = (useA ? g.skinPart[2 * i] : g.skinPart[2 * i + 1]) ?? 0;
      const local = useA ? g.skinLocalA : g.skinLocalB;
      const l: V3 = [local[3 * i] ?? 0, local[3 * i + 1] ?? 0, local[3 * i + 2] ?? 0];
      let over: number;
      if (part === PART.head) {
        const r = Math.hypot(l[0], l[1], l[2]);
        over = r - HEAD_RADIUS;
        fill[part] = Math.max(fill[part] ?? 0, r / HEAD_RADIUS);
      } else {
        const h = half(part);
        over = Math.max(Math.abs(l[0]) - h[0], Math.abs(l[1]) - h[1], Math.abs(l[2]) - h[2]);
        fill[part] = Math.max(fill[part] ?? 0, Math.abs(l[1]) / h[1]);
      }
      if (over > (worst[part] ?? 0)) worst[part] = over;
      if (over > worstAll) { worstAll = over; worstPiece = pieceOf[i] ?? ''; }
    }
  }
  RAGDOLL_PARTS.forEach((name, k) => info(`${name.padEnd(13)} overflow ${f(worst[k] ?? 0)} m, reach ${f((fill[k] ?? 0) * 100, 0)}% of the shape`));
  check(worstAll <= TOLERANCE, `no vertex lies more than ${TOLERANCE} m outside its part's collision shape (worst ${f(worstAll)} m, in ${worstPiece})`);
  check(fill.every((x) => x >= 0.85), 'every part\'s mesh reaches at least 85% of its collision shape (no shrunken limbs)');
  // Head to sole, against the ragdoll's own extent.
  const g0 = bodies[0];
  if (g0) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < g0.vertexCount; i++) { lo = Math.min(lo, vertex(g0, i)[1]); hi = Math.max(hi, vertex(g0, i)[1]); }
    const ragdollTop = (PART_OFFSETS[PART.head]?.[1] ?? 0) + HEAD_RADIUS;
    const ragdollBottom = (PART_OFFSETS[PART.shinL]?.[1] ?? 0) - LEG_HALF[1];
    info(`mesh spans y ${f(lo)}..${f(hi)} (${f(hi - lo)} m); ragdoll ${f(ragdollBottom)}..${f(ragdollTop)} (${f(ragdollTop - ragdollBottom)} m)`);
    check(Math.abs(lo - ragdollBottom) < 0.03 && Math.abs(hi - ragdollTop) < 0.12, 'soles sit on the ragdoll\'s feet; the crown is within 0.12 m of the head sphere\'s top');
  }
}

// ---------------------------------------------------------------------------
console.log('\n# determinism');
{
  const same = (a: BodyGeometryData, b: BodyGeometryData): boolean =>
    a.vertexCount === b.vertexCount && a.triangleCount === b.triangleCount
    && a.position.every((x, i) => x === b.position[i]) && a.index.every((x, i) => x === b.index[i])
    && a.skinPart.every((x, i) => x === b.skinPart[i]) && a.skinWeight.every((x, i) => x === b.skinWeight[i])
    && a.zone.every((x, i) => x === b.zone[i]) && a.normal.every((x, i) => x === b.normal[i]);
  check(shapes.every((s, v) => { const g = bodies[v]; return g !== undefined && same(g, buildBodyGeometry(variantShape(v))) && JSON.stringify(s) === JSON.stringify(variantShape(v)); }),
    'the same variant builds the same shape and the same arrays');
  const seeds = [1, 2, 3, 77, 1984, 123456789];
  check(seeds.every((s) => JSON.stringify(personFromSeed(s)) === JSON.stringify(personFromSeed(s))), 'the same seed gives the same person');
  const people = new Set(seeds.map((s) => JSON.stringify({ ...personFromSeed(s), seed: 0 })));
  check(people.size === seeds.length, 'different seeds give different people');
}

// ---------------------------------------------------------------------------
console.log('\n# variation (research §3: vary head and upper torso; colour masks clones)');
{
  const N = 4000;
  const people = Array.from({ length: N }, (_, i) => personFromSeed(i + 1));
  const scales = people.map((p) => p.scale);
  check(scales.every((s) => s >= HEIGHT_RANGE[0] && s <= HEIGHT_RANGE[1]), `height scale stays within ${HEIGHT_RANGE[0]}..${HEIGHT_RANGE[1]}`);
  check(Math.min(...scales) < 0.93 && Math.max(...scales) > 1.07, `height uses the range (${f(Math.min(...scales))}..${f(Math.max(...scales))} over ${N} people)`);
  const variantCounts = new Array<number>(BODY_VARIANTS).fill(0);
  for (const p of people) variantCounts[p.variant] = (variantCounts[p.variant] ?? 0) + 1;
  check(variantCounts.every((c) => c > (N / BODY_VARIANTS) * 0.7), `all ${BODY_VARIANTS} variants are drawn about evenly (min ${Math.min(...variantCounts)}, max ${Math.max(...variantCounts)})`);
  const palettes = new Set(people.map((p) => p.palette.join(',')));
  check(palettes.size > N * 0.5, `${palettes.size} distinct palettes over ${N} people`);
  check(people.every((p) => p.palette.length === ZONE_COUNT), `every palette has ${ZONE_COUNT} zone colours`);
  const hairs = new Set(shapes.map((s) => s.hair));
  const tops = new Set(shapes.map((s) => s.top));
  check(hairs.size === HAIR_STYLES.length, `the ${BODY_VARIANTS} variants cover every hair style (${[...hairs].join(', ')})`);
  check(tops.size === TOP_STYLES.length, `the variants cover every top (${[...tops].join(', ')})`);
  const spread = (pick: (s: (typeof shapes)[number]) => number): number => Math.max(...shapes.map(pick)) - Math.min(...shapes.map(pick));
  check(spread((s) => s.shoulder) > 0.12 && spread((s) => s.chest) > 0.1 && spread((s) => s.headWidth) > 0.06 && spread((s) => s.jaw) > 0.15,
    `upper-body spread: shoulder ${f(spread((s) => s.shoulder), 2)}, chest ${f(spread((s) => s.chest), 2)}, head width ${f(spread((s) => s.headWidth), 2)}, jaw ${f(spread((s) => s.jaw), 2)}`);
  // No two variants are the same mesh: compare front silhouettes (x extent per height band, head and torso only).
  const profile = (g: BodyGeometryData): number[] => {
    const bands = new Array<number>(24).fill(0);
    for (let i = 0; i < g.vertexCount; i++) {
      const [x, y] = vertex(g, i);
      if (y < -0.3) continue;
      const band = Math.min(23, Math.floor(((y + 0.3) / 1.45) * 24));
      bands[band] = Math.max(bands[band] ?? 0, Math.abs(x));
    }
    return bands;
  };
  const profiles = bodies.map(profile);
  let closest = Infinity;
  for (let a = 0; a < profiles.length; a++) {
    for (let b = a + 1; b < profiles.length; b++) {
      const pa = profiles[a] ?? [];
      const pb = profiles[b] ?? [];
      closest = Math.min(closest, Math.max(...pa.map((x, i) => Math.abs(x - (pb[i] ?? 0)))));
    }
  }
  check(closest > 0.004, `no two variants share an upper-body silhouette (closest pair differs by ${f(closest * 1000, 1)} mm at its widest)`);
}

// ---------------------------------------------------------------------------
console.log('\n# pose maths (forward kinematics and the CPU skin the shader mirrors)');
{
  const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const root: V3 = [3, 1.5, -2];
  for (const scale of [1, 0.9, 1.1]) {
    const fk = posePerson(root, [0, 0, 0, 1], [], scale);
    const rest = restPoses(root, scale);
    const err = Math.max(...fk.position.map((p, k) => dist(p, rest.position[k] ?? [NaN, NaN, NaN])));
    check(err < 1e-9, `no joint turns reproduces the ragdoll's rest offsets at scale ${scale} (${err.toExponential(1)} m)`);
  }
  const joints = [NECK_JOINT, ...LIMB_JOINTS];
  let worstGap = 0;
  for (const key of KEY_POSES) {
    const scale = 1.07;
    const poses = posePerson(root, key.rotation, key.turns, scale);
    for (const j of joints) {
      const pa = poses.position[j.a];
      const pb = poses.position[j.b];
      const ra = poses.rotation[j.a];
      const rb = poses.rotation[j.b];
      if (!pa || !pb || !ra || !rb) { worstGap = Infinity; continue; }
      const wa = qrotate(ra, [j.anchorA[0] * scale, j.anchorA[1] * scale, j.anchorA[2] * scale]);
      const wb = qrotate(rb, [j.anchorB[0] * scale, j.anchorB[1] * scale, j.anchorB[2] * scale]);
      worstGap = Math.max(worstGap, dist([pa[0] + wa[0], pa[1] + wa[1], pa[2] + wa[2]], [pb[0] + wb[0], pb[1] + wb[1], pb[2] + wb[2]]));
    }
  }
  check(worstGap < 1e-9, `joint anchors coincide in every key pose (${KEY_POSES.map((k) => k.name).join(', ')}): ${worstGap.toExponential(1)} m`);
  check(PART_PARENT.length === BODIES_PER_RAGDOLL && joints.every((j) => PART_PARENT[j.b] === j.a), 'the pose tree is the ragdoll\'s joint list');

  const g = bodies[1];
  const person = personWithVariant(5, 1);
  if (g) {
    const scale = person.scale;
    const atRest = skinPositions(g, restPoses(root, scale), scale);
    let restErr = 0;
    for (let i = 0; i < g.vertexCount; i++) {
      const p = vertex(g, i);
      restErr = Math.max(restErr, dist([atRest[3 * i] ?? NaN, atRest[3 * i + 1] ?? NaN, atRest[3 * i + 2] ?? NaN], [root[0] + p[0] * scale, root[1] + p[1] * scale, root[2] + p[2] * scale]));
    }
    check(restErr < 1e-5, `skinned at rest, the mesh is its rest shape scaled (${restErr.toExponential(1)} m)`);

    // A rigid transform of the whole body moves every vertex rigidly.
    const turn = euler(31, -62, 118);
    const moved = skinPositions(g, posePerson(root, turn, [], scale), scale);
    let rigidErr = 0;
    for (let i = 0; i < g.vertexCount; i++) {
      const p = vertex(g, i);
      const r = qrotate(turn, [p[0] * scale, p[1] * scale, p[2] * scale]);
      rigidErr = Math.max(rigidErr, dist([moved[3 * i] ?? NaN, moved[3 * i + 1] ?? NaN, moved[3 * i + 2] ?? NaN], [root[0] + r[0], root[1] + r[1], root[2] + r[2]]));
    }
    check(rigidErr < 1e-5, `turning the whole ragdoll turns the mesh rigidly (${rigidErr.toExponential(1)} m)`);

    // Bent: rigid vertices keep their place in their part; nothing tears open.
    for (const key of KEY_POSES) {
      const poses = posePerson(root, key.rotation, key.turns, scale);
      const bent = skinPositions(g, poses, scale);
      let rigidDrift = 0;
      let jointDrift = 0;
      let stretch = 0;
      let finite = true;
      for (let i = 0; i < g.vertexCount; i++) {
        const b: V3 = [bent[3 * i] ?? NaN, bent[3 * i + 1] ?? NaN, bent[3 * i + 2] ?? NaN];
        if (!b.every(Number.isFinite)) finite = false;
        if ((g.skinPart[2 * i] ?? 0) === (g.skinPart[2 * i + 1] ?? 0)) {
          const part = g.skinPart[2 * i] ?? 0;
          const centre = poses.position[part] ?? [NaN, NaN, NaN];
          const local = Math.hypot(g.skinLocalA[3 * i] ?? 0, g.skinLocalA[3 * i + 1] ?? 0, g.skinLocalA[3 * i + 2] ?? 0) * scale;
          rigidDrift = Math.max(rigidDrift, Math.abs(dist(b, centre) - local));
        } else {
          // Blended across a joint: the vertex stays at its rest distance from the joint (no pinch).
          const pa = g.skinPart[2 * i] ?? 0;
          const pb = g.skinPart[2 * i + 1] ?? 0;
          const j = joints.find((x) => (x.a === pa && x.b === pb) || (x.a === pb && x.b === pa));
          const pj = j ? poses.position[j.a] : undefined;
          const rj = j ? poses.rotation[j.a] : undefined;
          if (j && pj && rj) {
            const anchor = qrotate(rj, [j.anchorA[0] * scale, j.anchorA[1] * scale, j.anchorA[2] * scale]);
            const arm = Math.hypot(g.skinArm[3 * i] ?? 0, g.skinArm[3 * i + 1] ?? 0, g.skinArm[3 * i + 2] ?? 0) * scale;
            jointDrift = Math.max(jointDrift, Math.abs(dist(b, [pj[0] + anchor[0], pj[1] + anchor[1], pj[2] + anchor[2]]) - arm));
          }
        }
      }
      for (let t = 0; t < g.triangleCount; t++) {
        for (let k = 0; k < 3; k++) {
          const i = g.index[3 * t + k] ?? 0;
          const j = g.index[3 * t + ((k + 1) % 3)] ?? 0;
          const restLen = dist(vertex(g, i), vertex(g, j)) * scale;
          const bentLen = dist([bent[3 * i] ?? 0, bent[3 * i + 1] ?? 0, bent[3 * i + 2] ?? 0], [bent[3 * j] ?? 0, bent[3 * j + 1] ?? 0, bent[3 * j + 2] ?? 0]);
          stretch = Math.max(stretch, bentLen - restLen);
        }
      }
      check(finite && rigidDrift < 1e-5, `${key.name}: finite; rigid vertices stay put in their part (${rigidDrift.toExponential(1)} m)`);
      check(jointDrift < 1e-5, `${key.name}: vertices blended across a joint keep their distance from it, so bends do not pinch (${jointDrift.toExponential(1)} m)`);
      check(stretch < 0.25, `${key.name}: no edge stretches more than 0.25 m across a joint (worst ${f(stretch)} m)`);
    }
  }
}

console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
