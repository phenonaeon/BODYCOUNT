// When is a witness run over? (todo M1.5 / M1 exit). The witness bench's
// `finished()` and autorun timeout, as one pure rule so the app's journey
// (src/app/journey.ts, the `witnessDone` signal) and the bench agree, and node
// can test it (tools/app/journey.mts).
//
// Done when every body has been released and promoted to the pile, and then:
//   - freeze tier on: every pile ragdoll is frozen (the heap is static records);
//   - freeze tier off: the fastest pile body has stayed under `settleSpeed`
//     for `settleHoldS`.
// Timed out (also done, flagged) `timeoutAfterS` after the last release, so a
// restless pile cannot hold the journey on the ground forever. Emission ended
// early (skip) counts the bodies released so far as the run.

export const COMPLETION_DEFAULTS = {
  /** m/s: the bench's SETTLE_SPEED. */
  settleSpeed: 0.15,
  /** s under settleSpeed: the bench's SETTLE_HOLD_S. */
  settleHoldS: 5,
  /** s after the last release: the bench's TIMEOUT_AFTER_S. */
  timeoutAfterS: 120,
} as const;

export type CompletionConfig = { -readonly [K in keyof typeof COMPLETION_DEFAULTS]: number };

export interface CompletionInput {
  simTime: number;
  /** Bodies the run will release (the plan's, or fewer once emission was ended). */
  bodies: number;
  released: number;
  promoted: number;
  frozen: number;
  freezeOn: boolean;
  /** Fastest active pile body at the last readback (m/s). */
  maxPileSpeed: number;
  /** Sim time of the plan's last release (s). */
  lastReleaseS: number;
}

export interface CompletionState {
  /** Sim time since which the pile has been calm (freeze off), or null. */
  calmSince: number | null;
}

export interface CompletionVerdict {
  done: boolean;
  timedOut: boolean;
  state: CompletionState;
}

export const INITIAL_COMPLETION: CompletionState = { calmSince: null };

export function witnessCompletion(input: CompletionInput, state: CompletionState, config: Partial<CompletionConfig> = {}): CompletionVerdict {
  const c: CompletionConfig = { ...COMPLETION_DEFAULTS, ...config };
  const allLanded = input.released >= input.bodies && input.promoted >= input.released;
  let calmSince: number | null = null;
  let settled = false;
  if (allLanded) {
    if (input.freezeOn) {
      settled = input.frozen >= input.promoted;
    } else {
      calmSince = input.maxPileSpeed < c.settleSpeed ? (state.calmSince ?? input.simTime) : null;
      settled = calmSince !== null && input.simTime - calmSince >= c.settleHoldS;
    }
  }
  if (settled) return { done: true, timedOut: false, state: { calmSince } };
  const timedOut = input.simTime > input.lastReleaseS + c.timeoutAfterS;
  return { done: timedOut, timedOut, state: { calmSince } };
}
