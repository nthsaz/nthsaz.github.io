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
}
interface Spec { zen: number; hor: number; gnd: number; warm: number; glow: number; moon: number; power: number; amb: number; exposure: number; fog: [number, number, number, number]; near: number; sky: [number, number, number, number]; tint: number; lift: number; bloom: number }
const SPEC: Record<AreaId, Spec> = {
  adro: { zen: 0x16354f, hor: 0x5f8fa1, gnd: 0x22343a, warm: 0x46290f, glow: 0x9fc4dd, moon: 0xd3e7ff, power: 3.3, amb: 1.25, exposure: 1.08, fog: [0.0105, 0, 0.085, 0.93], near: 0.12, sky: [0.52, 0.8, 0.075, 1], tint: 0xffffff, lift: 0x00060d, bloom: 0.62 },
  necropole: { zen: 0x15383a, hor: 0x6a9a8b, gnd: 0x1d302b, warm: 0x4a3010, glow: 0xb2e3ca, moon: 0xdcf6e8, power: 3.1, amb: 1.25, exposure: 1.1, fog: [0.015, -2, 0.2, 0.92], near: 0.1, sky: [0.6, 0.5, 0.075, 1.2], tint: 0xfbfff8, lift: 0x000a08, bloom: 0.66 },
  catedral: { zen: 0x232a55, hor: 0x8488b2, gnd: 0x2b2b3a, warm: 0x4d2c14, glow: 0xc9cdf2, moon: 0xe6e8ff, power: 3.5, amb: 1.2, exposure: 1.05, fog: [0.0085, 4, 0.07, 0.9], near: 0.12, sky: [0.42, 1, 0.075, 1], tint: 0xffffff, lift: 0x04030c, bloom: 0.7 },
  campanario: { zen: 0x222b60, hor: 0xc7a883, gnd: 0x4a4860, warm: 0x7a4418, glow: 0xffe0b4, moon: 0xffefd6, power: 3.4, amb: 1.12, exposure: 1.02, fog: [0.0062, 10, 0.13, 0.9], near: 0.1, sky: [0.34, 1, 0.082, 1.4], tint: 0xfffaf2, lift: 0x06040c, bloom: 0.66 },
};
const make = (s: Spec): Mood => ({ zen: new Color(s.zen), hor: new Color(s.hor), gnd: new Color(s.gnd), warm: new Color(s.warm), glow: new Color(s.glow), moon: new Color(s.moon), power: s.power, amb: s.amb, exposure: s.exposure, fog: new Vector4(...s.fog), near: s.near, sky: new Vector4(...s.sky), tint: new Color(s.tint), lift: new Color(s.lift), bloom: s.bloom });
const MOOD = Object.fromEntries(Object.entries(SPEC).map(([k, s]) => [k, make(s)])) as Record<AreaId, Mood>;

/** The mood on screen, sliding towards the one of the current area. */
export class Air {
  readonly now: Mood = make(SPEC.adro); private first = true;
  update(area: AreaId, dt: number): void {
    const m = MOOD[area], n = this.now, k = this.first ? 1 : 1 - Math.exp(-dt * 0.9); this.first = false;
    n.zen.lerp(m.zen, k); n.hor.lerp(m.hor, k); n.gnd.lerp(m.gnd, k); n.warm.lerp(m.warm, k); n.glow.lerp(m.glow, k); n.moon.lerp(m.moon, k); n.tint.lerp(m.tint, k); n.lift.lerp(m.lift, k);
    n.fog.lerp(m.fog, k); n.sky.lerp(m.sky, k); n.power = lerp(n.power, m.power, k); n.amb = lerp(n.amb, m.amb, k); n.exposure = lerp(n.exposure, m.exposure, k); n.near = lerp(n.near, m.near, k); n.bloom = lerp(n.bloom, m.bloom, k);
  }
  /** Next update jumps instead of sliding. */
  cut(): void { this.first = true; }
  apply(G: Globals): void {
    const n = this.now; G.uZen.value.copy(n.zen); G.uHor.value.copy(n.hor); G.uGnd.value.copy(n.gnd); G.uWarm.value.copy(n.warm); G.uMoonGlow.value.copy(n.glow); G.uFog.value.copy(n.fog); G.uFogNear.value = n.near; G.uAmb.value = n.amb;
  }
}
export { damp };
