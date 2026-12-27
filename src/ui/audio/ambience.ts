import type { AreaId } from '../../shared/world';
import { STRAY } from './sfx';
import type { Synth } from './synth';

interface Bed { wind: number; f: number; q: number; gust: number; low: number; drone: number[]; droneG: number; whistle: number }
/** What each place sounds like when nothing happens. No bells: the city's bells are silent until the player rings them. */
const BEDS: Record<AreaId, Bed> = {
  adro: { wind: .055, f: 380, q: .7, gust: .5, low: .03, drone: [73.4, 110], droneG: .012, whistle: 0 },
  necropole: { wind: .034, f: 300, q: .6, gust: .3, low: .065, drone: [69.3, 103.8], droneG: .013, whistle: 0 },
  catedral: { wind: .034, f: 820, q: 2.2, gust: .35, low: .03, drone: [110, 164.8, 220], droneG: .01, whistle: 0 },
  campanario: { wind: .1, f: 520, q: .9, gust: .75, low: .045, drone: [73.4], droneG: .009, whistle: .022 },
};
export const ROOMS: Record<AreaId, [seconds: number, dark: number, early: number, wet: number]> = {
  adro: [1.3, .55, .1, .16], necropole: [1.9, .62, .16, .24], catedral: [4.2, .42, .2, .42], campanario: [2.3, .4, .14, .22],
};

/** Continuous bed for the current area plus stray sounds. Areas cross-fade. */
export class Ambience {
  private bed: { out: GainNode; wind: BiquadFilterNode; windG: GainNode; whistle: BiquadFilterNode; whistleG: GainNode; stop(): void } | null = null;
  private area: AreaId | null = null; private gustT = 0; private strayT = 4;
  constructor(private s: Synth, private bus: AudioNode, private send: AudioNode) {}

  enter(area: AreaId, fade = 3) {
    if (area === this.area) return;
    this.leave(fade);
    this.area = area; this.strayT = 3; this.gustT = 0;
    const { s } = this, { ctx } = s, b = BEDS[area], t = ctx.currentTime, srcs: AudioScheduledSourceNode[] = [];
    const out = ctx.createGain(); out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(1, t + fade); out.connect(this.bus);
    const loop = (buf: AudioBuffer, to: AudioNode, rate = 1) => { const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; n.playbackRate.value = rate; n.connect(to); n.start(t, Math.random() * 1.5); srcs.push(n); };
    const windG = s.gain(b.wind, out), wind = s.filter('bandpass', b.f, b.q, windG); loop(s.white, wind, .8);
    const whistleG = s.gain(b.whistle, out), whistle = s.filter('bandpass', 940, 22, whistleG); if (b.whistle) loop(s.white, whistle);
    loop(s.brown, s.filter('lowpass', area === 'necropole' ? 240 : 150, .8, s.gain(b.low, out)), .9);
    for (const f of b.drone) for (const k of [1, 1.0035]) { const o = ctx.createOscillator(); o.type = area === 'catedral' ? 'triangle' : 'sine'; o.frequency.value = f * k; o.connect(s.gain(b.droneG, out)); o.start(t); srcs.push(o); }
    this.bed = { out, wind, windG, whistle, whistleG, stop: () => { for (const n of srcs) try { n.stop(); } catch { /* not started */ } out.disconnect(); } };
    this.gust(t);
  }
  leave(fade = 1.5) {
    const b = this.bed, t = this.s.ctx.currentTime;
    this.bed = null; this.area = null;
    if (!b) return;
    b.out.gain.cancelScheduledValues(t); b.out.gain.setValueAtTime(b.out.gain.value, t); b.out.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => b.stop(), fade * 1000 + 100);
  }
  /** The wind never holds still: every few seconds it picks a new strength and colour. */
  private gust(t: number) {
    if (!this.bed || !this.area) return;
    const b = BEDS[this.area], k = 1 + (Math.random() * 2 - 1) * b.gust, len = 2 + Math.random() * 3;
    this.bed.windG.gain.setTargetAtTime(b.wind * k, t, len * .4); this.bed.wind.frequency.setTargetAtTime(b.f * (.7 + k * .35), t, len * .5);
    if (b.whistle) { this.bed.whistleG.gain.setTargetAtTime(b.whistle * Math.max(0, k * 1.6 - .8), t, len * .4); this.bed.whistle.frequency.setTargetAtTime(760 + 420 * Math.random(), t, len * .6); }
    this.gustT = len;
  }
  update(dt: number) {
    if (!this.bed || !this.area) return;
    const { ctx } = this.s, t = ctx.currentTime;
    if ((this.gustT -= dt) <= 0) this.gust(t);
    if ((this.strayT -= dt) > 0) return;
    const { every: [lo, hi], make } = STRAY[this.area], pan = ctx.createStereoPanner(), g = ctx.createGain();
    this.strayT = lo + Math.random() * (hi - lo);
    pan.pan.value = Math.random() * 1.6 - .8; g.gain.value = .5 + Math.random() * .5;
    g.connect(pan).connect(this.bed.out); pan.connect(this.send);
    const end = make(this.s, g, t + .02, { w: .3 }); this.s.started.length = 0;
    setTimeout(() => { g.disconnect(); pan.disconnect(); }, (end - t + .5) * 1000);
  }
}
