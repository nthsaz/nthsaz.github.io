const STEPS = [1, .85, .72, .6, .5];
/** Seconds of play judged at a time. */
const WINDOW = 1.5;
/** Frames longer than this feel slow; shorter than this leave room to try more. */
const SLOW = 1 / 48, ROOM = 1 / 56;
/** Good windows in a row before drawing more is tried again. Triples every time the attempt fails. */
const PATIENCE = 8;

/**
 * Keeps the game fluid on devices that cannot draw it all in time. It watches how long frames take and answers
 * with a fraction of the drawing resolution: quick to lower it, slow to raise it, and it gives up when that does not help.
 */
export class Pace {
  /** Fraction of the full drawing resolution to use now. */
  scale = STEPS[0]!;
  /** Slow even at the lowest resolution: only a lighter quality level can help. */
  stuck = false;
  private step = 0; private times: number[] = []; private sum = 0;
  private start = 0; private good = 0; private patience = PATIENCE; private trying = false;

  /** `dt`: seconds since the previous drawn frame. True when `scale` changed. */
  frame(dt: number): boolean {
    if (!(dt > 0) || dt > .25) { this.forget(); return false; } // the app was away, or loading
    this.times.push(dt); this.sum += dt;
    if (this.sum < WINDOW || this.times.length < 12) return false;
    const typical = this.times.sort((a, b) => a - b)[this.times.length >> 1]!; // one long frame is a hitch, not a slow device
    this.forget();
    return typical > SLOW ? this.slow(typical) : this.fine(typical);
  }
  /** Starts over, for a new quality level. */
  reset() { this.forget(); this.stuck = this.trying = false; this.good = 0; this.patience = PATIENCE; this.go(0); }

  private slow(typical: number): boolean {
    this.good = 0;
    if (this.trying) { this.trying = false; this.patience *= 3; return this.go(this.step + 1); }
    if (this.stuck) return false;
    if (this.step === 0) this.start = typical;
    if (this.step < STEPS.length - 1) return this.go(this.step + 1);
    this.stuck = true;
    return typical > this.start * .85 ? this.go(0) : false; // drawing less changed nothing, so keep the sharp image
  }
  private fine(typical: number): boolean {
    this.good++;
    if (this.good > 1) this.trying = false;
    if (this.step === 0 || typical > ROOM || this.good < this.patience) return false;
    this.good = 0; this.trying = true;
    return this.go(this.step - 1);
  }
  private go(step: number): boolean {
    const was = this.scale;
    this.step = step; this.scale = STEPS[step]!;
    return this.scale !== was;
  }
  private forget() { this.times.length = 0; this.sum = 0; }
}
