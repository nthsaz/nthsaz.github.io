import { bakeAO } from '../core/bake';
import { lancet, rose } from './glass';
import { TAU, clamp, hash, lerp, sat, smooth } from '../core/math';
import { type Baked, Builder, L, NONE, Part, type Surf, type V2, type V3, box, chain, cone, curve, ellipsoid, getDetail, join, lathe, loft, mixHex, prism, ring, rock, sheet, skinRings, surf, torus, tube } from '../core/sculpt';

/** Masonry kit. Wall modules run along x, their walked side faces +z at z = 0 and the body goes to -z. Everything stands on y = 0. */
export interface Tone { stone: number; dark: number; trim: number }
export const TONES: Record<'adro' | 'necropole' | 'catedral' | 'campanario', Tone> = {
  adro: { stone: 0x8d918c, dark: 0x6b706d, trim: 0xa3a69e }, necropole: { stone: 0x8a8a82, dark: 0x66675f, trim: 0xa4a296 },
  catedral: { stone: 0x9b9890, dark: 0x74726f, trim: 0xb5b0a4 }, campanario: { stone: 0x9a97a0, dark: 0x6d6a78, trim: 0xb4afb2 },
};
const blocks = (c: number, r = 0.82): Surf => surf(c, L.BLOCKS, r), smoothStone = (c: number, r = 0.74): Surf => surf(c, L.ROCK, r);
export const BRONZE = surf(0x9a7238, L.METAL, 0.42, 1), PATINA = surf(0x54786a, L.METAL, 0.72, 0.55), IRON = surf(0x34373c, L.METAL, 0.55, 0.85), WAX = surf(0xd8c49c, L.PLAIN, 0.5, 0, 0.045), FLAME = surf(0xffa23c, L.PLAIN, 1, 0, 0.62), WOOD = surf(0x5a4735, L.WOOD, 0.85);

/** Distant copies leave out wax, emblems, bars and loose stones. What only throws a shadow leaves out glass as well. */
let plain = false, solid = false;
export const setPlain = (on: boolean, casts = false): void => { plain = on; solid = casts; };
export const variant = (): string => (solid ? 's' : plain ? 'p' : '');
export const finish = (b: Builder, cells = 44, strength = 0.95, ground = true): Baked => bakeAO(b.bake(), { cells, strength, ground });
/** Mouldings are left out of what only throws a shadow. */
const trimOf = (t: Tone): Surf => (solid ? NONE : smoothStone(t.trim));
const make = (fn: (b: Builder) => void, cells?: number, strength?: number, ground?: boolean): Baked => { const b = new Builder(); fn(b); return finish(b, cells, strength, ground); };
const at = (p: Part, x: number, y: number, z: number): Part => p.move(x, y, z);

/** Pointed arch outline from the left springing point over the apex to the right one. */
export function archCurve(half: number, spring: number, rise: number, n = 7): V2[] {
  // two circles centred on the springing line
  const c = (rise * rise - half * half) / (2 * half), R = half + c, a0 = Math.atan2(rise, c), out: V2[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * a0; out.push([-(Math.cos(a) * R - c), spring + Math.sin(a) * R]); }
  for (let i = n - 1; i >= 0; i--) { const a = (i / n) * a0; out.push([Math.cos(a) * R - c, spring + Math.sin(a) * R]); }
  return out;
}
const archHole = (x: number, half: number, base: number, spring: number, rise: number, n = 6): V2[] => { const a = archCurve(half, spring, rise, n).map(([p, q]) => [p + x, q] as V2); return [[x - half, base], ...a, [x + half, base]]; };
/** Cuts an arched doorway into the bottom edge of an outline that runs left foot, over the top, right foot. */
const doorway = (outline: V2[], half: number, spring: number, rise: number, n = 8): V2[] => { const y = outline[0][1]; return [...outline, [half, y], ...archCurve(half, spring, rise, n).reverse(), [-half, y]]; };
/** Leaded window over a hole of `archHole`, split in two lights by a mullion. */
function glazing(b: Builder, x: number, half: number, base: number, spring: number, rise: number, z: number, seed: number, sides: number[]): void {
  if (solid) return;
  for (const q of [-1, 1]) {
    const w = half / 2, a = archCurve(half - 0.05, spring - base, rise - 0.05, 5).slice(0, 6).map(([u, v]) => [Math.min(u + w, w - 0.04), v] as V2), o: V2[] = [[-w + 0.05, 0], ...a, [w - 0.04, 0]].map(([u, v]) => [-q * u, v] as V2); if (q < 0) o.reverse();
    lancet(b, w, spring - base + rise, o, seed * 2 + (q > 0 ? 1 : 0), sides, (u, v, d) => [x + q * w + u, base + v, z + d], plain);
  }
}
const lift = (pts: V2[], z: number): V3[] => pts.map(p => [p[0], p[1], z]);
/** Broken masonry skyline between two heights. */
function jagged(x0: number, x1: number, lo: number, hi: number, seed: number, step = 0.55): V2[] {
  const out: V2[] = []; const n = Math.max(2, Math.round((x1 - x0) / step));
  for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n), y = lerp(lo, hi, hash(seed, Math.floor(i / 2), 3) * 0.75 + hash(seed, i, 7) * 0.25); out.push([x, y]); if (i < n && hash(seed, i, 9) > 0.4) out.push([lerp(x0, x1, (i + 0.96) / n), y]); }
  return out;
}

// ---- small things that recur

/** A bell without a clapper, the emblem of the drowned city. Mouth at y = 0, `r` is the mouth radius. */
export function bellPart(r: number, seg = 18, wall = 0.09): Part {
  const p: V2[] = [[1, 0], [0.985, 0.09], [0.83, 0.3], [0.7, 0.6], [0.635, 0.95], [0.6, 1.16], [0.46, 1.32], [0.16, 1.4], [0.0004, 1.41]], q: V2[] = [[1 - wall * 0.4, -0.02], [0.8, 0.27], [0.62, 0.62], [0.53, 1.06], [0.36, 1.2], [0.0004, 1.24]];
  return join(lathe(p.map(([a, b]) => [a * r, b * r] as V2), seg), lathe(q.map(([a, b]) => [a * r, b * r] as V2), seg).flip(), lathe([[0.97 * r, -0.02 * r], [r, 0]], seg));
}
/** The same silhouette for bells a hand could hold. */
const tinyBell = (r: number, seg = 7): Part => lathe(([[1, 0], [0.8, 0.34], [0.64, 0.95], [0.5, 1.28], [0.0004, 1.41]] as V2[]).map(([a, b]) => [a * r, b * r] as V2), seg);
const bellCrown = (r: number): Part => join(...[0, 1, 2].map(i => torus(r * 0.17, r * 0.045, 10, 5).rx(Math.PI / 2).ry((i / 3) * Math.PI).move(0, r * 1.52, 0)));
export function candle(b: Builder, x: number, y: number, z: number, h: number, lit: boolean, r = 0.028): void {
  if (plain) return;
  b.add(skinRings([ring([x, y, z], r * 1.5, r * 1.5, 5), ring([x, y + h, z], r, r, 5)], { cap1: true }), WAX);
  if (lit) b.add(skinRings([ring([x, y + h + 0.004, z], 0.002, 0.002, 4), ring([x, y + h + 0.022, z], 0.011, 0.011, 4), ring([x, y + h + 0.066, z], 0.001, 0.001, 4)], {}), FLAME);
}
const candles = (b: Builder, x: number, y: number, z: number, n: number, seed: number, spread = 0.2, lit = 1): void => { for (let i = 0; i < n; i++) { const a = hash(seed, i, 1) * TAU, d = Math.sqrt(hash(seed, i, 2)) * spread; candle(b, x + Math.cos(a) * d, y, z + Math.sin(a) * d, 0.07 + hash(seed, i, 3) * 0.17, hash(seed, i, 4) < lit); } };
/** Clustered Gothic shaft: `lobes` slim columns around a core. */
const cluster = (r: number, secs: [number, number][], lobes = 8, seg = 24, depth = 0.16): Part => loft(secs.map(([y, k]) => ({ y, rx: r * k, fn: (a: number) => 1 - depth * Math.pow(Math.abs(Math.sin((a * lobes) / 2)), 0.7) })), seg, 1);
function emblem(b: Builder, r: number, x: number, y: number, z: number, s: Surf): void {
  if (plain) return;
  const o: V2[] = [[-1, 0], [-0.72, 0.4], [-0.6, 0.95], [-0.34, 1.3], [0, 1.4], [0.34, 1.3], [0.6, 0.95], [0.72, 0.4], [1, 0], [0.42, -0.02], [0.3, 0.24], [0, 0.34], [-0.3, 0.24], [-0.42, -0.02]];
  b.add(at(prism(o.map(([p, q]) => [p * r, q * r] as V2), 0.05, 0.014), x, y, z), s);
}

// ---- props

export function grave(v: number, t: Tone): Baked {
  return make(b => {
    const s = smoothStone(v % 2 ? t.stone : t.trim), d = blocks(t.dark);
    b.add(at(box(0.98, 0.2, 0.46, 0.035), 0, 0.08, 0), d);
    if (v === 0) { // shouldered headstone
      const o: V2[] = [[-0.38, 0.14], [-0.4, 0.78], [-0.33, 0.86], [-0.3, 0.98], [-0.17, 1.13], [0, 1.19], [0.17, 1.13], [0.3, 0.98], [0.33, 0.86], [0.4, 0.78], [0.38, 0.14]];
      b.add(prism(o, 0.17, 0.028).noise(0.012, 5, 1).rx(-0.05), s); emblem(b, 0.12, 0, 0.78, 0.1, smoothStone(t.trim)); for (let i = 0; i < 3; i++) b.add(at(box(0.4 - i * 0.07, 0.022, 0.03, 0.006), 0, 0.6 - i * 0.09, 0.1), d); candles(b, 0.25, 0.18, 0.3, 3, 11, 0.1);
    } else if (v === 1) { // obelisk with a small bell on top
      b.add(at(box(0.5, 0.26, 0.42, 0.03), 0, 0.3, 0), s); b.add(at(box(0.34, 1.15, 0.3, 0.028, 0.62, 0.62), 0, 1.0, 0), s); b.add(at(tinyBell(0.1), 0, 1.57, 0), PATINA); b.add(at(box(0.27, 0.32, 0.03, 0.01), 0, 0.92, 0.135).rx(-0.03), d);
    } else if (v === 2) { // split slab, leaning
      const o: V2[] = [[-0.36, 0.1], [-0.37, 0.72], [-0.22, 0.94], [-0.05, 0.8], [0.06, 0.98], [0.2, 0.9], [0.37, 0.62], [0.35, 0.1]];
      b.add(prism(o, 0.16, 0.024).noise(0.02, 4, 5).rx(-0.16).rz(0.09), s); b.add(at(rock(0.2, 0.13, 0.16, 7), 0.44, 0, 0.32), s); b.add(at(prism([[-0.2, 0], [0.18, 0.02], [0.2, 0.22], [0.02, 0.33], [-0.16, 0.2]], 0.13, 0.02).rx(-1.35), -0.32, 0.08, 0.36), s);
    } else { // table tomb with a cracked lid
      b.add(at(box(0.82, 0.46, 0.7, 0.03), 0, 0.3, 0), blocks(t.stone)); b.add(at(box(0.5, 0.09, 0.84, 0.025), -0.24, 0.575, 0).noise(0.008, 4, 2), s); b.add(at(box(0.46, 0.09, 0.84, 0.025).rz(-0.13), 0.27, 0.55, 0.02), s); candles(b, -0.2, 0.62, 0.1, 5, 23, 0.17);
    }
  }, 34);
}

export function mausoleum(t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), k = blocks(t.dark), tr = trimOf(t);
    b.add(at(box(3.7, 0.3, 3.9, 0.06), 0, 0.12, 0), k); b.add(at(box(3.35, 0.24, 3.5, 0.05), 0, 0.36, 0), k);
    const front: V2[] = [[-1.45, 0.45], [-1.45, 2.65], [1.45, 2.65], [1.45, 0.45]];
    b.add(at(prism(front, 0.34, 0.03, [archHole(0, 0.5, 0.5, 1.6, 0.62)]), 0, 0, 1.3), s);
    b.add(at(box(0.32, 2.2, 2.5, 0.03), -1.29, 1.56, 0.05), s); b.add(at(box(0.32, 2.2, 2.5, 0.03), 1.29, 1.56, 0.05), s); b.add(at(box(2.9, 2.2, 0.32, 0.03), 0, 1.56, -1.3), s);
    b.add(at(box(2.4, 2.1, 0.1, 0), 0, 1.5, 0.55), surf(0x0d1512, L.PLAIN, 1), { ao: 0.5 });
    // door ajar, a cold gleam behind it
    b.add(at(box(0.92, 1.75, 0.08, 0.02), 0.4, 0, 0).ry(0.6).move(-0.42, 1.36, 1.2), surf(0x3f5a50, L.METAL, 0.7, 0.6)); b.add(at(box(0.5, 1.5, 0.02, 0), 0.12, 1.28, 0.68), surf(0x6fe0c4, L.PLAIN, 1, 0, 0.05));
    for (const x of [-1.08, 1.08]) { b.add(at(lathe([[0.2, 0], [0.2, 0.1], [0.14, 0.17], [0.125, 1.7], [0.16, 1.8], [0.22, 1.92], [0.22, 2.0]], 12), x, 0.48, 1.62), tr); }
    b.add(at(box(3.2, 0.26, 3.6, 0.05), 0, 2.72, 0.1), tr);
    const ped: V2[] = [[-1.7, 2.84], [0, 3.92], [1.7, 2.84]];
    b.add(at(prism(ped, 0.3, 0.04), 0, 0, 1.7), s); emblem(b, 0.3, 0, 3.02, 1.86, BRONZE);
    for (const q of [-1, 1]) b.add(box(2.12, 0.16, 3.7, 0.03).rz(q * -0.565).move(q * 0.86, 3.44, 0.05), surf(mixHex(t.dark, 0x4a5058, 0.5), L.TILES, 0.8)); b.add(at(box(0.24, 0.2, 3.8, 0.05), 0, 3.98, 0.05), tr);
    b.add(at(tinyBell(0.2, 9), 0, 4.1, 1.72), PATINA); candles(b, 0.95, 0.3, 1.95, 6, 5, 0.24); candles(b, -1.0, 0.3, 1.98, 3, 9, 0.18);
  }, 58);
}

export function deadTree(seed: number, bells = true): Baked {
  return make(b => {
    const bark = surf(0x5b544c, L.BARK, 0.92), H = (i: number, k: number) => hash(seed, i, k);
    const tips: V3[] = [];
    const limb = (o: V3, dir: V3, len: number, r: number, depth: number, id: number): void => {
      const c: V3[] = [o]; let p = o, d = dir;
      for (let i = 1; i <= 3; i++) { d = [d[0] + (H(id * 7 + i, 1) - 0.5) * 0.7, d[1] + (H(id * 7 + i, 2) - 0.32) * 0.34, d[2] + (H(id * 7 + i, 3) - 0.5) * 0.7]; const l = Math.hypot(d[0], d[1], d[2]) || 1; d = [d[0] / l, d[1] / l, d[2] / l]; p = [p[0] + (d[0] * len) / 3, p[1] + (d[1] * len) / 3, p[2] + (d[2] * len) / 3]; c.push(p); }
      const n = depth > 1 ? 7 : depth ? 5 : 4;
      b.add(tube(curve(c, depth > 1 ? 7 : 4), q => r * lerp(1, depth ? 0.48 : 0.12, q) * (1 + (depth > 1 && q < 0.12 ? (0.12 - q) * 5 : 0)), n), bark);
      if (!depth) { tips.push(p); return; }
      const kids = depth > 1 ? 4 : 3;
      for (let i = 0; i < kids; i++) { const f = lerp(0.45, 1, (i + 0.6) / kids), a = i * 2.4 + H(id, 11) * TAU, q = c[Math.min(3, Math.floor(f * 3))], z = c[Math.min(3, Math.floor(f * 3) + 1)], g = f * 3 - Math.floor(f * 3), s: V3 = f >= 1 ? c[3] : [lerp(q[0], z[0], g), lerp(q[1], z[1], g), lerp(q[2], z[2], g)]; limb(s, [Math.cos(a) * 0.85 + d[0] * 0.5, 0.42 + H(id * 3 + i, 5) * 0.3, Math.sin(a) * 0.85 + d[2] * 0.5], len * lerp(0.75, 0.5, H(id * 3 + i, 6)), r * lerp(0.62, 0.42, f), depth - 1, id * 5 + i + 1); }
    };
    limb([0, -0.05, 0], [(H(0, 1) - 0.5) * 0.35, 1, (H(0, 2) - 0.5) * 0.35], 3.4, 0.23, 2, 1);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + H(i, 8), l = 0.5 + H(i, 9) * 0.35; b.add(tube(curve([[Math.cos(a) * 0.08, 0.42, Math.sin(a) * 0.08], [Math.cos(a) * 0.26, 0.13, Math.sin(a) * 0.26], [Math.cos(a) * l, -0.03, Math.sin(a) * l]], 5), q => lerp(0.13, 0.035, q), 5), bark); }
    // little clapperless bells tied to the branches, one for each name nobody rings any more
    if (bells && !solid) tips.sort((p, q) => p[1] - q[1]).slice(0, 7).forEach((p, i) => { const l = 0.3 + H(i, 13) * 0.5; b.add(tube([[p[0], p[1], p[2]], [p[0], p[1] - l, p[2]]], 0.007, 4), IRON); b.add(at(tinyBell(0.06 + H(i, 14) * 0.035, 6), p[0], p[1] - l - 0.11, p[2]), i % 3 ? PATINA : BRONZE); });
  }, 40, 0.8);
}

export function pillar(t: Tone, h: number, broken = 0): Baked {
  return make(b => {
    const s = blocks(t.stone, 0.78), tr = smoothStone(t.trim);
    b.add(at(box(1.9, 0.36, 1.9, 0.07), 0, 0.14, 0), blocks(t.dark)); b.add(loft([{ y: 0.32, rx: 0.93, n: 4 }, { y: 0.52, rx: 0.9, n: 3 }, { y: 0.62, rx: 0.8 }, { y: 0.74, rx: 0.86 }, { y: 0.86, rx: 0.76 }], 20, 1), tr);
    const top = broken || h - 1.1;
    b.add(cluster(0.74, [[0.8, 1], [top * 0.5, 0.985], [top, 0.97]], 8, 32), s);
    if (broken) { b.add(at(rock(0.66, 0.36, 0.62, 3 + broken, 2), 0, top - 0.12, 0), s); b.add(at(cluster(0.72, [[-0.4, 1], [0.4, 1]], 8, 24).rz(1.5).ry(0.5), 0.2, 0.62, 0.62).scale(0.75), s); b.add(at(rock(0.32, 0.24, 0.26, 12), -0.72, 0, 0.5), s); b.add(at(rock(0.22, 0.16, 0.2, 15), 0.75, 0, -0.55), s); return; }
    b.add(at(torus(0.76, 0.055, 24, 6), 0, top * 0.42, 0), tr);
    b.add(loft([{ y: top - 0.06, rx: 0.78 }, { y: top + 0.08, rx: 0.88 }, { y: top + 0.2, rx: 0.76 }, { y: top + 0.72, rx: 1.02, n: 3 }, { y: top + 0.86, rx: 1.1, n: 6 }], 20, 1), tr);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; b.add(at(ellipsoid(0.13, 0.24, 0.08, 7, 5), 0, 0, 0).rx(0.4).move(0, top + 0.5, 0.86).ry(a), tr); }
    b.add(at(box(2.15, 0.26, 2.15, 0.05), 0, top + 0.98, 0), blocks(t.dark));
  }, 56);
}

/** Hooded mourners in stone: v 0 cradles a bell, v 1 covers the face. */
export function statue(v: number, t: Tone): Baked {
  return make(b => {
    const s = smoothStone(t.trim, 0.7), k = blocks(t.dark);
    b.add(at(box(1.5, 0.32, 1.5, 0.05), 0, 0.12, 0), k); b.add(at(box(1.2, 0.72, 1.2, 0.05, 0.94), 0, 0.62, 0), blocks(t.stone)); b.add(at(box(1.34, 0.14, 1.34, 0.045), 0, 1.04, 0), smoothStone(t.trim));
    b.add(at(box(0.7, 0.32, 0.04, 0.012), 0, 0.62, 0.6), surf(0x4a5a52, L.METAL, 0.7, 0.6));
    const Y = 1.1, folds = (n: number, d: number, ph = 0) => (a: number) => 1 + Math.sin(a * n + ph) * d + Math.sin(a * n * 1.7 + 1.3) * d * 0.5;
    b.add(loft([{ y: Y, rx: 0.52, rz: 0.46, fn: folds(11, 0.055) }, { y: Y + 0.5, rx: 0.4, rz: 0.35, fn: folds(11, 0.05, 0.3) }, { y: Y + 1.05, rx: 0.3, rz: 0.25, fn: folds(9, 0.03, 0.6) }, { y: Y + 1.42, rx: 0.37, rz: 0.26, fn: folds(7, 0.02) }, { y: Y + 1.62, rx: 0.32, rz: 0.22, z: 0.02 }, { y: Y + 1.72, rx: 0.15, rz: 0.14, z: 0.05 }], 30, 2), s);
    // bowed hood, hollow in front
    b.add(loft([{ y: Y + 1.6, rx: 0.21, rz: 0.2, z: 0.05 }, { y: Y + 1.78, rx: 0.215, rz: 0.235, z: 0.1, tilt: 0.25 }, { y: Y + 1.95, rx: 0.185, rz: 0.22, z: 0.13, tilt: 0.4 }, { y: Y + 2.07, rx: 0.1, rz: 0.14, z: 0.09, tilt: 0.5 }, { y: Y + 2.1, rx: 0.02, rz: 0.03, z: 0.06 }], 18, 2), s);
    b.add(at(ellipsoid(0.125, 0.16, 0.07, 12, 8).rx(0.35), 0, Y + 1.82, 0.27), surf(0x1c211f, L.ROCK, 1), { ao: 0.35 });
    const arm = (q: number, elbow: V3, hand: V3): void => { b.add(tube(curve([[q * 0.33, Y + 1.5, 0.02], elbow, hand], 9), w => lerp(0.125, 0.085, w) * (1 + (w > 0.72 ? (w - 0.72) * 1.8 : 0)), 9), s); b.add(at(ellipsoid(0.055, 0.075, 0.05, 8, 6), hand[0], hand[1] + 0.02, hand[2] + 0.02), s); };
    if (v) for (const q of [-1, 1]) arm(q, [q * 0.36, Y + 1.24, 0.3], [q * 0.1, Y + 1.76, 0.36]);
    else { for (const q of [-1, 1]) arm(q, [q * 0.4, Y + 1.1, 0.2], [q * 0.17, Y + 1.06, 0.44]); b.add(at(bellPart(0.21, 16), 0, Y + 0.98, 0.42), PATINA); }
    b.add(tube(curve([[-0.2, Y + 1.58, 0.17], [0, Y + 1.36, 0.27], [0.2, Y + 1.58, 0.17]], 8), 0.018, 5), PATINA);
    candles(b, 0.42, 0.28, 0.66, 4, 31 + v, 0.12);
  }, 52);
}

export function pew(): Baked {
  return make(b => {
    for (const x of [-0.72, 0.7]) b.add(at(prism([[-0.26, 0], [-0.24, 0.98], [-0.14, 1.06], [-0.05, 0.96], [-0.04, 0.5], [0.24, 0.45], [0.27, 0]], 0.08, 0.014).ry(-Math.PI / 2), x, 0, 0), WOOD);
    b.add(at(box(1.42, 0.05, 0.36, 0.012), 0, 0.47, -0.08), WOOD); b.add(box(1.42, 0.24, 0.035, 0.01).rx(-0.1).move(0, 0.82, 0.155), WOOD); b.add(box(0.8, 0.16, 0.035, 0.01).rx(-0.1).rz(0.12).move(-0.28, 0.58, 0.15), WOOD); b.add(at(box(0.5, 0.04, 0.2, 0.01).ry(0.7), 0.3, 0.03, -0.5), WOOD);
    candles(b, -0.3, 0.5, -0.08, 4, 3, 0.15);
  }, 30);
}

/** Iron fire basket; flames are sprites added by the effects. */
export function brazier(): Baked {
  return make(b => {
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5, c = Math.cos(a), s = Math.sin(a); b.add(tube(curve([[c * 0.42, 0, s * 0.42], [c * 0.2, 0.45, s * 0.2], [c * 0.22, 0.86, s * 0.22], [c * 0.4, 1.12, s * 0.4]], 9), 0.028, 6), IRON); b.add(at(ellipsoid(0.055, 0.04, 0.055, 7, 5), c * 0.42, 0.03, s * 0.42), IRON); }
    b.add(at(lathe([[0.1, 0.78], [0.27, 0.86], [0.36, 1.02], [0.4, 1.16], [0.43, 1.17], [0.42, 1.2], [0.34, 1.16], [0.24, 0.98], [0.0004, 0.95]], 18), 0, 0, 0), IRON); b.add(at(torus(0.19, 0.022, 16, 5), 0, 0.5, 0), IRON);
    for (let i = 0; i < 7; i++) b.add(at(rock(0.1, 0.09, 0.09, 40 + i), Math.cos(i * 2.4) * 0.17, 1.03, Math.sin(i * 2.4) * 0.17), surf(i % 2 ? 0xff7a24 : 0x5a2a16, L.ROCK, 1, 0, i % 2 ? 0.55 : 0.15), { ao: 1 });
    b.add(at(box(0.95, 0.12, 0.95, 0.03), 0, 0.03, 0), blocks(0x74777a));
  }, 32, 0.8);
}

/** Checkpoint: a shepherd's-crook bracket holding a bell at chest height over an altar of wax. The bell itself is separate (it swings). */
export function shrine(t: Tone): Baked {
  return make(b => {
    b.add(at(lathe([[0.92, 0], [0.92, 0.09], [0.86, 0.13], [0.74, 0.13]], 8), 0, 0, 0), blocks(t.dark)); b.add(at(lathe([[0.0004, 0.135], [0.74, 0.13]], 8).flip(), 0, 0, 0), blocks(t.stone));
    b.add(loft([{ y: 0.1, rx: 0.5, n: 5 }, { y: 0.26, rx: 0.47, n: 5 }, { y: 0.34, rx: 0.37, n: 4 }, { y: 0.92, rx: 0.33, n: 4 }, { y: 1.0, rx: 0.4, n: 5 }, { y: 1.1, rx: 0.43, n: 6 }], 16, 1), smoothStone(t.trim)); emblem(b, 0.11, 0, 0.52, 0.34, BRONZE);
    for (const q of [-1, 1]) b.add(tube(curve([[q * 0.34, 0.12, -0.3], [q * 0.44, 1.2, -0.27], [q * 0.4, 2.2, -0.2], [q * 0.14, 2.72, -0.05], [0, 2.78, 0]], 16), w => 0.034 - w * 0.008, 7), IRON);
    b.add(at(ellipsoid(0.07, 0.09, 0.07, 9, 7), 0, 2.8, 0), BRONZE); b.add(at(cone(0.04, 0.2, 6), 0, 2.86, 0), BRONZE);
    for (const q of [-1, 1]) { b.add(at(torus(0.12, 0.014, 14, 5, TAU * 0.8, q > 0 ? 2.5 : 0).rx(Math.PI / 2), q * 0.31, 2.3, -0.16), IRON); b.add(at(torus(0.09, 0.012, 12, 5, TAU * 0.8, 1).rx(Math.PI / 2), q * 0.33, 1.62, -0.23), IRON); }
    b.add(at(box(0.07, 0.24, 0.07, 0.015), 0, 2.6, 0), IRON);
    candles(b, 0.27, 1.1, 0.2, 5, 61, 0.11, 0); candles(b, -0.25, 1.1, 0.22, 4, 67, 0.1, 0); for (let i = 0; i < 10; i++) { const a = i * 0.67 + 0.4, d = 0.62 + hash(i, 5, 1) * 0.12; candle(b, Math.cos(a) * d, 0.13, Math.sin(a) * d, 0.08 + hash(i, 5, 2) * 0.16, false); }
  }, 50, 0.9);
}
export const shrineBell = (): Baked => make(b => { b.add(bellPart(0.31, 28).move(0, -0.52, 0), BRONZE); b.add(bellCrown(0.31).move(0, -0.52, 0), BRONZE); b.add(torus(0.235, 0.012, 28, 5).move(0, -0.33, 0), BRONZE); b.add(torus(0.292, 0.012, 28, 5).move(0, -0.45, 0), BRONZE); for (let i = 0; i < 10; i++) b.add(ellipsoid(0.02, 0.028, 0.012, 6, 4).move(0, -0.255, 0.213).ry((i / 10) * TAU), BRONZE); }, 34, 0.7, false);
/** Flames of a lit shrine, on the same candles. */
export const shrineFlames = (): Baked => make(b => {
  const f = (x: number, y: number, z: number): void => { b.add(at(lathe([[0.0004, 0], [0.014, 0.02], [0.009, 0.05], [0.0004, 0.082]], 5), x, y, z), FLAME); };
  for (const [cx, cy, cz, n, seed, sp] of [[0.27, 1.1, 0.2, 5, 61, 0.11], [-0.25, 1.1, 0.22, 4, 67, 0.1]]) for (let i = 0; i < n; i++) { const a = hash(seed, i, 1) * TAU, d = Math.sqrt(hash(seed, i, 2)) * sp; f(cx + Math.cos(a) * d, cy + 0.076 + hash(seed, i, 3) * 0.17, cz + Math.sin(a) * d); }
  for (let i = 0; i < 10; i++) { const a = i * 0.67 + 0.4, d = 0.62 + hash(i, 5, 1) * 0.12; f(Math.cos(a) * d, 0.216 + hash(i, 5, 2) * 0.16, Math.sin(a) * d); }
}, 20, 0, false);

/** A cracked great bell resting in a timber cradle. */
export function bellStand(): Baked {
  return make(b => {
    for (const q of [-1, 1]) { b.add(at(box(0.24, 0.26, 2.3, 0.03), q * 0.98, 0.13, 0), WOOD); for (const z of [-1, 1]) b.add(tube([[q * 0.98, 0.2, z * 0.95], [q * 0.9, 2.55, z * 0.12]], 0.095, 6, { n: 4 }), WOOD); b.add(at(box(0.16, 0.16, 1.1, 0.02), q * 0.94, 1.15, 0), WOOD); }
    b.add(at(box(2.3, 0.28, 0.32, 0.035), 0, 2.62, 0), WOOD); for (const q of [-1, 1]) b.add(at(box(0.09, 0.34, 0.38, 0.015), q * 0.36, 2.62, 0), IRON);
    b.add(at(bellPart(0.74, 34, 0.12), 0, 1.02, 0), BRONZE); b.add(at(bellCrown(0.74), 0, 1.06, 0), BRONZE); for (const [y, r] of [[1.08, 0.755], [1.27, 0.645], [1.78, 0.47], [1.86, 0.462]]) b.add(at(torus(r, 0.018, 34, 5), 0, y, 0), BRONZE);
    b.add(tube(curve([[0.35, 1.06, 0.66], [0.27, 1.28, 0.56], [0.31, 1.5, 0.43], [0.2, 1.72, 0.44]], 8), w => 0.022 * (1 - w) + 0.004, 4), surf(0x0c0d0c, L.PLAIN, 1), { ao: 0.4 });
    candles(b, 0.5, 0, 1.2, 8, 77, 0.3); candles(b, -0.7, 0, 1.15, 5, 79, 0.2);
  }, 46);
}

// ---- walls

/** Churchyard: low rubble wall, iron pickets, a pier at the left end. */
export function yardWall(v: number, len: number, t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), gap = v === 2;
    if (gap) { // slumped stretch
      const o: V2[] = [[-len / 2, 0], ...jagged(-len / 2, len / 2, 0.32, 0.95, 5).reverse().reverse(), [len / 2, 0]]; b.add(prism(o, 0.46, 0.03).move(0, 0, -0.27), s); for (let i = 0; i < 6; i++) b.add(at(rock(0.2 + hash(i, 2, 1) * 0.12, 0.16, 0.18, 20 + i), lerp(-len / 2 + 0.5, len / 2 - 0.5, hash(i, 2, 3)), 0, 0.02 + hash(i, 2, 4) * 0.1 - 0.62 * (i % 2)), s);
    } else {
      b.add(at(box(len, 0.86, 0.46, 0.03), 0, 0.41, -0.27), s); const n = 4; for (let i = 0; i < n; i++) b.add(at(box(len / n - 0.03, 0.13, 0.6, 0.03), -len / 2 + (len / n) * (i + 0.5), 0.9 + (hash(v, i, 4) - 0.5) * 0.02, -0.27).rz((hash(v, i, 5) - 0.5) * 0.02), tr);
      const bars = 12; for (let i = 1; i < bars; i++) { if (v === 1 && (i === 4 || i === 5)) continue; const x = -len / 2 + (len * i) / bars, lean = v === 1 && i > 5 ? 0.12 : 0; if (plain && !solid) b.add(skinRings([ring([x, 0.94, -0.27], 0.017, 0.017, 3), ring([x + lean, 2.08, -0.27], 0.008, 0.008, 3)], {}), IRON); else if (!plain) b.add(skinRings([ring([x, 0.94, -0.27], 0.014, 0.014, 3), ring([x + lean, 1.95, -0.27], 0.014, 0.014, 3), ring([x + lean, 1.96, -0.27], 0.034, 0.034, 3), ring([x + lean, 2.1, -0.27], 0.002, 0.002, 3)], {}), IRON); }
      for (const y of [1.1, 1.8]) b.add(at(box(len - 0.4, 0.035, 0.022, 0.004), 0.15, y, -0.27), IRON);
    }
    b.add(at(box(0.62, 1.3, 0.66, 0.035), -len / 2, 0.63, -0.27), s); b.add(at(box(0.78, 0.14, 0.82, 0.035), -len / 2, 1.33, -0.27), tr); b.add(at(box(0.6, 0.3, 0.64, 0.02, 0.12), -len / 2, 1.55, -0.27), tr); if (v !== 1) b.add(at(tinyBell(0.12, 8), -len / 2, 1.68, -0.27), PATINA);
  }, 40);
}

/** Necropolis: ossuary wall, niches packed with skulls. v 0 whole, 1 candles, 2 broken top, 3 barred opening. */
export function boneWall(v: number, len: number, t: Tone, h = 3): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), y1 = h - 0.32, skull = surf(0x9d9a86, L.SKULLS, 0.85), half = len / 2;
    b.add(at(box(len, 0.44, 0.9, 0.05), 0, 0.2, -0.41), blocks(t.dark));
    const hole = archHole(0, len * 0.29, 0.62, y1 * 0.6, len * 0.2 + 0.12, 5);
    const top: V2[] = v === 2 ? jagged(-half, half, y1 * 0.78, y1 * 1.02, 9 + v) : [[-half, y1], [half, y1]];
    b.add(prism([[-half, 0.38], ...top, [half, 0.38]], 0.42, 0.03, solid ? [] : [hole]).move(0, 0, -0.25), s);
    if (v !== 3) b.add(at(box(len * 0.64, y1 * 0.95, 0.12, 0), 0, y1 * 0.5 + 0.3, -0.58), skull, { ao: 0.8 }); else { for (let i = -3; i <= 3; i++) b.add(tube([[i * len * 0.078, 0.6, -0.25], [i * len * 0.078, y1 * 0.95, -0.25]], 0.02, 5), IRON); b.add(at(box(len * 0.58, 0.05, 0.04, 0.008), 0, y1 * 0.55, -0.25), IRON); }
    b.add(tube(lift(hole.slice(1, -1), -0.03), 0.055, 5), tr); b.add(at(box(len * 0.66, 0.1, 0.34, 0.03), 0, 0.64, -0.1), tr);
    if (v !== 2) { b.add(at(box(len + 0.02, 0.14, 0.78, 0.035), 0, y1 + 0.05, -0.27), tr); b.add(at(box(len + 0.02, 0.2, 0.6, 0.05), 0, y1 + 0.21, -0.27), s); }
    b.add(at(box(0.52, y1 + 0.3, 0.8, 0.04), -half, (y1 + 0.3) / 2, -0.24), s); b.add(at(box(0.66, 0.16, 0.94, 0.04), -half, y1 + 0.38, -0.24), tr); b.add(loft([{ y: y1 + 0.44, rx: 0.24, n: 5 }, { y: y1 + 0.62, rx: 0.12 }, { y: y1 + 0.74, rx: 0.17 }, { y: y1 + 1.1, rx: 0.02 }], 8, 1).move(-half, 0, -0.24), tr);
    if (v === 1) candles(b, 0, 0.69, -0.12, 9, 40, 0.26); else if (v === 0) { candles(b, len * 0.18, 0.69, -0.12, 3, 44, 0.12); for (let i = 0; i < 3; i++) b.add(at(ellipsoid(0.1, 0.12, 0.13, 7, 5), -0.5 + i * 0.27, 0.78, -0.14), surf(0xb5b09a, L.PLAIN, 0.8)); }
    if (v === 2) for (let i = 0; i < 4; i++) b.add(at(rock(0.24, 0.18, 0.2, 50 + i), -half + 0.6 + i * 0.7, 0.4, -0.02), s);
  }, 48);
}

/** Cathedral bay `len` wide: great arch, blind triforium, ruined clerestory and a broken rib reaching over the nave. */
/** A transept seen from outside, far away: the gable wall with its empty windows and the flank behind it. */
export function transeptShell(t: Tone): Baked {
  return make(b => {
    const s = blocks(mixHex(t.stone, t.dark, 0.35)), hole = (x: number, half: number, y0: number, y1: number): V2[] => archHole(x, half, y0, y1, half * 1.5, 4);
    b.add(prism([[-12, -4], [-12, 15.5], ...jagged(-11.8, 11.8, 11.2, 16.6, 87, 1.7), [12, 16.8], [12, -4]], 0.9, 0, [-7.6, 0, 7.6].flatMap(x => [hole(x, 1.1, 3.4, 7.4), hole(x, 1.5, 11, 9.4 + 1.8)].slice(0, 1))), s);
    b.add(prism([[-10, -4], [-10, 16.8], ...jagged(-9.8, 9.8, 10.4, 15.6, 91, 1.7), [10, 13], [10, -4]], 0.9, 0, [-5.5, 0.6, 6].map(x => hole(x, 1.1, 3.4, 7.4))).ry(Math.PI / 2).move(11.8, 0, -10), s);
    for (const x of [-12, -4, 4, 12]) b.add(box(1.5, 17, 1.7, 0, 0.7).move(x, 5, 0.5), s);
  }, 40);
}
export function naveBay(v: number, len: number, t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), k = blocks(t.dark), half = len / 2, ah = half - 0.85, spring = 4.6, rise = ah * 1.35, y1 = spring + rise + 0.7;
    b.add(prism(doorway([[-half, 0], [-half, y1], [half, y1], [half, 0]], ah, spring, rise), 0.95, 0.05).move(0, 0, -0.62), s);
    const lean = getDetail() < 0.5; for (const [dz, r] of lean ? [[-0.12, 0.15]] : [[-0.1, 0.13], [-0.32, 0.085]]) b.add(tube(lift(archCurve(ah + 0.04 - (dz + 0.1) * 0.35, spring, rise, 9), dz), r, 6), tr);
    // piers with attached shafts
    b.add(cluster(0.8, [[0.7, 1], [spring - 0.5, 0.96]], 8, 24).move(-half, 0, -0.62), s); b.add(at(box(1.9, 0.62, 1.9, 0.08), -half, 0.28, -0.62), k); b.add(at(torus(0.84, 0.09, 20, 6), -half, 0.68, -0.62), tr);
    b.add(loft([{ y: spring - 0.55, rx: 0.8 }, { y: spring - 0.2, rx: 1.0, n: 3 }, { y: spring, rx: 1.08, n: 5 }, { y: spring + 0.14, rx: 1.06, n: 5 }], 16, 1).move(-half, 0, -0.62), tr);
    const reach = v === 1 ? y1 + 4.4 : y1 + 7.2; b.add(tube([[-half, spring + 0.1, 0.0], [-half, reach, 0.0]], 0.16, 7), tr); for (const q of lean ? [] : [-1, 1]) b.add(tube([[-half + q * 0.23, spring + 0.1, -0.08], [-half + q * 0.23, reach - 0.8 - q * 0.5, -0.08]], 0.09, 5), tr);
    // triforium
    const w = len / 4, y2 = y1 + 2.7; b.add(at(box(len, 0.24, 1.25, 0.06), 0, y1 + 0.05, -0.55), tr);
    b.add(prism([[-half, y1 + 0.1], [-half, y2], [half, y2], [half, y1 + 0.1]], 0.5, 0.03, [-1, 0, 1].map(i => archHole(i * w * 1.18, w * 0.4, y1 + 0.35, y1 + 1.35, w * 0.55, 4))).move(0, 0, -0.55), s); b.add(at(box(len, 2.5, 0.12, 0), 0, y1 + 1.3, -1.05), surf(0x23262b, L.BLOCKS, 0.95), { ao: 0.45 });
    for (const i of [-1, 0, 1]) b.add(lathe([[0.09, 0], [0.06, 0.08], [0.055, 0.85], [0.1, 1.0]], 8).move(i * w * 1.18, y1 + 0.35, -0.42), tr);
    b.add(at(box(len, 0.2, 1.1, 0.05), 0, y2 + 0.05, -0.55), tr);
    // clerestory in ruins: window reveals open to the sky
    const c: V2[] = [[-half, y2], ...(v === 0 ? [[-half, y2 + 4.4], [-half * 0.55, y2 + 4.6]] as V2[] : v === 1 ? jagged(-half, -half * 0.5, y2 + 1.4, y2 + 3.2, 21) : jagged(-half, -half * 0.42, y2 + 2.4, y2 + 4.4, 33)), [-half * 0.42, y2 + 0.4], [half * 0.42, y2 + 0.4], ...(v === 2 ? jagged(half * 0.44, half, y2 + 0.8, y2 + 2.6, 27) : [[half * 0.46, y2 + 3.7], [half, y2 + 4.3]] as V2[]), [half, y2]];
    b.add(prism(c, 0.7, 0.04).move(0, 0, -0.62), s); if (v === 0) { const o = archCurve(half * 0.44, y2 + 3.2, half * 0.55, 6); b.add(tube(lift(o, -0.6), 0.16, 6), tr); b.add(tube([[0, y2 + 0.4, -0.62], [0, y2 + 3.7, -0.62]], 0.075, 6), tr); }
    // rib stub
    const far = v === 0 ? 0.62 : v === 1 ? 0.2 : 0.4, rib: V3[] = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * far * 1.45; rib.push([-half, reach + Math.sin(a) * 6.4, (1 - Math.cos(a)) * 8.6]); } b.add(tube(rib, q => (q > 0.96 ? [0.12, 0.17] : [0.17, 0.25]) as V2, 6, { ref: [0, 1, 0] }), tr);
    // aisle behind the arch: floor, tombs and a lancet window with shards of glass
    const zb = -4.2, wh = 9.4, win = archHole(0, 0.95, 2.6, 6.2, 1.7, 6);
    b.add(prism([[-half, 0], [-half, wh], ...jagged(-half + 0.2, half - 0.2, wh - 1.4, wh + 0.8, 60 + v), [half, wh], [half, 0]], 0.7, 0.04, [win]).move(0, 0, zb - 0.35), blocks(mixHex(t.stone, t.dark, 0.6)));
    b.add(tube(lift(win.slice(1, -1), zb + 0.03), 0.09, 6), tr); b.add(tube([[0, 2.6, zb - 0.3], [0, 6.9, zb - 0.3]], 0.06, 5), tr); for (const y of [3.9, 5.2]) b.add(at(box(1.9, 0.05, 0.05, 0), 0, y, zb - 0.3), IRON);
    glazing(b, 0, 0.95, 2.6, 6.2, 1.7, zb - 0.33, v + 1, [1]);
    b.add(at(box(len, 0.1, 3.6, 0), 0, -0.05, -2.6), surf(t.dark, L.FLAGS, 0.8), { ao: 0.75 }); b.add(at(box(2.1, 0.75, 0.9, 0.05), v === 1 ? 0.6 : -0.7, 0.4, -3.3), k); b.add(at(box(2.3, 0.16, 1.1, 0.04), v === 1 ? 0.6 : -0.7, 0.84, -3.3), tr); candles(b, v === 1 ? 0.6 : -0.7, 0.92, -3.0, 6, 90 + v, 0.4);
    if (v === 2) for (let i = 0; i < 4; i++) b.add(at(rock(0.45 + hash(i, 3, 3) * 0.3, 0.4, 0.4, 70 + i), 0.5 + i * 0.55, 0, -1.9 - (i % 2) * 0.6), s);
  }, 74);
}

/** Terrace edge: turned balusters between pedestals. v 1 has lost its middle, v 2 carries a brazier bowl. */
export function balustrade(v: number, len: number, t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = smoothStone(t.trim), half = len / 2, n = 7;
    b.add(at(box(len, 0.2, 0.5, 0.04), 0, 0.08, -0.27), s);
    if (v === 1) { b.add(at(box(len * 0.3, 0.17, 0.42, 0.04), -half + len * 0.18, 0.96, -0.27).rz(-0.03), tr); b.add(at(box(len * 0.24, 0.17, 0.42, 0.04), half - len * 0.13, 0.96, -0.27), tr); b.add(at(box(0.8, 0.17, 0.42, 0.04).ry(0.5).rz(0.2), 0.2, 0.26, -0.3), tr); } else b.add(at(box(len, 0.17, 0.44, 0.045), 0, 0.96, -0.27), tr);
    for (let i = 0; i < n; i++) { if (v === 1 && i > 1 && i < 5) continue; b.add(lathe([[0.1, 0.17], [0.1, 0.22], [0.055, 0.27], [0.115, 0.47], [0.05, 0.76], [0.09, 0.84], [0.09, 0.89]], 7).move(-half + (len * (i + 1)) / (n + 1), 0, -0.27), tr); }
    b.add(at(box(0.6, 1.16, 0.62, 0.045), -half, 0.56, -0.27), s); b.add(at(box(0.74, 0.14, 0.76, 0.04), -half, 1.2, -0.27), tr);
    if (v === 2) { b.add(lathe([[0.14, 1.26], [0.08, 1.36], [0.1, 1.42], [0.28, 1.62], [0.31, 1.7], [0.25, 1.68], [0.0004, 1.56]], 12).move(-half, 0, -0.27), tr); b.add(at(cone(0.17, 0.3, 7), -half, 1.62, -0.27), WAX); b.add(at(lathe([[0.0004, 0], [0.04, 0.05], [0.025, 0.13], [0.0004, 0.2]], 6), -half, 1.92, -0.27), FLAME); } else b.add(loft([{ y: 1.27, rx: 0.17 }, { y: 1.36, rx: 0.09 }, { y: 1.5, rx: 0.2 }, { y: 1.64, rx: 0.18 }, { y: 1.86, rx: 0.02 }], 10, 1).move(-half, 0, -0.27), tr);
  }, 40);
}

/** Solid parapet for stairs and corridors, sloped by `rise` over its length. */
export function parapet(len: number, rise: number, t: Tone, h = 1.15): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), a = Math.atan2(rise, len), l = Math.hypot(len, rise);
    b.add(prism([[-len / 2, -1.6], [-len / 2, h], [len / 2, h + rise], [len / 2, rise - 1.6]], 0.5, 0.03).move(0, 0, -0.29), s); b.add(box(l, 0.16, 0.68, 0.045).rz(a).move(0, h + rise / 2 + 0.06, -0.29), tr);
    b.add(at(box(0.7, h + 1.9, 0.72, 0.045), -len / 2, (h + 0.4) / 2 - 0.75, -0.29), s); b.add(at(box(0.86, 0.16, 0.88, 0.045), -len / 2, h + 0.28, -0.29), tr); b.add(at(box(0.62, 0.34, 0.64, 0.02, 0.1), -len / 2, h + 0.52, -0.29), tr);
  }, 40);
}

/** Free-standing pointed gate across an 8 m passage. Centre on the axis, passage along z. */
export function gateArch(t: Tone, o: { h?: number; crest?: number; ruin?: number; half?: number; depth?: number } = {}): Baked {
  const { h = 3.7, crest = 1.6, ruin = 0, half = 4, depth = 1.5 } = o;
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), k = blocks(t.dark), rise = half * 0.98, out = half + 1.75, y1 = h + rise + crest;
    const roof: V2[] = ruin ? [[-out, h + rise * 0.55], ...jagged(-out + 0.1, out - 0.1, h + rise + 0.5, y1 + 0.5, ruin), [out, h + rise * 0.7]] : [[-out, h + rise * 0.62], [-out * 0.55, h + rise * 0.75 + crest * 0.5], [0, y1 + 1.2], [out * 0.55, h + rise * 0.75 + crest * 0.5], [out, h + rise * 0.62]];
    b.add(prism(doorway([[-out, 0], ...roof, [out, 0]], half + 0.05, h, rise, 9), depth, 0.06), s);
    for (const q of [-1, 1]) { for (const [d, r, w] of [[0, 0.15, 0.1], [0.24, 0.1, 0.34]]) b.add(tube(lift(archCurve(half + w, h, rise + w * 0.8, 10), q * (depth / 2 + 0.05 - d * 0.3)), r, 6), tr);
      for (const x of [-1, 1]) { b.add(lathe([[0.3, 0], [0.3, 0.3], [0.2, 0.42], [0.18, h - 0.42], [0.26, h - 0.2], [0.34, h - 0.05], [0.34, h + 0.08]], 12).move(x * (half + 0.42), 0, q * (depth / 2 + 0.12)), tr); b.add(at(box(1.3, 0.62, depth + 0.75, 0.07), x * (half + 1.0), 0.28, 0), k); } }
    for (const x of [-1, 1]) { b.add(at(box(0.85, h + rise * 0.55, depth + 0.9, 0.07, 0.92, 0.7), x * (out + 0.1), (h + rise * 0.55) / 2, 0), s); if (!ruin || x > 0) { b.add(at(box(0.95, 0.2, depth + 0.8, 0.05), x * (out + 0.1), h + rise * 0.57, 0), tr); b.add(at(box(0.7, 2.1, 0.7, 0.04, 0.06), x * (out + 0.1), h + rise * 0.57 + 1.1, 0), tr); } }
    if (!ruin) { for (const q of [-1, 1]) emblem(b, 0.62, 0, h + rise + 0.45, q * (depth / 2 + 0.03), BRONZE); b.add(at(cone(0.26, 1.5, 6), 0, y1 + 1.0, 0), tr); }
  }, 64);
}

/** Iron portcullis filling the arch, hung so y = 0 is closed. */
export const portcullis = (h = 3.7, half = 4): Baked => make(b => {
  const rise = half * 0.98, c = (rise * rise - half * half) / (2 * half), R = half + c, top = (x: number) => h + Math.sqrt(Math.max(0, R * R - (Math.abs(x) + c) ** 2));
  for (let i = -8; i <= 8; i++) { const x = (i / 8.4) * half; b.add(at(box(0.075, top(x) - 0.12, 0.06, 0.012), x, (top(x) + 0.12) / 2, 0), IRON); b.add(cone(0.06, 0.24, 4).rx(Math.PI).move(x, 0.2, 0), IRON); }
  for (let y = 0.7; y < h + rise * 0.8; y += 0.85) { const w = y < h ? half : Math.sqrt(Math.max(0, R * R - (y - h) ** 2)) - c; b.add(at(box(w * 2 - 0.05, 0.085, 0.05, 0.012), 0, y, 0.03), IRON); }
  b.add(at(torus(0.42, 0.05, 20, 6).rx(Math.PI / 2), 0, 2.6, 0.08), BRONZE); emblem(b, 0.24, 0, 2.42, 0.09, BRONZE);
}, 40, 0.5, false);

/** One leaf of the great doors, hinge at x = 0, opening towards -x... the leaf spans 0..half. */
export const doorLeaf = (h = 3.7, half = 4): Baked => make(b => {
  const rise = half * 0.98, o = archCurve(half, h, rise, 9).slice(0, 10).map(([x, y]) => [x + half, y] as V2), wood = surf(0x4b392a, L.WOOD, 0.8);
  b.add(prism([[0.03, 0.03], ...o.map(([x, y]) => [Math.max(0.03, x), y] as V2), [half - 0.02, 0.03]], 0.17, 0.025), wood);
  for (const y of [0.7, 2.1, 3.5]) for (const q of [-1, 1]) { b.add(at(box(half * 0.86, 0.13, 0.04, 0.012), half * 0.46, y, q * 0.1), PATINA); for (let i = 0; i < 6; i++) b.add(at(ellipsoid(0.045, 0.045, 0.03, 6, 5), 0.3 + i * 0.55, y, q * 0.13), BRONZE); }
  for (const q of [-1, 1]) { b.add(at(torus(0.2, 0.03, 16, 6).rx(Math.PI / 2), half - 0.55, 1.55, q * 0.16), BRONZE); emblem(b, 0.42, half - 0.75, 4.2, q * 0.1, BRONZE); }
}, 40, 0.6, false);

export const leverBase = (t: Tone): Baked => make(b => {
  b.add(at(box(0.9, 0.3, 0.9, 0.05), 0, 0.12, 0), blocks(t.dark)); b.add(at(box(0.5, 0.8, 0.46, 0.04, 0.85), 0, 0.62, 0), blocks(t.stone)); for (const q of [-1, 1]) b.add(at(lathe([[0.19, -0.03], [0.21, 0], [0.19, 0.03]], 14, undefined, true).rz(Math.PI / 2), q * 0.16, 1.02, 0), IRON);
  b.add(chain([[0.0, 0.95, -0.22], [0, 1.8, -0.5], [0, 3.6, -0.62]], 0.16, 0.022, 7), IRON); emblem(b, 0.1, 0, 0.66, 0.225, BRONZE);
  // whoever comes for the gate finds it by its candles
  for (const [x, z, s] of [[0.35, 0.34, 3], [-0.36, 0.33, 5], [0.36, -0.3, 9]]) candles(b, x, 0.27, z, 4, s, 0.075);
}, 30);
export const leverArm = (): Baked => make(b => { b.add(tube([[0, 0, 0], [0, 0.92, 0]], 0.032, 7), IRON); b.add(at(ellipsoid(0.075, 0.075, 0.075, 10, 8), 0, 0.96, 0), BRONZE); b.add(at(lathe([[0.1, -0.12], [0.1, 0.12]], 12, undefined, true).rz(Math.PI / 2), 0, 0, 0), BRONZE); }, 20, 0.4, false);

// ---- landmarks

/** Wall with the broken rose, standing on the great gate. Spans x -14.6..14.6 around the 8 m passage. */
export function roseWall(t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), H = 27, R = 5.6, cy = 16.2, circle: V2[] = []; for (let i = 0; i < 28; i++) circle.push([Math.cos((i / 28) * TAU) * R, cy + Math.sin((i / 28) * TAU) * R]);
    b.add(prism(doorway([[-14.7, 0], [-14.7, 17], [-13.2, 17.4], ...jagged(-13, -7, 19, 22.5, 4), [-6.6, 24], [-2.5, H], ...jagged(-2, 3.4, H - 2.4, H + 0.8, 8), [6.4, 22.6], ...jagged(6.6, 13, 17, 21, 12), [14.7, 15.5], [14.7, 0]], 4.05, 3.7, 3.92, 9), 1.5, 0.07, [circle]), s);
    for (const q of [-1, 1]) { b.add(torus(R + 0.12, 0.3, 40, 7).rx(Math.PI / 2).move(0, cy, q * 0.8), tr); for (const [w, r] of [[0.1, 0.2], [0.45, 0.13]]) b.add(tube(lift(archCurve(4 + w, 3.7, 3.92 + w * 0.8, 10), q * 0.86), r, 6), tr); b.add(at(box(29.2, 0.34, 0.5, 0.08), 0, 9.6, q * 0.85), tr); for (const x of [-1, 1]) for (const e of [4.45, 5.2]) b.add(lathe([[0.3, 0], [0.3, 0.3], [0.2, 0.42], [0.18, 3.3], [0.34, 3.65], [0.34, 3.8]], 12).move(x * e, 0, q * 0.95), tr);
      for (const x of [-11.6, -8.4, 8.4, 11.6]) { b.add(tube(lift(archCurve(1.15, 5.6, 1.5, 6), 0).map(p => [p[0] + x, p[1], q * 0.82] as V3), 0.12, 6), tr); for (const e of [-1.15, 1.15]) b.add(tube([[x + e, 0.5, q * 0.82], [x + e, 5.6, q * 0.82]], 0.12, 6), tr); } }
    // tracery: the hub hangs on by the spokes that survived
    b.add(torus(1.25, 0.2, 20, 6).rx(Math.PI / 2).move(0, cy, 0), tr); const alive = [1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.13, c = Math.cos(a), z = Math.sin(a), end = alive[i] ? R : 1.6 + hash(i, 4, 4) * 1.6; b.add(tube([[c * 1.3, cy + z * 1.3, 0], [c * end, cy + z * end, 0]], 0.12, 6), tr);
      if (alive[i]) { const m = a + TAU / 24; if (alive[(i + 1) % 12]) b.add(torus(0.98, 0.1, 14, 5).rx(Math.PI / 2).move(Math.cos(m) * 4.1, cy + Math.sin(m) * 4.1, 0), tr); } }
    if (!solid) rose(b, cy, alive, 7, (x, y, z) => [x, y, z]);
  }, 86);
}

/** West front seen from the great stairs: twin towers, one of them split. Portal passage on the axis. */
export function facade(t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), k = blocks(t.dark);
    b.add(prism(doorway([[-9, 0], [-9, 17], [-5.5, 18.2], [0, 24.5], [5.5, 18.2], [9, 17], [9, 0]], 4.05, 3.9, 4.6, 9), 1.9, 0.08, [archHole(0, 2.3, 11.6, 15, 3.4, 7), archHole(-6.6, 0.8, 11, 13.6, 1.3, 5), archHole(6.6, 0.8, 11, 13.6, 1.3, 5)]), s);
    for (let i = 0; i < 4; i++) { const w = 0.12 + i * 0.36; b.add(tube(lift(archCurve(4 + w, 3.9, 4.6 + w * 0.8, 10), 0.98 + i * 0.27), 0.17, 6), i % 2 ? k : tr); for (const x of [-1, 1]) b.add(lathe([[0.24, 0], [0.24, 0.4], [0.16, 0.5], [0.15, 3.5], [0.26, 3.8], [0.26, 3.95]], 10).move(x * (4.15 + i * 0.36), 0, 0.98 + i * 0.27), tr); }
    b.add(prism([[-6.4, 7], [-6.4, 7.6], [0, 13.6], [6.4, 7.6], [6.4, 7], [5.2, 7], [0, 11.6], [-5.2, 7]], 2.4, 0.08).move(0, 0, 0.7), s); emblem(b, 1.0, 0, 9.3, 1.1, BRONZE); b.add(at(box(18, 0.4, 2.3, 0.08), 0, 10.6, 0), tr);
    b.add(tube([[0, 11.6, 0], [0, 17.6, 0]], 0.13, 6), tr); for (const q of [-1, 1]) b.add(tube(lift(archCurve(1.1, 14.6, 1.6, 5), 0).map(p => [p[0] + q * 1.15, p[1], 0] as V3), 0.1, 5), tr);
    for (const q of [-1, 1]) { const x = q * 11.8, H = q < 0 ? 30 : 21, Z = 2.9; b.add(at(box(6.4, H, 6.4, 0.12, 0.95), x, H / 2 - 0.1, Z), s); for (const u of [-1, 1]) for (const w of [-1, 1]) b.add(at(box(1.2, H * 0.92, 1.2, 0.08, 0.7), x + u * 3.1, H * 0.46, Z + w * 3.1), s); for (const y of [6.5, 13, 19.5, 26]) if (y < H) b.add(at(box(6.9, 0.36, 6.9, 0.08), x, y, Z), tr);
      for (const y of [8.2, 14.6, 21.2]) if (y + 4 < H) for (const [dx, dz, ry] of [[0, 3.15, 0], [-q * 3.15, 0, Math.PI / 2]]) { const p = join(prism(archHole(0, 0.95, 0, 2.8, 1.5, 5), 0.16, 0)).ry(ry).move(x + dx, y, Z + dz); b.add(p, surf(0x14181d, L.PLAIN, 1), { ao: 0.5 }); b.add(tube(lift(archCurve(1.0, 2.8, 1.5, 5), 0.1), 0.12, 5).ry(ry).move(x + dx, y, Z + dz), tr); }
      if (q < 0) { b.add(loft([{ y: H, rx: 3.3, n: 9 }, { y: H + 11, rx: 0.12, n: 4 }], 8, 1).move(x, 0, Z), surf(0x59646a, L.TILES, 0.75)); for (const u of [-1, 1]) for (const w of [-1, 1]) b.add(at(cone(0.5, 3.6, 5), x + u * 2.9, H - 0.2, Z + w * 2.9), tr); } else { b.add(prism([[-3, 0], ...jagged(-3, 3, 0.6, 5.2, 41), [3, 0]], 0.8, 0.05).move(x, H - 0.3, Z + 2.7), s); b.add(prism([[-3, 0], ...jagged(-3, 3, 0.4, 3.4, 43), [3, 0]], 0.8, 0.05).ry(Math.PI / 2).move(x + 2.6, H - 0.3, Z), s); } }
  }, 90);
}

/** Sanctuary window wall: three tall lancets, still holding rags of glass, above the way out. Spans x -19.6..19.6. */
export function lancetWall(t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), H = 24, wins: [number, number, number][] = [[-14, 1.7, 13], [-8.2, 1.9, 15.5], [8.2, 1.9, 15.5], [14, 1.7, 13]];
    b.add(prism(doorway([[-19.7, 0], [-19.7, 15], ...jagged(-19, -11, 17.5, 20.5, 14), [-10.6, 20.8], [0, H + 2], [9.6, 20.8], ...jagged(10, 19, 16, 20.6, 17), [19.7, 14], [19.7, 0]], 4.05, 3.7, 3.92, 9), 1.5, 0.07, [archHole(0, 2.4, 11, 16.4, 3.6, 7), ...wins.map(([x, w, y]) => archHole(x, w, 3.2, y - 2.6, 2.6, 6))]), s);
    for (const [w, r] of [[0.1, 0.2], [0.45, 0.13]]) for (const q of [-1, 1]) b.add(tube(lift(archCurve(4 + w, 3.7, 3.92 + w * 0.8, 10), q * 0.86), r, 6), tr);
    for (const [x, w, y] of [...wins, [0, 2.4, 19] as [number, number, number]]) { const y0 = x ? 3.2 : 11, sp = x ? y - 2.6 : 16.4, rs = x ? 2.6 : 3.6; for (const q of [-1, 1]) b.add(tube(lift(archHole(0, w + 0.08, y0, sp, rs, 6), 0).map(p => [p[0] + x, p[1], q * 0.8] as V3), 0.14, 6), tr); b.add(tube([[x, y0, 0], [x, sp + rs * 0.7, 0]], 0.1, 6), tr); for (let yy = y0 + 1.6; yy < sp; yy += 1.7) b.add(at(box(w * 2, 0.06, 0.06, 0), x, yy, 0), IRON);
      glazing(b, x, w, y0, sp, rs, 0, Math.round(x) + 30, [1, -1]); }
    for (const q of [-1, 1]) b.add(at(box(14.9, 0.36, 2, 0.08), q * 12.25, 2.6, 0), tr);
  }, 90);
}

/** The great silent bell, mouth at y = 0, radius 7. */
export function greatBell(): Baked {
  return make(b => {
    const R = 7, br = surf(0x86683a, L.METAL, 0.46, 0.95), pat = surf(0x4f7466, L.METAL, 0.75, 0.5);
    b.add(bellPart(R, 56, 0.1), br, { uv: 0.3 }); for (const [y, r] of [[0.35, 7.02], [0.95, 6.75], [2.1, 5.85], [2.5, 5.68], [6.6, 4.52], [6.95, 4.48], [7.9, 4.3]]) b.add(at(torus(r, 0.13, 56, 6), 0, y, 0), y > 6 ? pat : br);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; b.add(ellipsoid(0.42, 0.62, 0.16, 8, 6).rx(-0.12).move(0, 7.4, 4.34).ry(a), pat); if (i % 2) b.add(prism(archHole(0, 0.62, 0, 1.6, 0.9, 5), 0.16, 0.03).rx(-0.15).move(0, 3.0, 5.35).ry(a), pat); }
    b.add(bellCrown(R).scale(1, 1, 1), br);
    // the crack that silenced it, and the empty hook inside
    b.add(tube(curve([[-3.35, 0.0, 6.12], [-3.0, 0.9, 5.72], [-3.1, 2.0, 5.02], [-2.6, 3.3, 4.68], [-2.66, 4.6, 4.38], [-2.4, 5.6, 4.25]], 14), w => [0.3 * (1 - w) + 0.02, 0.14] as V2, 6), surf(0x050506, L.PLAIN, 1), { ao: 0.2 }); b.add(tube(curve([[-3.38, 0.05, 6.22], [-3.0, 0.9, 5.84], [-3.12, 2.0, 5.13], [-2.6, 3.2, 4.8]], 10), w => [0.055 * (1 - w) + 0.008, 0.03] as V2, 4), surf(0xffb866, L.PLAIN, 1, 0, 0.22));
    b.add(tube([[0, 8.6, 0], [0, 7.2, 0]], 0.2, 8), IRON); b.add(at(torus(0.5, 0.14, 14, 6).rx(Math.PI / 2), 0, 6.7, 0), IRON);
  }, 60, 0.8, false);
}

/** Corner pier of the belfry, `h` tall, with the springing of its flying rib towards the centre (+x+z diagonal is inwards). */
export function belfryPier(t: Tone, h: number, span: number, top: number): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = trimOf(t), k = blocks(t.dark);
    b.add(at(box(5.2, 2.2, 5.2, 0.14), 0, 1.0, 0), k); b.add(at(box(4.4, h - 2, 4.4, 0.12, 0.86), 0, h / 2 + 1, 0), s);
    for (const u of [-1, 1]) for (const w of [-1, 1]) b.add(tube([[u * 2.05, 2, w * 2.05], [u * 1.82, h - 0.4, w * 1.82]], 0.42, 8), tr);
    for (const y of [2.2, 9.5, 17, h]) if (y <= h) b.add(at(box(5.0 - y * 0.02, 0.5, 5.0 - y * 0.02, 0.1), 0, y, 0), tr);
    for (const y of [3.4, 10.6]) for (const [dx, dz, ry] of [[2.12, 0, Math.PI / 2], [0, 2.12, 0]]) { b.add(prism(archHole(0, 0.95, 0, 3.6, 1.7, 5), 0.2, 0).ry(ry).move(dx, y, dz), surf(0x1a1d22, L.BLOCKS, 1), { ao: 0.5 }); b.add(tube(lift(archCurve(1.05, 3.6, 1.8, 6), 0.12), 0.13, 5).ry(ry).move(dx, y, dz), tr); }
    b.add(loft([{ y: h + 0.2, rx: 1.7, n: 8 }, { y: h + 2.4, rx: 1.35, n: 8 }, { y: h + 9.5, rx: 0.06, n: 4 }], 12, 1), tr); for (let i = 0; i < 4; i++) for (const u of [-1, 1]) b.add(at(ellipsoid(0.24, 0.3, 0.24, 6, 5), u * (1.15 - i * 0.24), h + 3.2 + i * 1.5, 0), tr);
    // stump of a rib: the vault that joined the four towers has long fallen
    const rib: V3[] = []; for (let i = 0; i <= 5; i++) { const q = i / 5 * 0.24; rib.push([1.2 + q * (span - 1.2), lerp(h - 3.5, top, Math.sin(q * Math.PI * 0.5) * 0.35 + q * 0.65), 1.2 + q * (span - 1.2)]); }
    b.add(tube(rib, () => [0.62, 0.95] as V2, 8, { ref: [0, 1, 0], n: 4 }), s); const e = rib[5]; b.add(at(rock(0.8, 0.7, 0.8, 77, 1), e[0], e[1] - 0.3, e[2]), k);
  }, 70);
}
/** Colossal arch beyond the last terrace that carries the silent bell. y = 0 is the terrace floor; the feet go down into the clouds. Faces +z. */
export const bellArch = (t: Tone): Baked => make(b => {
  const s = blocks(t.stone), tr = trimOf(t), k = blocks(t.dark), dark = surf(0x15151d, L.BLOCKS, 1);
  for (const q of [-1, 1]) {
    const x = q * 17; b.add(at(box(9, 27, 8.6, 0.25, 0.86), x, -11.5, 0), k, { uv: 0.6 }); b.add(at(box(6.8, 19, 6.2, 0.2, 0.9), x, 11, 0), s, { uv: 0.7 });
    for (const u of [-1, 1]) for (const w of [-1, 1]) b.add(tube([[x + u * 3.3, 2, w * 3.0], [x + u * 3.0, 20.4, w * 2.72]], 0.5, 8), tr);
    for (const [y, r] of [[2.1, 7.9], [9.4, 7.3], [15.2, 7.0], [20.5, 7.2]]) b.add(at(box(r, 0.6, r - 0.7, 0.12), x, y, 0), tr);
    for (const y of [3.6, 10.2]) for (const u of [-1.25, 1.25]) { b.add(prism(archHole(0, 0.8, 0, 3.2, 1.5, 5), 0.2, 0).move(x + u, y, 3.02 - y * 0.018), dark, { ao: 0.5 }); b.add(tube(lift(archCurve(0.88, 3.2, 1.6, 6), 0.12), 0.14, 5).move(x + u, y, 3.06 - y * 0.018), tr); }
    b.add(loft([{ y: 20.6, rx: 2.5, n: 8 }, { y: 23.4, rx: 2.0, n: 8 }, { y: 35, rx: 0.07, n: 4 }], 12, 1).move(x, 0, 0), tr); for (const u of [-1, 1]) for (const w of [-1, 1]) b.add(at(cone(0.62, 5.2, 6), x + u * 2.7, 20.6, w * 2.4), tr);
  }
  // two concentric orders, spines along the outer one
  b.add(tube(lift(archCurve(14.0, 14.5, 19, 14), 0), () => [1.35, 2.1] as V2, 8, { n: 4, ref: [0, 0, 1] }), s, { uv: 0.7 }); b.add(tube(lift(archCurve(12.4, 14.5, 17.2, 14), 1.25), 0.32, 6), tr); b.add(tube(lift(archCurve(12.4, 14.5, 17.2, 14), -1.25), 0.32, 6), tr); b.add(tube(lift(archCurve(15.5, 14.5, 20.8, 14), 0), 0.42, 6), tr);
  archCurve(15.7, 14.5, 21.2, 9).forEach(([x, y], i) => { if (i % 2 && i !== 9) b.add(at(cone(0.34, 2.0, 5), x, y, 0).rz(0), tr); }); b.add(at(cone(0.7, 6.5, 6), 0, 34.9, 0), tr);
  // headstock with iron straps, and what is left of its ropes
  b.add(at(box(28.4, 1.9, 2.3, 0.14), 0, 19.2, 0), WOOD); for (const x of [-9.5, -4.6, 4.6, 9.5]) b.add(at(box(0.5, 2.15, 2.55, 0.05), x, 19.2, 0), IRON); for (const q of [-1, 1]) { b.add(at(box(0.55, 3.0, 0.7, 0.06), q * 1.05, 17.3, 0), IRON); b.add(chain([[q * 7.2, 18.3, 0.4], [q * 7.2, 9 + q * 2.6, 0.4]], 1.15, 0.15, 6), IRON); b.add(tube([[q * 12.6, 21.6, 0], [q * 6.4, 20.0, 0]], 0.42, 6, { n: 4 }), WOOD); }
}, 70, 0.9);

/** Slender towers that pierce the clouds. v 0 needle over a bell stage, 1 octagon with a crown of pinnacles, 2 snapped shaft. */
export function spire(v: number): Baked {
  return make(b => {
    const s = surf(0x77748a, L.BLOCKS, 0.9), roof = surf(0x4c4a63, L.TILES, 0.85), dark = surf(0x1c1b2c, L.PLAIN, 1), H = v === 1 ? 24 : 27;
    if (v === 1) { b.add(loft([{ y: 0, rx: 3.1 }, { y: H, rx: 2.7 }], 8, 1), s); for (const y of [9, 16, H]) b.add(loft([{ y: y - 0.3, rx: 3.35 }, { y: y + 0.3, rx: 3.35 }], 8, 1), s); for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; b.add(prism(archHole(0, 0.6, 0, 3.4, 1.3, 3), 0.2, 0).move(0, 17.3, 2.72).ry(a), dark, { ao: 0.5 }); b.add(cone(0.42, 5, 4).move(0, H + 0.2, 2.8).ry(a + TAU / 16), s); } b.add(loft([{ y: H + 0.2, rx: 2.4 }, { y: H + 8, rx: 1.25 }, { y: H + 23, rx: 0.05 }], 8, 1), roof); }
    else { b.add(at(box(5, H, 5, 0, 0.92), 0, H / 2, 0), s); for (const y of [8, 16.5, H]) if (y < H || !v) b.add(at(box(5.5 - y * 0.012, 0.6, 5.5 - y * 0.012, 0), 0, y, 0), s); for (const y of [10, 18.2]) for (let i = 0; i < 4; i++) for (const x of [-0.95, 0.95]) b.add(prism(archHole(x, 0.6, 0, 3.6, 1.2, 3), 0.2, 0).move(0, y, 2.44 - y * 0.006).ry((i / 4) * TAU), dark, { ao: 0.5 });
      if (!v) { for (const x of [-2.1, 2.1]) for (const z of [-2.1, 2.1]) b.add(at(cone(0.75, 7.5, 5), x, H, z), roof); b.add(loft([{ y: H + 0.2, rx: 2.3 }, { y: H + 2, rx: 1.95 }, { y: H + 25, rx: 0.05 }], 8, 1), roof); }
      else b.add(prism([[-2.3, 0], ...jagged(-2.3, 2.3, 0.6, 6.5, 91, 0.9), [2.3, 0]], 4.4, 0).move(0, H - 0.2, 0), s); }
  }, 40, 0.75);
}

/** Flat band around the origin, let into a floor. */
const band = (r0: number, r1: number, seg: number, a0 = 0, a1 = TAU): Part => { const g = new Part(); for (let i = 0; i <= seg; i++) { const a = lerp(a0, a1, i / seg), c = Math.cos(a), n = Math.sin(a); g.vert(c * r0, 0, n * r0, c * r0, -n * r0); g.vert(c * r1, 0, n * r1, c * r1, -n * r1); } for (let i = 0; i < seg; i++) g.quad(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1); return g; };
/** Ornament of each arena floor, one hand's breadth of relief at most: 0 ledger stone, 1 fallen rose, 2 ring of the great bell. */
export function inlay(v: number, t: Tone): Baked {
  return make(b => {
    b.ground = true;
    const br = surf(0x70573a, L.PLATE, 0.62, 0.7), tr = smoothStone(mixHex(t.trim, t.stone, 0.5), 0.6), dk = surf(mixHex(t.dark, 0x24242c, 0.4), L.PLAIN, 0.5), flat = (o: V2[], y: number, h = 0.03): Part => prism(o, h, 0.008).rx(-Math.PI / 2).move(0, y - h / 2, 0), scaled = (o: V2[], f: number): V2[] => { let cx = 0, cy = 0; for (const [x, y] of o) { cx += x / o.length; cy += y / o.length; } return o.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]); };
    const bell: V2[] = [[-1, 0], [-0.92, 0.12], [-0.76, 0.34], [-0.66, 0.68], [-0.56, 1.06], [-0.34, 1.3], [0, 1.4], [0.34, 1.3], [0.56, 1.06], [0.66, 0.68], [0.76, 0.34], [0.92, 0.12], [1, 0]];
    if (v === 0) { const o: V2[] = [[-1.7, -5.6], [-2.9, 3.0], [-1.5, 5.6], [1.5, 5.6], [2.9, 3.0], [1.7, -5.6]], k = (f: number): V2[] => o.map(([x, y]) => [x * f, y * (1 - (1 - f) * 0.5)]); b.add(flat(k(1.14), 0.012), dk); b.add(flat(o, 0.03), tr); b.add(flat(k(0.86), 0.036), dk); b.add(flat(bell.map(([x, y]) => [x * 1.05, y * 1.05 + 1.5] as V2), 0.044), tr); b.add(flat(scaled(bell.map(([x, y]) => [x * 1.05, y * 1.05 + 1.5] as V2), 0.8), 0.048), dk); for (let i = 0; i < 6; i++) b.add(at(box(2.3 - (i % 3) * 0.42, 0.012, 0.09, 0.004), 0, 0.036, 0.2 + i * 0.5), tr); b.add(band(10.6, 11.2, 60).move(0, 0.008, 0), dk); b.add(band(11.25, 11.36, 60).move(0, 0.012, 0), br); }
    else if (v === 1) { b.add(band(9.4, 10.6, 60).move(0, 0.006, 0), dk); for (const [x, y] of [[10.62, 10.74], [9.26, 9.38]]) b.add(band(x, y, 60).move(0, 0.01, 0), br); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.add(band(1.78, 1.92, 20).move(6.9, 0.012, 0).ry(a), br); b.add(band(0, 1.72, 14).move(6.9, 0.007, 0).ry(a), i % 2 ? dk : tr); b.add(prism([[2.0, -0.06], [4.95, -0.04], [4.95, 0.04], [2.0, 0.06]], 0.02, 0.004).rx(-Math.PI / 2).move(0, 0.004, 0).ry(a), br); } b.add(band(1.8, 1.98, 28).move(0, 0.012, 0), br); b.add(band(0, 1.78, 20).move(0, 0.007, 0), dk); }
    else { b.add(band(13.45, 13.7, 72).move(0, 0.012, 0), br); b.add(band(10.2, 13.3, 72).move(0, 0.006, 0), dk); b.add(band(9.88, 10.05, 60).move(0, 0.012, 0), br); for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU, l = i % 4 ? 0.5 : 1.1; b.add(prism([[11.75 - l, -0.05], [11.75 + l, -0.08], [11.75 + l, 0.08], [11.75 - l, 0.05]], 0.02, 0.004).rx(-Math.PI / 2).move(0, 0.008, 0).ry(a), br); if (i % 4 === 2) b.add(band(0.34, 0.44, 12).move(11.75, 0.014, 0).ry(a), br); } b.add(band(4.62, 4.78, 44).move(0, 0.012, 0), br); b.add(band(0, 4.6, 32).move(0, 0.005, 0), dk); const o = bell.map(([x, y]) => [x * 2.7, (y - 0.7) * 2.7] as V2); b.add(flat(o, 0.018), surf(mixHex(t.trim, t.stone, 0.4), L.PLAIN, 0.55)); for (const [y, w] of [[-1.42, 2.2], [0.55, 1.62]]) b.add(flat([[-w, y], [w, y], [w - 0.03, y + 0.1], [-w + 0.03, y + 0.1]], 0.024), br); }
  }, 30, 0.2, false);
}

/** Ruined chapel behind the starting graves. Faces +z... its open front looks north (-z after turning). */
export function chapel(t: Tone): Baked {
  return make(b => {
    const s = blocks(t.stone), tr = smoothStone(t.trim), roof = surf(0x4d555c, L.TILES, 0.8);
    b.add(prism(doorway([[-4.6, 0], [-4.6, 5.2], [0, 10.4], [4.6, 5.2], [4.6, 0]], 1.5, 2.4, 2.1, 7), 0.8, 0.05, [archHole(0, 0.8, 6, 7, 1.0, 5)]), s); b.add(tube(lift(archCurve(1.6, 2.4, 2.2, 8), 0.44), 0.16, 6), tr); b.add(at(box(1.0, 1.7, 0.05, 0), 0, 1.6, -5.4), surf(0xffc070, L.PLAIN, 1, 0, 0.12));
    for (const q of [-1, 1]) { b.add(prism([[-7.6, 0], [-7.6, 5], ...jagged(-7.4, 0, q < 0 ? 3.4 : 4.6, 5.4, 70 + q), [0, 0]], 0.7, 0.05, [archHole(-2.2, 0.55, 1.6, 2.9, 0.9, 5), archHole(-5.2, 0.55, 1.6, 2.9, 0.9, 5)]).ry(-Math.PI / 2 * -1).move(q * 4.3, 0, 0), s); for (const z of [-0.2, -3.6, -7.2]) b.add(at(box(0.8, 4.2, 0.9, 0.06, 0.7), q * 5.0, 2.0, z), s); b.add(at(cone(0.34, 2.2, 5), q * 4.6, 5.2, 0), tr); }
    b.add(box(6.6, 0.2, 7.6, 0.04).rz(-0.845).move(2.35, 7.85, -3.8), roof); b.add(box(3.4, 0.2, 3.6, 0.04).rz(0.845).move(-1.25, 9.1, -1.9), roof); for (const z of [-4.4, -5.8, -7.2]) b.add(tube([[-4.4, 5.2, z], [-0.1, 10.1, z]], 0.12, 5, { n: 4 }), WOOD);
    b.add(prism([[-4.4, 0], [-4.4, 5], [0, 9.8], [4.4, 5], [4.4, 0]], 0.7, 0.04).move(0, 0, -7.6), s);
    // open bell-cote on the gable, empty
    b.add(prism([[-1.0, 0], [-1.0, 1.9], [0, 3.1], [1.0, 1.9], [1.0, 0]], 0.7, 0.05, [archHole(0, 0.5, 0.35, 1.2, 0.7, 5)]).move(0, 10.1, 0), s); b.add(at(cone(0.16, 1.2, 5), 0, 13.1, 0), IRON);
  }, 70);
}

/** Sunken houses and towers for the horizon: v 0 gabled house, 1 tall gabled house, 2 square tower with spire, 3 broken tower, 4 domed church. */
export function farBuilding(v: number): Baked {
  return make(b => {
    const s = surf(0x5c6468, L.BLOCKS, 0.9), roof = surf(0x3f474e, L.TILES, 0.85), dark = surf(0x1a2024, L.PLAIN, 1), win = (x: number, y: number, z: number, w: number, h: number): void => { b.add(at(box(w, h, 0.1, 0), x, y, z), dark, { ao: 0.5 }); };
    if (v < 2) { const W = v ? 6 : 8, H = v ? 11 : 6, D = 9; b.add(prism([[-W / 2, 0], [-W / 2, H], [0, H + W * 0.72], [W / 2, H], [W / 2, 0]], D, 0), s); for (const q of [-1, 1]) b.add(box(W * 0.72 + 0.7, 0.25, D + 0.7, 0).rz(q * -0.964).move(q * W * 0.265, H + W * 0.35, 0), roof); for (const q of [-1, 1]) for (let y = 2; y < H; y += 2.6) for (const x of [-0.27, 0.27]) win(W * x, y, q * D * 0.5, 0.9, 1.4); b.add(at(box(1, 3.4, 1, 0), W * 0.26, H + W * 0.55, D * 0.2), s); }
    else if (v < 4) { const H = v === 2 ? 22 : 17; b.add(at(box(6, H, 6, 0, 0.94), 0, H / 2, 0), s); for (const y of [7, 14, 21]) if (y < H) b.add(at(box(6.5, 0.5, 6.5, 0), 0, y, 0), s); for (let y = 4; y < H - 3; y += 5.5) for (const q of [-1, 1]) { win(0, y, q * 3.0, 1.2, 2.4); b.add(at(box(0.1, 2.4, 1.2, 0), q * 3.0, y, 0), dark, { ao: 0.5 }); } if (v === 2) { b.add(loft([{ y: H, rx: 3.3, n: 9 }, { y: H + 12, rx: 0.1, n: 4 }], 8, 1), roof); } else b.add(prism([[-3, 0], ...jagged(-3, 3, 0.4, 5, 91, 1), [3, 0]], 5.4, 0).move(0, H - 0.2, 0), s); }
    else { b.add(at(box(13, 11, 15, 0), 0, 5.5, 0), s); b.add(loft([{ y: 11, rx: 5.2 }, { y: 15, rx: 5.2 }, { y: 18.4, rx: 4.2 }, { y: 20.6, rx: 1.6 }, { y: 21.4, rx: 0.9 }, { y: 24.5, rx: 0.8 }, { y: 28, rx: 0.05 }], 14, 1), roof); for (const q of [-1, 1]) { b.add(at(box(3.4, 20, 3.4, 0, 0.92), q * 5.4, 10, 6.6), s); b.add(at(cone(2.0, 6, 6), q * 5.4, 20, 6.6), roof); } for (const x of [-3, 0, 3]) win(x, 5, 7.55, 1.4, 4.2); }
  }, 40, 0.7);
}

/** Torn banner hung from a pole at y = 0, falling to -h. Faces +z. */
export const banner = (h: number, c: number, seed: number): Baked => make(b => {
  b.add(tube([[-0.85, 0, 0], [0.85, 0, 0]], 0.035, 6), IRON);
  b.add(sheet(9, 14, (u, v) => { const x = (u - 0.5) * 1.5 * (1 - v * 0.12), tear = 1 - 0.2 * hash(seed, Math.floor(u * 9), 2); return [x, -v * h * tear, Math.sin(u * 9 + v * 3) * 0.07 * (0.3 + v) + Math.sin(v * 5 + seed) * 0.08 * v]; }, 0.02), surf(c, L.CLOTH, 0.95), { crease: 80 });
  emblem(b, 0.44, 0, -h * 0.52, 0.09, surf(0xa8874a, L.CLOTH, 0.7));
}, 30, 0.6, false);
export const rubble = (seed: number, t: Tone, n = 6, spread = 1.1): Baked => make(b => { for (let i = 0; i < n; i++) { const a = hash(seed, i, 1) * TAU, d = Math.sqrt(hash(seed, i, 2)) * spread, k = 0.14 + hash(seed, i, 3) * 0.34; b.add(at(rock(k, k * 0.75, k * 0.85, seed * 9 + i, 1), Math.cos(a) * d, 0, Math.sin(a) * d), i % 3 ? smoothStone(t.stone) : blocks(t.trim)); } }, 30);
export { ring, skinRings, clamp, sat, smooth };
