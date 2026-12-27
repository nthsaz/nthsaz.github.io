import type { Store } from './storage';

/** The saved journey, which every tab of this browser shares. A tab only writes over what it read or wrote itself: once another one
 *  has gone on with the journey, writing here would turn the clock back. */
export class Journey {
  static readonly KEY = 'jornada';
  private known: string | null = null;
  constructor(private store: Store) {}

  /** The journey as it is now. From here on this tab is the one going on with it. */
  read(): string | null { return this.known = this.store.get(Journey.KEY); }
  /** Another tab wrote since. A journey that was wiped, by the browser or by its owner, may be written again. */
  get overtaken(): boolean { const now = this.store.get(Journey.KEY); return now !== null && now !== this.known; }
  write(text: string): 'saved' | 'refused' | 'overtaken' {
    if (this.overtaken) return 'overtaken';
    this.known = text;
    return this.store.set(Journey.KEY, text) ? 'saved' : 'refused';
  }
  /** Keeps what could not be read, out of the way. */
  setAside(raw: string) { this.store.set(`${Journey.KEY}-ilegivel`, raw); }
}
