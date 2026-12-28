/** What a gamepad says this instant, in the order of the browsers' standard map: 0-3 the four actions, 4-5 shoulders, 6-7 triggers, 8-9 the small ones, 10-11 stick clicks, 12-15 the cross, 16 the maker's. */
export interface PadState { n: number; buttons: Float32Array; lx: number; ly: number; rx: number; ry: number }
export const padState = (): PadState => ({ n: 0, buttons: new Float32Array(32), lx: 0, ly: 0, rx: 0, ry: 0 });

const value = (b: GamepadButton | undefined) => (b ? Math.max(b.value, +b.pressed) : 0);
/** Linux lists the same eight axes for every modern gamepad: stick, trigger, stick, trigger, cross. The buttons come in one of two orders. */
const XBOX = [0, 1, 2, 3, 4, 5, 8, 9, 16, 10, 11], PLAYSTATION = [0, 1, 3, 2, 4, 5, 6, 7, 8, 9, 16, 10, 11];

/** Over Bluetooth many send both sticks first, then the right trigger, the left one and the cross, with two gaps among the buttons. */
const BLUETOOTH = [0, 1, -1, 2, 3, -1, 4, 5, 6, 7, 8, 9, 16, 10, 11];

/** One gamepad, as the browser gives it or put in order here. Browsers leave the ones they don't know as they come, with triggers among the
 *  sticks that rest at the end of their range: read as a stick, one of those would turn the camera for ever. */
export class PadReader {
  private id = ''; private rest: number[] = []; private calm: number[] = []; private air = false;
  /** `fresh` when this gamepad was just picked up. */
  read(p: Gamepad, out: PadState, fresh: boolean): PadState {
    const ax = p.axes, bs = p.buttons, B = out.buttons, at = (i: number) => ax[i] ?? 0;
    if (fresh || p.id !== this.id) {
      this.id = p.id; this.rest = [...ax]; this.calm = ax.map(() => 0);
      this.air = ax.length === 8 && ax[4] < -.9 && ax[5] < -.9 && Math.abs(ax[2]) < .5 && Math.abs(ax[3]) < .5;
    }
    B.fill(0); out.lx = at(0); out.ly = at(1);
    if (p.mapping === 'standard' || ax.length !== 8) {
      out.n = Math.min(bs.length, 32); for (let b = 0; b < out.n; b++) B[b] = value(bs[b]);
      const stick = p.mapping === 'standard' ? at : (i: number) => (this.centred(i, at(i)) ? at(i) : 0);
      out.lx = stick(0); out.ly = stick(1); out.rx = stick(2); out.ry = stick(3);
      return out;
    }
    const order = this.air && bs.length > 14 ? BLUETOOTH : bs.length > 11 ? PLAYSTATION : XBOX, [lt, rt, rx, ry] = this.air ? [5, 4, 2, 3] : [2, 5, 3, 4];
    out.n = 17; for (let b = 0; b < order.length; b++) if (order[b] >= 0) B[order[b]] = value(bs[b]);
    // Before it is first touched a trigger may say 0, the middle of its range: that is not a pull.
    for (const [b, i] of [[6, lt], [7, rt]]) B[b] = Math.max(B[b], this.moved(i, at(i)) ? (at(i) + 1) / 2 : 0);
    B[12] = Math.max(0, -at(7)); B[13] = Math.max(0, at(7)); B[14] = Math.max(0, -at(6)); B[15] = Math.max(0, at(6));
    out.rx = at(rx); out.ry = at(ry);
    return out;
  }
  /** Not a trigger: it was not at one end when the gamepad was picked up, or has settled in the middle since. */
  private centred(i: number, v: number) {
    if (Math.abs(this.rest[i] ?? 0) <= .5) return true;
    this.calm[i] = Math.abs(v) < .1 ? this.calm[i] + 1 : 0;
    if (this.calm[i] > 30) this.rest[i] = 0;
    return false;
  }
  private moved(i: number, v: number) { if (this.rest[i] === 0 && v !== 0) this.rest[i] = -1; return this.rest[i] !== 0; }
}
