/** Sound building blocks. Works on a live context and on an offline one, which is how the sounds are measured. */
export interface Tone { f: number; to?: number; type?: OscillatorType; wave?: PeriodicWave; a?: number; d: number; g: number; hold?: number }
export interface Hiss { type?: BiquadFilterType; f: number; /** peak frequency reached halfway */ mid?: number; to?: number; q?: number; a?: number; d: number; g: number; hold?: number; brown?: boolean }

const SILENT = 1e-4;
export class Synth {
  readonly white: AudioBuffer; readonly brown: AudioBuffer;
  /** Sources started since the owner last looked; a stolen voice stops them. */
  started: AudioScheduledSourceNode[] = [];
  /** When the longest of them is over. */
  until = 0;
  constructor(readonly ctx: BaseAudioContext) {
    this.white = this.noise(2, false); this.brown = this.noise(4, true);
  }
  private noise(seconds: number, brown: boolean): AudioBuffer {
    const n = Math.floor(this.ctx.sampleRate * seconds), b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; d[i] = brown ? (last = (last + .02 * w) / 1.02) * 3.5 : w; }
    if (brown) for (let i = 0, m = 2000; i < m; i++) d[i] = d[i] * (i / m) + d[n - m + i] * (1 - i / m); // the loop point must not click
    return b;
  }
  gain(v: number, out: AudioNode): GainNode { const g = this.ctx.createGain(); g.gain.value = v; g.connect(out); return g; }
  filter(type: BiquadFilterType, f: number, q: number, out: AudioNode): BiquadFilterNode { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(out); return b; }
  private envelope(p: AudioParam, t: number, a: number, g: number, hold: number, d: number) {
    p.setValueAtTime(SILENT, t); p.exponentialRampToValueAtTime(Math.max(SILENT, g), t + a);
    if (hold) p.setValueAtTime(Math.max(SILENT, g), t + a + hold);
    p.exponentialRampToValueAtTime(SILENT, t + a + hold + d);
  }
  private run(s: AudioScheduledSourceNode, t: number, end: number) { s.start(t); s.stop(end + .02); this.started.push(s); this.until = Math.max(this.until, end); return end; }

  /** One oscillator that fades away. Returns when it ends. */
  tone(out: AudioNode, t: number, { f, to, type = 'sine', wave, a = .004, d, g, hold = 0 }: Tone): number {
    const o = this.ctx.createOscillator(), v = this.ctx.createGain(), end = t + a + hold + d;
    if (wave) o.setPeriodicWave(wave); else o.type = type;
    o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, end);
    this.envelope(v.gain, t, a, g, hold, d);
    o.connect(v).connect(out);
    return this.run(o, t, end);
  }
  /** Filtered noise that fades away. */
  hiss(out: AudioNode, t: number, { type = 'bandpass', f, mid, to, q = 1, a = .004, d, g, hold = 0, brown = false }: Hiss): number {
    const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), v = this.ctx.createGain(), end = t + a + hold + d;
    s.buffer = brown ? this.brown : this.white; s.loop = true;
    b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t);
    if (mid) b.frequency.exponentialRampToValueAtTime(mid, t + (end - t) * .45);
    if (to) b.frequency.exponentialRampToValueAtTime(to, end);
    this.envelope(v.gain, t, a, g, hold, d);
    s.connect(b).connect(v).connect(out);
    s.start(t, Math.random() * 1.5); s.stop(end + .02); this.started.push(s); this.until = Math.max(this.until, end);
    return end;
  }
  /** Struck metal: partials given as [ratio, level, decay]. */
  metal(out: AudioNode, t: number, f: number, g: number, parts: readonly (readonly [number, number, number])[], a = .002): number {
    let end = t;
    for (const [r, l, d] of parts) end = Math.max(end, this.tone(out, t, { f: f * r * (1 + (Math.random() - .5) * .004), a, d, g: g * l }));
    return end;
  }

  /** The bell this game is about. `f` is the prime; the minor third above it is what makes a church bell sound like one.
   *  The strong low partials come in slightly mistuned pairs, so the tail slowly beats. */
  bell(out: AudioNode, t: number, f: number, g: number, len: number, cracked = 0): number {
    const parts: [number, number, number, number][] = [ // ratio, level, share of the length, split
      [.5, .5, 1, .0012], [1, .5, .72, .0016], [1.19, .62, .5, .0022], [1.506, .26, .36, 0], [2, .72, .34, .0014], [2.52, .2, .2, 0],
      [2.67, .2, .18, 0], [3.01, .26, .14, 0], [4.13, .15, .09, 0], [5.42, .1, .055, 0], [6.8, .06, .035, 0]];
    if (cracked) parts.push([1.37, .34 * cracked, .16, .01], [1.74, .28 * cracked, .12, .012], [2.31, .2 * cracked, .08, 0]);
    let end = t;
    for (const [r, l, d, split] of parts) for (const k of split ? [1 - split, 1 + split] : [1])
      end = Math.max(end, this.tone(out, t, { f: f * r * k, a: r < 1 ? .03 : .003, d: len * d * (1 - cracked * .45), g: g * l * (split ? .5 : 1) }));
    this.hiss(out, t, { f: f * 14, q: .7, a: .001, d: .035, g: g * .55 }); // clapper
    this.tone(out, t, { f: f * .9, to: f * .4, a: .002, d: .09, g: g * .5 });
    return end;
  }

  /** Impulse response of a room: early slaps, then a tail that loses its brightness. */
  room(seconds: number, dark: number, early: number): AudioBuffer {
    const { sampleRate: sr } = this.ctx, n = Math.floor(sr * seconds), b = this.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const x = i / n, k = 1 - Math.min(.97, dark + x * (1 - dark) * .8); // one-pole low-pass that closes over time
        lp += ((Math.random() * 2 - 1) - lp) * k;
        d[i] = lp * Math.pow(1 - x, 2) * Math.exp(-4.2 * x) / Math.sqrt(k);
      }
      for (let e = 0; e < 7; e++) { const at = Math.floor(sr * (.011 + Math.random() * .07)); if (at < n) d[at] += (Math.random() < .5 ? -1 : 1) * early * (1 - e / 8); }
    }
    return b;
  }
}

const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'Eb3' -> Hz */
export function hz(n: string): number {
  const m = /^([A-G])(b|#)?(-?\d)$/.exec(n);
  if (!m) throw new Error(`nota inválida: ${n}`);
  return 440 * 2 ** ((NOTE[m[1]] + (m[2] === 'b' ? -1 : m[2] === '#' ? 1 : 0) + (+m[3] - 4) * 12 - 9) / 12);
}
