import { SFX, TOLL } from './sfx';
import { type Instrument, type Note, readBar, type Score } from './scores';
import { hz, type Synth } from './synth';

const PAN: Record<Instrument, number> = { baixo: 0, cordas: -.28, coro: .12, orgao: 0, cravo: .34, metais: .22, tremolo: -.4, tambor: 0, aro: .3, pa: -.2, sino: 0 };
/** How much of each instrument goes to the room. */
const WET: Record<Instrument, number> = { baixo: .08, cordas: .35, coro: .6, orgao: .45, cravo: .35, metais: .3, tremolo: .4, tambor: .16, aro: .2, pa: .25, sino: .4 };

/** Every instrument is oscillators and noise: a waveform, an envelope, a filter. */
class Band {
  private organ: PeriodicWave; private harp: PeriodicWave; private vowels = new Map<number, PeriodicWave>();
  constructor(private s: Synth) {
    const wave = (n: number, amp: (k: number) => number) => { const re = new Float32Array(n + 1), im = new Float32Array(n + 1); for (let k = 1; k <= n; k++) im[k] = amp(k); return s.ctx.createPeriodicWave(re, im); };
    this.organ = wave(12, k => ({ 1: 1, 2: .75, 3: .5, 4: .42, 6: .24, 8: .2, 12: .08 } as Record<number, number>)[k] ?? 0);
    this.harp = wave(26, k => Math.abs(Math.sin(k * Math.PI * .13)) / k ** .75); // plucked near one end
  }
  /** A sung vowel at this pitch: a buzz shaped by the resonances of an open throat. */
  private vowel(f: number): PeriodicWave {
    const key = Math.round(f), hit = this.vowels.get(key);
    if (hit) return hit;
    const n = Math.min(40, Math.floor(5200 / f)), re = new Float32Array(n + 1), im = new Float32Array(n + 1);
    const peak = (x: number, c: number, w: number, a: number) => a / (1 + ((x - c) / w) ** 2);
    for (let k = 1; k <= n; k++) { const x = f * k; im[k] = (peak(x, 520, 150, 1) + peak(x, 920, 170, .6) + peak(x, 2650, 320, .2) + .06) / k ** .55 * (k % 2 ? 1 : -1); }
    const w = this.s.ctx.createPeriodicWave(re, im);
    this.vowels.set(key, w);
    return w;
  }
  /** Sustained voice made of a few detuned oscillators with a slow attack. */
  private held(out: AudioNode, t: number, f: number, dur: number, g: number, o: { wave?: PeriodicWave; type?: OscillatorType; spread: number[]; a: number; r: number; vibrato?: number }) {
    const { ctx } = this.s, v = ctx.createGain(), end = t + dur + o.r, a = Math.min(o.a, dur * .6);
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.setValueAtTime(g, t + Math.max(a, dur - .02)); v.gain.linearRampToValueAtTime(0, end);
    v.connect(out);
    let lfo: GainNode | null = null;
    if (o.vibrato && dur > .5) {
      const l = ctx.createOscillator(); lfo = ctx.createGain(); l.frequency.value = 5 + Math.random() * .6;
      lfo.gain.setValueAtTime(0, t + .25); lfo.gain.linearRampToValueAtTime(o.vibrato, t + .8); l.connect(lfo); l.start(t); l.stop(end); this.s.started.push(l);
    }
    for (const cents of o.spread) {
      const osc = ctx.createOscillator();
      if (o.wave) osc.setPeriodicWave(o.wave); else osc.type = o.type ?? 'sawtooth';
      osc.frequency.value = f; osc.detune.value = cents; lfo?.connect(osc.detune);
      osc.connect(v); osc.start(t); osc.stop(end + .02); this.s.started.push(osc);
    }
  }
  play(i: Instrument, out: AudioNode, t: number, n: Note, step: number, g: number) {
    const s = this.s, dur = n.len * step, hard = n.hit === 'X', fs = n.hz.map(hz), each = g / Math.sqrt(Math.max(1, fs.length));
    switch (i) {
      case 'baixo': for (const f of fs) {
        const lp = s.filter('lowpass', 1500, 2.2, out); lp.frequency.setValueAtTime(1500, t); lp.frequency.exponentialRampToValueAtTime(320, t + Math.min(.3, dur + .1));
        this.held(lp, t, f, dur * .86, each * .5, { spread: [-6, 6], a: .008, r: .06 }); this.held(out, t, f, dur * .86, each * .3, { type: 'sine', spread: [0], a: .008, r: .07 });
      } break;
      case 'cordas': { const lp = s.filter('lowpass', 1700, .6, out); for (const f of fs) this.held(lp, t, f, dur, each * .42, { spread: [-8, 1, 9], a: .09, r: .22, vibrato: 7 }); break; }
      case 'coro': for (const f of fs) this.held(out, t, f, dur, each * .5, { wave: this.vowel(f), spread: [-9, 8], a: .16, r: .3, vibrato: 16 }); break;
      case 'orgao': for (const f of fs) this.held(out, t, f, dur, each * .42, { wave: this.organ, spread: [-2, 3], a: .03, r: .12 }); break;
      case 'metais': { const lp = s.filter('lowpass', 420, 1.4, out); lp.frequency.setValueAtTime(420, t); lp.frequency.linearRampToValueAtTime(2300, t + .07); lp.frequency.exponentialRampToValueAtTime(900, t + .07 + dur);
        for (const f of fs) this.held(lp, t, f, dur * .94, each * .45, { spread: [-5, 5], a: .035, r: .1, vibrato: 6 }); break; }
      case 'cravo': for (const f of fs) { s.tone(out, t, { f, wave: this.harp, a: .002, d: .85, g: each * .8 }); s.hiss(out, t, { f: 3200, q: 1.5, a: .001, d: .012, g: each * .3 }); } break;
      case 'tremolo': { const bow = s.gain(.6, out), l = s.ctx.createOscillator(), d = s.gain(.4, bow.gain as unknown as AudioNode); l.frequency.value = 11.5; l.connect(d); l.start(t); l.stop(t + dur + .4); s.started.push(l);
        const lp = s.filter('lowpass', 3200, .7, bow); for (const f of fs) this.held(lp, t, f, dur, each * .4, { spread: [-7, 7], a: dur * .4, r: .2 }); break; }
      case 'tambor': s.tone(out, t, { f: hard ? 118 : 104, to: hard ? 40 : 48, a: .002, d: hard ? .46 : .24, g: g * (hard ? .7 : .4) }); s.hiss(out, t, { type: 'lowpass', f: hard ? 1500 : 900, to: 160, a: .001, d: .07, g: g * (hard ? .8 : .4) }); break;
      case 'aro': s.hiss(out, t, { f: hard ? 2100 : 1700, q: 1.4, a: .001, d: hard ? .06 : .032, g: g * (hard ? 1 : .55) }); s.tone(out, t, { f: 415, to: 330, a: .001, d: .03, g: g * .3 }); break;
      case 'pa': // spade: bite, drag, throw
        if (n.hit === 's') s.hiss(out, t, { f: 1500, mid: 3100, to: 2300, q: 2.2, a: .1, d: .3, g: g * .3 });
        else if (n.hit === 't') s.hiss(out, t, { type: 'lowpass', f: 1300, to: 260, a: .03, d: .26, g: g * .55 });
        else { s.hiss(out, t, { f: 2300, to: 900, q: 1, a: .001, d: .07, g: g * .8 }); s.metal(out, t, 830, g * .22, [[1, .6, .16], [2.76, .5, .12], [5.4, .3, .07]]); } break;
      case 'sino': s.bell(out, t, TOLL, g, 3.4); break;
    }
  }
}

/** Plays a score ahead of the clock in small bites. Layers join and leave on bar lines, so changes always land in time. */
export class Music {
  private band: Band; private score: Score | null = null; private bars: { inst: Instrument; layer: number; g: number; at: (bar: number) => Note[] | null }[] = [];
  private out: GainNode | null = null; private strips = new Map<Instrument, GainNode>();
  private bar = 0; private next = 0; private layers = [true, false, false]; private wanted = [true, false, false];
  constructor(private s: Synth, private bus: AudioNode, private send: AudioNode) { this.band = new Band(s); }
  get playing() { return this.score !== null; }

  start(score: Score, fade = .05, delay = .1) {
    this.stop(.4);
    const { ctx } = this.s;
    this.score = score; this.bar = 0; this.next = ctx.currentTime + delay; this.layers = [true, false, false]; this.wanted = [true, false, false];
    const out = this.out = ctx.createGain();
    out.gain.setValueAtTime(0, ctx.currentTime); out.gain.linearRampToValueAtTime(1, this.next + fade); out.connect(this.bus);
    this.strips.clear();
    this.bars = score.parts.map(p => {
      const form = p.form.split(' '), read = new Map(Object.entries(p.bars).map(([k, v]) => [k, readBar(v, score.steps)]));
      for (const k of form) if (k !== '.' && !read.has(k)) throw new Error(`compasso ${k} não existe`);
      if (!this.strips.has(p.inst)) {
        const strip = ctx.createGain(), pan = ctx.createStereoPanner(), wet = ctx.createGain();
        pan.pan.value = PAN[p.inst]; wet.gain.value = WET[p.inst];
        strip.gain.value = score.level; strip.connect(pan).connect(out); pan.connect(wet).connect(this.send);
        this.strips.set(p.inst, strip);
      }
      return { inst: p.inst, layer: p.layer, g: p.g, at: (b: number) => read.get(form[b % form.length]) ?? null };
    });
  }
  /** 1: phase 2. 2: the end is near. Takes effect on the next bar. */
  layer(n: 1 | 2, on: boolean) {
    if (this.score && n === 1 && on && !this.wanted[1]) SFX.phase(this.s, this.bus, Math.max(this.s.ctx.currentTime, this.next - .85)); // its blow lands on the bar line
    this.wanted[n] = on;
  }
  /** Fades out. `dark` closes a filter on the way, for a death. */
  stop(fade: number, dark = false) {
    const { out, strips } = this, { ctx } = this.s, t = ctx.currentTime;
    this.score = null; this.out = null; this.strips = new Map();
    if (!out) return;
    if (dark) { const lp = this.s.filter('lowpass', 9000, .7, this.bus); lp.frequency.setValueAtTime(9000, t); lp.frequency.exponentialRampToValueAtTime(160, t + fade); out.disconnect(); out.connect(lp); }
    out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + fade);
    for (const s of strips.values()) { s.gain.setValueAtTime(s.gain.value, t); s.gain.linearRampToValueAtTime(0, t + fade); } // the room send too
    setTimeout(() => { out.disconnect(); for (const s of strips.values()) s.disconnect(); }, fade * 1000 + 400);
  }
  /** Last chord and the bell: the boss is down. */
  resolve(chord: string) {
    if (!this.out) return;
    const t = this.s.ctx.currentTime + .05, out = this.bus;
    this.stop(.7);
    const n = { at: 0, len: 1, hz: chord.split('+'), hit: '' };
    this.band.play('coro', out, t, n, 3.2, .34); this.band.play('cordas', out, t, n, 3.2, .3);
    this.band.play('tambor', out, t, { at: 0, len: 1, hz: [], hit: 'X' }, .2, .8);
  }

  /** Writes every bar that starts before `until` (context time). */
  schedule(until: number) {
    const sc = this.score;
    if (!sc) return;
    const len = sc.steps * sc.step, now = this.s.ctx.currentTime;
    if (this.next < now - .05) this.next = now + .05; // the page was asleep: pick up here instead of rushing
    while (this.next < until) {
      this.layers = this.wanted.slice();
      for (const p of this.bars) {
        if (!this.layers[p.layer]) continue;
        const strip = this.strips.get(p.inst)!;
        for (const n of p.at(this.bar) ?? []) this.band.play(p.inst, strip, this.next + n.at * sc.step + Math.random() * .006, n, sc.step, p.g * (n.at ? 1 : 1.08));
      }
      this.bar++; this.next += len;
    }
    this.s.started.length = 0; // music ends by itself, nobody steals its notes
  }
  get barLength() { return this.score ? this.score.steps * this.score.step : 0; }
}
