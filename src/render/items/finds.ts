import type { ArmorId, CharmId } from '../../shared/types';
import { bakeAO } from '../core/bake';
import { TAU, hash, lerp } from '../core/math';
import { type Baked, Builder, L, type Surf, type V3, box, curve, ellipsoid, lathe, loft, sheet, surf, torus, tube } from '../core/sculpt';

/** What lies on the ground waiting to be taken, apart from weapons, shields and flasks, which are shown as they are. Each hangs around its own middle. */

const BRONZE = surf(0xb08440, L.METAL, 0.36, 1), STEEL = surf(0x8f979e, L.PLATE, 0.36, 1), LEATHER = surf(0x5a3d27, L.LEATHER, 0.62), CORD = surf(0x7a5f40, L.CLOTH, 0.9), DARK = surf(0x0d0a09, L.PLAIN, 1), BONE = surf(0xd9cfb4, L.ROCK, 0.6);
const make = (fn: (b: Builder) => void): Baked => { const b = new Builder(); fn(b); return bakeAO(b.bake(), { cells: 40, strength: 0.85, ground: false }); };

/** A coat folded in six and strapped, with what covers the head lying on top of it. */
function bundle(b: Builder, cloth: Surf, inner: Surf, head: (y: number) => void): void {
  let y = -0.2; const strap: V3[] = [];
  for (let i = 0; i < 6; i++) {
    const h = i === 2 ? 0.024 : 0.034, k = 1 - i * 0.012, rx = 0.27 * k + (hash(i, 1, 7) - 0.5) * 0.02, rz = 0.196 * k + (hash(i, 2, 7) - 0.5) * 0.012;
    b.add(loft([{ y: 0, rx: rx * 0.97, rz: rz * 0.96, n: 7 }, { y: h * 0.35, rx, rz, n: 7 }, { y: h * 0.7, rx, rz, n: 7 }, { y: h, rx: rx * 0.97, rz: rz * 0.96, n: 7 }], 24, 1).noise(0.006, 9, i).ry((hash(i, 3, 7) - 0.5) * 0.09).move((hash(i, 4, 7) - 0.5) * 0.016, y, 0), i === 2 ? inner : cloth); y += h - 0.003;
  }
  for (const [p, q] of [[-1, 0], [-1, 0.5], [-0.93, 1], [0, 1.03], [0.93, 1], [1, 0.5], [1, 0], [0.93, -0.03], [0, -0.03], [-0.93, -0.03]]) strap.push([0, lerp(-0.202, y, q), p * 0.201]);
  for (const x of [-0.13, 0.13]) { b.add(tube([...strap, strap[0]].map(p => [x, p[1], p[2]] as V3), 0.0045, 6, { ref: [1, 0, 0] }).map(p => { p[0] = x + (p[0] - x) * 4; }), LEATHER); b.add(torus(0.027, 0.0055, 10, 5).move(x, y + 0.012, 0.09), BRONZE); }
  head(y);
}
/** An empty hood that kept the shape of a head: a rolled hem around the dark, and a point that has slumped to the back. */
function hood(b: Builder, y: number, s: Surf): void {
  b.add(loft([{ y: 0, rx: 0.128, rz: 0.12, z: 0.012 }, { y: 0.07, rx: 0.116, rz: 0.12 }, { y: 0.135, rx: 0.098, rz: 0.108, z: 0.014 }, { y: 0.18, rx: 0.066, rz: 0.08, z: 0.044 }, { y: 0.196, rx: 0.034, rz: 0.045, z: 0.092 }, { y: 0.176, rx: 0.012, rz: 0.014, z: 0.142 }], 18, 2).noise(0.006, 14, 3).move(0, y - 0.01, 0), s);
  b.add(ellipsoid(0.074, 0.084, 0.03, 14, 7).rx(-0.16).move(0, y + 0.076, -0.1), DARK); b.add(torus(0.08, 0.0135, 20, 6).scale(1, 1, 1.1).rx(Math.PI / 2 - 0.16).move(0, y + 0.077, -0.108), s);
}
/** Closed helm of the oath: flat crown, one slit, a gilt cross that holds the plates together. */
function helm(b: Builder, y: number): void {
  b.add(loft([{ y: 0, rx: 0.098, rz: 0.118, n: 2.3 }, { y: 0.06, rx: 0.107, rz: 0.132, n: 2.3 }, { y: 0.15, rx: 0.105, rz: 0.125, n: 2.3 }, { y: 0.212, rx: 0.086, rz: 0.1, n: 2.3 }, { y: 0.232, rx: 0.03, rz: 0.036 }], 20, 1).move(0, y - 0.004, 0), STEEL);
  for (const q of [-1, 1]) b.add(box(0.074, 0.015, 0.04, 0.002).ry(q * -0.42).move(q * 0.047, y + 0.145, -0.106), DARK);
  b.add(box(0.018, 0.2, 0.012, 0.004).move(0, y + 0.104, -0.133), BRONZE); b.add(loft([{ y: -0.01, rx: 0.112, rz: 0.135, n: 2.3 }, { y: 0.01, rx: 0.112, rz: 0.134, n: 2.3 }], 20, 1).move(0, y + 0.114, 0), BRONZE); b.add(loft([{ y: 0, rx: 0.105, rz: 0.126, n: 2.3 }, { y: 0.014, rx: 0.107, rz: 0.129, n: 2.3 }], 20, 1).move(0, y - 0.004, 0), BRONZE);
}
const COATS: Record<ArmorId, (b: Builder) => void> = {
  trapos: b => { const c = surf(0x8f8a80, L.CLOTH, 0.95); bundle(b, c, surf(0x5c574f, L.CLOTH, 1), y => hood(b, y, c)); },
  peregrino: b => { const c = surf(0x68392a, L.CLOTH, 0.92); bundle(b, c, surf(0x575a49, L.CLOTH, 0.92), y => hood(b, y, c)); },
  cavaleiro: b => bundle(b, surf(0x323e4b, L.CLOTH, 0.9), surf(0x7d8288, L.CLOTH, 0.7, 0.4), y => helm(b, y)),
  sineiro: b => {
    const c = surf(0x1f4a4a, L.CLOTH, 0.88); bundle(b, c, surf(0x6d6250, L.CLOTH, 0.92), y => hood(b, y, c));
    for (let i = 0; i < 12; i++) b.add(ellipsoid(0.03, 0.04, 0.011, 10, 5).rx(0.12).move(((i % 6) - 2.5) * 0.036 * (i < 6 ? 1 : 0.98), -0.075 - (i < 6 ? 0 : 0.052) + (i & 1) * 0.004, -0.2 - (i & 1) * 0.004), BRONZE);
  },
};
const coats = new Map<ArmorId, Baked>(), charms = new Map<CharmId, Baked>(); let shards: Baked | null = null;
export const coatFind = (id: ArmorId): Baked => { let g = coats.get(id); if (!g) coats.set(id, g = make(COATS[id])); return g; };

/** Charms hang from a loop of cord through a bronze eye. Shown four times their size: they would be lost in the grass. */
const CHARM: Record<CharmId, (b: Builder) => void> = {
  dente: b => b.add(tube(curve([[0, 0.07, 0], [0.012, -0.04, 0], [0.004, -0.14, -0.012], [-0.05, -0.235, -0.03]], 12), t => [0.05 * (1 - t) ** 0.7 + 0.002, 0.036 * (1 - t) ** 0.7 + 0.002], 12), BONE),
  badalo: b => { b.add(loft([{ y: -0.2, rx: 0.012, rz: 0.012 }, { y: -0.185, rx: 0.045, rz: 0.042 }, { y: -0.145, rx: 0.056, rz: 0.052 }, { y: -0.1, rx: 0.036, rz: 0.034 }, { y: -0.05, rx: 0.019, rz: 0.018 }, { y: 0.03, rx: 0.021, rz: 0.02 }, { y: 0.07, rx: 0.034, rz: 0.026 }], 14, 2), BONE); b.add(torus(0.03, 0.007, 14, 5).rx(Math.PI / 2).move(0, -0.055, 0), BRONZE); },
  vela: b => { b.add(loft([{ y: -0.17, rx: 0.046, rz: 0.046 }, { y: -0.06, rx: 0.042, rz: 0.042 }, { y: 0.03, rx: 0.044, rz: 0.044 }, { y: 0.045, rx: 0.03, rz: 0.03 }], 14, 1), surf(0xe2d0a4, L.PLAIN, 0.5, 0, 0.05)); b.add(lathe([[0.0005, -0.186], [0.07, -0.184], [0.082, -0.168], [0.05, -0.165]], 18), BRONZE); b.add(ellipsoid(0.015, 0.045, 0.015, 8, 6).move(0, -0.215, 0), surf(0xffa23c, L.PLAIN, 1, 0, 0.7)); },
  raiz: b => { for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4, w = (t: number, k: number): V3 => [Math.cos(a + t * 2.6) * k, 0.07 - t * (0.21 + hash(i, 3, 1) * 0.09), Math.sin(a + t * 2.6) * k]; b.add(tube(curve([w(0, 0.018), w(0.25, 0.034), w(0.5, 0.027), w(0.78, 0.045), w(1, 0.085 + hash(i, 5, 2) * 0.03)], 16), t => 0.032 * (1 - t * 0.8), 7), surf(i & 1 ? 0x8a6846 : 0x73543a, L.BARK, 0.9)); } },
};
export const charmFind = (id: CharmId): Baked => {
  let g = charms.get(id); if (g) return g;
  charms.set(id, g = make(b => {
    CHARM[id](b); b.add(lathe([[0.022, 0.05], [0.04, 0.055], [0.042, 0.085], [0.026, 0.104], [0.0005, 0.108]], 14), BRONZE); b.add(torus(0.021, 0.006, 14, 5).move(0, 0.122, 0), BRONZE);
    b.add(tube(curve([[0.004, 0.128, 0], [0.062, 0.2, 0.008], [0.07, 0.3, 0], [0, 0.352, -0.006], [-0.07, 0.3, 0], [-0.062, 0.2, -0.008], [-0.004, 0.128, 0]], 22), 0.0065, 5), CORD);
  })); return g;
};
/** A piece of a broken bell: what is left of its wall, raw metal along the breaks, and a splinter beside it. */
export const bronzeFind = (): Baked => shards ??= make(b => {
  const raw = surf(0xe0ae62, L.METAL, 0.3, 1), wall = (y: number): number => 0.105 + 0.03 * (1 - y / 0.34) + 0.075 * Math.max(0, 1 - y / 0.13) ** 2;
  const part = (n: number, seed: number, from: number, to: number, top: number, grow: number, thick: number) => sheet(n, 8, (u, v) => {
    const rag = (k: number, q: number): number => (hash(Math.floor(k * 7.99), q, seed) - 0.5), side = u < 0.001 ? rag(v, 1) * 0.5 : u > 0.999 ? rag(v, 2) * 0.5 : 0, a = lerp(from, to, u) + side, y = v * top * (1 + (v > 0.999 ? rag(u, 3) * 0.55 : 0)), r = wall(Math.min(y, 0.33)) + grow;
    return [Math.sin(a) * r, y - 0.16, -Math.cos(a) * r];
  }, thick);
  b.add(part(20, 5, -2.05, 1.5, 0.3, 0, 0.022), BRONZE, { crease: 40 }); for (const y of [0.05, 0.19]) b.add(torus(wall(y) + 0.009, 0.0065, 18, 5, 3.1, -1.85 - Math.PI / 2).move(0, y - 0.16, 0), raw);
  b.add(part(6, 11, -0.5, 0.5, 0.17, 0, 0.022).rx(-1.25).ry(2.4).move(0.13, -0.13, 0.12), raw, { crease: 40 });
});
/** Forgets the shapes when a quality is left behind: the next one has its own amount of detail. */
export const dropFinds = (): void => { coats.clear(); charms.clear(); shards = null; };
