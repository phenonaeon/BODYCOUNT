// When and how hard a witness body strikes, for the audio bus (M2, D-016).
// Pure: no three.js, no Rapier, no three-avbd; node-tested in tools/audio/audio.mts.
//
// THREE SOURCES, one impact per landing:
//   rapier     a hero promoted on its Rapier ground contact (promotion reason
//              'contact': a missed pile) strikes now, at its trunk speed from
//              the step before the contact resolved it.
//   contact    a watched pile ragdoll: three-avbd reports its trunk's first
//              begin contact (World.onContact via PileSolver). Timing, place and
//              surface (ground or pile) are the solver's; the speed is the
//              trunk's free-flight speed at that moment (it flew ballistic from
//              the handoff until that contact), so it does not hang on how
//              three-avbd's first-step impulse ramps.
//   predicted  everyone else: ballistic fall from the handoff to the surface
//              estimate under it (the bench's cone or real pile grid), played
//              when sim time reaches it. Zero GPU cost, but the surface is as of
//              the last readback (0.5 s old) and a body landing on another
//              arrival lands early in fact and late in sound.
// A watched ragdoll that reports nothing by its predicted landing plus
// `fallbackGraceS` lands by prediction ('fallback', late by the grace).
// After its landing, a watched trunk's further begins above the audible
// speed (impulse over trunk mass) are secondary impacts: the body tumbling.
//
// COST (why the watch set is bounded): three-avbd runs its contact pass every
// step while any body reports; events reach the CPU only with a readback, so
// the bench polls (PileSolver.pollContacts) every few steps while it watches,
// and each poll copies the event buffer and, with plastic joints, every joint
// record. So at most `maxWatched` trunks report at once, each for its landing
// plus `watchAfterLandingS`; past the cap, bodies land by prediction.

import { IMPACT_LIMITS, type Surface } from '../../audio/impact.ts';
import { MASS, TRUNK_HALF } from '../../physics/rapier/ragdollLayout.ts';

export type Vec3 = [number, number, number];

export interface LandingConfig {
  readonly soundMassKg: number;
  readonly trunkMassKg: number;
  readonly touchdownY: number;
  readonly gravity: number;
  readonly groundBelowY: number;
  readonly maxWatched: number;
  readonly watchAfterLandingS: number;
  readonly watchMaxS: number;
  readonly fallbackGraceS: number;
  readonly maxLateS: number;
  readonly secondaryGapS: number;
  readonly maxSecondaries: number;
  readonly minSpeedMS: number;
}

export const LANDING_DEFAULTS: LandingConfig = {
  /**
   * The mass the sound is given: a person's. The gray-box ragdoll weighs 8.15 kg
   * in both solvers (ragdollShape.ts MASS, a solver tuning), which would sound
   * like a small animal. Speeds and impulses use the sim masses.
   */
  soundMassKg: 70,
  /** Sim mass of the trunk: a begin's impulse over it is the trunk's closing speed. */
  trunkMassKg: MASS.trunk,
  /** Trunk centre above the surface at touchdown: its half thickness, lying flat. */
  touchdownY: TRUNK_HALF[2],
  gravity: 9.81,
  /** Below this the surface counts as bare ground (m). */
  groundBelowY: 0.25,
  /** Trunks reporting contacts at once. */
  maxWatched: 32,
  watchAfterLandingS: 1.5,
  watchMaxS: 4,
  fallbackGraceS: 0.25,
  /** Events older than this when they arrive (sim s) make no sound: it would follow the sight too late. */
  maxLateS: 0.2,
  secondaryGapS: 0.15,
  maxSecondaries: 4,
  minSpeedMS: IMPACT_LIMITS.minSpeedMS,
};

export interface Landing {
  /** From the handoff to touchdown (s). */
  readonly delayS: number;
  /** |v| at touchdown (m/s). */
  readonly speed: number;
  readonly position: Vec3;
  readonly surface: Surface;
}

/** Free-flight speed t seconds after leaving with velocity v. */
export function ballisticSpeed(velocity: Readonly<Vec3>, t: number, gravity = LANDING_DEFAULTS.gravity): number {
  return Math.hypot(velocity[0], velocity[1] - gravity * t, velocity[2]);
}

/**
 * Ballistic touchdown of a trunk leaving `root` with `velocity` (stage-local,
 * +Y up) onto the surface `surfaceAt(x, z)`: solved under the start, then again
 * under that touchdown point (the surface moves under a body thrown sideways).
 */
export function predictLanding(
  root: Readonly<Vec3>,
  velocity: Readonly<Vec3>,
  surfaceAt: (x: number, z: number) => number,
  config: Partial<LandingConfig> = {},
): Landing {
  const c = { ...LANDING_DEFAULTS, ...config };
  const solve = (surfaceY: number): number => {
    const d = root[1] - surfaceY - c.touchdownY;
    if (d <= 0) return 0;
    const vy = velocity[1];
    return (vy + Math.sqrt(vy * vy + 2 * c.gravity * d)) / c.gravity;
  };
  let surfaceY = surfaceAt(root[0], root[2]);
  let t = solve(surfaceY);
  surfaceY = surfaceAt(root[0] + velocity[0] * t, root[2] + velocity[2] * t);
  t = solve(surfaceY);
  return {
    delayS: t,
    speed: ballisticSpeed(velocity, t, c.gravity),
    position: [root[0] + velocity[0] * t, surfaceY, root[2] + velocity[2] * t],
    surface: surfaceY < c.groundBelowY ? 'ground' : 'pile',
  };
}

export type ImpactSource = 'rapier' | 'contact' | 'predicted' | 'fallback' | 'secondary';

export interface LandingImpact {
  readonly ragdoll: number;
  /** 0 for the landing, 1.. for secondaries: with the ragdoll, a replayable seed. */
  readonly ordinal: number;
  /** Sim time it happened (s). */
  readonly timeS: number;
  readonly mass: number;
  readonly speed: number;
  readonly position: Vec3;
  readonly surface: Surface;
  readonly source: ImpactSource;
}

interface Track {
  readonly promotedS: number;
  readonly velocity: Vec3;
  readonly landing: Landing;
  watched: boolean;
  landedS: number | null;
  landingSpeed: number;
  lastImpactS: number;
  ordinal: number;
}

export type LandingStats = Record<ImpactSource | 'late' | 'grazes' | 'muffled', number>;

export class LandingTracker {
  readonly config: LandingConfig;
  readonly stats: LandingStats = { rapier: 0, contact: 0, predicted: 0, fallback: 0, secondary: 0, late: 0, grazes: 0, muffled: 0 };
  private readonly tracks = new Map<number, Track>();
  private watchedCount = 0;

  constructor(config: Partial<LandingConfig> = {}) {
    this.config = { ...LANDING_DEFAULTS, ...config };
  }

  /** Trunks reporting contacts now. */
  get watched(): number {
    return this.watchedCount;
  }

  /** Ragdolls handed off that have not landed yet. */
  get pending(): number {
    let n = 0;
    for (const t of this.tracks.values()) if (t.landedS === null) n++;
    return n;
  }

  canWatch(): boolean {
    return this.watchedCount < this.config.maxWatched;
  }

  isWatched(ragdoll: number): boolean {
    return this.tracks.get(ragdoll)?.watched ?? false;
  }

  /** A hero handed off above the surface. `watch` only if `canWatch()` (and the bench then reports the trunk's contacts). */
  add(ragdoll: number, nowS: number, velocity: Readonly<Vec3>, landing: Landing, watch: boolean): void {
    const watched = watch && this.canWatch();
    if (watched) this.watchedCount++;
    this.tracks.set(ragdoll, {
      promotedS: nowS, velocity: [velocity[0], velocity[1], velocity[2]], landing, watched,
      landedS: null, landingSpeed: landing.speed, lastImpactS: -Infinity, ordinal: 0,
    });
  }

  /** A hero handed off on its Rapier ground contact: it strikes now. Watched, its tumble that follows is heard too. */
  landedNow(ragdoll: number, nowS: number, speed: number, position: Readonly<Vec3>, watch: boolean): LandingImpact {
    const watched = watch && this.canWatch();
    if (watched) this.watchedCount++;
    const p: Vec3 = [position[0], position[1], position[2]];
    this.tracks.set(ragdoll, {
      promotedS: nowS, velocity: [0, 0, 0], landing: { delayS: 0, speed, position: p, surface: 'ground' }, watched,
      landedS: nowS, landingSpeed: speed, lastImpactS: nowS, ordinal: 1,
    });
    if (!watched) this.tracks.delete(ragdoll);
    this.stats.rapier++;
    return { ragdoll, ordinal: 0, timeS: nowS, mass: this.config.soundMassKg, speed, position: p, surface: 'ground', source: 'rapier' };
  }

  /**
   * A begin contact of a watched ragdoll's trunk, delivered at `nowS`, from
   * the step at `eventS`. Returns the impact to play, or null.
   */
  contact(ragdoll: number, eventS: number, nowS: number, impulse: number, point: Readonly<Vec3>, surface: Surface): LandingImpact | null {
    const t = this.tracks.get(ragdoll);
    if (t === undefined || !t.watched) return null;
    const c = this.config;
    const closing = impulse / c.trunkMassKg;
    const late = nowS - eventS > c.maxLateS;
    const position: Vec3 = [point[0], point[1], point[2]];
    if (t.landedS === null) {
      if (closing < c.minSpeedMS) {
        this.stats.grazes++;
        return null;
      }
      t.landedS = eventS;
      t.lastImpactS = eventS;
      t.landingSpeed = ballisticSpeed(t.velocity, Math.max(0, eventS - t.promotedS), c.gravity);
      t.ordinal = 1;
      if (late) {
        this.stats.late++;
        return null;
      }
      this.stats.contact++;
      return { ragdoll, ordinal: 0, timeS: eventS, mass: c.soundMassKg, speed: t.landingSpeed, position, surface, source: 'contact' };
    }
    if (closing < c.minSpeedMS) return null;
    if (eventS - t.lastImpactS < c.secondaryGapS || t.ordinal > c.maxSecondaries) {
      this.stats.muffled++;
      return null;
    }
    t.lastImpactS = eventS;
    const ordinal = t.ordinal++;
    if (late) {
      this.stats.late++;
      return null;
    }
    this.stats.secondary++;
    return { ragdoll, ordinal, timeS: eventS, mass: c.soundMassKg, speed: Math.min(closing, t.landingSpeed), position, surface, source: 'secondary' };
  }

  /** To sim time `nowS`: landings due by prediction (or fallback), and ragdolls whose watch ends now. */
  update(nowS: number): { impacts: LandingImpact[]; unwatch: number[] } {
    const c = this.config;
    const impacts: LandingImpact[] = [];
    const unwatch: number[] = [];
    for (const [ragdoll, t] of this.tracks) {
      if (t.landedS === null) {
        const dueS = t.promotedS + t.landing.delayS;
        if (nowS >= dueS + (t.watched ? c.fallbackGraceS : 0)) {
          const source: ImpactSource = t.watched ? 'fallback' : 'predicted';
          t.landedS = dueS;
          t.lastImpactS = nowS;
          t.ordinal = 1;
          this.stats[source]++;
          impacts.push({ ragdoll, ordinal: 0, timeS: dueS, mass: c.soundMassKg, speed: t.landing.speed, position: t.landing.position, surface: t.landing.surface, source });
        }
      }
      if (t.watched && ((t.landedS !== null && nowS >= t.landedS + c.watchAfterLandingS) || nowS >= t.promotedS + c.watchMaxS)) {
        t.watched = false;
        this.watchedCount--;
        unwatch.push(ragdoll);
      }
      if (!t.watched && t.landedS !== null) this.tracks.delete(ragdoll);
    }
    return { impacts, unwatch };
  }

  /** Forgets a ragdoll (frozen, removed). Returns whether its trunk was reporting, so the bench can turn that off. */
  drop(ragdoll: number): boolean {
    const t = this.tracks.get(ragdoll);
    if (t === undefined) return false;
    this.tracks.delete(ragdoll);
    if (t.watched) this.watchedCount--;
    return t.watched;
  }
}
