// Deterministic randomness for the witness sequence (M1.5). A run is a
// function of (event id, seed): the same Bhopal run replays body for body, so
// gate numbers and look passes compare like with like. No three.js import.

/** FNV-1a 32-bit hash of a string, mixed with a numeric salt. */
export function hashSeed(text: string, salt = 0): number {
  let h = 0x811c9dc5 ^ (salt >>> 0);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small, fast 32-bit generator returning numbers in [0, 1). */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
