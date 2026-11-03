// Per-phase frame statistics for the M1 exit run ("perf HUD numbers
// recorded", todo M1 exit). Pure: the app pushes one sample per drawn frame,
// the report reads a summary per journey phase. Node-tested by
// tools/app/journey.mts.
//
// Frame time is wall time between frames: meaningful only in a visible tab
// (hidden panes throttle). Draws and triangles are summed over every pass of
// the ink pipeline for one frame. Sim ms is the CPU+submit time of the frame's
// physics steps (the GPU-complete figure needs an await, which only the
// witness bench's autorun pays for).

export interface FrameSample {
  phase: string;
  frameMs: number;
  draws: number;
  triangles: number;
  /** ms spent in physics steps this frame (0 when not simulating). */
  simMs: number;
  /** Eye altitude (m). */
  altitude: number;
}

export interface PhaseStats {
  phase: string;
  frames: number;
  /** Frame ms: mean, 50th/95th/99th percentile, max. */
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  /** Frames over 1/60 s, as a share of the phase's frames. */
  over16Share: number;
  maxDraws: number;
  maxTriangles: number;
  avgSimMs: number;
  maxSimMs: number;
  minAltitude: number;
  maxAltitude: number;
}

/** Keeps at most this many frame times per phase (oldest dropped) so a long run stays bounded. */
export const PERF_WINDOW = 20_000;

interface Bucket {
  frames: number;
  times: number[];
  sum: number;
  max: number;
  over16: number;
  maxDraws: number;
  maxTriangles: number;
  simSum: number;
  simMax: number;
  minAlt: number;
  maxAlt: number;
}

export interface PerfLog {
  push: (s: FrameSample) => void;
  summary: () => PhaseStats[];
  reset: () => void;
}

const round = (n: number, d = 2): number => +n.toFixed(d);

/** Nearest-rank percentile of a sorted array (p in 0..100). */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? 0;
}

export function createPerfLog(capacity = PERF_WINDOW): PerfLog {
  const buckets = new Map<string, Bucket>();
  return {
    push: (s) => {
      let b = buckets.get(s.phase);
      if (!b) {
        b = { frames: 0, times: [], sum: 0, max: 0, over16: 0, maxDraws: 0, maxTriangles: 0, simSum: 0, simMax: 0, minAlt: Infinity, maxAlt: -Infinity };
        buckets.set(s.phase, b);
      }
      b.frames++;
      b.times.push(s.frameMs);
      if (b.times.length > capacity) b.times.shift();
      b.sum += s.frameMs;
      b.max = Math.max(b.max, s.frameMs);
      if (s.frameMs > 1000 / 60) b.over16++;
      b.maxDraws = Math.max(b.maxDraws, s.draws);
      b.maxTriangles = Math.max(b.maxTriangles, s.triangles);
      b.simSum += s.simMs;
      b.simMax = Math.max(b.simMax, s.simMs);
      b.minAlt = Math.min(b.minAlt, s.altitude);
      b.maxAlt = Math.max(b.maxAlt, s.altitude);
    },
    summary: () =>
      [...buckets.entries()].map(([phase, b]) => {
        const sorted = [...b.times].sort((x, y) => x - y);
        return {
          phase,
          frames: b.frames,
          avgMs: round(b.sum / Math.max(1, b.frames)),
          p50Ms: round(percentile(sorted, 50)),
          p95Ms: round(percentile(sorted, 95)),
          p99Ms: round(percentile(sorted, 99)),
          maxMs: round(b.max),
          over16Share: round(b.over16 / Math.max(1, b.frames), 3),
          maxDraws: b.maxDraws,
          maxTriangles: b.maxTriangles,
          avgSimMs: round(b.simSum / Math.max(1, b.frames)),
          maxSimMs: round(b.simMax),
          minAltitude: round(b.minAlt),
          maxAltitude: round(b.maxAlt),
        };
      }),
    reset: () => buckets.clear(),
  };
}
