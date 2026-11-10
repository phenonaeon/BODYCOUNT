// Who each body is (M2 hero body, draft): deterministic per-person variation.
// Pure (no three import), so tools/body/ node-tests the same code the bench runs.
//
// Clone perception (tasks/weight-research-2026-11-02.md §3): first fixations land on
// the head and upper torso, and colour masks repeats. So variation is spent there:
// hair mass, head and jaw, shoulder/chest/bust, neckline and sleeves, then palette.
// Height is a per-instance scale, not geometry: a scaled body is the same mesh
// with every part-local offset scaled, which matches a ragdoll built at that scale.
//
// Geometry varies over BODY_VARIANTS shapes (one instanced draw each, later);
// palette and height vary per person, so a variant never repeats as a clone.

/** Palette zones, the per-vertex `zone` attribute. */
export const ZONE = { skin: 0, top: 1, bottom: 2, hair: 3, dark: 4 } as const;
export const ZONE_COUNT = 5;
export const ZONE_NAMES = ['skin', 'top', 'bottom', 'hair', 'dark'] as const;

export const TOP_STYLES = ['tee', 'longsleeve', 'tank', 'dress'] as const;
export const BOTTOM_STYLES = ['trousers', 'shorts', 'skirt'] as const;
export const HAIR_STYLES = ['crop', 'long', 'bun', 'shaved', 'curly', 'scarf'] as const;
export type TopStyle = (typeof TOP_STYLES)[number];
export type BottomStyle = (typeof BOTTOM_STYLES)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];

/** Geometry parameters. Widths are multipliers on the base figure (1 = base). */
export interface BodyShape {
  /** 0 = narrow shoulders, wide hips, bust; 1 = broad shoulders, narrow hips. */
  frame: number;
  /** 0 = lean, 1 = heavy. */
  heavy: number;
  shoulder: number;
  chest: number;
  bust: number;
  waist: number;
  belly: number;
  hip: number;
  limb: number;
  neck: number;
  headWidth: number;
  headHeight: number;
  jaw: number;
  top: TopStyle;
  /** Ignored under a dress (legs below its hem are bare). */
  bottom: BottomStyle;
  hair: HairStyle;
  shoes: boolean;
  /** Closed-eye, brow and mouth marks (dark zone). */
  face: boolean;
}

export interface Person {
  seed: number;
  /** Which of the BODY_VARIANTS shapes this person wears. */
  variant: number;
  shape: BodyShape;
  /** Uniform scale on the ragdoll (height ±10%). */
  scale: number;
  /** sRGB hex per zone, ZONE order. */
  palette: number[];
}

/** Distinct body geometries a crowd draws from (one instanced draw each). */
export const BODY_VARIANTS = 16;
export const HEIGHT_RANGE: readonly [number, number] = [0.9, 1.1];

/** mulberry32: small, fast, deterministic. Returns a [0, 1) generator. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash for deriving independent streams from one seed. */
export function hash(...values: number[]): number {
  let h = 0x811c9dc5;
  for (const v of values) {
    h ^= v >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}

const pick = <T>(r: () => number, list: readonly T[]): T => {
  const v = list[Math.floor(r() * list.length) % list.length];
  if (v === undefined) throw new Error('pick: empty list');
  return v;
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The shape of variant `index` (0..BODY_VARIANTS-1, or any integer). */
export function variantShape(index: number): BodyShape {
  const r = rng(hash(0xb0d1, index));
  // Spread frame across the variants rather than leaving it to chance: half lean
  // one way, half the other, so a crowd always holds both.
  const frame = Math.min(1, Math.max(0, ((index * 7) % BODY_VARIANTS) / (BODY_VARIANTS - 1) * 0.8 + r() * 0.2));
  const heavy = r() ** 1.6;
  const top: TopStyle = frame < 0.45 && r() < 0.45 ? 'dress' : pick(r, ['tee', 'longsleeve', 'tank', 'longsleeve', 'tee'] as const);
  const hairPool: readonly HairStyle[] = frame < 0.5 ? ['long', 'bun', 'scarf', 'curly', 'crop'] : ['crop', 'shaved', 'curly', 'crop', 'long'];
  // Styles cycle with the index (then the pool), so 16 variants cover every style.
  const hair = index < HAIR_STYLES.length ? (HAIR_STYLES[(index * 5) % HAIR_STYLES.length] ?? 'crop') : pick(r, hairPool);
  return {
    frame,
    heavy,
    shoulder: lerp(0.86, 1.06, frame) + 0.04 * heavy,
    chest: lerp(0.9, 1.04, frame) + 0.07 * heavy,
    bust: (1 - frame) * lerp(0.5, 1, r()),
    waist: lerp(0.86, 0.96, frame) + 0.3 * heavy,
    belly: 0.95 + 0.45 * heavy,
    hip: lerp(1.1, 0.95, frame) + 0.08 * heavy,
    limb: lerp(0.88, 1.02, frame) + 0.12 * heavy,
    neck: lerp(0.86, 1.1, frame) + 0.08 * heavy,
    headWidth: lerp(0.92, 1.06, r()),
    headHeight: lerp(0.95, 1.04, r()),
    jaw: lerp(0.78, 1.08, frame * 0.7 + r() * 0.3),
    top,
    bottom: pick(r, frame < 0.5 ? ['trousers', 'skirt', 'shorts', 'skirt', 'trousers'] as const : ['trousers', 'trousers', 'shorts', 'trousers', 'skirt'] as const),
    hair,
    shoes: r() < 0.75,
    face: true,
  };
}

const SKIN = [0x4a2e1f, 0x613b28, 0x7a4b31, 0x94603f, 0xae774f, 0xc28d62, 0xd4a57c, 0xe2bc98] as const;
const HAIR = [0x16110e, 0x1f1712, 0x2e2018, 0x4a2f1d, 0x6b3f22, 0x8a8278, 0x9d7a4c] as const;
/** Garments: local colour blocks, saturated enough to separate from skin and each other. */
const TOPS = [0xa63a2c, 0x2f5c8c, 0xc9962f, 0x56703a, 0x2a7470, 0x6e2a40, 0xddd5c2, 0x464a66, 0xb8592f, 0x34363d, 0x7d5a9a] as const;
const BOTTOMS = [0x283650, 0x34353a, 0x5e5142, 0x1e2629, 0x46607e, 0x6f624d, 0x523f31, 0x3b4a3a] as const;
const SCARVES = [0x2a2a30, 0x5a2b3c, 0x2f4f6a, 0x8a6a3a, 0x3e5a4a, 0xa7493a] as const;
const DARK = [0x17130f, 0x241c17, 0x2f241c] as const;

/** Person `seed`: a variant, a height and a palette, all deterministic. */
export function personFromSeed(seed: number, variants = BODY_VARIANTS): Person {
  const r = rng(hash(0x5eed, seed));
  const variant = Math.floor(r() * variants) % variants;
  return personWithVariant(seed, variant);
}

/** As personFromSeed, with the variant chosen by the caller (a bench line-up). */
export function personWithVariant(seed: number, variant: number): Person {
  const r = rng(hash(0xc010, seed));
  const shape = variantShape(variant);
  const scale = lerp(HEIGHT_RANGE[0], HEIGHT_RANGE[1], (r() + r()) / 2);
  const top: number = pick(r, TOPS);
  let bottom: number = pick(r, BOTTOMS);
  // A dress has no bottom garment; its zone is unused (kept dark, like shoes).
  if (shape.top === 'dress') bottom = top;
  const skin = pick(r, SKIN);
  const hair = shape.hair === 'scarf' ? pick(r, SCARVES) : shape.hair === 'shaved' ? skin : pick(r, HAIR);
  const palette = [skin, top, bottom, hair, pick(r, DARK)];
  return { seed, variant, shape, scale, palette };
}
