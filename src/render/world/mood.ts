import { Color, Vector4 } from 'three';
import type { AreaId } from '../../shared/world';
import type { Globals } from '../core/materials';
import { damp, lerp } from '../core/math';

/** Light and air of each area. Colours are display hex. */
export interface Mood {
  zen: Color; hor: Color; gnd: Color; warm: Color; glow: Color; moon: Color; power: number; amb: number; exposure: number;
  /** density, base height, falloff, max opacity */
  fog: Vector4; near: number;
  /** cloud cover, stars, moon size, cloud speed */
  sky: Vector4; tint: Color; lift: Color; bloom: number;
  /** glow on the horizon: colour, then height, far share, zenith reach, strength */
  low: Color; band: Vector4; /** light on bodies from the viewer's side */ fill: Color;
  /** banks of cloud standing on the horizon: strength, base height, swell */
  bank: Vector4;
}
interface Spec { zen: number; hor: number; gnd: number; warm: number; glow: number; moon: number; power: number; amb: number; exposure: number; fog: [number, number, number, number]; near: number; sky: [number, number, number, number]; tint: number; lift: number; bloom: number; low: number; band: [number, number, number, number]; fill: [number, number]; bank: [number, number, number, number] }
const SPEC: Record<AreaId, Spec> = {
  adro: { zen: 0x16354f, hor: 0x5f8fa1, gnd: 0x22343a, warm: 0x46290f, glow: 0x9fc4dd, moon: 0xd3e7ff, power: 3.3, amb: 1.25, exposure: 1.08, fog: [0.0105, 0, 0.085, 0.93], near: 0.12, sky: [0.52, 0.8, 0.075, 1], tint: 0xffffff, lift: 0x00060d, bloom: 0.62, low: 0xa9c0b8, band: [0.07, 0.45, 0.7, 0.4], fill: [0xc9cfd0, 0.95], bank: [0, 0, 0, 0] },
  necropole: { zen: 0x1b3947, hor: 0x7b9c9a, gnd: 0x232f30, warm: 0x5a3712, glow: 0xc4e0d2, moon: 0xe8f4ea, power: 3.2, amb: 1.2, exposure: 1.1, fog: [0.0125, -2, 0.22, 0.92], near: 0.1, sky: [0.6, 0.5, 0.075, 1.2], tint: 0xfffdf8, lift: 0x000709, bloom: 0.62, low: 0xc9cfa8, band: [0.08, 0.4, 0.7, 0.45], fill: [0xd8d2c0, 1.05], bank: [0, 0, 0, 0] },
  catedral: { zen: 0x232a55, hor: 0x8488b2, gnd: 0x2b2b3a, warm: 0x4d2c14, glow: 0xc9cdf2, moon: 0xe6e8ff, power: 3.5, amb: 1.2, exposure: 1.05, fog: [0.0085, 4, 0.07, 0.9], near: 0.12, sky: [0.42, 1, 0.075, 1], tint: 0xffffff, lift: 0x04030c, bloom: 0.62, low: 0xd6c4d6, band: [0.08, 0.4, 0.7, 0.4], fill: [0xdccfc6, 1.1], bank: [0, 0, 0, 0] },
  campanario: { zen: 0x1c2a63, hor: 0x74709f, gnd: 0x3a3450, warm: 0x8a4a18, glow: 0xffc888, moon: 0xffdfb4, power: 3.6, amb: 1.0, exposure: 1.04, fog: [0.0048, 9, 0.15, 0.86], near: 0.12, sky: [0.24, 1, 0.155, 1.4], tint: 0xfffaf4, lift: 0x05030d, bloom: 0.55, low: 0xffb271, band: [0.13, 0.22, 0.62, 0.9], fill: [0xc8c6e6, 1.0], bank: [1, 0.012, 0.115, 0] },
};
const make = (s: Spec): Mood => ({ zen: new Color(s.zen), hor: new Color(s.hor), gnd: new Color(s.gnd), warm: new Color(s.warm), glow: new Color(s.glow), moon: new Color(s.moon), power: s.power, amb: s.amb, exposure: s.exposure, fog: new Vector4(...s.fog), near: s.near, sky: new Vector4(...s.sky), tint: new Color(s.tint), lift: new Color(s.lift), bloom: s.bloom, low: new Color(s.low), band: new Vector4(...s.band), fill: new Color(s.fill[0]).multiplyScalar(s.fill[1]), bank: new Vector4(...s.bank) });
const MOOD = Object.fromEntries(Object.entries(SPEC).map(([k, s]) => [k, make(s)])) as Record<AreaId, Mood>;

/** The mood on screen, sliding towards the one of the current area. */
export class Air {
  readonly now: Mood = make(SPEC.adro); private first = true;
  update(area: AreaId, dt: number): void {
    const m = MOOD[area], n = this.now, k = this.first ? 1 : 1 - Math.exp(-dt * 0.9); this.first = false;
    n.zen.lerp(m.zen, k); n.hor.lerp(m.hor, k); n.gnd.lerp(m.gnd, k); n.warm.lerp(m.warm, k); n.glow.lerp(m.glow, k); n.moon.lerp(m.moon, k); n.tint.lerp(m.tint, k); n.lift.lerp(m.lift, k); n.low.lerp(m.low, k); n.fill.lerp(m.fill, k); n.band.lerp(m.band, k); n.bank.lerp(m.bank, k);
    n.fog.lerp(m.fog, k); n.sky.lerp(m.sky, k); n.power = lerp(n.power, m.power, k); n.amb = lerp(n.amb, m.amb, k); n.exposure = lerp(n.exposure, m.exposure, k); n.near = lerp(n.near, m.near, k); n.bloom = lerp(n.bloom, m.bloom, k);
  }
  /** Next update jumps instead of sliding. */
  cut(): void { this.first = true; }
  apply(G: Globals): void {
    const n = this.now; G.uZen.value.copy(n.zen); G.uHor.value.copy(n.hor); G.uGnd.value.copy(n.gnd); G.uWarm.value.copy(n.warm); G.uMoonGlow.value.copy(n.glow); G.uFog.value.copy(n.fog); G.uFogNear.value = n.near; G.uAmb.value = n.amb; G.uLow.value.copy(n.low); G.uBand.value.copy(n.band); G.uFill.value.copy(n.fill);
  }
}
export { damp };
