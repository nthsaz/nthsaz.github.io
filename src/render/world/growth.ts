import { type BufferGeometry, InstancedMesh, Matrix4, type Mesh, type Scene } from 'three';
import { BELLS, FLOORS, PICKUPS, PROPS } from '../../shared/world';
import type { Quality } from '../api';
import { toGeometry } from '../core/bake';
import { type Globals, type UberMaterial, createUber } from '../core/materials';
import { TAU, fbm3, hash, lerp, sat, smooth } from '../core/math';
import { type Baked, Builder, L, Part, surf } from '../core/sculpt';
import { pathDist } from './layout';

/** What grows between the stones: grass and white asphodels in the churchyard, reeds standing in the flood. One batch each. */
const blades = (n: number, h0: number, h1: number, w: number, spread: number, lean: number, seed: number, seg = 2): Part[] => {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hash(seed, i, 1), r = spread * Math.sqrt(hash(seed, i, 2)), h = lerp(h0, h1, hash(seed, i, 3)), out_ = lean * (0.35 + hash(seed, i, 4)) * h, f = a + (hash(seed, i, 5) - 0.5) * 1.4, ca = Math.cos(f), sa = Math.sin(f), p = new Part();
    for (let k = 0; k <= seg; k++) { const t = k / seg, y = h * (t - t * t * 0.16 * lean), o = out_ * t * t, hw = w * (1 - t * 0.55) * (k === seg ? 0.08 : 1), x = Math.cos(a) * r + ca * o, z = Math.sin(a) * r + sa * o; p.vert(x - sa * hw, y, z + ca * hw, 0, t); p.vert(x + sa * hw, y, z - ca * hw, 1, t); }
    for (let k = 0; k < seg; k++) p.quad(k * 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    out.push(p);
  }
  return out;
};
const shaded = (parts: Part[], h: number, root: number, tip: number, extra?: (b: Builder) => void): Baked => {
  const b = new Builder(), c = (hex: number, k: number): number => ((hex >> (16 - k * 8)) & 255) / 255;
  b.shade = (_x, y, _z, _a, _b, _c, rgb) => { const t = sat(y / h); for (let k = 0; k < 3; k++) rgb[k] = lerp(c(root, k), c(tip, k), Math.pow(t, 0.8)); };
  for (const p of parts) b.add(p, surf(0xffffff, L.PLAIN, 0.85)); b.shade = null; extra?.(b); const k = b.bake();
  // blades take light as the ground does, so tufts melt into the turf and only their tips stand out
  for (let v = 0; v < k.n; v++) { const x = k.pos[v * 3], z = k.pos[v * 3 + 2], l = Math.hypot(x * 1.4, 1, z * 1.4); k.nrm[v * 4] = (x * 1.4 / l) * 32767; k.nrm[v * 4 + 1] = 32767 / l; k.nrm[v * 4 + 2] = (z * 1.4 / l) * 32767; k.tint[v * 4 + 3] = 255 * lerp(0.42, 1, sat(k.pos[v * 3 + 1] / (h * 0.6))); }
  return k;
};
const grassTuft = (n: number): Baked => shaded(blades(n, 0.12, 0.3, 0.0105, 0.12, 0.62, 5), 0.28, 0x343a26, 0x8f9670);
const asphodel = (): Baked => shaded(blades(5, 0.1, 0.2, 0.012, 0.05, 0.9, 9), 0.4, 0x323a28, 0x7d8a60, b => {
  const stem = blades(3, 0.34, 0.5, 0.005, 0.05, 0.24, 17); for (const p of stem) b.add(p, surf(0x6d7a52, L.PLAIN, 0.8));
  for (const [i, p] of stem.entries()) { const e = p.p.length - 6, x = p.p[e], y = p.p[e + 1], z = p.p[e + 2]; for (let j = 0; j < 5; j++) { const a = j * 2.4 + i, d = 0.012 + j * 0.004, q = new Part(), s = 0.013 + hash(i, j, 3) * 0.007, cy = y - j * 0.026; for (const [u, v] of [[-1, -0.6], [1, -0.6], [0, 1.1]]) q.vert(x + Math.cos(a) * d + Math.cos(a + u * 1.2) * s, cy + v * s, z + Math.sin(a) * d + Math.sin(a + u * 1.2) * s, 0, 0); q.tri(0, 1, 2); b.add(q, surf(0xd4dccb, L.PLAIN, 0.75, 0, 0.012)); } }
});
const reeds = (n: number): Baked => shaded(blades(n, 0.75, 1.55, 0.016, 0.3, 0.36, 23, 3), 1.4, 0x20281f, 0x8d8a5e);

export class Growth {
  private readonly mats: UberMaterial[] = []; private readonly sets: { m: InstancedMesh; x: number; z: number; r: number; full: number; z0: number; z1: number }[] = [];
  private readonly geos: BufferGeometry[] = [];
  constructor(scene: Scene, G: Globals, q: Quality) {
    const mat = createUber(G, 'sway', q); this.mats.push(mat);
    const yard: number[][] = [], bloom: number[][] = [], reed: number[][] = [], f = FLOORS.find(r => r.id === 'adro')!, want = q === 'alta' ? 2600 : q === 'media' ? 1500 : 520, clear = (x: number, z: number, m: number): boolean => PROPS.every(p => Math.hypot(p.x - x, p.z - z) > p.r + m) && BELLS.every(b => Math.hypot(b.x - x, b.z - z) > 1.25);
    for (let i = 0; yard.length < want && i < want * 6; i++) {
      const x = lerp(f.x0 + 0.35, f.x1 - 0.35, hash(i, 1, 71)), z = lerp(f.z0 + 0.4, f.z1 - 0.35, hash(i, 2, 71)), d = pathDist(x, z); if (d < 0.12) continue;
      const edge = Math.min(x - f.x0, f.x1 - x, f.z1 - z), n = fbm3(x * 0.24, 3.1, z * 0.24, 3) + smooth(2.4, 0.3, edge) * 0.4 + smooth(1.6, 0.2, d) * 0.12; if (hash(i, 3, 71) > smooth(-0.16, 0.34, n) * 0.96 + 0.03 || !clear(x, z, 0.02)) continue;
      const k = 0.7 + hash(i, 4, 71) * 0.65 + smooth(0, 0.5, n) * 0.45; (hash(i, 5, 71) < 0.055 && n > 0.02 ? bloom : yard).push([x, -0.055, z, hash(i, 6, 71) * TAU, k]);
    }
    const wet = FLOORS.filter(r => r.area === 'necropole' && r.y0 === r.y1 && r.id !== 'portao1'), some = q === 'alta' ? 150 : q === 'media' ? 100 : 40;
    for (let i = 0; reed.length < some && i < 4000; i++) {
      const r = wet[i % wet.length], side = Math.floor(hash(i, 1, 83) * 4), t = hash(i, 2, 83), o = 0.35 + hash(i, 3, 83) * 0.7, x = side === 0 ? r.x0 + o : side === 1 ? r.x1 - o : lerp(r.x0 + 0.5, r.x1 - 0.5, t), z = side === 2 ? r.z0 + o : side === 3 ? r.z1 - o : lerp(r.z0 + 0.5, r.z1 - 0.5, t);
      if (Math.abs(x) < 6.2 || hash(Math.floor(x / 3.1), Math.floor(z / 3.1), 85) < 0.52 || !clear(x, z, 0.25) || PICKUPS.some(p => Math.hypot(p.x - x, p.z - z) < 1.8)) continue; if (FLOORS.some(w => w !== r && x > w.x0 - 1.3 && x < w.x1 + 1.3 && z > w.z0 - 1.3 && z < w.z1 + 1.3)) continue; reed.push([x, -2.02, z, hash(i, 6, 83) * TAU, 0.7 + hash(i, 7, 83) * 0.5]);
    }
    const n = q === 'alta' ? 7 : q === 'media' ? 6 : 5;
    // sown in square beds, so whatever lies behind the viewer costs nothing
    const bed = q === 'baixa' ? 18 : 12;
    for (const [baked, all, z0, z1] of [[grassTuft(n), yard, -40, 60], [asphodel(), bloom, -34, 60], [reeds(q === 'baixa' ? 5 : 8), reed, -146, -8]] as [Baked, number[][], number, number][]) {
      const geo = toGeometry(baked), size = all === yard ? bed : 40, beds = new Map<string, number[][]>(); this.geos.push(geo);
      for (const s of all) { const key = `${Math.floor((s[0] + 18) / size)},${Math.floor((s[2] + 18) / size)}`; if (!beds.has(key)) beds.set(key, []); beds.get(key)!.push(s); }
      for (const at of beds.values()) {
        const m = new InstancedMesh(geo, mat, at.length); at.forEach(([x, y, z, a, k], i) => { const c = Math.cos(a) * k, s = Math.sin(a) * k; m.setMatrixAt(i, M.set(c, 0, s, x, 0, k, 0, y, -s, 0, c, z, 0, 0, 0, 1)); });
        m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.computeBoundingSphere(); scene.add(m); const b = m.boundingSphere!; this.sets.push({ m, x: b.center.x, z: b.center.z, r: b.radius, full: at.length, z0, z1 });
      }
    }
  }
  get sample(): Mesh | undefined { return this.sets[0]?.m; }
  /** Beds thin out with distance: the tufts of a bed are in random order, so any first part of them is evenly spread. */
  update(cx: number, cz: number): void { for (const s of this.sets) { s.m.visible = cz > s.z0 && cz < s.z1; if (s.m.visible) s.m.count = Math.ceil(s.full * lerp(1, 0.4, smooth(6, 26, Math.hypot(cx - s.x, cz - s.z) - s.r))); } }
  dispose(): void { for (const s of this.sets) { s.m.removeFromParent(); s.m.dispose(); } for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); }
}
const M = new Matrix4();
