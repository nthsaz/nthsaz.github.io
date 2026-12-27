/** mulberry32. `seed` is the whole state, so a save can carry it. */
export class Rng {
  seed: number;
  constructor(seed: number) { this.seed = seed | 0; }
  next(): number {
    this.seed = (this.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  chance(p: number): boolean { return this.next() < p; }
}
