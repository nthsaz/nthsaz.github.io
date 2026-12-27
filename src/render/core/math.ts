/** Small maths shared by every render module. Nothing here allocates per call. */
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. `rate` is roughly 1/seconds. */
export const damp = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt));
export const wrapPi = (a: number): number => {
  a = (a + Math.PI) % TAU;
  return a < 0 ? a + Math.PI : a - Math.PI;
};
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapPi(b - a) * t;
export const dampAngle = (a: number, b: number, rate: number, dt: number): number => a + wrapPi(b - a) * (1 - Math.exp(-rate * dt));

export const easeOut = (t: number, p = 3): number => 1 - Math.pow(1 - sat(t), p);
export const easeIn = (t: number, p = 3): number => Math.pow(sat(t), p);
export const easeInOut = (t: number): number => {
  t = sat(t);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Overshoots past 1 by roughly `s` before settling. */
export const easeOutBack = (t: number, s = 1.4): number => {
  t = sat(t) - 1;
  return 1 + t * t * ((s + 1) * t + s);
};
/** 0 -> 1 -> 0 bump. */
export const bump = (t: number): number => (t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI));

export type Rng = () => number;
export const rng = (seed: number): Rng => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Stable hash of integers to 0..1. */
export const hash = (x: number, y = 0, z = 0): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Trilinear value noise, -1..1. Used only while building geometry. */
export const noise3 = (x: number, y: number, z: number): number => {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (f: number) => f * f * (3 - 2 * f);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const c = (a: number, b: number, d: number) => hash(xi + a, yi + b, zi + d);
  const l = lerp;
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
};
export const fbm3 = (x: number, y: number, z: number, oct = 3): number => {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x, y, z);
    x = x * 2.03 + 11.7; y = y * 2.03 + 5.1; z = z * 2.03 + 7.3;
    a *= 0.5;
  }
  return s;
};
