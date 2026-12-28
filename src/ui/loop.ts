import { TICK } from '../shared/types';

/** Turns uneven frame times into whole 1/60 s ticks. */
export class FixedLoop {
  private acc = 0; private frozen = 0;
  /** After this many ticks in one frame the rest of the backlog is dropped: slow devices run slower instead of stalling. */
  constructor(readonly maxTicks = 5) {}
  /** How many ticks to run now. */
  advance(dt: number): number {
    if (this.frozen > 0) {
      const f = Math.min(this.frozen, dt);
      this.frozen -= f; dt -= f;
    }
    this.acc += dt;
    let n = Math.floor(this.acc / TICK + 1e-6);
    if (n > this.maxTicks) { n = this.maxTicks; this.acc = 0; } else this.acc = Math.max(0, this.acc - n * TICK);
    return n;
  }
  /** Hit-stop. A longer freeze replaces a shorter one; they never add up. */
  freeze(seconds: number) { this.frozen = Math.max(this.frozen, seconds); }
  get freezing() { return this.frozen > 0; }
  /** 0..1 between the previous tick and the current one. */
  get alpha() { return Math.min(1, this.acc / TICK); }
  reset() { this.acc = 0; this.frozen = 0; }
}

/**
 * Screens of 120 Hz and more ask for an image twice for every step of the rules. On a phone that mostly buys heat and an
 * empty battery, so an image stays for 1/60 s there. Slower screens, 90 Hz included, get one on every beat: halving those would show.
 */
export class Beat {
  private last = 0; private drawn = 0; private every = 1000 / 60;
  /** Told of every beat of the screen, in ms. True when it is time for an image. */
  due(now: number, calm: boolean): boolean {
    this.every += (Math.min(50, Math.max(0, now - this.last)) - this.every) * .1; this.last = now;
    if (calm && this.every < 9.5 && now - this.drawn < 1000 / 60 - this.every / 2) return false;
    this.drawn = now;
    return true;
  }
}
