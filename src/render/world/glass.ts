import { TAU, fbm3, hash, lerp } from '../core/math';
import { type Builder, L, Part, type V2, getDetail, surf } from '../core/sculpt';

/**
 * Old leaded glass, cut piece by piece: each has its own colour, leans its own way, and many are gone. The shader only lays the lead along the
 * edges. It finds them by the texture coordinates, metres from the middle of the piece, and the half sizes that stand in for roughness and metalness.
 */
/** Half size in metres that a full byte stands for. The shader has the same number. */
const FULL = 1.2;
/** Place on the wall, then place inside the piece. */
type Corner = [number, number, number, number];
interface Pane { /** convex, counter-clockwise */ at: Corner[]; a: number; b: number; hue: number }

const PALE = -1, BLUE = [0.05, 0.12, 0.4], RED = [0.36, 0.045, 0.08], GOLD = [0.52, 0.3, 0.09], TEAL = [0.05, 0.24, 0.25], HUES = [BLUE, RED, GOLD, TEAL];
const byte = (v: number): number => Math.round((Math.min(v, FULL) / FULL) * 255) / 255;

/** What of a convex piece lies inside a convex outline that runs counter-clockwise. */
function clip(p: Corner[], o: V2[]): Corner[] {
  for (let i = 0; i < o.length && p.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length], side = (q: Corner): number => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]), out: Corner[] = [];
    p.forEach((q, k) => { const r = p[(k + 1) % p.length], s = side(q), t = side(r); if (s >= 0) out.push(q); if (s * t < 0) out.push(q.map((v, j) => lerp(v, r[j], s / (s - t))) as Corner); });
    p = out;
  }
  return p;
}

/** Part of a ring between two radii: `n` pieces, the k-th of them, bent in `bends` steps. */
function sector(cx: number, cy: number, r0: number, r1: number, n: number, k: number, from: number, hue: number, bends: number): Pane[] {
  const mid = (r0 + r1) / 2, a = (r1 - r0) / 2, half = Math.PI / n, out: Pane[] = [];
  for (let i = 0; i < bends; i++) {
    const c = (r: number, t: number): Corner => { const q = from + ((k + t / bends) / n) * TAU; return [cx + Math.cos(q) * r, cy + Math.sin(q) * r, r - mid, ((t / bends) * 2 - 1) * half * mid]; };
    out.push({ at: [c(r0, i), c(r1, i), c(r1, i + 1), c(r0, i + 1)], a, b: half * mid, hue });
  }
  return out;
}
/** Round piece, as a fan. */
const disc = (cx: number, cy: number, r: number, hue: number, n: number): Pane[] => Array.from({ length: n }, (_, k): Pane => { const c = (q: number): Corner => [cx + Math.cos(q) * r, cy + Math.sin(q) * r, r, 0]; return { at: [[cx, cy, 0, 0], c((k / n) * TAU), c(((k + 1) / n) * TAU)], a: r, b: FULL, hue }; });

/** A whole window: groups of facets that are one piece of glass each. `lost` says how likely a piece is to be gone, from where it sits. */
class Window {
  constructor(private readonly b: Builder, private readonly seed: number, private readonly outline: V2[] | null, private readonly sides: number[], private readonly place: (x: number, y: number, z: number) => [number, number, number]) {}
  private k = 0;
  /** `lift` lays a piece in front of its neighbours */
  put(p: Pane[], lift: number, odds: number): void {
    const { seed } = this, k = this.k++; let cx = 0, cy = 0, m = 0; for (const q of p) for (const c of q.at) { cx += c[0]; cy += c[1]; m++; } cx /= m; cy /= m;
    if (fbm3(cx * 0.55 + seed * 3.7, cy * 0.55, seed * 1.9, 2) * 0.7 + hash(k, seed, 5) * 0.5 > odds) return;
    const h = p[0].hue, t = hash(k, seed, 11), shine = (0.6 + 0.6 * hash(k, seed, 3)) * (h < 0 ? 1.05 : 1), rgb = h < 0 ? [lerp(0.07, 0.09, t), lerp(0.15, 0.12, t), lerp(0.19, 0.27, t)] : HUES[h];
    const hex = rgb.reduce((n, v) => n * 256 + Math.round(Math.min(1, Math.pow(v * shine, 1 / 2.2)) * 255), 0), a = byte(p[0].a), b = byte(p[0].b), ka = (a * FULL) / p[0].a, kb = Math.min(1, (b * FULL) / p[0].b), lean = 0.006 / Math.max(p[0].a, 0.1), lx = (hash(k, seed, 7) * 2 - 1) * lean, ly = (hash(k, seed, 9) * 2 - 1) * lean;
    for (const s of this.sides) {
      const g = new Part();
      for (const q of p) {
        const c = this.outline ? clip(q.at, this.outline) : q.at; if (c.length < 3) continue; const at = c.map(([x, y, u, v]) => { const [px, py, pz] = this.place(x, y, s * (0.01 + lift) + (x - cx) * lx + (y - cy) * ly); return g.vert(px, py, pz, u * ka, v * kb); });
        for (let i = 2; i < at.length; i++) if (s > 0) g.tri(at[0], at[i - 1], at[i]); else g.tri(at[0], at[i], at[i - 1]);
      }
      if (g.n) this.b.add(g, surf(hex, L.NOISE, a, b), { ao: 1, flat: true });
    }
  }
}

/** One light of a lancet window, `w` its half width, from y = 0 up to `top`: a border of squares, medallions on the axis, pale lozenges between them. */
export function lancet(b: Builder, w: number, top: number, outline: V2[], seed: number, sides: number[], place: (x: number, y: number, z: number) => [number, number, number], plain: boolean): void {
  const g = new Window(b, seed, outline, sides, place), edge = Math.min(0.2, w * 0.3), R = (w - edge) * 0.96, ri = R * 0.42, step = R * 2 + 0.55, size = (plain ? 0.44 : 0.29) * Math.max(1, w / 0.62), fine = getDetail() >= 0.75 && !plain, q = plain ? 0.54 : 0.27, W = w - edge, odds = 0.4;
  for (const s of [-1, 1]) for (let j = 0; j * q < top; j++) { const x = s * (w - edge / 2), y = (j + 0.5) * q, a = edge / 2, h = q / 2; g.put([{ at: [[x - a, y - h, -a, -h], [x + a, y - h, a, -h], [x + a, y + h, a, h], [x - a, y + h, -a, h]], a, b: h, hue: j & 1 ? 1 : 0 }], 0, odds + 0.1); }
  const inner: V2[] = [[-W, -1], [W, -1], [W, top + 1], [-W, top + 1]], wide = size / 1.1766, n = Math.ceil(W / size + (top * 0.62) / size) + 1;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const at = (u: number, v: number): Corner => { const z0 = i + u, z1 = j + v; return [((z0 + z1) / 2) * size, (((z0 - z1) / 2) * size) / 0.62, (u - 0.5) * wide, (v - 0.5) * wide]; }, c = at(0.5, 0.5); if (Math.abs(c[0]) > W + size || c[1] < -size || c[1] > top + size) continue;
    const my = (Math.floor(c[1] / step) + 0.5) * step, p = clip([at(0, 0), at(0, 1), at(1, 1), at(1, 0)], inner); if (p.length < 3 || p.every(k => Math.hypot(k[0], k[1] - my) < R * 0.94)) continue;
    g.put([{ at: p, a: wide / 2, b: wide / 2, hue: PALE }], 0, odds);
  }
  for (let y = step / 2; y - R < top; y += step) { for (let k = 0; k < 8; k++) g.put(sector(0, y, ri, R, 8, k, 0, k & 1 ? 1 : 0, fine ? 2 : 1), 0.007, odds + 0.06); g.put(disc(0, y, ri, 2, fine ? 10 : 6), 0.007, odds + 0.2); }
}

/** The great rose, 11 m across: rings of pieces between the spokes, a medallion in every petal. `alive` are the spokes that still stand. */
export function rose(b: Builder, cy: number, alive: number[], seed: number, place: (x: number, y: number, z: number) => [number, number, number]): void {
  const g = new Window(b, seed, null, [1, -1], place), fine = getDetail() >= 0.75, A = 0.13;
  // more is missing where the stone gave way
  const odds = (k: number, n: number): number => { const s = ((k + 0.5) / n) * 12, i = Math.floor(s); return 0.47 - (alive[i % 12] ? 0 : 0.2) - (alive[(i + 1) % 12] ? 0 : 0.2); };
  for (let k = 0; k < 8; k++) g.put(sector(0, cy, 0.42, 1.12, 8, k, A, k & 1 ? 0 : 3, fine ? 2 : 1), 0, 0.5); g.put(disc(0, cy, 0.42, 2, fine ? 12 : 8), 0, 0.8);
  for (const [r0, r1, n, one, two, bends] of [[1.25, 2.35, 12, 0, 1, 2], [2.35, 3.05, 24, 0, 2, 1], [3.05, 5.05, 12, 0, 0, 3], [5.05, 5.7, 48, 0, 2, 1]]) for (let k = 0; k < n; k++) g.put(sector(0, cy, r0, r1, n, k, A, k & 1 ? two : one, fine ? bends : Math.ceil(bends / 2)), 0, odds(k, n));
  for (let k = 0; k < 12; k++) { const m = ((k + 0.5) / 12) * TAU + A, x = Math.cos(m) * 4.1, y = cy + Math.sin(m) * 4.1; for (let i = 0; i < 6; i++) g.put(sector(x, y, 0.36, 0.9, 6, i, m, i & 1 ? 1 : 3, fine ? 3 : 2), 0.012, odds(k, 12) + 0.08); g.put(disc(x, y, 0.36, 2, fine ? 12 : 8), 0.012, odds(k, 12) + 0.16); }
}
