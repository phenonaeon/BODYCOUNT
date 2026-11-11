// The M2 hero body mesh (first draft): a procedural adult human, ~2k triangles,
// rigidly skinned to the 10 physics parts of the ragdoll (ragdollShape.ts).
// Pure (no three import): tools/body/body.mts node-tests exactly this code.
//
// Construction: every piece is a loft of cross-section rings (superellipses with a
// front/back asymmetry and optional radial bumps) along y (limbs, torso, head) or
// z (feet), closed at both ends. Pieces overlap rather than weld: a sleeve or a
// trouser leg is its own loft over the limb, ending in a hard cap (a hem), so the
// screen-space ink pass (src/render/ink.ts) draws hems, collars and hairlines from
// normal creases, the way a cel drawing marks a costume boundary. Smooth caps are
// used where an end must read round (crown, fingertips, toes, the deltoid).
//
// Rest pose is the ragdoll's upright pose: trunk centre at the origin, every part
// at PART_OFFSETS with identity rotation, facing +z, left = -x (RAGDOLL_PARTS).
// Each vertex carries two part indices and the first one's weight; a part's
// transform moves the vertex by its offset from that part's rest centre
// (skinLocalA/B), so the solver's part poses drive the mesh with no bind matrices.
// A vertex blended across a joint turns about that joint by the blend of the two
// rotations (skinArm is its rest offset from the joint): a bend keeps its radius,
// where blending the two positions would pinch an elbow flat at D-019's angles.
// Scale: the physics ragdoll is ~3.0 m head to toe (webphysics sizes); the mesh is
// built to fill those boxes so render and physics agree.

import { ARM_HALF, LEG_HALF, LIMB_JOINTS, NECK_JOINT, PART_OFFSETS, type JointSpec, type V3 } from '../../physics/avbd/ragdollShape.ts';
import { ZONE, type BodyShape } from './bodyVariation.ts';

/** Part indices, RAGDOLL_PARTS order (left = -x). */
export const PART = {
  trunk: 0, head: 1,
  upperArmL: 2, forearmL: 3, upperArmR: 4, forearmR: 5,
  thighL: 6, shinL: 7, thighR: 8, shinR: 9,
} as const;

export interface BodyPiece {
  name: string;
  zone: number;
  firstTriangle: number;
  triangleCount: number;
  /** A closed surface (every edge shared by two of its triangles, once welded). */
  closed: boolean;
}

export interface BodyGeometryData {
  vertexCount: number;
  triangleCount: number;
  /** Rest position, body frame (trunk centre at origin), unit scale. */
  position: Float32Array;
  normal: Float32Array;
  /** Part A and part B per vertex (RAGDOLL_PARTS indices, stored as floats for vertex attributes). */
  skinPart: Float32Array;
  /** Weight of part A; part B gets 1 - it. Rigid vertices have A = B and weight 1. */
  skinWeight: Float32Array;
  /** Rest offset from part A's / part B's rest centre (rest rotations are identity). */
  skinLocalA: Float32Array;
  skinLocalB: Float32Array;
  /**
   * Rest offset from the joint between part A and part B; zero for rigid vertices
   * and for a pair with no joint (a skirt across both thighs), which blends positions.
   */
  skinArm: Float32Array;
  /** Palette zone per vertex (ZONE). Constant over every triangle. */
  zone: Float32Array;
  index: Uint16Array;
  pieces: BodyPiece[];
}

// ---------------------------------------------------------------------------
// Landmarks, all from the physics ragdoll.

const at = <T>(list: readonly T[], i: number): T => {
  const v = list[i];
  if (v === undefined) throw new Error(`bodyGeometry: index ${i} out of range`);
  return v;
};
const joint = (i: number): JointSpec => at(LIMB_JOINTS, i);
const offset = (part: number): V3 => at(PART_OFFSETS, part);

const SHOULDER_X = -joint(0).anchorA[0];
const SHOULDER_Y = joint(0).anchorA[1];
const ELBOW_Y = offset(PART.upperArmL)[1] + joint(1).anchorA[1];
const WRIST_Y = ELBOW_Y - 0.4;
const HIP_X = -joint(4).anchorA[0];
const HIP_Y = joint(4).anchorA[1];
const KNEE_Y = offset(PART.thighL)[1] + joint(5).anchorA[1];
const SOLE_Y = offset(PART.shinL)[1] - LEG_HALF[1];
const ANKLE_Y = SOLE_Y + 0.14;
const NECK_Y = NECK_JOINT.anchorA[1];
const HEAD_Y = offset(PART.head)[1];
/** Where the forearm box ends: the hand may pass it by a few cm (open question 3). */
export const HAND_END_Y = offset(PART.forearmL)[1] - ARM_HALF[1];

/** Rest position (body frame) of the ragdoll joint between two parts, if there is one. */
export function jointBetween(a: number, b: number): V3 | null {
  for (const j of [NECK_JOINT, ...LIMB_JOINTS]) {
    if ((j.a === a && j.b === b) || (j.a === b && j.b === a)) {
      const o = offset(j.a);
      return [o[0] + j.anchorA[0], o[1] + j.anchorA[1], o[2] + j.anchorA[2]];
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Small helpers.

type Skin = readonly [number, number, number];
const rigid = (part: number): Skin => [part, part, 1];
/** Blend toward `b` by `wb` (0..1); snaps to rigid at the ends. */
const blend = (a: number, b: number, wb: number): Skin => (wb <= 1e-4 ? rigid(a) : wb >= 1 - 1e-4 ? rigid(b) : [a, b, 1 - wb]);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** Hermite step from e0 to e1 (either order). */
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** Linear step from e0 to e1 (either order): even turns across the rings of an elbow or knee. */
const ramp = (e0: number, e1: number, x: number): number => clamp01((x - e0) / (e1 - e0));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Superellipse coordinate: sign(c)·|c|^(2/p). p = 2 is an ellipse, larger is squarer. */
const sup = (c: number, p: number): number => Math.sign(c) * Math.abs(c) ** (2 / p);

// ---------------------------------------------------------------------------
// The builder.

class Builder {
  readonly pos: number[] = [];
  readonly skin: number[] = [];
  readonly zone: number[] = [];
  readonly index: number[] = [];
  readonly pieces: BodyPiece[] = [];
  private pieceTri = 0;
  private current: { name: string; zone: number; closed: boolean } | null = null;

  begin(name: string, zone: number, closed = true): void {
    this.current = { name, zone, closed };
    this.pieceTri = this.index.length / 3;
  }

  vertex(p: V3, skin: Skin): number {
    if (!this.current) throw new Error('Builder.vertex outside a piece');
    this.pos.push(p[0], p[1], p[2]);
    this.skin.push(skin[0], skin[1], skin[2]);
    this.zone.push(this.current.zone);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  /** Closes the piece; a closed piece is turned outward (positive signed volume). */
  end(): void {
    const piece = this.current;
    if (!piece) throw new Error('Builder.end without begin');
    const first = this.pieceTri;
    const count = this.index.length / 3 - first;
    if (piece.closed) {
      let volume = 0;
      for (let t = first; t < first + count; t++) {
        const [a, b, c] = this.corners(t);
        volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      }
      if (volume < 0) {
        for (let t = first; t < first + count; t++) {
          const i = 3 * t + 1;
          const tmp = this.index[i] ?? 0;
          this.index[i] = this.index[i + 1] ?? 0;
          this.index[i + 1] = tmp;
        }
      }
    }
    this.pieces.push({ name: piece.name, zone: piece.zone, firstTriangle: first, triangleCount: count, closed: piece.closed });
    this.current = null;
  }

  corners(t: number): [V3, V3, V3] {
    const p = (k: number): V3 => {
      const i = this.index[3 * t + k] ?? 0;
      return [this.pos[3 * i] ?? 0, this.pos[3 * i + 1] ?? 0, this.pos[3 * i + 2] ?? 0];
    };
    return [p(0), p(1), p(2)];
  }
}

/**
 * A cross-section. `t` is the position along the loft axis; (cu, cv) the centre in
 * the cross plane (x, z) for a y loft, (x, y) for a z loft. The section spans
 * cu ± ru and cv + rvPos / cv - rvNeg; `p` is the superellipse exponent.
 */
interface Ring {
  t: number;
  cu: number;
  cv: number;
  ru: number;
  rvPos: number;
  rvNeg: number;
  p?: number;
  /** Extra radius (m) at angle θ (θ = π/2 is +v: front for a y loft). */
  bump?: (theta: number) => number;
}

type Cap = 'hard' | 'smooth';

interface Loft {
  name: string;
  axis: 'y' | 'z';
  rings: Ring[];
  segments: number;
  zone: number;
  skin: (p: V3) => Skin;
  start: Cap;
  end: Cap;
  /** How far a smooth cap's apex sits beyond its ring, along the loft direction. */
  apex?: number;
}

function ringPoint(r: Ring, theta: number, axis: 'y' | 'z'): V3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const p = r.p ?? 2;
  const extra = r.bump ? r.bump(theta) : 0;
  const u = r.cu + r.ru * sup(c, p) + extra * c;
  const v = r.cv + (s >= 0 ? r.rvPos : r.rvNeg) * sup(s, p) + extra * s;
  return axis === 'y' ? [u, r.t, v] : [u, v, r.t];
}

function centre(r: Ring, axis: 'y' | 'z', along: number): V3 {
  return axis === 'y' ? [r.cu, r.t + along, r.cv] : [r.cu, r.cv, r.t + along];
}

function loft(b: Builder, spec: Loft): void {
  const n = spec.segments;
  const rings = spec.rings;
  if (rings.length < 2) throw new Error(`loft ${spec.name}: needs two rings`);
  b.begin(spec.name, spec.zone, true);
  const rows: number[][] = rings.map((r) => {
    const row: number[] = [];
    for (let k = 0; k < n; k++) {
      const p = ringPoint(r, (2 * Math.PI * k) / n, spec.axis);
      row.push(b.vertex(p, spec.skin(p)));
    }
    return row;
  });
  for (let i = 0; i + 1 < rows.length; i++) {
    const r0 = at(rows, i);
    const r1 = at(rows, i + 1);
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      b.tri(at(r0, k), at(r0, k1), at(r1, k1));
      b.tri(at(r0, k), at(r1, k1), at(r1, k));
    }
  }
  const first = at(rings, 0);
  const last = at(rings, rings.length - 1);
  const dir = Math.sign(last.t - first.t) || 1;
  const apex = spec.apex ?? 0.015;
  // The start cap winds against the end cap, so both face out of the same closed surface.
  const cap = (ring: Ring, row: number[], kind: Cap, along: number, flip: boolean): void => {
    const c = centre(ring, spec.axis, kind === 'smooth' ? along : 0);
    const centreIndex = b.vertex(c, spec.skin(c));
    // A hard cap gets its own rim vertices, so its normal breaks from the side: a hem line.
    const rim = kind === 'hard' ? row.map((_, k) => {
      const p = ringPoint(ring, (2 * Math.PI * k) / n, spec.axis);
      return b.vertex(p, spec.skin(p));
    }) : row;
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      if (flip) b.tri(centreIndex, at(rim, k1), at(rim, k));
      else b.tri(centreIndex, at(rim, k), at(rim, k1));
    }
  };
  cap(first, at(rows, 0), spec.start, -dir * apex, true);
  cap(last, at(rows, rows.length - 1), spec.end, dir * apex, false);
  b.end();
}

// ---------------------------------------------------------------------------
// Profiles: keyed cross-sections along a limb, interpolated where a zone splits.

interface Key {
  y: number;
  rx: number;
  rz: number;
  cx?: number;
  cz?: number;
}

function sampleKeys(keys: readonly Key[], y: number): Key {
  // Keys run top to bottom (decreasing y).
  const top = at(keys, 0);
  if (y >= top.y) return top;
  for (let i = 0; i + 1 < keys.length; i++) {
    const a = at(keys, i);
    const c = at(keys, i + 1);
    if (y <= a.y && y >= c.y) {
      const t = (a.y - y) / (a.y - c.y || 1);
      return { y, rx: mix(a.rx, c.rx, t), rz: mix(a.rz, c.rz, t), cx: mix(a.cx ?? 0, c.cx ?? 0, t), cz: mix(a.cz ?? 0, c.cz ?? 0, t) };
    }
  }
  return at(keys, keys.length - 1);
}

interface Span {
  from: number;
  to: number;
  zone: number;
  /** Added to both radii (a garment over the limb). */
  inflate: number;
  start: Cap;
  end: Cap;
}

/** Lofts `keys` (x mirrored by `side`, origin x0) over each span. */
function limb(b: Builder, name: string, keys: readonly Key[], spans: readonly Span[], x0: number, side: number, segments: number, skin: (p: V3) => Skin, apex = 0.02): void {
  spans.forEach((span, s) => {
    const ys = [span.from, ...keys.map((k) => k.y).filter((y) => y < span.from - 1e-3 && y > span.to + 1e-3), span.to];
    const rings: Ring[] = ys.map((y) => {
      const k = sampleKeys(keys, y);
      return {
        t: y,
        cu: side * (x0 + (k.cx ?? 0)),
        cv: k.cz ?? 0,
        ru: k.rx + span.inflate,
        rvPos: k.rz + span.inflate,
        rvNeg: k.rz + span.inflate,
        p: 2.1,
      };
    });
    loft(b, { name: `${name}.${s}`, axis: 'y', rings, segments, zone: span.zone, skin, start: span.start, end: span.end, apex });
  });
}

// ---------------------------------------------------------------------------
// The figure.

/** Builds the body for `shape`. Deterministic: the same shape gives the same arrays. */
export function buildBodyGeometry(shape: BodyShape): BodyGeometryData {
  const b = new Builder();
  const top = ZONE.top;
  const bottom = ZONE.bottom;
  const dress = shape.top === 'dress';
  const bottomStyle = dress ? 'dress' : shape.bottom;

  // --- Trunk: upper torso (top garment) over the pelvis (bottom garment). ----
  {
    const W = shape.waist;
    const B = shape.belly;
    const C = shape.chest;
    const U = shape.bust;
    const N = shape.neck;
    const g = 0.012; // hem lip
    const bust = (theta: number): number => U * 0.03 * Math.max(0, Math.sin(theta)) ** 3;
    const ring = (y: number, hw: number, zf: number, zb: number, p: number, bump?: (theta: number) => number): Ring =>
      ({ t: y, cu: 0, cv: 0, ru: hw, rvPos: zf, rvNeg: zb, p, ...(bump ? { bump } : {}) });
    loft(b, {
      name: 'torso', axis: 'y', segments: 16, zone: top, skin: () => rigid(PART.trunk), start: 'hard', end: 'hard',
      rings: [
        ring(-0.27, 0.262 * W + g, 0.132 * B + g, 0.124 + g, 2.3),
        ring(-0.14, 0.255 * W, 0.138 * B, 0.122, 2.3),
        ring(0.02, 0.285 * mix(W, C, 0.6), 0.145 * mix(B, 1, 0.5), 0.13, 2.4),
        ring(0.17, 0.318 * C, 0.155 + 0.012 * U, 0.14, 2.5, bust),
        ring(0.3, 0.335 * C, 0.15 + 0.01 * U, 0.145, 2.7),
        ring(0.405, 0.3 * C, 0.095, 0.105, 2.2),
        ring(0.495, 0.22 * mix(1, C, 0.5), 0.088, 0.102, 2.4),
        ring(0.56, 0.118 * N + 0.012, 0.078, 0.088, 2.2),
      ],
    });
    const H = shape.hip;
    loft(b, {
      name: 'pelvis', axis: 'y', segments: 16, zone: dress ? top : bottom, skin: () => rigid(PART.trunk), start: 'smooth', end: 'smooth', apex: 0.03,
      rings: [
        ring(-0.17, 0.258 * W, 0.13 * B, 0.122, 2.3),
        ring(-0.3, 0.278 * H, 0.128 * mix(B, 1, 0.5), 0.145, 2.3),
        ring(-0.42, 0.29 * H, 0.15 * mix(H, shape.limb, 0.5), 0.163, 2.3),
        ring(-0.52, 0.25 * H, 0.142, 0.152, 2.3),
        ring(-0.59, 0.14, 0.085, 0.09, 2.2),
      ],
    });
    if (dress || bottomStyle === 'skirt') {
      const zone = dress ? top : bottom;
      const skirtSkin = (p: V3): Skin => {
        const x = p[0];
        const y = p[1];
        const side = x < 0 ? PART.thighL : PART.thighR;
        if (y > -0.62) return blend(PART.trunk, side, smooth(-0.42, -0.62, y) * smooth(0, 0.16, Math.abs(x)) * 0.9);
        const both = smooth(0.12, -0.12, x); // 1 = all left thigh
        return [PART.thighL, PART.thighR, both];
      };
      loft(b, {
        name: 'skirt', axis: 'y', segments: 16, zone, skin: skirtSkin, start: 'smooth', end: 'hard',
        rings: [
          ring(-0.2, 0.262 * W + 0.004, 0.132 * B + 0.004, 0.124, 2.3),
          ring(-0.4, 0.31 * H + 0.02, 0.165 * mix(B, 1, 0.5) + 0.01, 0.19, 2.3),
          ring(-0.7, 0.325 * mix(H, shape.limb, 0.5) + 0.025, 0.2, 0.21, 2.3),
          ring(-1.0, 0.33 * mix(H, shape.limb, 0.5) + 0.025, 0.2, 0.21, 2.3),
        ],
      });
    }
  }

  // --- Neck and head. ---------------------------------------------------------
  const neckSkin = (p: V3): Skin => blend(PART.trunk, PART.head, smooth(NECK_Y - 0.03, NECK_Y + 0.06, p[1]));
  {
    const N = shape.neck;
    loft(b, {
      name: 'neck', axis: 'y', segments: 8, zone: ZONE.skin, skin: neckSkin, start: 'smooth', end: 'smooth',
      rings: [
        { t: 0.47, cu: 0, cv: -0.012, ru: 0.108 * N, rvPos: 0.092 * N, rvNeg: 0.092 * N },
        { t: 0.6, cu: 0, cv: -0.01, ru: 0.094 * N, rvPos: 0.084 * N, rvNeg: 0.084 * N },
        { t: 0.7, cu: 0, cv: -0.012, ru: 0.09 * N, rvPos: 0.08 * N, rvNeg: 0.08 * N },
        { t: 0.79, cu: 0, cv: -0.025, ru: 0.084, rvPos: 0.076, rvNeg: 0.076 },
      ],
    });
  }

  const head = headProfile(shape);
  loft(b, {
    name: 'head', axis: 'y', segments: 16, zone: ZONE.skin, skin: () => rigid(PART.head), start: 'smooth', end: 'smooth', apex: 0.014,
    rings: head.rings,
  });
  if (shape.face) faceMarks(b, head);
  hair(b, shape, head);

  // --- Arms. -----------------------------------------------------------------
  for (const side of [-1, 1]) {
    const upper = side < 0 ? PART.upperArmL : PART.upperArmR;
    const fore = side < 0 ? PART.forearmL : PART.forearmR;
    const D = shape.shoulder;
    const L = shape.limb;
    const keys: Key[] = [
      // The deltoid: a hemisphere over the joint, tall enough to swallow the torso's shoulder corner.
      { y: SHOULDER_Y + 0.055, rx: 0.073 * D, rz: 0.076 * D, cx: -0.05 },
      { y: SHOULDER_Y + 0.02, rx: 0.1 * D, rz: 0.102 * D, cx: -0.042 },
      { y: SHOULDER_Y - 0.03, rx: 0.112 * D, rz: 0.112 * D, cx: -0.032 },
      { y: SHOULDER_Y - 0.1, rx: mix(0.108 * D, 0.104 * L, 0.5), rz: 0.108 * mix(D, L, 0.5), cx: -0.018 },
      { y: SHOULDER_Y - 0.24, rx: 0.098 * L, rz: 0.104 * L, cx: -0.006 },
      // Three rings across the elbow, so a fold turns in steps and stays round.
      { y: ELBOW_Y + 0.055, rx: 0.083 * L, rz: 0.086 * L, cx: 0.007 },
      { y: ELBOW_Y, rx: 0.08 * L, rz: 0.082 * L, cx: 0.01 },
      { y: ELBOW_Y - 0.055, rx: 0.084 * L, rz: 0.088 * L, cx: 0.01, cz: 0.004 },
      { y: ELBOW_Y - 0.13, rx: 0.084 * L, rz: 0.088 * L, cx: 0.012, cz: 0.007 },
      { y: ELBOW_Y - 0.26, rx: 0.068 * L, rz: 0.074 * L, cx: 0.018, cz: 0.01 },
      { y: WRIST_Y, rx: 0.052 * L, rz: 0.06 * L, cx: 0.024, cz: 0.014 },
    ];
    const armSkin = (p: V3): Skin => {
      const y = p[1];
      if (y > ELBOW_Y + 0.09) return blend(upper, PART.trunk, 0.45 * smooth(SHOULDER_Y - 0.06, SHOULDER_Y + 0.07, y));
      return blend(upper, fore, ramp(ELBOW_Y + 0.08, ELBOW_Y - 0.08, y));
    };
    const topY = SHOULDER_Y + 0.055;
    const spans: Span[] = shape.top === 'tee'
      ? [
          { from: topY, to: SHOULDER_Y - 0.23, zone: top, inflate: 0.01, start: 'smooth', end: 'hard' },
          { from: SHOULDER_Y - 0.19, to: WRIST_Y, zone: ZONE.skin, inflate: 0, start: 'smooth', end: 'smooth' },
        ]
      : shape.top === 'longsleeve'
        ? [{ from: topY, to: WRIST_Y + 0.025, zone: top, inflate: 0.01, start: 'smooth', end: 'hard' }]
        // Tank top and dress: bare arms.
        : [{ from: topY, to: WRIST_Y, zone: ZONE.skin, inflate: 0, start: 'smooth', end: 'smooth' }];
    limb(b, `arm${side < 0 ? 'L' : 'R'}`, keys, spans, SHOULDER_X, side, 8, armSkin, 0.027);

    const H = shape.limb;
    const hand: Key[] = [
      { y: WRIST_Y + 0.04, rx: 0.038 * H, rz: 0.048 * H, cx: 0.022, cz: 0.012 },
      { y: WRIST_Y - 0.04, rx: 0.044 * H, rz: 0.072 * H, cx: 0.026, cz: 0.02 },
      { y: WRIST_Y - 0.12, rx: 0.04 * H, rz: 0.072 * H, cx: 0.026, cz: 0.028 },
      { y: WRIST_Y - 0.185, rx: 0.032 * H, rz: 0.058 * H, cx: 0.024, cz: 0.032 },
    ];
    limb(b, `hand${side < 0 ? 'L' : 'R'}`, hand, [{ from: WRIST_Y + 0.04, to: WRIST_Y - 0.185, zone: ZONE.skin, inflate: 0, start: 'smooth', end: 'smooth' }],
      SHOULDER_X, side, 6, () => rigid(fore), 0.025);
  }

  // --- Legs and feet. --------------------------------------------------------
  for (const side of [-1, 1]) {
    const thigh = side < 0 ? PART.thighL : PART.thighR;
    const shin = side < 0 ? PART.shinL : PART.shinR;
    const L = shape.limb;
    const Hm = mix(shape.hip, shape.limb, 0.5);
    const keys: Key[] = [
      { y: HIP_Y + 0.13, rx: 0.12, rz: 0.11, cx: -0.01 },
      { y: HIP_Y, rx: 0.152 * Hm, rz: 0.146 * Hm, cx: -0.004 },
      { y: HIP_Y - 0.2, rx: 0.144 * L, rz: 0.15 * L, cx: -0.008 },
      { y: HIP_Y - 0.45, rx: 0.126 * L, rz: 0.132 * L, cx: -0.014 },
      { y: KNEE_Y + 0.07, rx: 0.103 * L, rz: 0.108 * L, cx: -0.016, cz: 0.004 },
      { y: KNEE_Y, rx: 0.098 * L, rz: 0.104 * L, cx: -0.016, cz: 0.008 },
      { y: KNEE_Y - 0.07, rx: 0.098 * L, rz: 0.106 * L, cx: -0.015, cz: -0.004 },
      { y: KNEE_Y - 0.25, rx: 0.098 * L, rz: 0.11 * L, cx: -0.012, cz: -0.02 },
      { y: KNEE_Y - 0.45, rx: 0.074 * L, rz: 0.078 * L, cx: -0.012, cz: -0.01 },
      { y: ANKLE_Y, rx: 0.06 * L, rz: 0.064 * L, cx: -0.012 },
      { y: ANKLE_Y - 0.07, rx: 0.054 * L, rz: 0.058 * L, cx: -0.012 },
    ];
    const legSkin = (p: V3): Skin => {
      const y = p[1];
      if (y > KNEE_Y + 0.11) return blend(PART.trunk, thigh, smooth(HIP_Y + 0.12, HIP_Y - 0.1, y));
      return blend(thigh, shin, ramp(KNEE_Y + 0.1, KNEE_Y - 0.1, y));
    };
    const topY = HIP_Y + 0.13;
    const bottomY = ANKLE_Y - 0.07;
    const spans: Span[] = bottomStyle === 'trousers'
      ? [
          { from: topY, to: ANKLE_Y + 0.035, zone: bottom, inflate: 0.012, start: 'smooth', end: 'hard' },
          { from: ANKLE_Y + 0.06, to: bottomY, zone: ZONE.skin, inflate: 0, start: 'smooth', end: 'smooth' },
        ]
      : bottomStyle === 'shorts'
        ? [
            { from: topY, to: KNEE_Y + 0.2, zone: bottom, inflate: 0.014, start: 'smooth', end: 'hard' },
            { from: KNEE_Y + 0.24, to: bottomY, zone: ZONE.skin, inflate: 0, start: 'smooth', end: 'smooth' },
          ]
        : [{ from: topY, to: bottomY, zone: ZONE.skin, inflate: 0, start: 'smooth', end: 'smooth' }];
    limb(b, `leg${side < 0 ? 'L' : 'R'}`, keys, spans, HIP_X, side, 8, legSkin, 0.02);

    const fx = side * (HIP_X - 0.01);
    const foot = (t: number, ru: number, top: number, low: number, lift: number): Ring =>
      ({ t, cu: fx, cv: SOLE_Y + lift, ru: ru * L, rvPos: top, rvNeg: low, p: 2.3 });
    const g = shape.shoes ? 0.008 : 0;
    loft(b, {
      name: `foot${side < 0 ? 'L' : 'R'}`, axis: 'z', segments: 8, zone: shape.shoes ? ZONE.dark : ZONE.skin, skin: () => rigid(shin),
      start: 'smooth', end: 'smooth', apex: 0.022,
      rings: [
        foot(-0.095, 0.042 + g, 0.045 + g, 0.036, 0.04),
        foot(-0.06, 0.058 + g, 0.085 + g, 0.052, 0.054),
        foot(0.05, 0.068 + g, 0.062 + g, 0.044, 0.044),
        foot(0.175, 0.062 + g, 0.034 + g, 0.03, 0.03),
      ],
    });
  }

  return finish(b);
}

// ---------------------------------------------------------------------------
// Head, face and hair.

interface HeadRing {
  dy: number;
  hw: number;
  zf: number;
  zb: number;
  p: number;
  nose: number;
  ear: number;
  brow: number;
}

interface HeadProfile {
  rings: Ring[];
  /** The head's own cross-sections (without bumps), for the face and hair. */
  keys: HeadRing[];
  /**
   * Surface point toward angle θ on the section at key height dy (unscaled), pushed
   * `out` metres. `bumps` includes the nose, brow and ears (the face marks sit on them).
   */
  surface: (theta: number, dy: number, out: number, bumps?: boolean) => V3;
}

function headProfile(shape: BodyShape): HeadProfile {
  const J = shape.jaw;
  const sx = shape.headWidth;
  const sy = shape.headHeight;
  const keys: HeadRing[] = [
    { dy: -0.196, hw: 0.07 * J, zf: 0.142, zb: 0.03, p: 2.2, nose: 0, ear: 0, brow: 0 },
    { dy: -0.17, hw: 0.112 * J, zf: 0.162, zb: -0.03, p: 2.3, nose: 0, ear: 0, brow: 0 },
    { dy: -0.118, hw: 0.142 * mix(J, 1, 0.4), zf: 0.17, zb: -0.1, p: 2.4, nose: 0, ear: 0, brow: 0 },
    { dy: -0.055, hw: 0.158, zf: 0.174, zb: -0.158, p: 2.3, nose: 0.044, ear: 0.018, brow: 0 },
    { dy: 0.0, hw: 0.166, zf: 0.176, zb: -0.178, p: 2.3, nose: 0.02, ear: 0.018, brow: 0 },
    { dy: 0.06, hw: 0.17, zf: 0.178, zb: -0.186, p: 2.3, nose: 0, ear: 0, brow: 0.01 },
    { dy: 0.125, hw: 0.162, zf: 0.158, zb: -0.182, p: 2.3, nose: 0, ear: 0, brow: 0 },
    { dy: 0.178, hw: 0.126, zf: 0.114, zb: -0.146, p: 2.2, nose: 0, ear: 0, brow: 0 },
    { dy: 0.208, hw: 0.068, zf: 0.058, zb: -0.078, p: 2, nose: 0, ear: 0, brow: 0 },
  ];
  const bumpOf = (k: HeadRing) => (theta: number): number => {
    const front = Math.max(0, Math.cos((theta - Math.PI / 2) * 2.2)) ** 2;
    const ear = Math.abs(Math.cos(theta)) ** 10;
    return k.nose * front + k.brow * front + k.ear * ear;
  };
  const toRing = (k: HeadRing, extra = 0, bumps = true): Ring => {
    const cz = (k.zf + k.zb) / 2;
    const half = (k.zf - k.zb) / 2;
    return {
      t: HEAD_Y + k.dy * sy, cu: 0, cv: cz, ru: k.hw * sx + extra, rvPos: half + extra, rvNeg: half + extra, p: k.p,
      ...(bumps ? { bump: bumpOf(k) } : {}),
    };
  };
  const sample = (dy: number): HeadRing => {
    const first = at(keys, 0);
    if (dy <= first.dy) return first;
    for (let i = 0; i + 1 < keys.length; i++) {
      const a = at(keys, i);
      const c = at(keys, i + 1);
      if (dy >= a.dy && dy <= c.dy) {
        const t = (dy - a.dy) / (c.dy - a.dy);
        return {
          dy, hw: mix(a.hw, c.hw, t), zf: mix(a.zf, c.zf, t), zb: mix(a.zb, c.zb, t), p: mix(a.p, c.p, t),
          nose: mix(a.nose, c.nose, t), ear: mix(a.ear, c.ear, t), brow: mix(a.brow, c.brow, t),
        };
      }
    }
    return at(keys, keys.length - 1);
  };
  return {
    rings: keys.map((k) => toRing(k)),
    keys,
    surface: (theta, dy, out, bumps = false) => ringPoint(toRing(sample(dy), out, bumps), theta, 'y'),
  };
}

/** Closed eyes, brows and mouth: dark decals just proud of the face. */
function faceMarks(b: Builder, head: HeadProfile): void {
  const PROUD = 0.01;
  const STRIPS = 3;
  // The front surface point whose x is `x`, at key height dy: search θ on the front half.
  const onFace = (x: number, dy: number): V3 => {
    let lo = 0.0;
    let hi = Math.PI / 2;
    const want = Math.abs(x);
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (head.surface(mid, dy, PROUD, true)[0] > want) lo = mid;
      else hi = mid;
    }
    const p = head.surface((lo + hi) / 2, dy, PROUD, true);
    return [Math.sign(x) * Math.abs(p[0]), p[1], p[2]];
  };
  // A mark from x0 to x1 (x0 < x1) at key heights dy0 / dy1, `thick` tall, in strips along the surface.
  const mark = (name: string, x0: number, x1: number, dy0: number, dy1: number, thick: number): void => {
    const h = thick / 2;
    b.begin(name, ZONE.dark, false);
    const low: number[] = [];
    const high: number[] = [];
    for (let i = 0; i <= STRIPS; i++) {
      const t = i / STRIPS;
      const x = mix(x0, x1, t);
      const dy = mix(dy0, dy1, t);
      low.push(b.vertex(onFace(x, dy - h), rigid(PART.head)));
      high.push(b.vertex(onFace(x, dy + h), rigid(PART.head)));
    }
    for (let i = 0; i < STRIPS; i++) {
      b.tri(at(low, i), at(low, i + 1), at(high, i + 1));
      b.tri(at(low, i), at(high, i + 1), at(high, i));
    }
    b.end();
  };
  for (const side of [-1, 1]) {
    // Mirrored for the left side with x0 < x1 kept, so the winding faces +z.
    const span = (inner: number, outer: number): [number, number] => (side > 0 ? [inner, outer] : [-outer, -inner]);
    const heights = (inner: number, outer: number): [number, number] => (side > 0 ? [inner, outer] : [outer, inner]);
    const [e0, e1] = span(0.036, 0.108);
    mark(side > 0 ? 'eyeR' : 'eyeL', e0, e1, ...heights(0.004, -0.004), 0.016);
    const [b0, b1] = span(0.032, 0.118);
    // Inner end raised: grief, not anger.
    mark(side > 0 ? 'browR' : 'browL', b0, b1, ...heights(0.062, 0.044), 0.022);
  }
  mark('mouth', -0.044, 0.044, -0.116, -0.116, 0.012);
}

function hair(b: Builder, shape: BodyShape, head: HeadProfile): void {
  if (shape.hair === 'shaved') return;
  const sy = shape.headHeight;
  const style = shape.hair;
  const hairSkin = (p: V3): Skin => blend(PART.head, PART.trunk, smooth(0.72, 0.6, p[1]));
  // Hairline height by angle: front, sides, back (head-centre dy, unscaled).
  const line: V3 = style === 'curly' ? [0.105, -0.01, -0.11] : style === 'scarf' ? [0.105, -0.2, -0.2] : [0.11, 0.025, -0.105];
  const hairline = (theta: number): number => {
    const s = Math.sin(theta);
    const [front, sideY, back] = line;
    return s >= 0 ? mix(sideY, front, s) : mix(sideY, back, -s);
  };
  const covered = (theta: number, dy: number): boolean => {
    if (style === 'scarf') {
      const fromFront = Math.abs(Math.atan2(Math.cos(theta), Math.sin(theta)));
      const inFace = fromFront < 0.95 && dy < 0.11 && dy > -0.17;
      return !inFace;
    }
    return dy >= hairline(theta);
  };
  const thickness = (dy: number): number => {
    if (style === 'curly') return 0.05 + 0.02 * smooth(-0.05, 0.12, dy);
    if (style === 'scarf') return 0.024;
    return 0.02 + 0.014 * smooth(0.05, 0.2, dy);
  };
  const n = 16;
  const keys = head.keys.filter((k) => k.dy >= (style === 'scarf' ? -0.196 : -0.118));
  b.begin(`hair.${style}`, ZONE.hair, true);
  const rows = keys.map((k) => {
    const row: number[] = [];
    for (let i = 0; i < n; i++) {
      const theta = (2 * Math.PI * i) / n;
      const p = head.surface(theta, k.dy, covered(theta, k.dy) ? thickness(k.dy) : -0.014);
      row.push(b.vertex(p, hairSkin(p)));
    }
    return row;
  });
  for (let i = 0; i + 1 < rows.length; i++) {
    const r0 = at(rows, i);
    const r1 = at(rows, i + 1);
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      b.tri(at(r0, k), at(r0, k1), at(r1, k1));
      b.tri(at(r0, k), at(r1, k1), at(r1, k));
    }
  }
  // Crown apex (smooth) and an underside apex inside the head.
  const lastKey = at(keys, keys.length - 1);
  const crown = head.surface(Math.PI / 2, lastKey.dy, 0);
  const crownIndex = b.vertex([0, crown[1] + 0.014 + thickness(0.21) * 0.5, (lastKey.zf + lastKey.zb) / 2], rigid(PART.head));
  const firstKey = at(keys, 0);
  const underY = HEAD_Y + firstKey.dy * sy - 0.01;
  const underIndex = b.vertex([0, underY, (firstKey.zf + firstKey.zb) / 2], hairSkin([0, underY, 0]));
  const top = at(rows, rows.length - 1);
  const low = at(rows, 0);
  for (let k = 0; k < n; k++) {
    b.tri(crownIndex, at(top, k), at(top, (k + 1) % n));
    b.tri(underIndex, at(low, (k + 1) % n), at(low, k));
  }
  b.end();

  if (style === 'long') {
    loft(b, {
      name: 'hair.curtain', axis: 'y', segments: 8, zone: ZONE.hair, skin: hairSkin, start: 'smooth', end: 'hard',
      rings: [
        { t: HEAD_Y + 0.08 * sy, cu: 0, cv: -0.115, ru: 0.15, rvPos: 0.05, rvNeg: 0.05 },
        { t: HEAD_Y - 0.04 * sy, cu: 0, cv: -0.135, ru: 0.172, rvPos: 0.055, rvNeg: 0.055 },
        { t: HEAD_Y - 0.18 * sy, cu: 0, cv: -0.148, ru: 0.18, rvPos: 0.045, rvNeg: 0.045 },
        { t: 0.57, cu: 0, cv: -0.15, ru: 0.17, rvPos: 0.035, rvNeg: 0.035 },
      ],
    });
  }
  if (style === 'bun') {
    const cy = HEAD_Y + 0.13 * sy;
    const cz = -0.165;
    const r = 0.068;
    loft(b, {
      name: 'hair.bun', axis: 'y', segments: 8, zone: ZONE.hair, skin: () => rigid(PART.head), start: 'smooth', end: 'smooth', apex: r * 0.3,
      rings: [-0.7, -0.25, 0.25, 0.7].map((f) => ({ t: cy + f * r, cu: 0, cv: cz - 0.02 * f, ru: r * Math.sqrt(1 - f * f), rvPos: r * Math.sqrt(1 - f * f), rvNeg: r * Math.sqrt(1 - f * f) })),
    });
  }
  if (style === 'scarf') {
    const C = shape.chest;
    loft(b, {
      name: 'hair.drape', axis: 'y', segments: 16, zone: ZONE.hair, skin: hairSkin, start: 'smooth', end: 'hard',
      rings: [
        { t: HEAD_Y - 0.13 * sy, cu: 0, cv: -0.02, ru: 0.12, rvPos: 0.1, rvNeg: 0.14, p: 2.2 },
        { t: HEAD_Y - 0.2 * sy, cu: 0, cv: 0, ru: 0.14, rvPos: 0.15, rvNeg: 0.16, p: 2.2 },
        { t: 0.6, cu: 0, cv: 0, ru: 0.19, rvPos: 0.155, rvNeg: 0.17, p: 2.3 },
        { t: 0.5, cu: 0, cv: 0, ru: 0.27 * C, rvPos: 0.17, rvNeg: 0.175, p: 2.4 },
        { t: 0.44, cu: 0, cv: 0, ru: 0.3 * C, rvPos: 0.165, rvNeg: 0.17, p: 2.5 },
      ],
    });
  }
}

// ---------------------------------------------------------------------------

function finish(b: Builder): BodyGeometryData {
  const vertexCount = b.pos.length / 3;
  const triangleCount = b.index.length / 3;
  if (vertexCount > 65535) throw new Error(`body mesh has ${vertexCount} vertices (Uint16 index)`);
  const position = new Float32Array(b.pos);
  // Smooth normals within each piece (pieces share no vertices; hard caps have their own).
  const acc = new Float64Array(vertexCount * 3);
  for (let t = 0; t < triangleCount; t++) {
    const [p0, p1, p2] = b.corners(t);
    const ex: V3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const ey: V3 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const nx = ex[1] * ey[2] - ex[2] * ey[1];
    const ny = ex[2] * ey[0] - ex[0] * ey[2];
    const nz = ex[0] * ey[1] - ex[1] * ey[0];
    for (let k = 0; k < 3; k++) {
      const i = b.index[3 * t + k] ?? 0;
      acc[3 * i] = (acc[3 * i] ?? 0) + nx;
      acc[3 * i + 1] = (acc[3 * i + 1] ?? 0) + ny;
      acc[3 * i + 2] = (acc[3 * i + 2] ?? 0) + nz;
    }
  }
  const normal = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    const x = acc[3 * i] ?? 0;
    const y = acc[3 * i + 1] ?? 0;
    const z = acc[3 * i + 2] ?? 0;
    const l = Math.hypot(x, y, z) || 1;
    normal[3 * i] = x / l;
    normal[3 * i + 1] = y / l;
    normal[3 * i + 2] = z / l;
  }
  const skinPart = new Float32Array(vertexCount * 2);
  const skinWeight = new Float32Array(vertexCount);
  const skinLocalA = new Float32Array(vertexCount * 3);
  const skinLocalB = new Float32Array(vertexCount * 3);
  const skinArm = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    const a = b.skin[3 * i] ?? 0;
    const c = b.skin[3 * i + 1] ?? 0;
    skinPart[2 * i] = a;
    skinPart[2 * i + 1] = c;
    skinWeight[i] = b.skin[3 * i + 2] ?? 1;
    const oa = offset(a);
    const oc = offset(c);
    for (let k = 0; k < 3; k++) {
      const p = b.pos[3 * i + k] ?? 0;
      skinLocalA[3 * i + k] = p - (oa[k] ?? 0);
      skinLocalB[3 * i + k] = p - (oc[k] ?? 0);
    }
    const pivot = a === c ? null : jointBetween(a, c);
    if (pivot) for (let k = 0; k < 3; k++) skinArm[3 * i + k] = (b.pos[3 * i + k] ?? 0) - (pivot[k] ?? 0);
  }
  return {
    vertexCount,
    triangleCount,
    position,
    normal,
    skinPart,
    skinWeight,
    skinLocalA,
    skinLocalB,
    skinArm,
    zone: new Float32Array(b.zone),
    index: new Uint16Array(b.index),
    pieces: b.pieces,
  };
}
