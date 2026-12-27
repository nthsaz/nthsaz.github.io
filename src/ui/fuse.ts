import type { Quality } from '../render/api';
import type { Settings } from './settings';
import type { Store } from './storage';

/** After this many seconds on screen the picture is no longer what could bring the page down. */
const SAFE = 60;

/**
 * A phone short of memory closes the whole page, usually while the city is being built, and opens it again without a word.
 * The only trace is a mark set when the picture is lit and taken away on every ordinary way out.
 */
export class Fuse {
  private static readonly KEY = 'acendendo';
  /** The last visit ended that way. */
  readonly blown: boolean;
  private left = 0;
  constructor(private store: Store) { this.blown = store.get(Fuse.KEY) !== null; this.rest(); }
  /** The picture is being lit. */
  arm() { this.left = SAFE; this.store.set(Fuse.KEY, '1'); }
  /** Time passes with the picture on screen. */
  burn(dt: number) { if (this.left > 0 && (this.left -= dt) <= 0) this.rest(); }
  /** The page leaves the screen on its own terms. */
  rest() { this.left = 0; this.store.remove(Fuse.KEY); }
}

/** One level lighter, chosen by the game and not by the player, so it may climb back some day. Null when there is nothing to change. */
export function lighter(s: Settings, now: number, to?: Quality): Pick<Settings, 'quality' | 'judged'> | null {
  return s.autoQuality && s.quality !== 'baixa' ? { quality: to ?? (s.quality === 'alta' ? 'media' : 'baixa'), judged: now } : null;
}
