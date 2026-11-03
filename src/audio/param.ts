// A level held on one AudioParam and moved only by linear ramps whose shape
// this object remembers, so the value at any scheduled time is known in JS.
// Two reasons: a ramp to 0 reaches exact 0 (digital silence, which
// setTargetAtTime never does), and offline renders can schedule ahead of
// time without reading param.value, which is stale until rendering runs.
// No Web Audio calls at import time; the type is the only DOM dependency.

export class ParamLevel {
  private readonly param: AudioParam;
  private fromValue: number;
  private toValue: number;
  private startS = 0;
  private endS = 0;

  constructor(param: AudioParam, initial: number) {
    this.param = param;
    this.fromValue = initial;
    this.toValue = initial;
    param.value = initial;
  }

  /** The scheduled value at time t (context seconds). */
  valueAt(t: number): number {
    if (t >= this.endS) return this.toValue;
    if (t <= this.startS) return this.fromValue;
    return this.fromValue + ((this.toValue - this.fromValue) * (t - this.startS)) / (this.endS - this.startS);
  }

  /** The value the level is heading for (or holding). */
  get target(): number {
    return this.toValue;
  }

  /** Ramps linearly from wherever the level is at `when` to `target`, arriving at when + rampS. */
  to(target: number, when: number, rampS: number): void {
    const from = this.valueAt(when);
    this.param.cancelScheduledValues(when);
    this.param.setValueAtTime(from, when);
    if (rampS > 0) this.param.linearRampToValueAtTime(target, when + rampS);
    else this.param.setValueAtTime(target, when);
    this.fromValue = from;
    this.toValue = target;
    this.startS = when;
    this.endS = when + Math.max(0, rampS);
  }
}
