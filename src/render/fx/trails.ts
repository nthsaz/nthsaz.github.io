import { BufferAttribute, BufferGeometry, DynamicDrawUsage, type Mesh, Vector3 } from 'three';
import type { ActorView } from '../actors/view';
import type { Glow } from '../core/glsl';
import { clamp, lerp } from '../core/math';
import { RAY, rayMesh } from './rays';

const POOL = 8, SEG = 44, KEEP = 0.15;
interface Ribbon { owner: number; n: number; /** ax ay az bx by bz time */ p: Float32Array; hue: [number, number, number]; power: number; live: boolean }

/** The way from one point to another around the chest of whoever swings. */
interface Arc { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; r0: number; r1: number; th: number }
const a0: Arc = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, r0: 1, r1: 1, th: 0 }, b0: Arc = { ...a0 }, v1 = new Vector3(), v2 = new Vector3();
function arc(a: Arc, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
  a.r0 = Math.max(1e-3, Math.hypot(x0, y0, z0)); a.r1 = Math.max(1e-3, Math.hypot(x1, y1, z1));
  a.x0 = x0 / a.r0; a.y0 = y0 / a.r0; a.z0 = z0 / a.r0; a.x1 = x1 / a.r1; a.y1 = y1 / a.r1; a.z1 = z1 / a.r1; a.th = Math.acos(clamp(a.x0 * a.x1 + a.y0 * a.y1 + a.z0 * a.z1, -1, 1));
}
function along(a: Arc, k: number, out: Vector3): void {
  const s = Math.sin(a.th), r = lerp(a.r0, a.r1, k), p = s < 0.02 ? 1 - k : Math.sin((1 - k) * a.th) / s, q = s < 0.02 ? k : Math.sin(k * a.th) / s;
  out.set(a.x0 * p + a.x1 * q, a.y0 * p + a.y1 * q, a.z0 * p + a.z1 * q).multiplyScalar(r);
}

/** Ribbons behind cutting edges. Frames are joined along an arc around the fighter, so slow machines still see a curve. */
export class Trails {
  readonly mesh: Mesh; private readonly pool: Ribbon[] = []; private readonly pos: BufferAttribute; private readonly inf: BufferAttribute; private readonly geo: BufferGeometry;
  constructor(mat: Glow) {
    for (let i = 0; i < POOL; i++) this.pool.push({ owner: -1, n: 0, p: new Float32Array(SEG * 7), hue: [1, 1, 1], power: 1, live: false });
    const v = POOL * SEG * 2, idx: number[] = []; for (let r = 0; r < POOL; r++) for (let i = 0; i < SEG - 1; i++) { const a = (r * SEG + i) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    const g = this.geo = new BufferGeometry(); g.setAttribute('position', this.pos = new BufferAttribute(new Float32Array(v * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute); g.setAttribute('at', this.inf = new BufferAttribute(new Float32Array(v * 4), 4).setUsage(DynamicDrawUsage) as BufferAttribute); g.setIndex(idx);
    const hue = new Float32Array(v * 4); g.setAttribute('hue', new BufferAttribute(hue, 4).setUsage(DynamicDrawUsage));
    g.setAttribute('arg', new BufferAttribute(new Float32Array(v * 4).map((_, i) => (i % 4 === 3 ? RAY.RIBBON : 0)), 4)); this.mesh = rayMesh(g, mat, 66);
  }
  private push(r: Ribbon, ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number): void { const p = r.p; if (r.n === SEG) { p.copyWithin(0, 7); r.n--; } const o = r.n++ * 7; p[o] = ax; p[o + 1] = ay; p[o + 2] = az; p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz; p[o + 6] = t; }

  sample(v: ActorView, time: number, hue: [number, number, number], power: number): void {
    let r = this.pool.find(q => q.owner === v.id); const on = v.cutting > 0.05;
    if (!on) { if (r) r.live = false; return; }
    if (!r || !r.live) { r = r ?? this.pool.find(q => q.owner < 0) ?? this.pool[0]; r.owner = v.id; r.n = 0; r.live = true; }
    r.hue = hue; r.power = power * v.cutting;
    const A = v.edgeA, B = v.edgeB, bx = B.x, by = B.y, bz = B.z;
    if (r.n) {
      const o = (r.n - 1) * 7, p = r.p, t0 = p[o + 6], cx = v.pos.x, cy = v.pos.y + 1.25 * v.u, cz = v.pos.z;
      arc(a0, p[o] - cx, p[o + 1] - cy, p[o + 2] - cz, A.x - cx, A.y - cy, A.z - cz); arc(b0, p[o + 3] - cx, p[o + 4] - cy, p[o + 5] - cz, bx - cx, by - cy, bz - cz);
      const steps = Math.min(9, Math.floor(Math.max(a0.th, b0.th) / 0.15));
      for (let i = 1; i <= steps; i++) { const k = i / (steps + 1); along(a0, k, v1); along(b0, k, v2); this.push(r, cx + v1.x, cy + v1.y, cz + v1.z, cx + v2.x, cy + v2.y, cz + v2.z, lerp(t0, time, k)); }
    }
    this.push(r, A.x, A.y, A.z, bx, by, bz, time);
  }
  update(time: number): void {
    const P = this.pos.array as Float32Array, I = this.inf.array as Float32Array, h = this.geo.getAttribute('hue') as BufferAttribute, H = h.array as Float32Array; let any = false;
    this.pool.forEach((r, ri) => {
      let first = 0; while (first < r.n && time - r.p[first * 7 + 6] > KEEP) first++; if (first >= r.n - (r.live ? 0 : 1) && !r.live) { r.n = 0; r.owner = -1; }
      for (let i = 0; i < SEG; i++) {
        const v = (ri * SEG + i) * 2, k = Math.min(r.n - 1, i), o = Math.max(0, k) * 7, dead = r.n < 2 || k < first, a = dead ? 0 : (1 - (time - r.p[o + 6]) / KEEP) * Math.min(1, (k - first) / ((r.n - 1 - first) * 0.55 + 0.01)); // always thin at its tail
        for (let s = 0; s < 2; s++) { const w = v + s; P[w * 3] = r.p[o + s * 3]; P[w * 3 + 1] = r.p[o + s * 3 + 1]; P[w * 3 + 2] = r.p[o + s * 3 + 2]; I[w * 4] = s; I[w * 4 + 1] = a; I[w * 4 + 2] = i / SEG + ri * 0.37; H[w * 4] = r.hue[0]; H[w * 4 + 1] = r.hue[1]; H[w * 4 + 2] = r.hue[2]; H[w * 4 + 3] = r.power; }
        if (a > 0) any = true;
      }
    });
    this.mesh.visible = any; if (any) { this.pos.needsUpdate = true; this.inf.needsUpdate = true; h.needsUpdate = true; }
  }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); }
}
