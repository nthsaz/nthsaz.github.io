import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import type { Baked } from './sculpt';
import { sat } from './math';

/** Baked soft shadowing: the model is voxelised once and every vertex looks around for nearby solid cells.
 *  `ground` treats everything below y = 0 as solid. Result goes to the alpha of the tint. */
export function bakeAO(b: Baked, o: { cells?: number; strength?: number; ground?: boolean; reach?: number; mask?: Uint8Array } = {}): Baked {
  const { cells = 52, strength = 1, ground = false } = o;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], P = b.pos;
  for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / cells || 1;
  for (let k = 0; k < 3; k++) lo[k] -= size * 2;
  const nx = Math.ceil((hi[0] - lo[0]) / size) + 3, ny = Math.ceil((hi[1] - lo[1]) / size) + 3, nz = Math.ceil((hi[2] - lo[2]) / size) + 3;
  const vox = new Uint8Array(nx * ny * nz), I = b.idx, inv = 1 / size;
  const mark = (x: number, y: number, z: number) => { vox[(((z - lo[2]) * inv) | 0) * nx * ny + (((y - lo[1]) * inv) | 0) * nx + (((x - lo[0]) * inv) | 0)] = 1; };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, c = I[t + 1] * 3, d = I[t + 2] * 3;
    const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const n = Math.min(96, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) * inv * 1.5) + 1);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const s = i / n, q = j / n; mark(P[a] + ux * s + vx * q, P[a + 1] + uy * s + vy * q, P[a + 2] + uz * s + vz * q); }
  }
  const DIRS: number[] = [], ND = 22;
  for (let k = 0; k < ND; k++) { const y = 1 - (2 * k + 1) / ND, r = Math.sqrt(1 - y * y), a = k * 2.399963; DIRS.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  const steps = [1.7, 2.8, 4.2, 6.2, 9], fall = [1, 0.92, 0.74, 0.5, 0.26], reach = o.reach ?? 1;
  for (let v = 0; v < b.n; v++) {
    if (o.mask && !o.mask[v]) continue;
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], ax = b.nrm[v * 4] / 32767, ay = b.nrm[v * 4 + 1] / 32767, az = b.nrm[v * 4 + 2] / 32767;
    let occ = 0, tot = 0;
    for (let k = 0; k < ND; k++) {
      const dx = DIRS[k * 3], dy = DIRS[k * 3 + 1], dz = DIRS[k * 3 + 2], c = dx * ax + dy * ay + dz * az;
      if (c < 0.12) continue;
      tot += c;
      for (let s = 0; s < 5; s++) {
        const l = steps[s] * size * reach, qx = x + dx * l + ax * size * 0.6, qy = y + dy * l + ay * size * 0.6, qz = z + dz * l + az * size * 0.6;
        if (ground && qy < 0) { occ += c * fall[s] * 0.8; break; }
        const ix = ((qx - lo[0]) * inv) | 0, iy = ((qy - lo[1]) * inv) | 0, iz = ((qz - lo[2]) * inv) | 0;
        if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) break;
        if (vox[iz * nx * ny + iy * nx + ix]) { occ += c * fall[s]; break; }
      }
    }
    const open = 1 - (tot > 0 ? occ / tot : 0);
    b.tint[v * 4 + 3] *= sat(1 - strength + strength * Math.pow(sat(open * 1.18), 1.15));
  }
  return b;
}

export function toGeometry(b: Baked): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new BufferAttribute(b.nrm, 4, true));
  g.setAttribute('uv', new BufferAttribute(b.uv, 2));
  g.setAttribute('aTint', new BufferAttribute(b.tint, 4, true));
  g.setAttribute('aSurf', new BufferAttribute(b.surf, 4, true));
  if (b.si && b.sw) { g.setAttribute('skinIndex', new BufferAttribute(b.si, 4)); g.setAttribute('skinWeight', new BufferAttribute(b.sw, 4, true)); }
  g.setIndex(new BufferAttribute(b.n > 65535 ? b.idx : Uint16Array.from(b.idx), 1));
  const c = new Vector3();
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < b.pos.length; i++) { const k = i % 3, v = b.pos[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  c.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  g.boundingSphere = new Sphere(c, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
  return g;
}
