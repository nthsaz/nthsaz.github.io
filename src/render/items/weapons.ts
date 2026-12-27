import type { ShieldId, WeaponId } from '../../shared/types';
import { type Baked, Builder, L, type Part, type Surf, type V2, type V3, box, chain, cone, curve, ellipsoid, getDetail, ico, join, lathe, loft, mixHex, prism, ring, sheet, skinRings, surf, torus, tube } from '../core/sculpt';
import { TAU, hash, lerp, noise3, sat, smooth } from '../core/math';
import { bakeAO } from '../core/bake';

/** Weapons are modelled around the main hand: grip centre at the origin, tip along +y, leading edge towards -z.
 *  Shields: grip at the origin, face towards -z, top along +y. */
export interface Arm {
  baked: Baked;
  /** second hand position along the shaft */
  grip2: number;
  /** trail edge: from (y0, z0) near the hand to (y1, z1) at the tip */
  trail: [number, number, number, number];
  /** lowest point under the hand, used when the weapon rests on the ground */
  butt: number; tip: number; mass: number;
}
export type ArmId = WeaponId | 'castical' | 'partasana' | 'arco' | 'flecha' | 'maco' | 'pa' | 'foice_ines' | 'badalo_rei' | 'frasco';

const steel = (c = 0xa9b0b5, r = 0.3): Surf => surf(mixHex(c, 0xffffff, 0.12), L.PLATE, r, 0.72);
const iron = surf(0x4d4f52, L.METAL, 0.48, 0.95), darkIron = surf(0x34363a, L.METAL, 0.55, 0.92), bronze = surf(0xa8733a, L.METAL, 0.36, 1), leather = surf(0x3d2a1d, L.LEATHER, 0.7), wood = surf(0x4a3626, L.WOOD, 0.7), wax = surf(0xd8cdb0, L.PLAIN, 0.55);

/** Two-edged blade from sections [y, halfWidth, halfThickness, zOffset, bevel 0..1 (flat width share)]. Hex cross-section keeps hard bevels. */
function blade(secs: [number, number, number, number, number][], tip = true): Part {
  const rings: V3[][] = secs.map(([y, w, t, z, f]) => [[t, y, z + w * f], [t, y, z - w * f], [0.0006, y, z - w], [-0.0006, y, z - w], [-t, y, z - w * f], [-t, y, z + w * f], [-0.0006, y, z + w], [0.0006, y, z + w]] as V3[]);
  return skinRings(rings, { cap0: true, cap1: tip });
}
/** Single-edged curved blade. Edge on -z; spine keeps thickness. */
const saber = (n: number, len: number, fn: (t: number) => { z: number; w: number; t: number }): Part => skinRings([...new Array(n + 1)].map((_, i) => {
  const q = i / n, { z, w, t } = fn(q), y = q * len;
  return [[t, y, z + w * 0.5], [t, y, z - w * 0.05], [0.0005, y, z - w * 0.5], [-0.0005, y, z - w * 0.5], [-t, y, z - w * 0.05], [-t, y, z + w * 0.5], [-t * 0.4, y, z + w * 0.56], [t * 0.4, y, z + w * 0.56]] as V3[];
}), { cap0: true, cap1: true });
/** Wrapped grip with a raised spiral. */
const grip = (y0: number, y1: number, r: number, turns: number, rz = r): Part => {
  const n = Math.max(10, turns * 4), rings: V3[][] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, y = lerp(y0, y1, t); rings.push(ring([0, y, 0], r * (1 + 0.1 * Math.sin(t * Math.PI)), rz * (1 + 0.1 * Math.sin(t * Math.PI)), 10, 2, a => 1 + 0.1 * Math.max(0, Math.sin(a + t * turns * TAU)))); }
  return skinRings(rings, { cap0: true, cap1: true });
};
/** The city's mark: a bell with no clapper, in outline. Lies in the XY plane. */
const emblem = (h: number, d: number): Part => { const half: V2[] = [[0.12, 1], [0.34, 0.86], [0.44, 0.5], [0.56, 0.05], [0.86, -0.62], [0.9, -0.8]]; const o: V2[] = [...half.map(([x, y]) => [-x * h, y * h] as V2).reverse().slice(0), ...half.map(([x, y]) => [x * h, y * h] as V2)].reverse(); const k: V2[] = o.map(([x, y]) => [x * 0.66, y * 0.72 - h * 0.12]); return prism(o, d, d * 0.25, [k]); };
const drip = (x: number, y: number, z: number, l: number, r = 0.008): Part => loft([{ y: -l, rx: r * 0.5 }, { y: -l * 0.86, rx: r * 1.15 }, { y: -l * 0.5, rx: r * 0.62 }, { y: 0, rx: r }], 6, 1).move(x, y, z);
const shard = (r: number, h: number, seed: number): Part => cone(r, h, 5, (hash(seed, 1) - 0.5) * h * 0.5).ry(seed).noise(r * 0.3, 20, seed);
/** Strip of cloth tied somewhere, hanging along the given points. */
const ribbon = (pts: V3[], w: number, across: V3 = [1, 0, 0], thick = 0.004): Part => { const c = curve(pts, 8); return sheet(2, 8, (u, v) => { const p = c[Math.round(v * 8)], k = (u - 0.5) * w * (1 - 0.35 * v); return [p[0] + across[0] * k, p[1] + across[1] * k + Math.sin(u * 7 + v * 5) * 0.003, p[2] + across[2] * k]; }, thick); };

function espada(b: Builder): Partial<Arm> {
  const s: [number, number, number, number, number][] = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12, w = lerp(0.031, 0.0215, t) * (t > 0.88 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.88) / 0.125, 2))) + 0.02 : 1), nick = [3, 7, 8].includes(i) ? -0.0022 : 0; s.push([0.115 + t * 0.93, w + nick, 0.0062 * (1 - t * 0.45), 0, 0.42]); }
  b.add(blade(s), steel(0xb7bdc0, 0.26), { crease: 25 });
  for (const x of [-1, 1]) b.add(prism([[-0.0055, 0.13], [0.0055, 0.13], [0.0035, 0.7], [0, 0.735], [-0.0035, 0.7]], 0.0025, 0.0008).ry(Math.PI / 2).move(x * 0.0058, 0, 0), steel(0x5d6468, 0.45), { crease: 25 });
  b.add(tube(curve([[0, 0.088, -0.118], [0, 0.1, -0.085], [0, 0.109, -0.03], [0, 0.109, 0.03], [0, 0.1, 0.085], [0, 0.088, 0.118]], 14), t => { const e = Math.abs(t - 0.5) * 2; return [0.0095 + 0.004 * e, 0.0085 + 0.0065 * Math.pow(e, 5)]; }, 8, { ref: [1, 0, 0] }), iron);
  b.add(box(0.03, 0.03, 0.044, 0.006).move(0, 0.108, 0), iron);
  b.add(grip(-0.105, 0.09, 0.0145, 9, 0.017), leather);
  for (const y of [-0.1, -0.008, 0.086]) b.add(torus(0.0165, 0.003, 12, 5).move(0, y, 0), bronze);
  b.add(join(ellipsoid(0.02, 0.024, 0.026, 12, 8), torus(0.0225, 0.0045, 14, 5).rz(Math.PI / 2)).move(0, -0.128, 0), iron);
  b.add(ribbon([[0.012, 0.1, -0.03], [0.022, 0.06, -0.045], [0.02, 0.0, -0.052], [0.026, -0.07, -0.046]], 0.022, [0.3, 0, 1]), surf(0x74231f, L.CLOTH, 0.9));
  return { grip2: -0.09, trail: [0.3, 0, 1.05, 0], butt: -0.155, tip: 1.045, mass: 0.35 };
}

function espadao(b: Builder): Partial<Arm> {
  // a headstone drawn out into a sword: arched top, slab sides, epitaph in shallow lines
  const W = 0.105, y0 = 0.2, y1 = 1.62, out: V2[] = [[-W * 0.72, y0], [W * 0.72, y0], [W * 0.98, y0 + 0.12], [W * 0.93, 0.62], [W * 1.0, 0.66], [W * 0.97, 1.02], [W * 0.9, 1.05], [W, 1.1], [W, y1 - 0.16]];
  for (let i = 1; i < 9; i++) { const a = (i / 9) * Math.PI; out.push([Math.cos(a) * W, y1 - 0.16 + Math.sin(a) * 0.16 + (i === 4 || i === 5 ? 0.012 : 0)]); }
  out.push([-W, y1 - 0.16], [-W * 0.95, 0.9], [-W * 0.88, 0.87], [-W * 0.97, 0.82], [-W * 0.94, 0.4], [-W * 0.98, y0 + 0.12]);
  const stone = surf(0x5b5f61, L.ROCK, 0.6, 0.55), cut = surf(0x23262a, L.PLAIN, 0.85, 0.2);
  b.add(prism(out, 0.04, 0.0135).ry(Math.PI / 2), stone, { crease: 30, uv: 1.4 });
  // raised border and carved text rows
  for (const s of [-1, 1]) {
    const face = s * 0.0212, bar = (y: number, z: number, h: number, w: number) => b.add(box(0.003, h, w, 0.001).move(face, y, z), cut);
    for (let r = 0; r < 11; r++) { const y = 1.36 - r * 0.058, n = 3 + (hash(r, 3) * 3 | 0); let z = -0.064; for (let k = 0; k < n && z < 0.05; k++) { const l = 0.012 + hash(r, k, 5) * 0.03; bar(y, z + l / 2, 0.011, l); for (let g = 0; g < 2; g++) if (hash(r, k, g + 9) > 0.4) bar(y + 0.01, z + l * (0.3 + g * 0.4), 0.018, 0.005); z += l + 0.012; } }
    b.add(torus(0.044, 0.0032, 22, 5).rz(Math.PI / 2).move(face, 1.485, 0), cut); b.add(emblem(0.03, 0.003).ry(Math.PI / 2).move(face, 1.488, 0), cut);
    b.add(prism([[-0.082, 0.36], [0.082, 0.36], [0.082, 0.374], [-0.082, 0.374]], 0.004, 0.001).ry(Math.PI / 2).move(face, 0, 0), surf(0x7d7f7e, L.ROCK, 0.6, 0.4));
  }
  b.add(box(0.07, 0.075, 0.235, 0.016, 0.9, 0.94).noise(0.006, 14, 2).move(0, 0.185, 0), darkIron, { crease: 40 });
  for (const z of [-0.085, 0.085]) b.add(join(ellipsoid(0.011, 0.011, 0.011, 8, 5).move(0.036, 0.187, z), ellipsoid(0.011, 0.011, 0.011, 8, 5).move(-0.036, 0.187, z)), iron);
  b.add(grip(-0.26, 0.15, 0.0205, 15, 0.022), leather);
  b.add(chain(curve([[0.024, 0.13, 0], [0, 0.09, 0.028], [-0.025, 0.05, 0], [0, 0.01, -0.028], [0.024, -0.03, 0]], 26), 0.024, 0.0036, 6), iron);
  b.add(join(box(0.05, 0.06, 0.06, 0.014).noise(0.008, 22, 6), torus(0.026, 0.006, 14, 6).rx(Math.PI / 2).move(0, -0.05, 0)).move(0, -0.295, 0), darkIron);
  return { grip2: -0.19, trail: [0.45, 0, 1.6, 0], butt: -0.36, tip: 1.62, mass: 1 };
}

function lamina(b: Builder): Partial<Arm> {
  const bend = (t: number) => 0.3 * t * t - 0.05 * t;
  b.add(saber(26, 0.96, t => ({ z: bend(t), w: (0.03 + 0.017 * Math.sin(Math.min(1, t * 1.35) * Math.PI)) * (t > 0.62 ? Math.pow(Math.max(0, 1 - (t - 0.62) / 0.385), 0.62) + 0.012 : 1), t: 0.0044 * (1 - t * 0.55) })).move(0, 0.115, 0), steel(0xd3dbe2, 0.16), { crease: 24 });
  // guard: an open crescent hugging the hand
  b.add(skinRings([...new Array(17)].map((_, i) => { const a = lerp(-2.35, 2.35, i / 16), w = 0.014 * Math.cos(a * 0.62) + 0.001; return ring([0, 0.104 + (1 - Math.cos(a)) * 0.012, -Math.sin(a) * 0.052], Math.max(0.0012, w * 0.75), 0.0045, 8, 2, undefined, [0, Math.cos(a) * 0.2, 1], [1, 0, 0]); }), { cap0: true, cap1: true }), surf(0xc7ccd4, L.METAL, 0.3, 1));
  b.add(lathe([[0.017, 0.092], [0.021, 0.096], [0.021, 0.108], [0.015, 0.116], [0.0006, 0.117]], 14), surf(0x8e949d, L.METAL, 0.34, 1));
  b.add(grip(-0.125, 0.092, 0.0125, 12, 0.0155), surf(0x24344f, L.CLOTH, 0.85));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.add(prism([[0, -0.011], [0.0065, 0], [0, 0.011], [-0.0065, 0]], 0.003, 0.001).ry(Math.PI / 2).move(s * 0.0135, -0.09 + i * 0.039, 0), surf(0xb8bec8, L.METAL, 0.35, 1));
  b.add(lathe([[0.0006, -0.153], [0.013, -0.15], [0.0175, -0.138], [0.0155, -0.122], [0.0006, -0.121]], 14), surf(0x8e949d, L.METAL, 0.34, 1));
  const cord = curve([[0, -0.15, 0.004], [0.01, -0.19, 0.012], [0.004, -0.235, 0.02], [0.012, -0.275, 0.018]], 10);
  b.add(tube(cord, 0.003, 5), surf(0x3e5b8c, L.CLOTH, 0.85)); b.add(ellipsoid(0.008, 0.01, 0.008, 8, 6).move(0.004, -0.235, 0.02), surf(0xc7ccd4, L.METAL, 0.3, 1));
  b.add(loft([{ y: -0.05, rx: 0.011 }, { y: -0.02, rx: 0.009 }, { y: 0, rx: 0.003 }], 8, 1).move(0.012, -0.27, 0.018), surf(0x3e5b8c, L.CLOTH, 0.9));
  return { grip2: -0.1, trail: [0.32, 0, 1.07, 0.25], butt: -0.155, tip: 1.07, mass: 0.12 };
}

function lanca(b: Builder): Partial<Arm> {
  const T = 1.18;
  b.add(tube([[0, -0.98, 0], [0, -0.4, 0.003], [0, 0.3, -0.002], [0, T, 0]], t => lerp(0.0175, 0.0155, t), 9), wood);
  for (const y of [-0.92, -0.5, 0.36, 0.78]) b.add(lathe([[0.016, -0.014], [0.022, -0.009], [0.019, 0], [0.022, 0.009], [0.016, 0.014]], 12).move(0, y, 0), bronze);
  b.add(grip(-0.09, 0.09, 0.0178, 7), leather); b.add(grip(0.42, 0.62, 0.0174, 8), leather);
  b.add(lathe([[0.0006, -1.12], [0.008, -1.09], [0.015, -1.03], [0.021, -1.0], [0.0175, -0.95]], 8), iron);
  // drip pan, spent candle and the prick turned spear point
  b.add(lathe([[0.017, T - 0.03], [0.026, T - 0.015], [0.021, T + 0.005], [0.03, T + 0.025], [0.072, T + 0.045], [0.083, T + 0.06], [0.079, T + 0.064], [0.066, T + 0.055], [0.026, T + 0.048], [0.024, T + 0.05]], 18), bronze);
  for (let i = 0; i < 6; i++) b.add(cone(0.007, 0.034, 5).rx(Math.PI).rz(0).move(Math.cos(i * 1.047) * 0.077, T + 0.052, Math.sin(i * 1.047) * 0.077), bronze);
  b.add(loft([{ y: T + 0.045, rx: 0.036 }, { y: T + 0.062, rx: 0.031 }, { y: T + 0.09, rx: 0.026 }, { y: T + 0.125, rx: 0.025 }, { y: T + 0.135, rx: 0.018 }], 12, 1).noise(0.004, 40, 3), wax);
  for (let i = 0; i < 6; i++) b.add(drip(Math.cos(i * 1.2) * 0.06, T + 0.054, Math.sin(i * 1.2) * 0.06, 0.03 + hash(i, 4) * 0.06), wax);
  const s: [number, number, number, number, number][] = [[0, 0.011, 0.01, 0, 0.8], [0.05, 0.012, 0.01, 0, 0.7], [0.085, 0.034, 0.0105, 0, 0.3], [0.13, 0.043, 0.0095, 0, 0.18], [0.22, 0.031, 0.0085, 0, 0.18], [0.34, 0.018, 0.0065, 0, 0.18], [0.44, 0.0015, 0.001, 0, 0.18]];
  b.add(blade(s.map(q => [q[0] + T + 0.12, q[1], q[2], q[3], q[4]])), steel(0xb9bfc2, 0.25), { crease: 25 });
  for (const z of [-1, 1]) b.add(ribbon([[0, T - 0.02, z * 0.02], [0.02, T - 0.09, z * 0.055], [0.01, T - 0.2, z * 0.05], [0.03, T - 0.33 - z * 0.05, z * 0.07]], 0.034, [1, 0, 0.3]), surf(0xa9a08a, L.CLOTH, 0.95));
  return { grip2: 0.52, trail: [1.2, 0, 1.74, 0], butt: -1.12, tip: 1.74, mass: 0.4 };
}

/** Bell clapper: shaft swelling into a pear-shaped ball with a stub below it, snapped near the eye. */
function clapper(b: Builder, y0: number, y1: number, R: number, s: Surf, worn: Surf): void {
  b.add(lathe([[R * 0.2, y0], [R * 0.21, lerp(y0, y1, 0.5)], [R * 0.27, y1 - R * 2.1], [R * 0.5, y1 - R * 1.35], [R * 0.86, y1 - R * 0.75], [R, y1 - R * 0.1], [R * 0.9, y1 + R * 0.55], [R * 0.52, y1 + R * 0.95], [R * 0.36, y1 + R * 1.15], [R * 0.38, y1 + R * 1.5], [R * 0.28, y1 + R * 1.66], [0.0006, y1 + R * 1.7]], 20).map(p => { const f = smooth(R * 0.4, R, Math.hypot(p[0], p[2])); p[0] += noise3(p[0] * 9 / R, p[1] * 3 / R, p[2] * 9 / R) * R * 0.045 * f; }), s);
  // strike faces rubbed bright by years against the rim
  for (const z of [-1, 1]) b.add(ellipsoid(R * 0.42, R * 0.46, R * 0.1, 14, 8).move(0, y1 - R * 0.05, z * R * 0.93), worn);
  for (const k of [-1.62, 0.62]) b.add(torus(R * (k < 0 ? 0.42 : 0.88), R * 0.075, 20, 6).move(0, y1 + R * k, 0), s);
}
function martelo(b: Builder): Partial<Arm> {
  clapper(b, -0.1, 0.72, 0.112, surf(0x6d5136, L.METAL, 0.42, 1), surf(0xd7a45c, L.METAL, 0.2, 1));
  b.add(grip(-0.24, 0.12, 0.021, 13), leather);
  b.add(torus(0.03, 0.0085, 16, 7, TAU * 0.74, 0.7).rx(Math.PI / 2).move(0, -0.285, 0), surf(0x6d5136, L.METAL, 0.42, 1));
  b.add(chain([[0.004, -0.31, 0], [0.016, -0.36, 0.006], [0.03, -0.41, 0.004]], 0.034, 0.005, 7), iron);
  for (let i = 0; i < 4; i++) b.add(torus(0.027, 0.0035, 12, 5).rz(0.12 * (i % 2 ? 1 : -1)).move(0, 0.15 + i * 0.014, 0), iron);
  // a crack runs through the ball, held by an iron staple
  b.add(tube([[0.092, 0.79, 0.052], [0.104, 0.73, 0.03], [0.094, 0.69, 0.052], [0.09, 0.62, 0.04]], 0.004, 4), surf(0x120d09, L.PLAIN, 1));
  for (const y of [0.67, 0.75]) b.add(tube([[0.1, y, 0.005], [0.118, y + 0.004, 0.034], [0.082, y, 0.076]], 0.006, 5), iron);
  return { grip2: -0.16, trail: [0.5, 0, 0.9, 0], butt: -0.42, tip: 0.91, mass: 0.85 };
}

/** A crozier that was given an edge. The crook uncurls from the staff like a fern, a turn and a half and a little more: its outer curve is hammered flat and ground sharp,
 *  and one long thorn leaves it forwards. `k` scales it all. Gives back the spiral, by degrees from the neck, so that each owner can dress their own. */
function crozier(b: Builder, k: number, o: { edge: Surf; plate: Surf; metal: Surf; trim: Surf; shaft: Surf; nick: number }): (deg: number, out?: number) => V3 {
  const low = -0.92 * k, yc = 0.82 * k, zc = -0.33 * k, rad = Math.PI / 180, C = (y: number, z: number): V3 => [0, yc + y * k, zc + z * k];
  const at = (q: number, out = 0): V3 => { const r = 0.33 - 0.16 * q / 360 + out; return C(Math.sin(q * rad) * r, Math.cos(q * rad) * r); };
  b.add(tube(curve([[0, low, 0.03 * k], [0, -0.76 * k, 0.006 * k], [0, -0.62 * k, 0], [0, -0.2 * k, 0], [0, 0.2 * k, 0], [0, 0.58 * k, 0]], 15), t => 0.0172 * k * (1 + 0.05 * Math.sin(t * 40)), 8), o.shaft);
  b.add(grip(-0.09, 0.09, 0.0192 * k, 5), leather); b.add(grip(-0.62 * k, -0.42 * k, 0.0192 * k, 5), leather);
  b.add(lathe([[0.0006, low - 0.09 * k], [0.01 * k, low - 0.06 * k], [0.019 * k, low], [0.017 * k, low + 0.05 * k]], 8).move(0, 0, 0.03 * k), o.trim);
  b.add(lathe(([[0.0165, 0.54], [0.03, 0.552], [0.03, 0.566], [0.021, 0.578], [0.045, 0.602], [0.051, 0.622], [0.045, 0.642], [0.021, 0.666], [0.028, 0.678], [0.017, 0.7]] as V2[]).map(([r, y]) => [r * k, y * k] as V2), 10), o.trim);
  // the crook itself: plain where it carries the edge, beaded where it curls in on itself
  const STEP = 12, N = 50, pts: V3[] = [[0, 0.66 * k, 0], [0, 0.74 * k, 0], ...[...new Array(N + 1)].map((_, i) => at(i * STEP)), C(-0.057, -0.002)], last = pts.length - 1;
  b.add(tube(pts, t => { const q = (t * last - 2) * STEP; return lerp(0.0205, 0.0165, sat(q / 600)) * (q > 238 ? 0.88 + 0.32 * Math.abs(Math.sin(q * Math.PI / 60)) : 1) * k; }, 6, { ref: [1, 0, 0] }), o.metal);
  for (const [q, h] of [[258, 0.066], [292, 0.054], [328, 0.042]]) b.add(cone(0.0125 * k, h * k, 5).rx((68 - q) * rad).move(...at(q, 0.006)), o.metal);
  for (const q of [3, 240]) b.add(torus(0.0225 * k, 0.007 * k, 10, 5).rx(-q * rad).move(...at(q)), o.trim);
  // the edge: from the neck over the top, out along the thorn, back under it and down the front
  const TIP = 18, outer = [...curve([at(6, 0.012), at(35, 0.05), at(65, 0.068), at(95, 0.074), at(122, 0.076), C(0.214, -0.32), C(0.156, -0.43), C(0.12, -0.555)], TIP), ...curve([C(0.12, -0.555), C(0.084, -0.44), C(0.018, -0.342), at(197, 0.05), at(218, 0.031), at(238, 0.01)], 12).slice(1)];
  const inner = [6, 35, 65, 95, 122, 142, 160, 168, 181, 197, 218, 238], angle = (i: number): number => { const f = i < TIP ? i * 6 / TIP : 6 + (i - TIP) * 5 / 12, j = Math.min(10, Math.floor(f)); return lerp(inner[j], inner[j + 1], f - j); };
  // dark hammered plate, and only its rim ground to bright steel
  const lip = outer.map((p, i) => { const u = outer[Math.max(0, i - 1)], v = outer[Math.min(outer.length - 1, i + 1)], l = Math.hypot(v[1] - u[1], v[2] - u[2]) || 1, w = Math.min(0.026 * k, Math.hypot(p[1] - outer[TIP][1], p[2] - outer[TIP][2]) * 0.27), bite = i !== TIP && hash(i, 5) < o.nick ? 0.4 : 0, ny = (v[2] - u[2]) / l, nz = -(v[1] - u[1]) / l, [, iy, iz] = at(angle(i)); return i === TIP ? { iy, iz, y: p[1], z: p[2], my: p[1], mz: p[2] + 0.004 * k } : { iy, iz, y: p[1] + ny * w * bite, z: p[2] + nz * w * bite, my: p[1] + ny * w, mz: p[2] + nz * w }; }), t0 = 0.009 * k, t1 = 0.0062 * k;
  const rows = getDetail() < 1 ? lip.filter((_, i) => i % 3 === 0) : lip;
  b.add(skinRings(rows.map(p => [[-t0, p.iy, p.iz], [-t1, p.my, p.mz], [t1, p.my, p.mz], [t0, p.iy, p.iz]] as V3[]), { cap0: true, cap1: true }), o.plate, { crease: 24 });
  b.add(skinRings(rows.map(p => [[-t1 * 1.04, p.my, p.mz], [-0.0004, p.y, p.z], [0.0004, p.y, p.z], [t1 * 1.04, p.my, p.mz]] as V3[]), { cap0: true, cap1: true }), o.edge, { crease: 24 });
  return at;
}
function baculo(b: Builder): Partial<Arm> { // carried too long: chipped edge, green bronze, the light in its eye burnt down
  crozier(b, 1, { edge: steel(0xb4bbbd, 0.28), plate: surf(0x5f553c, L.PLATE, 0.5, 0.95), metal: surf(0x75623e, L.METAL, 0.48, 0.95), trim: surf(0x8d7444, L.METAL, 0.46, 1), shaft: surf(0x33281f, L.BARK, 0.75), nick: 0.24 });
  b.add(loft([{ y: 0.758, rx: 0.02 }, { y: 0.768, rx: 0.022 }, { y: 0.786, rx: 0.017 }, { y: 0.782, rx: 0.008 }], 8, 1).noise(0.005, 40, 3).move(0, 0, -0.33), wax); b.add(drip(0.01, 0.768, -0.318, 0.05), wax);
  // the strip of linen that croziers wear under the crook
  const linen = surf(0xb3a78c, L.CLOTH, 0.95), old = surf(0x80705a, L.CLOTH, 0.96);
  b.add(torus(0.0215, 0.0085, 9, 5).noise(0.004, 60, 2).move(0, 0.722, 0), linen); b.add(ellipsoid(0.013, 0.017, 0.012, 7, 5).move(0.018, 0.716, 0.018), linen);
  b.add(ribbon([[0.02, 0.715, 0.02], [0.05, 0.62, 0.055], [0.044, 0.5, 0.05], [0.066, 0.36, 0.064]], 0.05, [0.5, 0, -0.86]), linen); b.add(ribbon([[0.014, 0.715, 0.024], [0.0, 0.63, 0.066], [0.016, 0.54, 0.058], [0.004, 0.45, 0.074]], 0.044, [0.9, 0, 0.3]), old);
  return { grip2: -0.52, trail: [1.14, -0.33, 0.94, -0.885], butt: -1.0, tip: 1.15, mass: 0.55 };
}

// ---- what the drowned carry

function castical(b: Builder): Partial<Arm> { // penitent's iron candlestick
  b.add(tube([[0, -0.22, 0], [0, 0.62, 0]], 0.0135, 7), darkIron); b.add(grip(-0.16, 0.12, 0.0165, 10), surf(0x57493a, L.CLOTH, 0.95));
  for (const y of [0.2, 0.42, 0.6]) b.add(lathe([[0.013, -0.018], [0.026, -0.008], [0.026, 0.008], [0.013, 0.018]], 8).move(0, y, 0), darkIron);
  for (let i = 0; i < 3; i++) { const a = i * TAU / 3; b.add(tube(curve([[0, 0.58, 0], [Math.cos(a) * 0.06, 0.6, Math.sin(a) * 0.06], [Math.cos(a) * 0.1, 0.68, Math.sin(a) * 0.1], [Math.cos(a) * 0.095, 0.76, Math.sin(a) * 0.095]], 7), t => lerp(0.011, 0.005, t), 6), darkIron); b.add(cone(0.011, 0.13, 6).move(Math.cos(a) * 0.094, 0.74, Math.sin(a) * 0.094), iron); b.add(drip(Math.cos(a) * 0.1, 0.72, Math.sin(a) * 0.1, 0.07, 0.01), wax); }
  b.add(cone(0.017, 0.27, 7).move(0, 0.62, 0), iron); b.add(loft([{ y: 0.62, rx: 0.034 }, { y: 0.66, rx: 0.026 }, { y: 0.72, rx: 0.022 }], 9, 1).noise(0.006, 30, 1), wax);
  b.add(lathe([[0.05, -0.25], [0.046, -0.235], [0.018, -0.215], [0.0134, -0.2]], 10), darkIron);
  return { grip2: -0.12, trail: [0.45, 0, 0.88, 0], butt: -0.25, tip: 0.9, mass: 0.55 };
}
function partasana(b: Builder): Partial<Arm> { // sworn lancer's winged spear with a torn pennon
  const T = 1.42;
  b.add(tube([[0, -1.1, 0], [0, T, 0]], 0.0185, 9), surf(0x3b2d24, L.WOOD, 0.75)); b.add(grip(-0.1, 0.1, 0.021, 7), leather); b.add(grip(0.44, 0.66, 0.0205, 8), leather);
  const s: [number, number, number, number, number][] = [[0, 0.018, 0.014, 0, 0.8], [0.06, 0.02, 0.012, 0, 0.6], [0.1, 0.058, 0.0115, 0, 0.25], [0.17, 0.066, 0.011, 0, 0.16], [0.32, 0.045, 0.0095, 0, 0.16], [0.5, 0.022, 0.007, 0, 0.16], [0.6, 0.0015, 0.001, 0, 0.16]];
  b.add(blade(s.map(q => [q[0] + T - 0.02, q[1], q[2], q[3], q[4]])), steel(0x9aa1a4, 0.32), { crease: 25 });
  for (const z of [-1, 1]) b.add(prism([[0.012, 0], [0.05, 0.012], [0.125, 0.075], [0.135, 0.13], [0.105, 0.085], [0.05, 0.045], [0.012, 0.05]], 0.013, 0.004).ry(z > 0 ? -Math.PI / 2 : Math.PI / 2).move(0, T + 0.0, 0), steel(0x7f8689, 0.4), { crease: 30 });
  for (const y of [T - 0.03, T - 0.3]) b.add(torus(0.023, 0.006, 12, 6).move(0, y, 0), bronze);
  b.add(sheet(8, 5, (u, v) => { const w = u * 0.44; return [Math.sin(u * 5) * 0.022 * u, T - 0.05 - v * 0.21 * (1 - u * 0.25) - u * 0.06 - (v > 0.5 ? Math.abs(noise3(u * 9, 1, 2)) * 0.06 : 0), 0.02 + w * (1 - Math.abs(v - 0.5) * 0.7 * smooth(0.6, 1, u))]; }, 0.006), surf(0x35506a, L.CLOTH, 0.92));
  b.add(lathe([[0.0006, -1.24], [0.01, -1.2], [0.022, -1.13], [0.019, -1.06]], 8), iron);
  return { grip2: 0.55, trail: [1.4, 0, 2.0, 0], butt: -1.24, tip: 2.0, mass: 0.6 };
}
/** Bow held in the left hand: belly faces +z, arrow leaves along -z. The string is drawn separately. */
function arco(b: Builder): Partial<Arm> {
  for (const s of [-1, 1]) {
    const limb = curve([[0, 0, -0.01], [0, s * 0.18, -0.03], [0, s * 0.45, 0.02], [0, s * 0.72, 0.16], [0, s * 0.86, 0.2], [0, s * 0.93, 0.15]], 30), at = (y: number) => limb.reduce((q, p) => (Math.abs(p[1] - s * y) < Math.abs(q[1] - s * y) ? p : q));
    b.add(tube(curve([[0, 0, -0.01], [0, s * 0.18, -0.03], [0, s * 0.45, 0.02], [0, s * 0.72, 0.16], [0, s * 0.86, 0.2], [0, s * 0.93, 0.15]], 18), t => [lerp(0.019, 0.006, t), lerp(0.014, 0.0065, t)], 7, { ref: [0, 0, 1] }), surf(0xb8ab8e, L.BARK, 0.7));
    for (const [y, l] of [[0.3, 0.12], [0.47, 0.09], [0.6, 0.07]]) b.add(cone(0.01, l, 5, 0.01).rx(-Math.PI / 2 + s * 0.5).move(0, at(y)[1], at(y)[2] - 0.004), surf(0xc4b89c, L.PLAIN, 0.6));
    for (const y of [0.14, 0.2, 0.55]) b.add(torus(0.0175, 0.004, 10, 5).move(0, at(y)[1], at(y)[2]), surf(0x3a2c22, L.CLOTH, 0.9));
  }
  b.add(grip(-0.085, 0.085, 0.017, 7), leather);
  return { grip2: 0, trail: [0.2, 0, 0.9, 0.1], butt: -0.93, tip: 0.93, mass: 0.2 };
}
export function arrowPart(b: Builder): Partial<Arm> { // points along +y
  b.add(tube([[0, -0.38, 0], [0, 0.4, 0]], 0.0065, 6), surf(0x6a5642, L.WOOD, 0.7));
  b.add(blade([[0.36, 0.006, 0.006, 0, 0.7], [0.4, 0.024, 0.006, 0, 0.2], [0.5, 0.001, 0.001, 0, 0.2]]), steel(0x8f9699, 0.35), { crease: 25 });
  for (let i = 0; i < 3; i++) b.add(prism([[0.004, -0.36], [0.034, -0.39], [0.034, -0.29], [0.004, -0.22]], 0.003, 0.0008).ry(i * TAU / 3), surf(0x8fa0ab, L.CLOTH, 0.9));
  return { grip2: 0, trail: [0, 0, 0.4, 0], butt: -0.4, tip: 0.5, mass: 0.1 };
}
function maco(b: Builder): Partial<Arm> { // bronze guardian's maul, a mould core on a pole
  const v = surf(0x5f8a78, L.METAL, 0.55, 0.8), br = surf(0x96683a, L.METAL, 0.4, 1);
  b.add(tube([[0, -0.75, 0], [0, 1.2, 0]], 0.034, 10), br); b.add(grip(-0.16, 0.16, 0.04, 7), leather); b.add(grip(-0.62, -0.36, 0.04, 7), leather);
  const head = join(...[-1, 1].map(s => lathe([[0.12, 0], [0.135, 0.03], [0.128, 0.16], [0.16, 0.2], [0.205, 0.225], [0.21, 0.265], [0.185, 0.275], [0.0006, 0.272]], 8).rx(s * Math.PI / 2)), box(0.27, 0.27, 0.16, 0.03));
  b.add(head.move(0, 1.24, 0), br, { crease: 38 });
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const a = i * TAU / 8; b.add(ellipsoid(0.018, 0.018, 0.018, 6, 4).move(Math.cos(a) * 0.17, 1.24 + Math.sin(a) * 0.17, s * 0.262), v); }
  b.add(box(0.29, 0.05, 0.18, 0.015).move(0, 1.4, 0), v); b.add(cone(0.055, 0.26, 8).move(0, 1.42, 0), br); b.add(lathe([[0.0006, -0.86], [0.045, -0.82], [0.06, -0.76], [0.036, -0.7]], 10), br);
  return { grip2: -0.48, trail: [0.85, 0, 1.5, 0], butt: -0.86, tip: 1.6, mass: 1 };
}
function pa(b: Builder): Partial<Arm> { // Osório's spade: a grave-digger's shovel ground into a cleaver
  const w = surf(0x54402e, L.WOOD, 0.75), ir = surf(0x6b6d6e, L.METAL, 0.42, 0.95), ed = steel(0xbfc6c8, 0.24);
  b.add(tube(curve([[0, -1.0, 0], [0, 0, 0.012], [0, 1.02, 0]], 10), t => 0.043 + 0.006 * Math.sin(t * 9), 9).noise(0.006, 6, 2), w);
  b.add(grip(-0.2, 0.2, 0.05, 7), surf(0x6d5f4a, L.CLOTH, 0.95)); b.add(grip(-0.86, -0.56, 0.05, 7), surf(0x6d5f4a, L.CLOTH, 0.95));
  // T-handle
  b.add(tube([[0, -1.03, -0.17], [0, -1.05, 0], [0, -1.03, 0.17]], 0.045, 8), w); for (const z of [-0.17, 0.17]) b.add(torus(0.045, 0.012, 12, 6).rx(Math.PI / 2).move(0, -1.03, z), ir);
  b.add(loft([{ y: 0.7, rx: 0.055 }, { y: 0.95, rx: 0.065 }, { y: 1.14, rx: 0.05, rz: 0.1 }], 10, 2), ir); for (const y of [0.78, 0.92]) for (const s of [-1, 1]) b.add(ellipsoid(0.016, 0.016, 0.016, 6, 4).move(s * 0.06, y, 0), ed);
  // dished blade: square shoulders for the boot, a bevel ground bright all round the mouth, two old notches
  const half = (v: number) => (v < 0.06 ? lerp(0.2, 0.29, v / 0.06) : lerp(0.29, 0.335, smooth(0.06, 0.6, v))) * (v > 0.66 ? Math.sqrt(Math.max(0.0004, 1 - Math.pow((v - 0.66) / 0.342, 2.3))) : 1), N = 26;
  const X = (v: number, z: number) => 0.03 - 0.08 * Math.max(0, 1 - Math.pow(z / 0.34, 2)) * (1 - v * 0.7) * smooth(-0.05, 0.12, v);
  const row = (v: number, inset: number, th: number): V3[] => {
    const y = 1.07 + v * 1.0, w = Math.max(0.003, half(v) - inset), f: V3[] = [], bk: V3[] = [];
    for (let i = 0; i <= 8; i++) { const e = (i / 8) * 2 - 1, z = -e * w, cx = X(v, z); f.push([cx - th, y, z]); bk.push([cx + th, y, z]); }
    return [...f, ...bk.reverse()];
  };
  const body = skinRings([...new Array(N + 1)].map((_, i) => row(0.0 + (i / N) * 0.955, 0.05, 0.016)), { cap0: true, cap1: true });
  b.add(body, ir, { crease: 40 });
  // ground edge: thin wedge wrapping both sides and the mouth
  const rim: { y: number; z: number; ny: number; nz: number }[] = [];
  for (let i = 0; i <= 44; i++) { const t = i / 44, u = Math.abs(t - 0.5) * 2, sg = t < 0.5 ? -1 : 1, v = 1 - Math.pow(u, 1.7) * 0.94, nick = sg < 0 ? 0.03 * Math.exp(-Math.pow((v - 0.37) / 0.02, 2)) : 0.022 * Math.exp(-Math.pow((v - 0.52) / 0.018, 2)), z = sg * (half(v) - nick), d = 0.004, dz = sg * (half(v + d) - half(v - d)), l = Math.hypot(dz, 2 * d) || 1; rim.push({ y: 1.07 + v, z, ny: v > 0.985 ? 1 : Math.abs(dz) / l * (dz * sg < 0 ? 1 : -0.1), nz: v > 0.985 ? 0 : sg * (2 * d) / l }); }
  b.add(skinRings(rim.map(p => { const iy = p.y - p.ny * 0.07, iz = p.z - p.nz * 0.07, cx = X(iy - 1.07, iz); return [[cx - 0.0175, iy, iz], [cx, p.y + p.ny * 0.012, p.z + p.nz * 0.012], [cx + 0.0175, iy, iz]] as V3[]; }), { cap0: true, cap1: true }), ed, { crease: 28 });
  b.add(tube(curve([[-0.045, 1.05, 0], [-0.075, 1.3, 0], [-0.045, 1.62, 0], [0.0, 1.8, 0]], 8), t => lerp(0.034, 0.008, t), 7), ir);
  for (const z of [-0.2, 0.2]) b.add(box(0.07, 0.035, 0.17, 0.012).move(0.02, 1.075, z), ir);
  return { grip2: -0.72, trail: [1.15, 0, 2.08, 0], butt: -1.08, tip: 2.08, mass: 1 };
}
function baculoInes(b: Builder): Partial<Arm> { // the abbess keeps her vigil light in the eye of the crook, and the wax has run over it for years
  const k = 1.42, at = crozier(b, k, { edge: steel(0xe2e8ec, 0.16), plate: surf(0x5a4129, L.PLATE, 0.42, 1), metal: surf(0x7c5932, L.METAL, 0.34, 1), trim: surf(0xb58a4a, L.METAL, 0.32, 1), shaft: surf(0x211a18, L.BARK, 0.6), nick: 0 }), y = (0.82 - 0.05) * k, z = -0.33 * k;
  b.add(lathe([[0.008, -0.014], [0.03, -0.004], [0.038, 0.014], [0.03, 0.012], [0.02, 0.004]], 9).move(0, y, z), surf(0xb58a4a, L.METAL, 0.32, 1));
  b.add(loft([{ y: 0, rx: 0.034 }, { y: 0.02, rx: 0.028 }, { y: 0.07, rx: 0.024 }, { y: 0.098, rx: 0.022 }, { y: 0.09, rx: 0.012 }], 8, 1).noise(0.006, 22, 4).move(0, y, z), wax);
  b.add(loft([{ y: 0, rx: 0.004 }, { y: 0.02, rx: 0.0145 }, { y: 0.045, rx: 0.011 }, { y: 0.09, rx: 0.0006 }], 7, 2).move(0, y + 0.096, z), surf(0xffb457, L.PLAIN, 0.5, 0, 1));
  for (let i = 0; i < 3; i++) b.add(drip(Math.cos(i * 2.2) * 0.03, y + 0.004, z + Math.sin(i * 2.2) * 0.03, 0.05 + hash(i, 8) * 0.05, 0.009), wax);
  b.add(tube([246, 258, 270, 282, 294, 304].map(q => at(q, 0.002)), t => (0.021 + 0.012 * Math.sin(t * Math.PI)) * k, 7, { ref: [1, 0, 0] }).noise(0.007, 24, 6), wax);
  for (let i = 0; i < 4; i++) { const p = at(256 + i * 13, 0.018); b.add(drip((hash(i, 2) - 0.5) * 0.03, p[1], p[2], 0.07 + hash(i, 6) * 0.12, 0.012), wax); }
  return { grip2: -0.74, trail: [1.62, -0.47, 1.335, -1.257], butt: -1.42, tip: 1.62, mass: 0.6 };
}
function badaloRei(b: Builder): Partial<Arm> { // the clapper torn from his own body
  const s = surf(0x5a4330, L.METAL, 0.42, 1), w = surf(0xdca75c, L.METAL, 0.2, 1);
  clapper(b, -0.75, 1.55, 0.34, s, w);
  b.add(grip(-0.3, 0.3, 0.078, 6), leather); b.add(grip(-1.0, -0.62, 0.075, 6), leather);
  b.add(torus(0.13, 0.036, 20, 8, TAU * 0.8, 0.5).rx(Math.PI / 2).move(0, -1.12, 0), s);
  b.add(chain(curve([[0.05, -1.2, 0], [0.12, -1.42, 0.05], [0.06, -1.66, 0.02], [0.14, -1.85, 0.06]], 20), 0.15, 0.022, 9), iron);
  for (let i = 0; i < 9; i++) { const a = i * TAU / 9; b.add(box(0.05, 0.14, 0.018, 0.006).move(0, 1.86, -0.31).ry(a), s); }
  b.add(torus(0.315, 0.022, 26, 7).move(0, 1.77, 0), w); b.add(torus(0.315, 0.022, 26, 7).move(0, 1.95, 0), w);
  for (let i = 0; i < 5; i++) b.add(shard(0.05, 0.2, i).rz(Math.PI).move(Math.cos(i * 1.3) * 0.045, -0.98, Math.sin(i * 1.3) * 0.045), s);
  return { grip2: -0.8, trail: [1.1, 0, 2.1, 0], butt: -1.3, tip: 2.13, mass: 1 };
}
function frasco(b: Builder): Partial<Arm> { // healing flask, liquid light in a bell-shaped glass
  b.add(lathe([[0.0006, -0.075], [0.03, -0.074], [0.043, -0.062], [0.041, -0.035], [0.032, 0.0], [0.024, 0.022], [0.0145, 0.036], [0.0135, 0.058]], 16), surf(0xffb347, L.PLAIN, 0.1, 0, 0.5));
  b.add(lathe([[0.0175, 0.032], [0.0185, 0.04], [0.0155, 0.046], [0.0175, 0.06], [0.0195, 0.066], [0.0006, 0.07]], 12), bronze); b.add(torus(0.043, 0.0035, 18, 5).move(0, -0.058, 0), bronze);
  for (let i = 0; i < 4; i++) { const a = i * TAU / 4; b.add(tube(curve([[Math.cos(a) * 0.043, -0.058, Math.sin(a) * 0.043], [Math.cos(a) * 0.041, -0.02, Math.sin(a) * 0.041], [Math.cos(a) * 0.019, 0.034, Math.sin(a) * 0.019]], 6), 0.0026, 5), bronze); }
  return { grip2: 0, trail: [0, 0, 0, 0], butt: -0.08, tip: 0.07, mass: 0 };
}

const MAKERS: Record<ArmId, (b: Builder) => Partial<Arm>> = { espada, espadao, lamina, lanca, martelo, foice: baculo, castical, partasana, arco, flecha: arrowPart, maco, pa, foice_ines: baculoInes, badalo_rei: badaloRei, frasco };
export function buildArm(id: ArmId): Arm {
  const b = new Builder(), m = MAKERS[id](b);
  return { grip2: 0, trail: [0, 0, 1, 0], butt: 0, tip: 1, mass: 0.4, ...m, baked: bakeAO(b.bake(), { cells: 90, strength: 0.85 }) };
}

// ---- shields

export interface ShieldModel { baked: Baked; /** metres from the hand to the face, and size for posing */ depth: number; h: number; tall: boolean }
function broquel(b: Builder): ShieldModel {
  const R = 0.205, z = -0.075, st = steel(0x8d9498, 0.36), ed = surf(0x9a6d3c, L.METAL, 0.38, 1);
  // dished disc with a wedge broken out along a crack
  const gapAt = 0.72, open = (a: number) => { const d = Math.abs(((a - gapAt + 9.42) % TAU) - Math.PI); return smooth(0.34, 0.05, d); };
  const cut = (a: number) => 1 - 0.4 * open(a) - 0.05 * open(a - 2.6);
  b.add(sheet(48, 7, (u, v) => { const a = -u * TAU, r = lerp(0.055, R, v) * (v > 0.5 ? lerp(1, cut(Math.PI + a), (v - 0.5) * 2) : 1); return [-Math.cos(a) * r, -Math.sin(a) * r, z + 0.05 * v * v - 0.012 * Math.sin(v * 3.1)]; }, 0.008, { closedU: true }), st, { crease: 40 });
  b.add(lathe([[0.062, 0], [0.066, 0.008], [0.058, 0.02], [0.05, 0.045], [0.028, 0.064], [0.0006, 0.069]], 20).rx(-Math.PI / 2).move(0, 0, z + 0.004), ed);
  b.add(skinRings([...new Array(49)].map((_, i) => { const a = (i / 48) * TAU, r = R * cut(a); return ring([Math.cos(a) * r, Math.sin(a) * r, z + 0.05], 0.0095, 0.0085, 6, 2, undefined, [Math.cos(a), Math.sin(a), 0], [0, 0, 1]); })), ed);
  for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + 0.26; if (open(a) > 0.1) continue; b.add(ellipsoid(0.0085, 0.0085, 0.007, 7, 5).move(Math.cos(a) * 0.168, Math.sin(a) * 0.168, z + 0.022), ed); }
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6; b.add(tube([[Math.cos(a) * 0.064, Math.sin(a) * 0.064, z - 0.006], [Math.cos(a + 0.12) * 0.11, Math.sin(a + 0.12) * 0.11, z - 0.004], [Math.cos(a) * 0.15, Math.sin(a) * 0.15, z + 0.012]], t => lerp(0.007, 0.003, t), 5), ed); }
  b.add(tube([[Math.cos(0.72) * 0.13, Math.sin(0.72) * 0.13, z + 0.004], [Math.cos(0.82) * 0.1, Math.sin(0.82) * 0.1, z - 0.006], [Math.cos(0.66) * 0.07, Math.sin(0.66) * 0.07, z - 0.008]], 0.0035, 4), surf(0x0c0c0d, L.PLAIN, 1));
  b.add(tube([[0, -0.075, z + 0.03], [0, -0.06, -0.002], [0, 0.06, -0.002], [0, 0.075, z + 0.03]], 0.0125, 7), leather);
  return { baked: null as unknown as Baked, depth: 0.08, h: R, tall: false };
}
function porta(b: Builder): ShieldModel {
  const W = 0.31, H = 1.16, y0 = -0.58, z = -0.1, st = surf(0x6c716d, L.ROCK, 0.72), br = surf(0x6f8a72, L.METAL, 0.55, 0.75), hot = surf(0xa8763c, L.METAL, 0.36, 1);
  const arch = (w: number, lo: number, hi: number, spring: number): V2[] => { const o: V2[] = [[-w, lo], [w, lo], [w, spring]]; for (let i = 1; i < 8; i++) { const t = i / 8; o.push([w * Math.cos(t * Math.PI / 2) , spring + (hi - spring) * Math.pow(Math.sin(t * Math.PI / 2), 0.9)]); } o.push([0, hi]); for (let i = 7; i >= 1; i--) { const t = i / 8; o.push([-w * Math.cos(t * Math.PI / 2), spring + (hi - spring) * Math.pow(Math.sin(t * Math.PI / 2), 0.9)]); } o.push([-w, spring]); return o; };
  b.add(prism(arch(W, y0, y0 + H, y0 + 0.86), 0.05, 0.012).move(0, 0, z + 0.02), st, { crease: 35 });
  // bronze frame, sunken panels, hinges on one side
  b.add(prism(arch(W + 0.006, y0 - 0.006, y0 + H + 0.006, y0 + 0.86), 0.03, 0.007, [arch(W - 0.042, y0 + 0.042, y0 + H - 0.055, y0 + 0.84)]).move(0, 0, z - 0.014), br, { crease: 35 });
  b.add(box(0.034, H - 0.14, 0.022, 0.007).move(0, y0 + H / 2 - 0.02, z - 0.012), br); b.add(box(W * 2 - 0.05, 0.036, 0.022, 0.007).move(0, y0 + 0.52, z - 0.013), br);
  for (const s of [-1, 1]) {
    b.add(prism([[-0.075, 0], [0.075, 0], [0.075, 0.3], [0.05, 0.36], [0, 0.385], [-0.05, 0.36], [-0.075, 0.3]], 0.014, 0.005).move(s * 0.138, y0 + 0.08, z - 0.01), surf(0x5c615e, L.ROCK, 0.75), { crease: 35 });
    b.add(emblem(0.085, 0.014).move(s * 0.138, y0 + 0.75, z - 0.012), hot);
  }
  for (const y of [0.16, 0.44, 0.76]) { b.add(prism([[0, -0.018], [-0.13, -0.011], [-0.165, 0], [-0.13, 0.011], [0, 0.018]], 0.016, 0.004).move(W, y0 + y, z - 0.026), darkIron); b.add(tube([[W + 0.012, y0 + y - 0.045, z], [W + 0.012, y0 + y + 0.045, z]], 0.014, 8), darkIron); }
  b.add(join(torus(0.056, 0.0085, 22, 7).rx(Math.PI / 2).move(0, -0.045, 0), ellipsoid(0.026, 0.026, 0.02, 10, 7)).move(0, y0 + 0.56, z - 0.042), hot);
  for (let i = 0; i < 14; i++) { const a = i / 13, x = a < 0.5 ? -W + 0.021 : W - 0.021, y = y0 + 0.06 + ((a * 2) % 1.0001) * 0.78; b.add(ellipsoid(0.0095, 0.0095, 0.008, 6, 4).move(x, y, z - 0.03), hot); }
  b.add(chain(curve([[W - 0.03, y0 + 0.36, z - 0.035], [W - 0.1, y0 + 0.24, z - 0.045], [W - 0.05, y0 + 0.05, z - 0.04], [W - 0.07, y0 - 0.06, z - 0.03]], 18), 0.04, 0.0065, 7), darkIron);
  b.add(tube([[0, -0.11, z + 0.05], [0, -0.09, -0.002], [0, 0.09, -0.002], [0, 0.11, z + 0.05]], 0.015, 7), leather); b.add(sheet(3, 8, (u, v) => { const a = v * Math.PI; return [0.02 + (u - 0.5) * 0.06, 0.2 - 0.0 + (u - 0.5) * 0, z + 0.045 + Math.sin(a) * 0.075].map((q, i) => (i === 1 ? 0.24 - Math.cos(a) * 0.06 : q)) as V3; }, 0.007), leather);
  for (let i = 0; i < 6; i++) b.add(ico(0.02 + hash(i, 6) * 0.02, 0).noise(0.01, 30, i).move((hash(i, 1) - 0.5) * 0.5, y0 + 0.02, z - 0.02), surf(mixHex(0x3f4a34, 0x5a6a45, hash(i, 2)), L.GRASS, 0.95));
  return { baked: null as unknown as Baked, depth: 0.12, h: 0.58, tall: true };
}
export function buildShield(id: ShieldId): ShieldModel {
  const b = new Builder(), m = id === 'broquel' ? broquel(b) : porta(b);
  m.baked = bakeAO(b.bake(), { cells: 80, strength: 0.85 });
  return m;
}
