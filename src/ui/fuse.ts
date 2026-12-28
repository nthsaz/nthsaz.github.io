import type { Quality } from '../render/api';
import type { Settings } from './settings';
import type { Store } from './storage';

/** After this many seconds on screen the picture is no longer what could bring the page down. */
const SAFE = 60;

/**
 * A phone short of memory closes the whole page, usually while the city is being built, and opens it again without a word.
 * The only trace is a mark set when the picture is lit and taken away on every ordinary way out. A lock that dies with the page
 * tells it from the mark of another page of the game, still open.
 */
export class Fuse {
  private static readonly KEY = 'acendendo'; private static readonly LOCK = 'ultimo-dobre:aceso';
  /** How many visits in a row ended that way. */
  readonly blown: number;
  private left = 0; private row: number; private held = false;
  constructor(private store: Store, private locks: LockManager | undefined = typeof navigator === 'undefined' ? undefined : navigator.locks) { this.blown = this.row = Math.max(0, Math.floor(Number(store.get(Fuse.KEY)) || 0)); this.rest(); }
  /** Another page of the game is open and well: what looked like a fall is its mark. */
  async company(): Promise<boolean> {
    let other = false;
    try { other = !!(await this.locks?.query())?.held?.some(l => l.name === Fuse.LOCK); } catch { /* the browser does not let it be asked */ }
    if (other) this.row = 0;
    return other;
  }
  /** The picture is being lit. */
  arm() {
    this.left = SAFE; this.store.set(Fuse.KEY, String(this.row + 1));
    if (this.held) return;
    this.held = true;
    try { this.locks?.request(Fuse.LOCK, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {}); } catch { /* nor held */ }
  }
  /** Time passes with the picture on screen. */
  burn(dt: number) { if (this.left > 0 && (this.left -= dt) <= 0) { this.row = 0; this.rest(); } }
  /** The page leaves the screen on its own terms. */
  rest() { this.left = 0; this.store.remove(Fuse.KEY); }
}

/** One level lighter, chosen by the game and not by the player, so it may climb back some day. Null when there is nothing to change. */
export function lighter(s: Settings, now: number, to?: Quality): Pick<Settings, 'quality' | 'judged'> | null {
  return s.autoQuality && s.quality !== 'baixa' ? { quality: to ?? (s.quality === 'alta' ? 'media' : 'baixa'), judged: now } : null;
}

/** What to change after visits that fell. The level the player chose is given up only when it fell twice in a row: with the options out of reach there is no other way back in. */
export function afterFall(s: Settings, blown: number, now: number): Partial<Settings> | null {
  if (!blown) return null;
  if (s.autoQuality || blown < 2) return lighter(s, now);
  const less = lighter({ ...s, autoQuality: true }, now);
  return less && { ...less, autoQuality: true };
}
