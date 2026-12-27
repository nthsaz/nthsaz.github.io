export interface Vec2 { x: number; y: number }

/** Radial deadzone: direction is untouched, magnitude is rescaled so it starts at 0 on the edge of the
 *  dead circle and reaches 1 a little before the rim (worn sticks never report a full 1). */
export function radialDeadzone(x: number, y: number, inner: number, out: Vec2, outer = .95): Vec2 {
  const m = Math.hypot(x, y);
  if (!(m > inner)) { out.x = out.y = 0; return out; } // also catches NaN
  const k = Math.min(1, (m - inner) / Math.max(.01, outer - inner)) / m;
  out.x = x * k; out.y = y * k;
  return out;
}

/** Splits one button into a tap (released early) and a hold. */
export class TapHold {
  private since = 0; private down = false; private long = false;
  constructor(readonly threshold = .2) {}
  press() { this.down = true; this.long = false; this.since = 0; }
  /** true when this release was a tap */
  release(): boolean { const tap = this.down && !this.long; this.down = this.long = false; return tap; }
  /** Advance time while the button is down. */
  update(dt: number) { if (this.down && (this.since += dt) >= this.threshold) this.long = true; }
  get holding() { return this.long; }
  cancel() { this.down = this.long = false; }
}

/** One step per flick of a stick: fires past `on` and only re-arms once back under `off`. */
export class Flick {
  private armed = true;
  constructor(readonly on = .72, readonly off = .35) {}
  update(x: number): -1 | 0 | 1 {
    const m = Math.abs(x);
    if (this.armed && m >= this.on) { this.armed = false; return x < 0 ? -1 : 1; }
    if (m <= this.off) this.armed = true;
    return 0;
  }
}

/** Presses wait here until a tick takes them, one tick each. Frames without a tick lose nothing. */
export class EdgeLatch {
  private n: Uint8Array;
  constructor(size: number) { this.n = new Uint8Array(size); }
  press(i: number) { if (this.n[i] < 2) this.n[i]++; }
  take(i: number): boolean { if (!this.n[i]) return false; this.n[i]--; return true; }
  clear() { this.n.fill(0); }
}

/** Analog trigger as a button, with a gap between press and release so it doesn't chatter. */
export const triggerDown = (value: number, was: boolean) => value > (was ? .3 : .5);

export const wrapAngle = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
