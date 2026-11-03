// Rapier → AVBD promotion policy (deep dive §2; ARCHITECTURE physics/; todo
// M1.5). Pure decisions over plain data: no Rapier, no three-avbd, no
// three.js, so node can test it (tools/witness/witness.mts).
//
// THE TWO WORLDS DO NOT TOUCH. A Rapier hero in flight cannot collide with the
// pile, because the pile lives in the GPU solver. So "promotion on pile
// contact" has to happen *before* contact: the hero hands off while it is
// still above the pile surface, descending, and AVBD simulates the impact.
// The impact (the disturbance, the compression) is the pile's job (design
// spec §5), so it must happen in the pile solver anyway.
//
// A hero's life:
//   queued ──admit──▶ flight ──trigger──▶ promoted
// - queued: its release time has come but there is no capacity yet.
// - flight: a Rapier hero. Launching reserves its AVBD slot up front, so a
//   hero never arrives at a full pile with nowhere to go. That is the budget
//   guard: when the budget is full, bodies wait on the ground (the schedule
//   slips) rather than in the air.
// - promoted: handed to the pile solver. Terminal here; freezing (M1.1d) later
//   returns its slot via `freeze`.
// Triggers, first one wins:
//   1. near-pile: descending and the trunk centre within `promoteHeight` of
//      the pile surface under it;
//   2. contact: Rapier reports a contact (ground, a missed pile, a fixed prop);
//   3. timeout: in flight longer than planned × timeoutFactor + timeoutSlackS.
//
// HANDOFF → PileSolver (conceptual; this module does not import it). Both
// worlds use the same stage-local frame (scenes/witness/stage.ts), Y up,
// metres, so nothing is transformed:
//   Rapier trunk RigidBody.translation() → RagdollOptions.root
//   Rapier trunk RigidBody.rotation()    → RagdollOptions.rotation [x, y, z, w]
//   Rapier trunk RigidBody.linvel()      → RagdollOptions.velocity (addRagdoll gives every part this velocity)
//   per-part angvel() (and linvel = v_trunk + ω × r for exactness)
//                                        → PileSolver.setBodyState(part, { velocity, angularVelocity }) after creation
// then remove the Rapier ragdoll, keeping the per-ragdoll ink ID.
// GAP: addRagdoll builds the upright rest pose from root + rotation, so a
// hero's mid-air limb pose would snap upright at handoff. Either heroes fly
// near-rigid (their joints stiff in Rapier too), or the pile solver grows a
// posed constructor taking ten part transforms. With plastic joints (D-021),
// a posed constructor also makes the flight pose the joints' rest pose: the
// body keeps the shape it was thrown in. That is a look decision for the user.
// TIMING: Rapier and the pile both step at 1/60 s; the state after Rapier
// step k becomes the pile's state for its next step. `minPromoteHeight`
// allows `latencySteps` of travel between the decision and the pile owning it.

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

export const PROMOTION_DEFAULTS = {
  /** Tier 0: at most 32 heroes in flight (deep dive §3). */
  heroCap: 32,
  /**
   * Ragdolls the pile solver may simulate at once (in flight reservations
   * included). 500 is the D-021 spike's settled pile (5,000 bodies,
   * 30-36 ms/step on the dev laptop). Until the freeze tier exists nothing
   * leaves, so in M1 this is also the run's ceiling.
   */
  avbdBudget: 500,
  /** Trunk-centre height above the pile surface at which a descending hero hands off (m). */
  promoteHeight: 3,
  timeoutFactor: 1.25,
  timeoutSlackS: 0.5,
  dt: 1 / 60,
} as const;

export type PromotionConfig = { -readonly [K in keyof typeof PROMOTION_DEFAULTS]: number };

export type PromotionReason = 'near-pile' | 'contact' | 'timeout';

/** One Rapier hero's trunk state after a step, stage-local. */
export interface HeroSample {
  readonly timeS: number;
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly velocity: Vec3;
  readonly angularVelocity: Vec3;
  /** Rapier reported a contact for any part of this ragdoll this step. */
  readonly contact: boolean;
}

/** What the pile solver needs to continue the body (RagdollOptions plus spin). */
export interface HandoffState {
  readonly root: Vec3;
  readonly rotation: Quat;
  readonly velocity: Vec3;
  readonly angularVelocity: Vec3;
}

export type HeroPhase =
  | { readonly kind: 'queued'; readonly dueS: number }
  | { readonly kind: 'flight'; readonly dueS: number; readonly launchedS: number; readonly plannedFlightS: number }
  | {
      readonly kind: 'promoted';
      readonly dueS: number;
      readonly launchedS: number;
      readonly promotedS: number;
      readonly reason: PromotionReason;
      /** Trunk-centre height above the pile surface at handoff (negative = already inside it). */
      readonly clearance: number;
      readonly handoff: HandoffState;
    };

/** Shared capacity: heroes in flight (each holding a reserved pile slot) and ragdolls active in the pile. */
export interface Ledger {
  readonly inFlight: number;
  readonly pileActive: number;
}

export const EMPTY_LEDGER: Ledger = { inFlight: 0, pileActive: 0 };

const withDefaults = (config: Partial<PromotionConfig>): PromotionConfig => ({ ...PROMOTION_DEFAULTS, ...config });

/** Whether one more hero may launch now. */
export function canLaunch(ledger: Ledger, config: Partial<PromotionConfig> = {}): boolean {
  const c = withDefaults(config);
  return ledger.inFlight < c.heroCap && ledger.inFlight + ledger.pileActive < c.avbdBudget;
}

/** queued → flight, if capacity allows; otherwise the hero stays queued. */
export function admitHero(
  phase: HeroPhase,
  ledger: Ledger,
  nowS: number,
  plannedFlightS: number,
  config: Partial<PromotionConfig> = {},
): { phase: HeroPhase; ledger: Ledger } {
  if (phase.kind !== 'queued' || nowS < phase.dueS || !canLaunch(ledger, config)) return { phase, ledger };
  return {
    phase: { kind: 'flight', dueS: phase.dueS, launchedS: nowS, plannedFlightS },
    ledger: { inFlight: ledger.inFlight + 1, pileActive: ledger.pileActive },
  };
}

/** Which trigger fires for a hero in flight, if any. `surfaceY` is the pile (or ground) height under the hero. */
export function promotionTrigger(
  phase: Extract<HeroPhase, { kind: 'flight' }>,
  sample: HeroSample,
  surfaceY: number,
  config: Partial<PromotionConfig> = {},
): PromotionReason | null {
  const c = withDefaults(config);
  if (sample.velocity[1] < 0 && sample.position[1] - surfaceY <= c.promoteHeight) return 'near-pile';
  if (sample.contact) return 'contact';
  if (sample.timeS - phase.launchedS > phase.plannedFlightS * c.timeoutFactor + c.timeoutSlackS) return 'timeout';
  return null;
}

/** flight → promoted when a trigger fires. Moves the hero's reservation into the pile. */
export function stepHero(
  phase: HeroPhase,
  ledger: Ledger,
  sample: HeroSample,
  surfaceY: number,
  config: Partial<PromotionConfig> = {},
): { phase: HeroPhase; ledger: Ledger } {
  if (phase.kind !== 'flight') return { phase, ledger };
  const reason = promotionTrigger(phase, sample, surfaceY, config);
  if (reason === null) return { phase, ledger };
  return {
    phase: {
      kind: 'promoted',
      dueS: phase.dueS,
      launchedS: phase.launchedS,
      promotedS: sample.timeS,
      reason,
      clearance: sample.position[1] - surfaceY,
      handoff: handoffFrom(sample),
    },
    ledger: { inFlight: ledger.inFlight - 1, pileActive: ledger.pileActive + 1 },
  };
}

/** A ragdoll leaves the active pile (M1.1d freeze tier): its slot returns to the budget. */
export function freeze(ledger: Ledger, count = 1): Ledger {
  return { inFlight: ledger.inFlight, pileActive: Math.max(0, ledger.pileActive - count) };
}

/** The pile solver's creation inputs from the hero's last Rapier state. */
export function handoffFrom(sample: HeroSample): HandoffState {
  const { position: p, rotation: q, velocity: v, angularVelocity: w } = sample;
  return {
    root: [p[0], p[1], p[2]],
    rotation: [q[0], q[1], q[2], q[3]],
    velocity: [v[0], v[1], v[2]],
    angularVelocity: [w[0], w[1], w[2]],
  };
}

/**
 * The lowest safe `promoteHeight`: the body's reach below its trunk centre
 * (feet, for a falling body) plus the distance it covers at landing speed
 * while the handoff takes effect. Below this, parts are inside the pile when
 * the pile solver first sees them.
 */
export function minPromoteHeight(maxLandingSpeed: number, reach: number, latencySteps = 2, dt: number = PROMOTION_DEFAULTS.dt): number {
  return reach + maxLandingSpeed * dt * latencySteps;
}
