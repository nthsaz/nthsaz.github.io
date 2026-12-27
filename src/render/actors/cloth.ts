import type { Matrix4 } from 'three';
import type { ClothSpec } from './rig';
import { clamp, lerp } from '../core/math';

/** Moving air: direction * strength on x and z, plus the time that drives gusts. */
export interface Air { x: number; z: number; t: number }
/** Body volumes the cloth must stay out of: ax ay az bx by bz radius, seven numbers each. */
export type Capsules = Float32Array;
export interface ClothWorld {
  air: Air;
  /** height of the floor under the actor */
  floor: number;
  legs: Capsules; body: Capsules; /** upper arms, for what hangs over the shoulders */ arms: Capsules;
  /** direction behind the actor and a point on its spine: capes never swing through to the front */
  backX: number; backZ: number; midX: number; midZ: number; u: number;
}

const K = 3;
/** A small position-based cloth: a grid of particles hanging from a pinned first row. Drives one bone per segment. */
export class Cloth {
  private readonly p: Float32Array; private readonly v: Float32Array; private readonly o: Float32Array; private readonly t: Float32Array;
  private readonly down: Float32Array; private readonly across: Float32Array; private readonly shear: Float32Array; private readonly shear2: Float32Array;
  /** inverse rest frames, column-major 4x4 each */
  readonly inv: Float32Array;
  private readonly n: number; private readonly R: number; private readonly closed: boolean; private readonly pull: Float32Array; private readonly thick: number;
  /** capes hang behind the spine; everything worn high also has to clear the torso */
  private readonly back: boolean; private readonly torso: boolean; private readonly veil: boolean; private readonly front: boolean;
  fresh = true;

  constructor(readonly c: ClothSpec, u: number) {
    const { cols, rows, rest } = c;
    this.R = rows + 1; this.n = cols * this.R; this.closed = c.closed; this.thick = 0.016 * u;
    this.torso = /cape|veil|mantle|rag|scapB/.test(c.name); this.back = this.torso && !c.closed; this.veil = c.name === 'veil'; this.front = c.name === 'scapF';
    this.p = new Float32Array(this.n * 3); this.v = new Float32Array(this.n * 3); this.o = new Float32Array(this.n * 3); this.t = new Float32Array(this.n * 3);
    this.down = new Float32Array(this.n); this.across = new Float32Array(this.n); this.shear = new Float32Array(this.n); this.shear2 = new Float32Array(this.n); this.pull = new Float32Array(this.R);
    const d = (a: number, b: number): number => Math.hypot(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1], rest[a][2] - rest[b][2]);
    for (let k = 0; k < cols; k++) for (let r = 0; r <= rows; r++) {
      const i = k * this.R + r, right = k + 1 < cols ? i + this.R : c.closed ? r : -1;
      this.down[i] = r < rows ? d(i, i + 1) : 0; this.across[i] = right >= 0 ? d(i, right) : 0; if (right >= 0 && r < rows) { this.shear[i] = d(i, right + 1); this.shear2[i] = d(i + 1, right); }
      this.p.set(rest[i], i * 3);
    }
    const base = -Math.log(1 - clamp(c.stiff, 0.005, 0.9)) * 60;
    for (let r = 0; r <= rows; r++) this.pull[r] = base * lerp(2.4, 0.45, Math.pow(r / rows, 0.7));
    this.inv = new Float32Array(cols * rows * 16);
    const m = new Float32Array(16);
    for (let k = 0; k < cols; k++) for (let r = 0; r < rows; r++) { this.frame(k, r, m); invertRigid(m, this.inv, (k * rows + r) * 16); }
  }

  /** `skin(b)` is the current world matrix of a bone times its inverse bind. */
  step(dt: number, skin: (bone: number) => Matrix4, w: ClothWorld): void {
    const { c, p, v, t, R } = this, { cols, rows } = c;
    for (let k = 0; k < cols; k++) {
      const m = skin(c.parent[k]).elements, n = c.low !== undefined ? skin(c.low).elements : null, hold = c.hold ?? 0;
      for (let r = 0; r <= rows; r++) {
        const i = (k * R + r) * 3, q = c.rest[k * R + r];
        t[i] = m[0] * q[0] + m[4] * q[1] + m[8] * q[2] + m[12]; t[i + 1] = m[1] * q[0] + m[5] * q[1] + m[9] * q[2] + m[13]; t[i + 2] = m[2] * q[0] + m[6] * q[1] + m[10] * q[2] + m[14];
        if (n && r > hold) {
          const f = (r - hold) / (rows - hold);
          t[i] += (n[0] * q[0] + n[4] * q[1] + n[8] * q[2] + n[12] - t[i]) * f; t[i + 1] += (n[1] * q[0] + n[5] * q[1] + n[9] * q[2] + n[13] - t[i + 1]) * f; t[i + 2] += (n[2] * q[0] + n[6] * q[1] + n[10] * q[2] + n[14] - t[i + 2]) * f;
        }
      }
    }
    if (!this.fresh) { const dx = t[0] - p[0], dy = t[1] - p[1], dz = t[2] - p[2]; if (dx * dx + dy * dy + dz * dz > 4 * w.u * w.u) this.fresh = true; }
    if (this.fresh) { p.set(t); v.fill(0); this.fresh = false; }
    const steps = dt > 0.024 ? 2 : 1, h = Math.max(dt / steps, 1e-4);
    for (let s = 0; s < steps; s++) this.sub(h, w, (s + 1) / steps, steps > 1);
  }

  private sub(h: number, w: ClothWorld, f: number, part: boolean): void {
    const { c, p, v, o, t, R, down, across } = this, { cols, rows } = c, hold = c.hold ?? 0, air = w.air, u = w.u, keep = Math.exp(-h * 60 * c.drag * 1.1), g = -9.2 * c.grav, wk = 1 - Math.exp(-h * 1.6 * c.wind);
    const gust = 0.55 + 0.45 * Math.sin(air.t * 0.9) * Math.sin(air.t * 0.37 + 1.3);
    o.set(p);
    for (let k = 0; k < cols; k++) {
      const pin = k * R * 3;
      // pinned row follows the body, spread over the substeps
      for (let q = 0; q < hold * 3 + 3; q++) p[pin + q] = part ? p[pin + q] + (t[pin + q] - p[pin + q]) * f : t[pin + q];
      for (let r = hold + 1; r <= rows; r++) {
        const i = pin + r * 3, flap = Math.sin(air.t * 5.2 + k * 0.9 - r * 1.1) * 0.5 + Math.sin(air.t * 3.1 + k * 0.45 + r * 0.6) * 0.5;
        const ax = air.x * (gust + flap * 0.5), az = air.z * (gust + flap * 0.5), ay = Math.abs(flap) * 0.25 * (Math.abs(air.x) + Math.abs(air.z));
        v[i] = v[i] * keep + (ax - v[i]) * wk * 0.35; v[i + 1] = v[i + 1] * keep + g * h + ay * wk; v[i + 2] = v[i + 2] * keep + (az - v[i + 2]) * wk * 0.35;
        // terminal speed keeps a dash from stretching the cloth into a line
        const sp = v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2], mx = 11 * Math.sqrt(u); if (sp > mx * mx) { const q = mx / Math.sqrt(sp); v[i] *= q; v[i + 1] *= q; v[i + 2] *= q; }
        const a = 1 - Math.exp(-this.pull[r] * h);
        p[i] += v[i] * h; p[i + 1] += v[i + 1] * h; p[i + 2] += v[i + 2] * h;
        p[i] += (t[i] - p[i]) * a; p[i + 1] += (t[i + 1] - p[i + 1]) * a; p[i + 2] += (t[i + 2] - p[i + 2]) * a;
      }
    }
    for (let it = 0; it < K; it++) {
      for (let k = 0; k < cols; k++) for (let r = hold; r <= rows; r++) {
        const i = k * R + r;
        if (r > hold && across[i] > 0) { const j = k + 1 < cols ? i + R : r; this.link(i * 3, j * 3, across[i], 0.5, 0.5, 0.75); }
        if (r < rows) this.link(i * 3, (i + 1) * 3, down[i], r > hold ? 0.5 : 0, r > hold ? 0.5 : 1, 1);
        // shear and bend: keeps panels from folding over themselves
        const right = k + 1 < cols ? i + R : c.closed ? r : -1;
        if (r < rows && right >= 0) { this.link(i * 3, (right + 1) * 3, this.shear[i], r > hold ? 0.5 : 0, r > hold ? 0.5 : 1, 0.45); this.link((i + 1) * 3, right * 3, this.shear2[i], r > hold ? 0.5 : 1, r > hold ? 0.5 : 0, 0.45); }
        if (r + 2 <= rows) this.apart(i * 3, (i + 2) * 3, (down[i] + down[i + 1]) * 0.86, r > hold);
        if (r > hold && right >= 0) { const r2 = k + 2 < cols ? i + 2 * R : c.closed ? ((k + 2) % cols) * R + r : -1; if (r2 >= 0) this.apart(i * 3, r2 * 3, (across[i] + across[right]) * 0.74, true); }
      }
      for (let k = 0; k < cols; k++) for (let r = hold + 1; r <= rows; r++) {
        const i = (k * R + r) * 3;
        this.push(i, w.legs, this.back || this.front ? 0.085 * u : this.thick); if (this.torso) this.push(i, w.body, this.thick); else if (this.front) this.push(i, w.body, -0.04 * u); if (this.veil) this.push(i, w.arms, this.thick);
        if (this.back) { const d = (p[i] - w.midX) * w.backX + (p[i + 2] - w.midZ) * w.backZ, min = 0.06 * u; if (d < min) { p[i] += w.backX * (min - d) * 0.6; p[i + 2] += w.backZ * (min - d) * 0.6; } }
        const fl = w.floor + this.thick; if (p[i + 1] < fl) { p[i + 1] = fl; p[i] += (o[i] - p[i]) * 0.25; p[i + 2] += (o[i + 2] - p[i + 2]) * 0.25; }
      }
    }
    const inv = 1 / h;
    for (let i = 0; i < this.n * 3; i++) v[i] = (p[i] - o[i]) * inv;
  }
  private link(i: number, j: number, len: number, wi: number, wj: number, k: number): void {
    const p = this.p, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, e = ((d - len) / d) * k;
    p[i] += dx * e * wi; p[i + 1] += dy * e * wi; p[i + 2] += dz * e * wi; p[j] -= dx * e * wj; p[j + 1] -= dy * e * wj; p[j + 2] -= dz * e * wj;
  }
  /** keeps two particles at least `min` apart */
  private apart(i: number, j: number, min: number, both: boolean): void {
    const p = this.p, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 1e-6, e = ((d - min) / d) * 0.5, a = both ? 0.5 : 0, b = both ? 0.5 : 1;
    p[i] += dx * e * a; p[i + 1] += dy * e * a; p[i + 2] += dz * e * a; p[j] -= dx * e * b; p[j + 1] -= dy * e * b; p[j + 2] -= dz * e * b;
  }
  private push(i: number, cs: Capsules, extra: number): void {
    const p = this.p;
    for (let c = 0; c < cs.length; c += 7) {
      const ax = cs[c], ay = cs[c + 1], az = cs[c + 2], bx = cs[c + 3] - ax, by = cs[c + 4] - ay, bz = cs[c + 5] - az, px = p[i] - ax, py = p[i + 1] - ay, pz = p[i + 2] - az;
      let s = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1); s = s < 0 ? 0 : s > 1 ? 1 : s;
      const dx = px - bx * s, dy = py - by * s, dz = pz - bz * s, rr = cs[c + 6] + extra, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), k = (rr - d) / d; p[i] += dx * k; p[i + 1] += dy * k * 0.5; p[i + 2] += dz * k;
    }
  }

  /** Column-major frame of one segment from the current particles. */
  private frame(k: number, r: number, m: Float32Array): void {
    const { p, R, c } = this, i = (k * R + r) * 3, j = i + 3, cols = c.cols, kl = k > 0 ? k - 1 : this.closed ? cols - 1 : 0, kr = k + 1 < cols ? k + 1 : this.closed ? 0 : cols - 1;
    const a = (kl * R + r) * 3, b = (kr * R + r) * 3;
    let yx = p[i] - p[j], yy = p[i + 1] - p[j + 1], yz = p[i + 2] - p[j + 2]; const yl = Math.hypot(yx, yy, yz) || 1; yx /= yl; yy /= yl; yz /= yl;
    let xx = p[b] + p[b + 3] - p[a] - p[a + 3], xy = p[b + 1] + p[b + 4] - p[a + 1] - p[a + 4], xz = p[b + 2] + p[b + 5] - p[a + 2] - p[a + 5];
    let zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx; const zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    xx = yy * zz - yz * zy; xy = yz * zx - yx * zz; xz = yx * zy - yy * zx;
    m[0] = xx; m[1] = xy; m[2] = xz; m[3] = 0; m[4] = yx; m[5] = yy; m[6] = yz; m[7] = 0; m[8] = zx; m[9] = zy; m[10] = zz; m[11] = 0; m[12] = p[i]; m[13] = p[i + 1]; m[14] = p[i + 2]; m[15] = 1;
  }
  /** Writes skinning matrices (frame * inverse rest) for every segment into `out` starting at bone `c.bone`. */
  write(out: Float32Array): void {
    const { cols, rows, bone } = this.c;
    for (let k = 0; k < cols; k++) for (let r = 0; r < rows; r++) { this.frame(k, r, tmp); mulAffine(tmp, 0, this.inv, (k * rows + r) * 16, out, (bone + k * rows + r) * 16); }
  }
  /** Shoves the lower rows, for impacts and landings. */
  kick(x: number, y: number, z: number): void {
    const { v, R, c } = this;
    for (let k = 0; k < c.cols; k++) for (let r = 1; r < R; r++) { const i = (k * R + r) * 3, f = r / c.rows; v[i] += x * f; v[i + 1] += y * f; v[i + 2] += z * f; }
  }
}
const tmp = new Float32Array(16);
/** Inverse of a rotation + translation. */
function invertRigid(m: ArrayLike<number>, out: Float32Array, o: number): void {
  for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) out[o + j * 4 + i] = m[i * 4 + j]; out[o + i * 4 + 3] = 0; out[o + 12 + i] = -(m[i * 4] * m[12] + m[i * 4 + 1] * m[13] + m[i * 4 + 2] * m[14]); }
  out[o + 15] = 1;
}
/** out = a * b for affine column-major matrices. */
export function mulAffine(a: ArrayLike<number>, ao: number, b: ArrayLike<number>, bo: number, out: Float32Array, o: number): void {
  for (let j = 0; j < 4; j++) {
    const x = b[bo + j * 4], y = b[bo + j * 4 + 1], z = b[bo + j * 4 + 2], w = j === 3 ? 1 : 0;
    out[o + j * 4] = a[ao] * x + a[ao + 4] * y + a[ao + 8] * z + a[ao + 12] * w; out[o + j * 4 + 1] = a[ao + 1] * x + a[ao + 5] * y + a[ao + 9] * z + a[ao + 13] * w;
    out[o + j * 4 + 2] = a[ao + 2] * x + a[ao + 6] * y + a[ao + 10] * z + a[ao + 14] * w; out[o + j * 4 + 3] = w;
  }
}
