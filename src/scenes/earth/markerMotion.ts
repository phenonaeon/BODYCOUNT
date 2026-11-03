// Tombstone motion as a pure function (M1.4c pulse, D-020 quiver, M2 reduced
// motion). markers.ts applies the pose; node tests it (tools/earth/markers.mts).
//
//   motion on   counted events pulse (scale beat at pulseHz); uncounted events
//               quiver (an irregular roll about the face normal, D-020).
//   motion off  (reduced motion: the motion.ts `markerMotion` budget) nothing
//               moves. Counted stones stand at rest. Uncounted stones keep a
//               STATIC distinguishing mark in place of the quiver, so "unknown"
//               still reads apart from "small".
//
// The static mark is PROVISIONAL. How still mode marks an unknown count is a
// pending user ruling (tasks/journalism-a11y-2026-11-03.md, "Needs the user's
// words or calls" item 14). Until then it is a fixed roll, held in the one
// constant below.

/** Beat amplitude: a counted stone swells by this share at each pulse. */
export const PULSE_GAIN = 0.14;
/** Beat decay within one period (higher = sharper beat). */
export const PULSE_DECAY = 6;
/** Peak quiver angle (rad) about the face normal for events with no count (D-020). */
export const QUIVER = 0.06;
/**
 * PROVISIONAL (pending user ruling): the static roll (rad) about the face normal
 * that marks an uncounted stone when motion is reduced. About 5.7°, larger than
 * the quiver's peak so it reads as a set lean rather than a frozen tremor.
 */
export const STILL_UNCOUNTED_TILT = 0.1;

export interface MarkerPose {
  /** Uniform scale factor on the screen-constant height. */
  scale: number;
  /** Roll (rad) about the stone's face normal. */
  roll: number;
}

/**
 * Pose of one stone. `hz` is pulseHz (0 = no established count), `phase` in
 * [0, 1) staggers events, `time` in seconds, `motion` is the motion budget's
 * `markerMotion`. Writes into `out` (no per-marker allocation each frame).
 */
export function markerPose(hz: number, phase: number, time: number, motion: boolean, out: MarkerPose = { scale: 1, roll: 0 }): MarkerPose {
  out.scale = 1;
  out.roll = 0;
  if (hz > 0) {
    if (motion) out.scale = 1 + PULSE_GAIN * Math.exp(-((time * hz + phase) % 1) * PULSE_DECAY);
    return out;
  }
  if (!motion) {
    out.roll = STILL_UNCOUNTED_TILT;
    return out;
  }
  // D-020: the tremor is irregular (incommensurate frequencies, per-event
  // offsets), so it never settles into a rhythm that could be read as a rate.
  const o = phase * 40;
  out.roll = QUIVER * (0.55 * Math.sin(time * 23.1 + o) + 0.3 * Math.sin(time * 37.9 + 1.7 * o) + 0.15 * Math.sin(time * 61.3 + 2.9 * o));
  return out;
}

/** The marker clock: seconds of animation, which stand still while paused. */
export interface MarkerClock {
  time: number;
  last: number | null;
}

/** Advances the clock to `now` (seconds) when `running`; returns the animation time. */
export function tickMarkerClock(clock: MarkerClock, now: number, running: boolean): number {
  if (running && clock.last !== null) clock.time += Math.max(0, now - clock.last);
  clock.last = now;
  return clock.time;
}
