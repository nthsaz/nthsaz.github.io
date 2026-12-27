import { ShapeUtils, Vector2 } from 'three';
import { TAU, clamp, fbm3, hash, lerp } from './math';

/** Geometry kit. Shapes are authored as `Part`s (points + faces), then a `Builder` gives them face-weighted,
 *  crease-aware normals, a surface (colour, texture layer, roughness, metalness, glow) and optional bone weights. */
export type V3 = [number, number, number];
export type V2 = [number, number];

const P3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const add3 = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len3 = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a: V3): V3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Tessellation scale for everything built from here on. 1 = hero mesh, ~0.5 = distant or phone mesh. */
let DET = 1, SPECK = 0;
/** `speck` is for shadows and for things a few dozen pixels tall: parts smaller than this many metres go, and round things turn angular. */
export const setDetail = (k: number, speck = 0): void => { DET = k; SPECK = speck; };
export const getDetail = (): number => DET;
const S = (n: number, lo: number): number => (DET >= 1 ? n : Math.max(Math.min(n, SPECK ? Math.max(3, Math.ceil(lo * 0.7)) : lo), Math.round(n * DET)));

export class Part {
  p: number[] = [];
  /** texture coordinates in metres */
  t: number[] = [];
  i: number[] = [];
  /** free per-vertex pair (cloth u,v) that binding functions can read through the source index */
  q: number[] = [];
  get n(): number { return this.p.length / 3; }
  vert(x: number, y: number, z: number, u = 0, v = 0, qa = 0, qb = 0): number {
    this.p.push(x, y, z); this.t.push(u, v); this.q.push(qa, qb);
    return this.n - 1;
  }
  tri(a: number, b: number, c: number): this { this.i.push(a, b, c); return this; }
  /** counter-clockwise seen from outside */
  quad(a: number, b: number, c: number, d: number): this { this.i.push(a, b, c, a, c, d); return this; }
  map(fn: (p: V3, i: number) => void): this {
    const v: V3 = [0, 0, 0];
    for (let k = 0, m = this.p.length; k < m; k += 3) {
      v[0] = this.p[k]; v[1] = this.p[k + 1]; v[2] = this.p[k + 2];
      fn(v, k / 3);
      this.p[k] = v[0]; this.p[k + 1] = v[1]; this.p[k + 2] = v[2];
    }
    return this;
  }
  move(x: number, y: number, z: number): this { return this.map(p => { p[0] += x; p[1] += y; p[2] += z; }); }
  scale(x: number, y = x, z = x): this {
    this.map(p => { p[0] *= x; p[1] *= y; p[2] *= z; });
    if (x * y * z < 0) this.flip();
    return this;
  }
  flip(): this {
    for (let k = 0; k < this.i.length; k += 3) { const a = this.i[k + 1]; this.i[k + 1] = this.i[k + 2]; this.i[k + 2] = a; }
    return this;
  }
  rx(a: number): this { const c = Math.cos(a), s = Math.sin(a); return this.map(p => { const y = p[1], z = p[2]; p[1] = y * c - z * s; p[2] = y * s + z * c; }); }
  ry(a: number): this { const c = Math.cos(a), s = Math.sin(a); return this.map(p => { const x = p[0], z = p[2]; p[0] = x * c + z * s; p[2] = -x * s + z * c; }); }
  rz(a: number): this { const c = Math.cos(a), s = Math.sin(a); return this.map(p => { const x = p[0], y = p[1]; p[0] = x * c - y * s; p[1] = x * s + y * c; }); }
  /** Maps local x,y,z onto the given axes and moves to `o`. */
  frame(o: V3, x: V3, y: V3, z: V3): this {
    return this.map(p => {
      const a = p[0], b = p[1], c = p[2];
      p[0] = o[0] + x[0] * a + y[0] * b + z[0] * c;
      p[1] = o[1] + x[1] * a + y[1] * b + z[1] * c;
      p[2] = o[2] + x[2] * a + y[2] * b + z[2] * c;
    });
  }
  /** Points local +y along `dir`, with local z kept as close to `zRef` as possible, then moves to `o`. */
  aim(o: V3, dir: V3, zRef: V3 = [0, 0, 1]): this {
    const y = norm3(dir);
    let x = cross3(y, zRef);
    if (len3(x) < 1e-4) x = cross3(y, [1, 0, 0.01]);
    x = norm3(x);
    return this.frame(o, x, y, cross3(x, y));
  }
  noise(amp: number, freq: number, seed = 0): this {
    return this.map(p => {
      const x = p[0] * freq + seed * 13.1, y = p[1] * freq + seed * 7.7, z = p[2] * freq;
      p[0] += fbm3(x, y, z) * amp; p[1] += fbm3(x + 31, y, z) * amp; p[2] += fbm3(x, y + 47, z) * amp;
    });
  }
  add(o: Part): this {
    const b = this.n;
    for (let k = 0; k < o.p.length; k++) this.p.push(o.p[k]);
    for (let k = 0; k < o.t.length; k++) this.t.push(o.t[k]);
    for (let k = 0; k < o.q.length; k++) this.q.push(o.q[k]);
    for (let k = 0; k < o.i.length; k++) this.i.push(o.i[k] + b);
    return this;
  }
  clone(): Part { const c = new Part(); c.p = this.p.slice(); c.t = this.t.slice(); c.q = this.q.slice(); c.i = this.i.slice(); return c; }
  mirrorX(): this { return this.scale(-1, 1, 1); }
}
export const join = (...ps: Part[]): Part => { const r = new Part(); for (const p of ps) r.add(p); return r; };

// ---------------------------------------------------------------- primitives

/** Box centred on the origin with chamfered edges. `tx`,`tz` taper the top (1 = none). */
export function box(w: number, h: number, d: number, bevel = 0.02, tx = 1, tz = tx): Part {
  const g = new Part(), hx = w / 2, hy = h / 2, hz = d / 2, b = DET < 0.45 ? 0 : Math.min(bevel, hx * 0.95, hy * 0.95, hz * 0.95);
  const V: number[][] = []; // [corner][axis] -> vertex
  const id = (sx: number, sy: number, sz: number) => (sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0);
  const put = (x: number, y: number, z: number, u: number, v: number) => {
    const k = y > 0 ? 1 : 0;
    return g.vert(x * (k ? tx : 1), y, z * (k ? tz : 1), u, v);
  };
  for (let c = 0; c < 8; c++) {
    const sx = c & 1 ? 1 : -1, sy = c & 2 ? 1 : -1, sz = c & 4 ? 1 : -1;
    V[c] = [
      put(sx * hx, sy * (hy - b), sz * (hz - b), sz * (hz - b), sy * (hy - b)),
      put(sx * (hx - b), sy * hy, sz * (hz - b), sx * (hx - b), sz * (hz - b)),
      put(sx * (hx - b), sy * (hy - b), sz * hz, sx * (hx - b), sy * (hy - b)),
    ];
  }
  const face = (a: number, b2: number, c: number, e: number, ax: number) => g.quad(V[a][ax], V[b2][ax], V[c][ax], V[e][ax]);
  face(id(1, -1, 1), id(1, -1, -1), id(1, 1, -1), id(1, 1, 1), 0);
  face(id(-1, -1, -1), id(-1, -1, 1), id(-1, 1, 1), id(-1, 1, -1), 0);
  face(id(-1, 1, 1), id(1, 1, 1), id(1, 1, -1), id(-1, 1, -1), 1);
  face(id(-1, -1, -1), id(1, -1, -1), id(1, -1, 1), id(-1, -1, 1), 1);
  face(id(-1, -1, 1), id(1, -1, 1), id(1, 1, 1), id(-1, 1, 1), 2);
  face(id(1, -1, -1), id(-1, -1, -1), id(-1, 1, -1), id(1, 1, -1), 2);
  if (b > 1e-5) {
    const edge = (c0: number, c1: number, a: number, a2: number, want: V3) => {
      const q = [V[c0][a], V[c1][a], V[c1][a2], V[c0][a2]];
      const at = (k: number): V3 => [g.p[q[k] * 3], g.p[q[k] * 3 + 1], g.p[q[k] * 3 + 2]];
      const nn = cross3(sub3(at(1), at(0)), sub3(at(2), at(0)));
      if (dot3(nn, want) < 0) q.reverse();
      g.quad(q[0], q[1], q[2], q[3]);
    };
    for (const s of [-1, 1]) for (const u of [-1, 1]) {
      edge(id(s, u, -1), id(s, u, 1), 0, 1, [s, u, 0]);
      edge(id(s, -1, u), id(s, 1, u), 0, 2, [s, 0, u]);
      edge(id(-1, s, u), id(1, s, u), 1, 2, [0, s, u]);
    }
    for (let c = 0; c < 8; c++) {
      const flip = ((c & 1 ? 1 : -1) * (c & 2 ? 1 : -1) * (c & 4 ? 1 : -1)) < 0;
      if (flip) g.tri(V[c][0], V[c][2], V[c][1]); else g.tri(V[c][0], V[c][1], V[c][2]);
    }
  }
  return g;
}

export interface SkinOpts { closed?: boolean; cap0?: boolean; cap1?: boolean; uv?: number }
/** Stitches rings of equal point count into a surface. Rings advance "up"; points run counter-clockwise seen from above. */
export function skinRings(rings: V3[][], o: SkinOpts = {}): Part {
  const g = new Part(), closed = o.closed !== false, m = rings[0].length, cols = closed ? m + 1 : m;
  let v = 0;
  let girth = 0;
  for (const r of rings) { let s = 0; for (let k = 1; k < cols; k++) s += len3(sub3(r[k % m], r[k - 1])); girth = Math.max(girth, s); }
  const tiles = closed ? Math.max(0.25, Math.round(girth * 4) / 4) : girth;
  for (let j = 0; j < rings.length; j++) {
    const r = rings[j];
    if (j) { let s = 0; for (let k = 0; k < m; k += Math.max(1, m >> 2)) s += len3(sub3(r[k], rings[j - 1][k])); v += s / Math.ceil(m / Math.max(1, m >> 2)); }
    for (let k = 0; k < cols; k++) { const q = r[k % m]; g.vert(q[0], q[1], q[2], (k / (cols - 1)) * tiles, v, k / (cols - 1), j / Math.max(1, rings.length - 1)); }
  }
  for (let j = 0; j + 1 < rings.length; j++) for (let k = 0; k + 1 < cols; k++) {
    const a = j * cols + k;
    g.quad(a, a + 1, a + cols + 1, a + cols);
  }
  const cap = (r: V3[], up: boolean) => {
    let cx = 0, cy = 0, cz = 0;
    for (const q of r) { cx += q[0]; cy += q[1]; cz += q[2]; }
    const c = g.vert(cx / m, cy / m, cz / m, 0, 0, 0, up ? 1 : 0), b = g.n;
    for (const q of r) g.vert(q[0], q[1], q[2], q[0] - cx / m, q[2] - cz / m, 0, up ? 1 : 0);
    for (let k = 0; k < m; k++) { const a1 = b + k, a2 = b + (k + 1) % m; if (up) g.tri(c, a1, a2); else g.tri(c, a2, a1); }
  };
  if (closed && o.cap0) cap(rings[0], false);
  if (closed && o.cap1) cap(rings[rings.length - 1], true);
  return g;
}

/** Superellipse ring. `n` 2 = ellipse, larger = boxier. `fn` scales the radius per angle (0 = +x, increasing towards -z). */
export function ring(c: V3, rx: number, rz: number, seg: number, n = 2, fn?: (a: number) => number, ax: V3 = [1, 0, 0], az: V3 = [0, 0, 1]): V3[] {
  const out: V3[] = [];
  seg = S(seg, 5);
  for (let k = 0; k < seg; k++) {
    const a = -(k / seg) * TAU, ca = Math.cos(a), sa = Math.sin(a);
    const f = fn ? fn(-a) : 1;
    const x = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n) * rx * f, z = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n) * rz * f;
    out.push([c[0] + ax[0] * x + az[0] * z, c[1] + ax[1] * x + az[1] * z, c[2] + ax[2] * x + az[2] * z]);
  }
  return out;
}

export interface Section { y: number; x?: number; z?: number; rx: number; rz?: number; n?: number; fn?: (a: number) => number; tilt?: number }
/** Vertical loft through cross-sections, optionally smoothed with extra in-between rings. */
export function loft(secs: Section[], seg = 16, sub = 1, caps = true): Part {
  const rings: V3[][] = [];
  if (DET < 0.75) sub = 1;
  const at = (i: number) => secs[clamp(i, 0, secs.length - 1)];
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < secs.length; i++) {
    const steps = i === secs.length - 1 ? 1 : sub;
    for (let k = 0; k < steps; k++) {
      const t = k / sub, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
      const f = (g: (s: Section) => number) => (t === 0 ? g(b) : cr(g(a), g(b), g(c), g(d), t));
      const rx = Math.max(0.0005, f(s => s.rx)), rz = Math.max(0.0005, f(s => s.rz ?? s.rx));
      const fa = b.fn, fb = c.fn;
      const fn = fa || fb ? (q: number) => lerp(fa ? fa(q) : 1, fb ? fb(q) : 1, t) : undefined;
      const tilt = f(s => s.tilt ?? 0);
      rings.push(ring([f(s => s.x ?? 0), f(s => s.y), f(s => s.z ?? 0)], rx, rz, seg, f(s => s.n ?? 2), fn, [1, 0, 0], [0, -Math.sin(tilt), Math.cos(tilt)]));
    }
  }
  return skinRings(rings, { cap0: caps, cap1: caps });
}

/** Surface of revolution from [radius, y] pairs, bottom to top. */
export function lathe(profile: V2[], seg = 20, fn?: (a: number, y: number) => number, caps = false): Part {
  return skinRings(profile.map(([r, y]) => ring([0, y, 0], Math.max(r, 0.0004), Math.max(r, 0.0004), seg, 2, fn ? a => fn(a, y) : undefined)), { cap0: caps, cap1: caps });
}

/** Tube along points. `r` gives radius (or [across, thickness]) at t 0..1. Frames are parallel-transported from `ref`. */
export function tube(pts: V3[], r: number | ((t: number) => number | V2), seg = 8, o: { ref?: V3; caps?: boolean; n?: number; twist?: number } = {}): Part {
  const rings: V3[][] = [];
  if (DET < 0.75 && pts.length > 7) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  let nrm: V3 = o.ref ?? [0, 0, 1];
  for (let i = 0; i < pts.length; i++) {
    const tan = norm3(sub3(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    let side = cross3(tan, nrm);
    if (len3(side) < 1e-4) side = cross3(tan, [1, 0.02, 0.03]);
    side = norm3(side);
    nrm = cross3(side, tan);
    const t = i / Math.max(1, pts.length - 1), rr = typeof r === 'number' ? r : r(t);
    const a = typeof rr === 'number' ? rr : rr[0], b = typeof rr === 'number' ? rr : rr[1];
    const tw = (o.twist ?? 0) * t, c = Math.cos(tw), s = Math.sin(tw);
    const sx: V3 = [side[0] * c + nrm[0] * s, side[1] * c + nrm[1] * s, side[2] * c + nrm[2] * s];
    const sz: V3 = [nrm[0] * c - side[0] * s, nrm[1] * c - side[1] * s, nrm[2] * c - side[2] * s];
    rings.push(ring(pts[i], a, b, seg, o.n ?? 2, undefined, sx, sz));
  }
  const g = skinRings(rings, { cap0: o.caps !== false, cap1: o.caps !== false });
  return g;
}

/** Smooth curve through control points. */
export function curve(ctrl: V3[], steps: number): V3[] {
  const out: V3[] = [], n = ctrl.length - 1;
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i <= steps; i++) {
    const f = (i / steps) * n, k = Math.min(n - 1, Math.floor(f)), t = f - k;
    const a = ctrl[Math.max(0, k - 1)], b = ctrl[k], c = ctrl[k + 1], d = ctrl[Math.min(n, k + 2)];
    out.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t)]);
  }
  return out;
}

const inset = (poly: V2[], d: number): V2[] => {
  const n = poly.length, out: V2[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n1: V2 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1], n2: V2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2];
    const mx = n1[0] + n2[0], my = n1[1] + n2[1], q = mx * n1[0] + my * n1[1];
    const k = d / Math.max(0.35, q);
    out.push([b[0] + mx * k, b[1] + my * k]);
  }
  return out;
};
const ccw = (poly: V2[]): V2[] => {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a < 0 ? poly.slice().reverse() : poly;
};
/** Outline in xy extruded along z (centred), with chamfered rims. */
export function prism(outline: V2[], depth: number, bevel = 0.01, holes: V2[][] = []): Part {
  if (DET < 0.45 || (DET < 0.75 && bevel < 0.012)) bevel = 0;
  const g = new Part(), out = ccw(outline), hz = depth / 2;
  const cap = (z: number, front: boolean, d: number) => {
    const o2 = d ? inset(out, d) : out, h2 = holes.map(h => { const c = ccw(h); return d ? inset(c, -d) : c; });
    const faces = ShapeUtils.triangulateShape(o2.map(p => new Vector2(p[0], p[1])), h2.map(h => h.map(p => new Vector2(p[0], p[1]))));
    const b = g.n;
    for (const p of o2) g.vert(p[0], p[1], z, p[0], p[1]);
    for (const h of h2) for (const p of h) g.vert(p[0], p[1], z, p[0], p[1]);
    for (const f of faces) if (front) g.tri(b + f[0], b + f[1], b + f[2]); else g.tri(b + f[0], b + f[2], b + f[1]);
  };
  const wall = (poly: V2[], rev: boolean) => {
    const lo = bevel ? inset(poly, rev ? -bevel : bevel) : poly, n = poly.length;
    const layers: [V2[], number][] = bevel ? [[lo, -hz], [poly, -hz + bevel], [poly, hz - bevel], [lo, hz]] : [[poly, -hz], [poly, hz]];
    let u = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, l = Math.hypot(poly[j][0] - poly[i][0], poly[j][1] - poly[i][1]);
      const ids: number[][] = layers.map(([q, z]) => [g.vert(q[i][0], q[i][1], z, u, z), g.vert(q[j][0], q[j][1], z, u + l, z)]);
      for (let k = 0; k + 1 < ids.length; k++) {
        if (rev) g.quad(ids[k][1], ids[k][0], ids[k + 1][0], ids[k + 1][1]); else g.quad(ids[k][0], ids[k][1], ids[k + 1][1], ids[k + 1][0]);
      }
      u += l;
    }
  };
  cap(hz, true, bevel); cap(-hz, false, bevel);
  wall(out, false);
  for (const h of holes) wall(ccw(h), true);
  return g;
}

/** Two-sided sheet with real thickness: cloth panels, plates, straps. fn maps u,v (0..1) to a point; the outside faces du x dv. */
export function sheet(nu: number, nv: number, fn: (u: number, v: number) => V3, thick = 0.012, o: { closedU?: boolean } = {}): Part {
  nu = S(nu, 3); nv = S(nv, 3);
  const g = new Part(), W = nu + 1;
  const pts: V3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(fn(i / nu, j / nv));
  const at = (i: number, j: number) => pts[clamp(j, 0, nv) * W + (o.closedU ? (i + nu) % nu : clamp(i, 0, nu))];
  const uu: number[] = [], vv: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    uu.push(i ? uu[j * W + i - 1] + len3(sub3(pts[j * W + i], pts[j * W + i - 1])) : 0);
    vv.push(j ? vv[(j - 1) * W + i] + len3(sub3(pts[j * W + i], pts[(j - 1) * W + i])) : 0);
  }
  for (const s of [0.5, -0.5]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = j * W + i, du = sub3(at(i + 1, j), at(i - 1, j)), dv = sub3(at(i, j + 1), at(i, j - 1));
    let n = cross3(du, dv);
    if (len3(n) < 1e-9) n = [0, 1, 0];
    n = norm3(n);
    const q = pts[k];
    g.vert(q[0] + n[0] * thick * s, q[1] + n[1] * thick * s, q[2] + n[2] * thick * s, uu[k], vv[k], i / nu, j / nv);
  }
  const B = W * (nv + 1);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * W + i;
    g.quad(a, a + 1, a + W + 1, a + W);
    g.quad(B + a + 1, B + a, B + a + W, B + a + W + 1);
  }
  const rim = (a: number, b: number) => g.quad(b, a, B + a, B + b);
  for (let i = 0; i < nu; i++) { rim(i, i + 1); rim(nv * W + i + 1, nv * W + i); }
  if (!o.closedU) for (let j = 0; j < nv; j++) { rim((j + 1) * W, j * W); rim(j * W + nu, (j + 1) * W + nu); }
  return g;
}

export function ellipsoid(rx: number, ry: number, rz: number, seg = 16, rows = 10, fn?: (p: V3) => void): Part {
  const rings: V3[][] = [];
  rows = S(rows, 4);
  for (let j = 0; j <= rows; j++) {
    const a = -Math.PI / 2 + (j / rows) * Math.PI, c = Math.max(Math.cos(a), 0.002);
    rings.push(ring([0, Math.sin(a) * ry, 0], c * rx, c * rz, seg));
  }
  const g = skinRings(rings);
  if (fn) g.map(p => fn(p));
  return g;
}
export function torus(R: number, r: number | ((t: number) => number), seg = 24, sides = 8, arc = TAU, start = 0, n = 2): Part {
  seg = S(seg, 8);
  const pts: V3[] = [], full = arc >= TAU - 1e-4, m = full ? seg : seg + 1;
  const rings: V3[][] = [];
  for (let i = 0; i < m; i++) { const a = start + (i / seg) * arc; pts.push([Math.cos(a) * R, 0, Math.sin(a) * R]); }
  for (let i = 0; i < m; i++) {
    const a = start + (i / seg) * arc, rr = typeof r === 'number' ? r : r(i / seg);
    rings.push(ring(pts[i], rr, rr, sides, n, undefined, [Math.cos(a), 0, Math.sin(a)], [0, -1, 0]));
  }
  if (full) rings.push(rings[0]);
  const g = skinRings(rings, { cap0: !full, cap1: !full });
  return g;
}
/** Icosphere with optional radial displacement. */
export function ico(r: number, detail = 1, fn?: (n: V3) => number): Part {
  if (DET < 0.75 && detail > 1) detail--;
  const t = (1 + Math.sqrt(5)) / 2;
  let v: V3[] = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(norm3);
  let f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  for (let d = 0; d < detail; d++) {
    const mid = new Map<number, number>(), nf: number[] = [], nv = v.slice();
    const m = (a: number, b: number) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      let e = mid.get(k);
      if (e === undefined) { e = nv.length; nv.push(norm3(P3(v[a], v[b], 0.5))); mid.set(k, e); }
      return e;
    };
    for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [f[i], f[i + 1], f[i + 2]], x = m(a, b), y = m(b, c), z = m(c, a); nf.push(a, x, z, b, y, x, c, z, y, x, y, z); }
    v = nv; f = nf;
  }
  const g = new Part();
  for (const p of v) {
    const k = r * (fn ? fn(p) : 1);
    g.vert(p[0] * k, p[1] * k, p[2] * k, Math.atan2(p[2], p[0]) * r, p[1] * r);
  }
  g.i = f;
  return g;
}
/** Chunky stone: an icosphere cut by random planes so it gets flat broken faces. Sits on y = 0. */
export function rock(rx: number, ry: number, rz: number, seed: number, detail = 1): Part {
  if (DET < 0.5) detail--;
  const cuts: { n: V3; d: number }[] = [];
  for (let k = 0; k < 9; k++) {
    const a = hash(seed, k, 1) * TAU, y = hash(seed, k, 2) * 2 - 1, c = Math.sqrt(1 - y * y);
    cuts.push({ n: [Math.cos(a) * c, y, Math.sin(a) * c], d: 0.62 + hash(seed, k, 3) * 0.3 });
  }
  const g = ico(1, detail, n => { let m = 1; for (const c of cuts) { const q = dot3(n, c.n); if (q > 0.01) m = Math.min(m, c.d / q); } return m; });
  g.map(p => { p[0] *= rx; p[1] = Math.max(p[1], -0.55) * ry; p[2] *= rz; });
  let lo = 0;
  for (let k = 1; k < g.p.length; k += 3) lo = Math.min(lo, g.p[k]);
  return g.move(0, -lo * 0.75, 0);
}
/** Links laid along points, alternate links turned by 90 degrees. */
export function chain(pts: V3[], link = 0.05, wire = 0.008, seg = 8): Part {
  if (DET < 0.75) return tube(pts, link * 0.17, 5);
  const g = new Part();
  let acc = 0, k = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = len3(sub3(b, a)), d = norm3(sub3(b, a));
    while (acc < l) {
      const l1 = torus(link * 0.42, wire, seg, 4).map(p => { p[0] *= 0.72; p[2] *= 1.5; }).rx(Math.PI / 2);
      if (k++ & 1) l1.ry(Math.PI / 2);
      g.add(l1.aim(add3(a, d, acc), d, [0.3, 0.1, 1]));
      acc += link * 0.92;
    }
    acc -= l;
  }
  return g;
}
export function cone(r: number, h: number, seg = 8, bendX = 0): Part {
  return skinRings([ring([0, 0, 0], r, r, seg), ring([bendX * 0.25, h * 0.5, 0], r * 0.6, r * 0.6, seg), ring([bendX, h, 0], r * 0.04, r * 0.04, seg)], { cap0: true });
}

// ---------------------------------------------------------------- surfaces and assembly

/** Texture layers in the detail array. Must match textures.ts and the GLSL table. */
export const L = { PLAIN: 0, BLOCKS: 1, FLAGS: 2, ROCK: 3, WOOD: 4, METAL: 5, CLOTH: 6, BARK: 7, TILES: 8, LEATHER: 9, MAIL: 10, DIRT: 11, SKULLS: 12, PLATE: 13, GRASS: 14, NOISE: 15 } as const;
export interface Surf { c: number; l: number; r: number; m: number; e: number }
/** colour (sRGB hex), layer, roughness, metalness, glow 0..1 */
export const surf = (c: number, l: number, r: number, m = 0, e = 0): Surf => ({ c, l, r, m, e });
/** Parts given this surface are left out. */
export const NONE: Surf = { c: 0, l: -1, r: 0, m: 0, e: 0 };
export const mixHex = (a: number, b: number, t: number): number => {
  const f = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s;
  return f(16) | f(8) | f(0);
};

/** Writes up to four (bone, weight) pairs. */
export type Bind = number | ((x: number, y: number, z: number, out: Float32Array, qa: number, qb: number) => void);
/** Vertex colour hook: rgb[0..2] is sRGB colour, rgb[3] emission. */
export type Shade = (x: number, y: number, z: number, nx: number, ny: number, nz: number, rgb: Float32Array) => void;
export interface AddOpts { bind?: Bind; crease?: number; uv?: number; shade?: Shade; flat?: boolean; /** starting occlusion, 1 = open */ ao?: number }

export interface Baked {
  n: number; pos: Float32Array; nrm: Int16Array; uv: Float32Array; tint: Uint8Array; surf: Uint8Array; idx: Uint32Array;
  si: Uint8Array | null; sw: Uint8Array | null;
}

function weld(p: ArrayLike<number>, n: number): Int32Array {
  let cap = 16; while (cap < n * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1), group = new Int32Array(n), Q = 5000;
  for (let v = 0; v < n; v++) {
    const x = Math.round(p[v * 3] * Q), y = Math.round(p[v * 3 + 1] * Q), z = Math.round(p[v * 3 + 2] * Q);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1);
    for (;;) {
      const o = table[h];
      if (o < 0) { table[h] = v; group[v] = v; break; }
      if (Math.round(p[o * 3] * Q) === x && Math.round(p[o * 3 + 1] * Q) === y && Math.round(p[o * 3 + 2] * Q) === z) { group[v] = o; break; }
      h = (h + 1) & (cap - 1);
    }
  }
  return group;
}

const rgbOf = (hex: number, out: Float32Array): void => { out[0] = ((hex >> 16) & 255) / 255; out[1] = ((hex >> 8) & 255) / 255; out[2] = (hex & 255) / 255; };

export class Builder {
  private marks: number[] = [];
  private pos: number[] = []; private nrm: number[] = []; private uv: number[] = []; private tint: number[] = []; private srf: number[] = [];
  private idx: number[] = []; private si: number[] = []; private sw: number[] = [];
  private stamps: { b: Baked; m: Float32Array; tint: number }[] = [];
  /** applied to every part added afterwards */
  shade: Shade | null = null;
  /** set while adding what is walked on: the see-through mask never opens there */
  ground = false;
  constructor(readonly skinned = false) {}
  get verts(): number { return this.pos.length / 3; }
  get empty(): boolean { return !this.pos.length && !this.stamps.length; }

  add(part: Part, s: Surf, o: AddOpts = {}): this {
    if (s.l < 0) return this;
    const P = part.p, I = part.i, n = part.n, F = I.length / 3;
    this.marks.push(this.verts);
    // specks nobody sees at distance, or in a shadow
    const speck = SPECK || (DET < 0.75 && this.skinned ? 0.035 : 0);
    if (speck && !s.e) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < P.length; k++) { const a = k % 3; if (P[k] < lo[a]) lo[a] = P[k]; if (P[k] > hi[a]) hi[a] = P[k]; } if (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < speck) return this; }
    const group = weld(P, n), cosC = Math.cos((o.crease ?? 52) * Math.PI / 180), flat = !!o.flat;
    const fn = new Float32Array(F * 6);
    const start = new Int32Array(n + 1);
    for (let f = 0; f < F; f++) {
      const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
      fn[f * 6] = x; fn[f * 6 + 1] = y; fn[f * 6 + 2] = z;
      if (l > 1e-12) { fn[f * 6 + 3] = x / l; fn[f * 6 + 4] = y / l; fn[f * 6 + 5] = z / l; for (let k = 0; k < 3; k++) start[group[I[f * 3 + k]] + 1]++; }
    }
    for (let k = 0; k < n; k++) start[k + 1] += start[k];
    const fill = start.slice(), corner = new Int32Array(start[n]);
    for (let f = 0; f < F; f++) if (fn[f * 6 + 3] || fn[f * 6 + 4] || fn[f * 6 + 5]) for (let k = 0; k < 3; k++) corner[fill[group[I[f * 3 + k]]]++] = f;
    const head = new Int32Array(n).fill(-1), next: number[] = [];
    const base = this.verts, rgb = new Float32Array(4), col = new Float32Array(3), w = new Float32Array(8);
    rgbOf(s.c, col);
    const uvS = o.uv ?? 1, shade = o.shade ?? this.shade;
    for (let f = 0; f < F; f++) {
      const ax = fn[f * 6 + 3], ay = fn[f * 6 + 4], az = fn[f * 6 + 5];
      if (!ax && !ay && !az) continue;
      const tri = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const v = I[f * 3 + k], g = group[v];
        let x = 0, y = 0, z = 0;
        if (flat) { x = ax; y = ay; z = az; } else {
          for (let e = start[g]; e < start[g + 1]; e++) {
            const q = corner[e] * 6;
            if (fn[q + 3] * ax + fn[q + 4] * ay + fn[q + 5] * az >= cosC) { x += fn[q]; y += fn[q + 1]; z += fn[q + 2]; }
          }
          const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
        }
        let e = head[v];
        while (e >= 0) { const j = (base + e) * 3; if (this.nrm[j] * x + this.nrm[j + 1] * y + this.nrm[j + 2] * z > 0.9994) break; e = next[e]; }
        if (e < 0) {
          e = this.verts - base; next[e] = head[v]; head[v] = e;
          const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
          this.pos.push(px, py, pz); this.nrm.push(x, y, z); this.uv.push(part.t[v * 2] * uvS, part.t[v * 2 + 1] * uvS);
          rgb[0] = col[0]; rgb[1] = col[1]; rgb[2] = col[2]; rgb[3] = s.e;
          if (shade) shade(px, py, pz, x, y, z, rgb);
          this.tint.push(clamp(rgb[0], 0, 1) * 255, clamp(rgb[1], 0, 1) * 255, clamp(rgb[2], 0, 1) * 255, (o.ao ?? 1) * 255);
          this.srf.push(s.l * 16 + (this.ground ? 15 : 8), s.r * 255, s.m * 255, clamp(rgb[3], 0, 1) * 255);
          if (this.skinned) {
            const b = o.bind ?? 0;
            w.fill(0);
            if (typeof b === 'number') { w[0] = b; w[1] = 1; } else b(px, py, pz, w, part.q[v * 2], part.q[v * 2 + 1]);
            const sum = w[1] + w[3] + w[5] + w[7] || 1;
            let rest = 255;
            const q = [Math.round((w[3] / sum) * 255), Math.round((w[5] / sum) * 255), Math.round((w[7] / sum) * 255)];
            rest -= q[0] + q[1] + q[2];
            this.si.push(w[0], w[2], w[4], w[6]); this.sw.push(rest, q[0], q[1], q[2]);
          }
        }
        tri[k] = base + e;
      }
      this.idx.push(tri[0], tri[1], tri[2]);
    }
    return this;
  }

  /** Offsets the vertices of the last `parts` additions (used when a garment is authored centred, then hung off-axis). */
  shiftLast(x: number, y: number, z: number, parts = 1): void {
    for (let v = this.marks[this.marks.length - parts]; v < this.verts; v++) { this.pos[v * 3] += x; this.pos[v * 3 + 1] += y; this.pos[v * 3 + 2] += z; }
  }

  /** Turns the last `parts` additions half a circle about y and pushes them to -z: a back panel becomes a front one. */
  flipLast(z: number, parts = 1): void {
    for (let v = this.marks[this.marks.length - parts]; v < this.verts; v++) { const k = v * 3; this.pos[k] = -this.pos[k]; this.pos[k + 2] = -this.pos[k + 2] - z; this.nrm[k] = -this.nrm[k]; this.nrm[k + 2] = -this.nrm[k + 2]; }
  }

  /** Multiplies the occlusion of the last `parts` additions by a function of position. */
  occludeLast(fn: (x: number, y: number, z: number) => number, parts = 1): void {
    for (let v = this.marks[this.marks.length - parts]; v < this.verts; v++) this.tint[v * 4 + 3] *= clamp(fn(this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2]), 0, 1);
  }

  /** Copies an already baked model in with a transform (column-major 4x4). `tint` multiplies brightness. */
  stamp(b: Baked, m: ArrayLike<number>, tint = 1): this { this.stamps.push({ b, m: Float32Array.from(m), tint }); return this; }

  bake(): Baked {
    let n = this.verts, ni = this.idx.length;
    for (const s of this.stamps) { n += s.b.n; ni += s.b.idx.length; }
    const out: Baked = {
      n, pos: new Float32Array(n * 3), nrm: new Int16Array(n * 4), uv: new Float32Array(n * 2), tint: new Uint8Array(n * 4), surf: new Uint8Array(n * 4), idx: new Uint32Array(ni),
      si: this.skinned ? new Uint8Array(n * 4) : null, sw: this.skinned ? new Uint8Array(n * 4) : null,
    };
    out.pos.set(this.pos); out.uv.set(this.uv); out.idx.set(this.idx);
    const own = this.verts;
    for (let v = 0; v < own; v++) for (let k = 0; k < 3; k++) out.nrm[v * 4 + k] = Math.round(this.nrm[v * 3 + k] * 32767);
    for (let k = 0; k < own * 4; k++) { out.tint[k] = this.tint[k]; out.surf[k] = this.srf[k]; }
    if (out.si && out.sw) { out.si.set(this.si); out.sw.set(this.sw); }
    let vb = own, ib = this.idx.length;
    for (const { b, m, tint } of this.stamps) {
      const flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
      for (let v = 0; v < b.n; v++) {
        const x = b.pos[v * 3], y = b.pos[v * 3 + 1], z = b.pos[v * 3 + 2], o = (vb + v) * 3;
        out.pos[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
        out.pos[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        out.pos[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        const a = b.nrm[v * 4], c = b.nrm[v * 4 + 1], d = b.nrm[v * 4 + 2];
        const nx = m[0] * a + m[4] * c + m[8] * d, ny = m[1] * a + m[5] * c + m[9] * d, nz = m[2] * a + m[6] * c + m[10] * d, l = 32767 / (Math.hypot(nx, ny, nz) || 1), q = (vb + v) * 4;
        out.nrm[q] = nx * l; out.nrm[q + 1] = ny * l; out.nrm[q + 2] = nz * l;
        for (let k = 0; k < 3; k++) out.tint[q + k] = Math.min(255, b.tint[v * 4 + k] * tint);
        out.tint[q + 3] = b.tint[v * 4 + 3];
      }
      out.uv.set(b.uv, vb * 2); out.surf.set(b.surf, vb * 4);
      if (out.si && out.sw && b.si && b.sw) { out.si.set(b.si, vb * 4); out.sw.set(b.sw, vb * 4); }
      for (let k = 0; k < b.idx.length; k += 3) {
        out.idx[ib + k] = b.idx[k] + vb;
        out.idx[ib + k + 1] = b.idx[k + (flip ? 2 : 1)] + vb;
        out.idx[ib + k + 2] = b.idx[k + (flip ? 1 : 2)] + vb;
      }
      vb += b.n; ib += b.idx.length;
    }
    return out;
  }
}
