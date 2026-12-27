import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { clamp, hash, lerp, rng, sat, smooth } from './math';

/** One 16-layer array texture feeds every material. RG = normal xy, B = albedo/cavity multiplier (0.5 neutral), A = roughness offset (0.5 neutral).
 *  Layer 15 is four independent noises for shaders. Everything tiles. */
type Field = Float32Array;

function valueTile(N: number, period: number, seed: number): Field {
  const lat = new Float32Array(period * period), r = rng(seed * 7919 + period);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  const out = new Float32Array(N * N), s = period / N;
  const xi = new Int32Array(N), xj = new Int32Array(N), xw = new Float32Array(N);
  for (let x = 0; x < N; x++) { const f = x * s, i = Math.floor(f), t = f - i; xi[x] = i % period; xj[x] = (i + 1) % period; xw[x] = t * t * t * (t * (t * 6 - 15) + 10); }
  for (let y = 0; y < N; y++) {
    const a = xi[y] * period, b = xj[y] * period, w = xw[y];
    for (let x = 0; x < N; x++) {
      const i = xi[x], j = xj[x], u = xw[x];
      const p = lat[a + i] + (lat[a + j] - lat[a + i]) * u, q = lat[b + i] + (lat[b + j] - lat[b + i]) * u;
      out[y * N + x] = p + (q - p) * w;
    }
  }
  return out;
}
function fbmTile(N: number, period: number, oct: number, seed: number, gain = 0.5): Field {
  const out = new Float32Array(N * N);
  let a = 1, sum = 0;
  for (let o = 0; o < oct && period <= N; o++, period *= 2, a *= gain) {
    const v = valueTile(N, period, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += v[i] * a;
    sum += a;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/** Returns [distance to nearest, distance to second minus nearest, cell id 0..1]. */
function voronoiTile(N: number, cells: number, seed: number, jitter = 0.9): [Field, Field, Field] {
  const f1 = new Float32Array(N * N), gap = new Float32Array(N * N), id = new Float32Array(N * N), s = cells / N;
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) { px[y * cells + x] = 0.5 + (hash(x, y, seed) - 0.5) * jitter; py[y * cells + x] = 0.5 + (hash(x, y, seed + 71) - 0.5) * jitter; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x * s, fy = y * s, cx = Math.floor(fx), cy = Math.floor(fy);
    let a = 9, b = 9, k = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const qx = (cx + i + cells) % cells, qy = (cy + j + cells) % cells, q = qy * cells + qx;
      const dx = cx + i + px[q] - fx, dy = cy + j + py[q] - fy, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; k = q; } else if (d < b) b = d;
    }
    const o = y * N + x;
    f1[o] = Math.sqrt(a); gap[o] = Math.sqrt(b) - f1[o]; id[o] = hash(k, seed, 5);
  }
  return [f1, gap, id];
}

interface LayerOut { h: Field; c: Field; r: Field; k: number }

export function buildDetailPixels(N: number): Uint8Array {
  const n2 = N * N, data = new Uint8Array(n2 * 16 * 4);
  const F = () => new Float32Array(n2);
  const A = fbmTile(N, 4, 6, 11), B = fbmTile(N, 8, 5, 23), C = fbmTile(N, 32, 4, 37), G = fbmTile(N, 64, 3, 41, 0.7);
  const at = (f: Field, x: number, y: number) => f[((y % N + N) % N) * N + ((x % N + N) % N)];
  const make = (fn: (x: number, y: number, i: number, out: [number, number, number]) => void, k: number): LayerOut => {
    const o: LayerOut = { h: F(), c: F(), r: F(), k }, t: [number, number, number] = [0, 0.5, 0.5];
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { t[0] = 0.5; t[1] = 0.5; t[2] = 0.5; fn(x, y, i, t); o.h[i] = t[0]; o.c[i] = t[1]; o.r[i] = t[2]; }
    return o;
  };
  const layers: LayerOut[] = [];
  // 0 plain: soft grain
  layers[0] = make((x, y, i, o) => { const v = A[i] * 0.6 + G[i] * 0.4; o[0] = v; o[1] = 0.38 + v * 0.24; o[2] = 0.5 + (B[i] - 0.5) * 0.5; }, 1);
  // 1 coursed masonry: 4 courses of uneven blocks
  {
    const courses = 4, edge: number[][] = [];
    for (let c = 0; c < courses; c++) {
      const r = rng(97 + c * 31), cuts = [r() * 0.12]; let p = cuts[0];
      while (p < 0.8 + cuts[0]) { p += 0.2 + r() * 0.17; cuts.push(p); }
      cuts[cuts.length - 1] = 1 + cuts[0]; edge.push(cuts);
    }
    layers[1] = make((x, y, i, o) => {
      const wob = (B[i] - 0.5) * 0.022, u = x / N + wob, v = y / N + (at(B, x + 90, y + 40) - 0.5) * 0.018;
      const vv = (((v % 1) + 1) % 1) * courses, c = Math.floor(vv), fy = vv - c, e = edge[c], uu = u < e[0] ? u + 1 : u;
      let k = 0; while (k < e.length - 2 && uu >= e[k + 1]) k++;
      const dx = Math.min(uu - e[k], e[k + 1] - uu), dy = Math.min(fy, 1 - fy) / courses, d = Math.min(dx, dy);
      const id = hash(c, k, 3), body = smooth(0.004, 0.03, d + (C[i] - 0.5) * 0.012);
      const tilt = (fy - 0.5) * (hash(c, k, 9) - 0.5) * 0.35;
      o[0] = body * (0.72 + id * 0.18 + tilt) + (A[i] - 0.5) * 0.35 * body + (C[i] - 0.5) * 0.14;
      o[1] = lerp(0.2, 0.34 + id * 0.2 + (A[i] - 0.5) * 0.3 + (C[i] - 0.5) * 0.12, body);
      o[2] = lerp(0.72, 0.46 + (B[i] - 0.5) * 0.4, body);
    }, 3.2);
  }
  // 2 old paving: cracked irregular flags
  {
    const [, gap, id] = voronoiTile(N, 5, 7, 0.75), [, crack] = voronoiTile(N, 9, 19, 1);
    layers[2] = make((x, y, i, o) => {
      const xx = Math.round(x + (A[i] - 0.5) * N * 0.05), yy = Math.round(y + (B[i] - 0.5) * N * 0.05), j = ((yy % N + N) % N) * N + ((xx % N + N) % N);
      const body = smooth(0.02, 0.13, gap[j] + (C[i] - 0.5) * 0.05), broken = id[j] > 0.62 ? smooth(0.0, 0.035, crack[j]) : 1;
      o[0] = body * (0.62 + id[j] * 0.22) * (0.55 + broken * 0.45) + (C[i] - 0.5) * 0.16 + (A[i] - 0.5) * 0.12;
      o[1] = lerp(0.17, (0.36 + id[j] * 0.18 + (B[i] - 0.5) * 0.22) * (0.7 + 0.3 * broken), body);
      o[2] = lerp(0.62, 0.4 + (A[i] - 0.5) * 0.7, body);
    }, 3.6);
  }
  // 3 rough rock
  layers[3] = make((x, y, i, o) => { const r = 1 - Math.abs(A[i] * 2 - 1), q = 1 - Math.abs(B[i] * 2 - 1); o[0] = r * 0.55 + q * 0.3 + C[i] * 0.2; o[1] = 0.26 + o[0] * 0.34; o[2] = 0.45 + (B[i] - 0.5) * 0.4; }, 4);
  // 4 planks, grain along v
  {
    const g1 = F(), S = 4;
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const b = Math.floor((x / N) * S), w = at(A, x, (y >> 2) + b * 57) * 30; g1[i] = 0.5 + 0.5 * Math.sin((x / N) * 150 + w + hash(b, 2) * 40) * 0.6 + (at(G, x, (y >> 4) + b * 91) - 0.5) * 0.8; }
    layers[4] = make((x, y, i, o) => {
      const p = (x / N) * S, b = Math.floor(p), f = p - b, d = Math.min(f, 1 - f), gap = smooth(0.0, 0.045, d), id = hash(b, 77);
      o[0] = gap * (0.7 + id * 0.12) + (g1[i] - 0.5) * 0.24; o[1] = lerp(0.14, 0.34 + id * 0.16 + (g1[i] - 0.5) * 0.24 + (B[i] - 0.5) * 0.16, gap); o[2] = 0.5 + (g1[i] - 0.5) * 0.2;
    }, 2.6);
  }
  // 5 beaten metal with tarnish mask in colour
  {
    const [d1] = voronoiTile(N, 14, 31, 1), scr = F(), r = rng(515);
    for (let k = 0; k < 130; k++) { let x = r() * N, y = r() * N; const a = r() * 6.283, l = N * (0.03 + r() * 0.15), dx = Math.cos(a), dy = Math.sin(a), w = 0.3 + r() * 0.7; for (let s = 0; s < l; s++) { scr[(((y | 0) % N + N) % N) * N + (((x | 0) % N + N) % N)] = w * Math.sin((s / l) * 3.14); x += dx; y += dy; } }
    layers[5] = make((x, y, i, o) => { const t = smooth(0.42, 0.68, A[i]); o[0] = 0.5 + d1[i] * 0.35 + (C[i] - 0.5) * 0.12 - scr[i] * 0.28; o[1] = 0.58 - t * 0.26 + (B[i] - 0.5) * 0.16 + scr[i] * 0.14; o[2] = 0.42 + t * 0.36 + (C[i] - 0.5) * 0.2 - scr[i] * 0.1; }, 1.5);
  }
  // 6 woven cloth
  {
    const th = 72;
    layers[6] = make((x, y, i, o) => {
      const u = (x / N) * th, v = (y / N) * th, cu = Math.floor(u), cv = Math.floor(v), over = (cu + cv) & 1;
      const pu = Math.sin((u - cu) * Math.PI), pv = Math.sin((v - cv) * Math.PI), w = over ? pu * (0.6 + 0.4 * pv) : pv * (0.6 + 0.4 * pu);
      const slub = hash(over ? cu : cv, over ? 1 : 2) * 0.35 + 0.65;
      o[0] = w * slub * 0.16 + A[i] * 1.05; o[1] = 0.4 + w * slub * 0.07 + (A[i] - 0.5) * 0.4 + (hash(cu, over, 4) - 0.5) * 0.05; o[2] = 0.56 + (B[i] - 0.5) * 0.2;
    }, 2.2);
  }
  // 7 bark / twisted fibres along v
  layers[7] = make((x, y, i, o) => { const w = at(A, x, y >> 1) * N * 0.3, s = at(C, Math.round(x * 2 + w), y >> 3), t = at(B, Math.round(x + w * 0.5), y >> 2), r = 1 - Math.abs(t * 2 - 1); o[0] = r * 0.7 + s * 0.4; o[1] = 0.2 + r * 0.26 + s * 0.16; o[2] = 0.58; }, 4);
  // 8 chequered marble
  layers[8] = make((x, y, i, o) => {
    const u = (x / N) * 4, v = (y / N) * 4, cu = Math.floor(u), cv = Math.floor(v), fu = u - cu, fv = v - cv, d = Math.min(fu, 1 - fu, fv, 1 - fv);
    const id = hash(cu, cv, 8), dark = (cu + cv) & 1, chip = smooth(0.0, 0.05, d + (C[i] - 0.5) * 0.05), vein = smooth(0.035, 0, Math.abs(at(A, x + cu * 97, y + cv * 61) - 0.5)) * 0.6;
    o[0] = chip * (0.8 + id * 0.12) + (C[i] - 0.5) * 0.03 + (id - 0.5) * (fu - 0.5) * 0.3; o[1] = lerp(0.15, dark ? 0.27 + vein * 0.12 + (id - 0.5) * 0.05 : 0.45 - vein * 0.13 + (id - 0.5) * 0.1, chip); o[2] = lerp(0.75, 0.36 + (B[i] - 0.5) * 0.6, chip);
  }, 2);
  // 9 leather
  {
    const [f, gap] = voronoiTile(N, 26, 43, 1);
    layers[9] = make((x, y, i, o) => { const c = smooth(0, 0.35, gap[i]); o[0] = c * 0.4 + A[i] * 0.6 - f[i] * 0.1; o[1] = 0.34 + c * 0.12 + (A[i] - 0.5) * 0.3; o[2] = 0.46 + (B[i] - 0.5) * 0.4; }, 1.8);
  }
  // 10 mail
  layers[10] = make((x, y, i, o) => {
    const K = 14, v = (y / N) * K, row = Math.floor(v), u = (x / N) * K + (row & 1) * 0.5, fu = u - Math.floor(u) - 0.5, fv = v - row - 0.5;
    const d = Math.abs(Math.hypot(fu, fv * 0.95) - 0.36), ringH = smooth(0.17, 0.02, d); o[0] = ringH * (0.7 + fu * 0.35); o[1] = lerp(0.12, 0.6, ringH); o[2] = 0.5;
  }, 3);
  // 11 wet earth with stones
  {
    const [f, gap, id] = voronoiTile(N, 16, 61, 1);
    layers[11] = make((x, y, i, o) => { const st = id[i] > 0.66 ? smooth(0.42, 0.2, f[i]) * smooth(0, 0.1, gap[i]) : 0; o[0] = A[i] * 0.7 + C[i] * 0.3 + st * 0.35; o[1] = 0.24 + A[i] * 0.22 + C[i] * 0.12 + st * (0.12 + id[i] * 0.1); o[2] = 0.38 + B[i] * 0.4 - st * 0.1; }, 3.4);
  }
  // 12 stacked skulls
  layers[12] = make((x, y, i, o) => {
    const K = 5, v = (y / N) * K, row = Math.floor(v), u = (x / N) * K + (row & 1) * 0.5, cu = Math.floor(u) % K, sx = (u - Math.floor(u) - 0.5) + (hash(cu, row, 1) - 0.5) * 0.08, sy = v - row - 0.52, turn = (hash(cu, row, 2) - 0.5) * 0.24;
    const dome = Math.sqrt(Math.max(0, 1 - (sx * sx) / 0.21 - (sy * sy) / 0.23)), ex = Math.abs(sx - turn) - 0.17, eye = smooth(0.13, 0.07, Math.hypot(ex, sy + 0.02)), nose = smooth(0.07, 0.03, Math.hypot((sx - turn) * 1.4, sy + 0.2)), jaw = smooth(-0.3, -0.36, sy) * smooth(0.24, 0.2, Math.abs(sx - turn)) * (0.5 + 0.5 * Math.sin((sx - turn) * 90));
    o[0] = dome * (1 - eye * 0.75 - nose * 0.6) - jaw * 0.1 + (C[i] - 0.5) * 0.08; o[1] = (0.1 + 0.42 * smooth(0, 0.55, dome)) * (1 - eye * 0.86) * (1 - nose * 0.7) + (B[i] - 0.5) * 0.14; o[2] = 0.55;
  }, 5);
  // 13 worked plate: fine brushed grain and pitting
  layers[13] = make((x, y, i, o) => { const s = at(G, x, y >> 4), p = smooth(0.66, 0.74, C[i]); o[0] = 0.6 + (s - 0.5) * 0.18 - p * 0.3 + (A[i] - 0.5) * 0.3; o[1] = 0.5 + (s - 0.5) * 0.12 - p * 0.18 + (A[i] - 0.5) * 0.22; o[2] = 0.45 + (s - 0.5) * 0.25 + p * 0.3 + (B[i] - 0.5) * 0.3; }, 1);
  // 14 matted grass and moss
  layers[14] = make((x, y, i, o) => { const s = at(G, x + Math.round(A[i] * 60), y >> 2), t = at(G, x >> 2, y + Math.round(B[i] * 60)); o[0] = Math.max(s, t) * 0.7 + A[i] * 0.5; o[1] = 0.2 + Math.max(s, t) * 0.28 + (A[i] - 0.5) * 0.24; o[2] = 0.6; }, 3);

  for (let l = 0; l < 15; l++) {
    const { h, c, r, k } = layers[l], s = k * (N / 512);
    for (let y = 0, i = 0; y < N; y++) {
      const yu = ((y + 1) % N) * N, yd = ((y + N - 1) % N) * N;
      for (let x = 0; x < N; x++, i++) {
        const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * s * 1.6, dy = (h[yu + x] - h[yd + x]) * s * 1.6, q = 1 / Math.sqrt(1 + dx * dx + dy * dy), o = (l * n2 + i) * 4;
        data[o] = 127.5 - dx * q * 127; data[o + 1] = 127.5 - dy * q * 127; data[o + 2] = clamp(c[i], 0, 1) * 255; data[o + 3] = clamp(r[i], 0, 1) * 255;
      }
    }
  }
  const D = fbmTile(N, 8, 5, 101), E = fbmTile(N, 4, 6, 113), H = fbmTile(N, 16, 4, 127), [vf] = voronoiTile(N, 12, 131, 1);
  const wide = (v: number) => sat((v - 0.5) * 1.9 + 0.5);
  for (let i = 0; i < n2; i++) { const o = (15 * n2 + i) * 4; data[o] = wide(D[i]) * 255; data[o + 1] = wide(E[i]) * 255; data[o + 2] = wide(H[i]) * 255; data[o + 3] = sat(vf[i]) * 255; }
  return data;
}

export function createDetailTexture(size: number, anisotropy: number): DataArrayTexture {
  const t = new DataArrayTexture(buildDetailPixels(size) as Uint8Array<ArrayBuffer>, size, size, 16);
  t.format = RGBAFormat; t.type = UnsignedByteType;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
  t.generateMipmaps = true; t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
