import { L, type V3, cone, curve, ellipsoid, lathe, loft, sheet, surf, torus, tube } from '../core/sculpt';
import { TAU, fbm3, hash, lerp, sat, smooth } from '../core/math';
import { DARK, type Model, addLined, arms, band, cape, handBell, newModel, pair, skirt, torn, torsoBind, torsoPart } from './anatomy';
import { frontCloth } from './coveiro';
import { WAX, candle } from './foes';
import { B, auto, clothBind, clothRest, human, makeRig, onBone } from './rig';

/** Inês: three metres of black gown and white veil under a wheel of candles.
 *  Phase 2: the veil has burnt off a cracked porcelain face, the wheel doubles and catches fire. */
export const ABADESSA_DIMS = { ...human(), u: 1.55, thigh: 0.86, shin: 0.82, ankle: 0.14, hipX: 0.13, pelvis: 0.05, spine: 0.22, chest: 0.3, neck: 0.42, head: 0.17, shX: 0.27, shY: 0.29, upper: 0.52, fore: 0.5, hand: 0.13 };

export function buildAbadessa(phase: number): Model {
  const m = newModel(makeRig(ABADESSA_DIMS), 3.1), r = m.rig, d = r.d, b = m.b, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], ny = r.joint[B.NECK][1], hd = r.joint[B.HEAD][1], U = d.u, burnt = phase > 1;
  const gown = surf(0x2a2836, L.CLOTH, 0.88), gownIn = surf(burnt ? 0x5a1c0c : 0x121019, L.CLOTH, 1), white = surf(0xb9b2a4, L.CLOTH, 0.9), whiteIn = surf(0x6f6a62, L.CLOTH, 1), gold = surf(0xc09046, L.METAL, 0.3, 1), porc = surf(0xe6ded0, L.PLAIN, 0.22), skin = surf(0xb9ab9b, L.LEATHER, 0.6), ember = surf(0xff6a22, L.PLAIN, 0.6, 0, 0.8), stole = surf(0x7d6130, L.CLOTH, 0.7);
  if (burnt) b.shade = (x, y, z, _a, _b, _c, rgb) => { const g = smooth(1.15, 0.1, y + fbm3(x * 3, y * 3, z * 3, 2) * 0.7); if (rgb[2] > rgb[0]) { for (let k = 0; k < 3; k++) rgb[k] = lerp(rgb[k], [0.75, 0.2, 0.06][k], g * g); rgb[3] = 0.55 * Math.pow(smooth(0.62, -0.05, y + fbm3(x * 6, y * 4, z * 6, 2) * 0.45), 2); } };
  // slim body under the cloth
  b.add(torsoPart(r, { hips: [0.094, 0.078], waist: [0.09, 0.075], ribs: [0.112, 0.088], chest: [0.126, 0.09], neck: 0.043 }, 1, 22), gown, { bind: torsoBind(r) });
  pair(m, loft([{ y: 0.06, x: d.hipX, rx: 0.05 }, { y: 0.5, x: d.hipX, rx: 0.075 }, { y: 0.98, x: d.hipX, rx: 0.08 }, { y: 1.8, x: d.hipX * 0.55, rx: 0.055 }], 8, 1), gownIn, l => ({ bind: auto(r, l ? [B.THIGH_L, B.SHIN_L] : [B.THIGH_R, B.SHIN_R], 6) }));
  pair(m, ellipsoid(0.055, 0.04, 0.15, 10, 6).move(d.hipX, 0.045, -0.08), gown, l => ({ bind: l ? B.FOOT_L : B.FOOT_R }));
  // gown: bodice flows straight into a bell skirt with a long train
  skirt(m, { name: 'gown', top: py + 0.2, bottom: 0.03, r0: [0.152, 0.13], r1: [0.6, 0.56], s: gown, lining: gownIn, cols: 12, rows: 6, folds: { n: 9, amp: 0.13, seed: 3 }, torn: burnt ? 0.24 : 0.05, seed: 7, nu: 70, nv: 18, train: 0.16, bell: 1.5, stiff: 0.16, thick: 0.016 });
  // over-gown panel (scapular) front and back in white, with a gold border
  for (const back of [false, true]) {
    cape(m, { name: back ? 'scapB' : 'scapF', w0: 0.105, w1: 0.2, top: cy + 0.16, bottom: burnt ? 1.0 : 0.62, z: back ? 0.16 : 0, curve: 0.35, s: white, lining: whiteIn, cols: 3, rows: 7, folds: { n: 2, amp: 0.07, seed: 9 }, torn: burnt ? 0.5 : 0.04, seed: back ? 3 : 8, nu: 10, nv: 18, flare: 0.17, parent: B.CHEST, stiff: 0.12 });
    if (!back) frontCloth(m, 0.15);
  }
  b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: py + 0.19 + 0.02 * Math.cos(k), rx: 0.165, rz: 0.145 })), 0.06, 0.014, 34), stole, { bind: torsoBind(r) });
  // rosary of little bells falling from the belt
  const bead = curve([[-0.13, py + 0.18, -0.12], [-0.17, py - 0.15, -0.2], [-0.12, py - 0.45, -0.26], [-0.05, py - 0.2, -0.24], [-0.03, py + 0.17, -0.165]], 26);
  bead.forEach((p, i) => b.add(i % 6 === 3 ? handBell(0.026, 9).move(p[0], p[1], p[2]) : ellipsoid(0.013, 0.013, 0.013, 7, 5).move(p[0], p[1], p[2]), i % 6 === 3 ? gold : DARK, { bind: B.PELVIS }));
  // thin arms, wide hanging sleeves that behave like cloth
  arms(m, { sleeve: gown, glove: skin, k: 0.8, puff: 1.05, foreK: 0.92 });
  for (const l of [false, true]) {
    const fb = l ? B.FORE_L : B.FORE_R, cols = 6, rows = 3, top = (q: number, v: number): V3 => { const a = -q * TAU, rr = lerp(0.062, 0.115, v); return [Math.sin(a) * rr, lerp(0.02, -0.44, v), Math.cos(a) * rr + (Math.cos(a) > 0 ? Math.cos(a) * v * v * 0.36 : 0)]; };
    const place = (p: V3): V3 => { const j = r.joint[B.FORE_R], [x, y, z] = r.axes[B.FORE_R], o: V3 = [0, 1, 2].map(k => j[k] + x[k] * p[0] + y[k] * p[1] + z[k] * p[2]) as V3; return l ? [-o[0], o[1], o[2]] : o; };
    const c = { name: l ? 'slvL' : 'slvR', cols, rows, closed: true, parent: new Array(cols).fill(fb), rest: clothRest(cols, rows, true, (q, v) => place(top(q, v))), stiff: 0.35, drag: 0.04, grav: 1, wind: 0.8, bone: m.bones };
    m.bones += cols * rows; m.cloths.push(c);
    const p = sheet(20, 7, (q, v) => { const t = top(q, v), f = 1 + Math.sin(q * TAU * 6) * 0.05 * v; return [t[0] * f, t[1], t[2] * f]; }, 0.013, { closedU: true });
    const pl = onBone(r, B.FORE_R, p); if (l) pl.mirrorX();
    addLined(m, pl, gown, l ? stole : stole, clothBind(c, fb));
  }
  b.add(torus(0.075, 0.013, 24, 7).move(0, ny + 0.035, 0.005), gold, { bind: B.NECK });
  // shoulders: starched white yoke
  const yoke = sheet(40, 7, (q, v) => { const a = -q * TAU, c = Math.sin(a), z = Math.cos(a), t = Math.pow(v, 0.8), f = 1 + Math.cos(a * 14) * 0.014 * v; return [c * lerp(0.076, 0.325, t) * f, ny + 0.055 - 0.02 * v - Math.pow(v, 2.2) * 0.135 - 0.02 * Math.abs(c) * v, z * lerp(0.074, 0.215, t) * f + 0.01]; }, 0.014, { closedU: true });
  addLined(m, yoke, white, whiteIn, auto(r, [B.CHEST, B.NECK, B.CLAV_R, B.CLAV_L], 3));
  const H = hd + 0.1;
  // wimple hugging the skull
  b.add(sheet(24, 12, (q, v) => { const a = -q * TAU, c = Math.sin(a), z = Math.cos(a), e = lerp(1.5, -1.1, v), rr = Math.max(0.02, Math.cos(e * 0.9)), f = sat(-z), hole = smooth(0.62, 0.95, f) * smooth(0.98, 0.5, Math.abs(e + 0.1)); return [c * 0.124 * rr * (v > 0.85 ? 1.1 : 1), Math.sin(e) * 0.172, z * 0.142 * rr + hole * 0.05]; }, 0.012, { closedU: true }).move(0, H, 0), white, { bind: auto(r, [B.HEAD, B.NECK], 6) });
  if (!burnt) {
    b.add(ellipsoid(0.085, 0.13, 0.09, 14, 10).move(0, H - 0.005, -0.045), DARK, { bind: B.HEAD, ao: 0.4 });
    for (const s of [-1, 1]) b.add(ellipsoid(0.014, 0.009, 0.006, 8, 5).move(s * 0.036, H + 0.018, -0.133), surf(0xffd9a0, L.PLAIN, 0.4, 0, 0.4), { bind: B.HEAD });
    // veil: a long sheet draped over the head, face included
    const cols = 10, rows = 6, vf = (q: number, v: number, det: boolean): V3 => { const a = -q * TAU + Math.PI, c = Math.sin(a), z = Math.cos(a), front = sat(-z), e = Math.min(1, v * 3.2), drop = Math.max(0, v - 0.31) / 0.69, len = lerp(1.35, 0.72, smooth(0.1, 0.9, front)) * (det ? 1 - torn(5, q, 0.12) : 1), rr = e < 1 ? Math.sin(e * 1.35 + 0.03) * 0.175 : 0.171 + drop * lerp(0.2, 0.06, front); const f = det ? 1 + Math.sin(a * 9 + v * 3) * 0.05 * smooth(0.2, 0.8, v) : 1; const wide = smooth(0.12, 0.5, drop); return [c * rr * f * lerp(1, 1.85, wide), H + 0.2 - (1 - Math.cos(e * 1.45)) * 0.17 - drop * len, z * rr * f * (z > 0 ? lerp(1.15, 1.35, wide) : lerp(0.98, 1.3, wide)) + 0.004]; };
    const c = { name: 'veil', cols, rows, closed: true, parent: new Array(cols).fill(B.HEAD), rest: clothRest(cols, rows, true, (q, v) => vf(q, v, false)), stiff: 0.17, drag: 0.06, grav: 0.5, wind: 1.3, bone: m.bones, hold: 2, low: B.CHEST };
    m.bones += cols * rows; m.cloths.push(c);
    addLined(m, sheet(48, 18, (q, v) => vf(q, v, true), 0.008, { closedU: true }).flip(), surf(0xcfc9bc, L.CLOTH, 0.85), surf(0x8f8a80, L.CLOTH, 0.95), clothBind(c, B.HEAD, 0.3));
  } else {
    // porcelain face, split from brow to jaw; what is behind it burns
    const face = ellipsoid(0.098, 0.148, 0.105, 22, 18, p => { const f = sat(-p[2] / 0.1), ax = Math.abs(p[0]); p[0] *= 1 - 0.22 * sat(-p[1] / 0.14); p[2] -= f * 0.026 * smooth(0.02, 0, ax) * smooth(-0.052, -0.02, p[1]) * smooth(0.05, 0.0, p[1]); p[2] += f * 0.024 * smooth(0.03, 0.008, Math.hypot(ax - 0.036, (p[1] - 0.022) * 1.7)); p[2] += f * 0.007 * smooth(0.006, 0.001, Math.abs(p[1] + 0.075)) * smooth(0.03, 0.01, ax); }).move(0, H - 0.01, -0.04);
    b.add(face, porc, { bind: B.HEAD });
    for (const s of [-1, 1]) b.add(ellipsoid(0.023, 0.012, 0.01, 10, 6).move(s * 0.036, H + 0.01, -0.127), surf(0xff8a30, L.PLAIN, 0.4, 0, 1), { bind: B.HEAD });
    for (const path of [[[0.012, 0.13, -0.09], [0.026, 0.09, -0.125], [0.012, 0.05, -0.15], [0.034, 0.02, -0.142], [0.022, -0.03, -0.146], [0.038, -0.07, -0.125], [0.02, -0.12, -0.1]], [[0.034, 0.02, -0.142], [0.06, 0.0, -0.12], [0.075, -0.04, -0.098]], [[0.026, 0.09, -0.125], [0.055, 0.085, -0.108], [0.075, 0.06, -0.09]]] as V3[][]) b.add(tube(curve(path.map(p => [p[0], H + p[1], p[2]] as V3), 14), t => 0.0062 * (1 - t * 0.4) + 0.002, 4), ember, { bind: B.HEAD });
    // scorched remains of the veil whip behind
    cape(m, { name: 'rag', w0: 0.12, w1: 0.26, top: H + 0.12, bottom: cy - 0.5, z: 0.14, curve: 1.0, s: surf(0x3b302a, L.CLOTH, 0.95), lining: surf(0x7a2a10, L.CLOTH, 0.9), cols: 4, rows: 6, folds: { n: 3, amp: 0.15, seed: 5 }, torn: 0.75, seed: 19, parent: B.HEAD, nu: 20, nv: 13, stiff: 0.03 });
    b.add(ellipsoid(0.13, 0.12, 0.13, 16, 8).noise(0.02, 14, 2).move(0, H + 0.075, 0.03), surf(0x3b302a, L.CLOTH, 0.95), { bind: B.HEAD });
  }
  // the wheel of candles, carried by iron stems from the shoulder blades (its own bone so it can turn and lag)
  const hb = m.bones; m.bones += 1; const HC: V3 = [0, hd + 0.2, 0.3];
  (m.extras ??= []).push({ bone: hb, parent: B.CHEST, at: HC, side: 0, seg: 9 });
  const wheel = (R: number, n: number, thick: number, z: number, lit: number, bone: number, seed: number) => {
    b.add(torus(R, thick, 44, 7).rx(Math.PI / 2).move(HC[0], HC[1], HC[2] + z), gold, { bind: bone }); b.add(torus(R * 0.86, thick * 0.55, 40, 6).rx(Math.PI / 2).move(HC[0], HC[1], HC[2] + z), gold, { bind: bone });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.13, c = Math.cos(a), s = Math.sin(a), missing = hash(i, seed) > lit;
      b.add(tube([[HC[0] + c * R * 0.86, HC[1] + s * R * 0.86, HC[2] + z], [HC[0] + c * R * 1.09, HC[1] + s * R * 1.09, HC[2] + z]], 0.009, 5), gold, { bind: bone });
      const px = HC[0] + c * R * 1.1, pyy = HC[1] + s * R * 1.1;
      b.add(lathe([[0.012, -0.022], [0.036, -0.004], [0.034, 0.004], [0.0006, 0.002]], 9).move(px, pyy, HC[2] + z), gold, { bind: bone });
      if (!missing) candle(m, [px, pyy + 0.004, HC[2] + z], 0.07 + hash(i, seed + 1) * 0.1, 0.02, bone, i + seed, burnt ? surf(0xff7a2c, L.PLAIN, 0.5, 0, 0.9) : undefined);
      else b.add(lathe([[0.024, 0], [0.018, 0.02], [0.0006, 0.026]], 8).move(px, pyy, HC[2] + z), WAX, { bind: bone });
    }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; if (i % 3) b.add(tube([[HC[0] + Math.cos(a) * R * 0.86, HC[1] + Math.sin(a) * R * 0.86, HC[2] + z], [HC[0] + Math.cos(a) * R * 0.99, HC[1] + Math.sin(a) * R * 0.99, HC[2] + z]], 0.0045, 4), gold, { bind: bone }); }
  };
  wheel(0.46, 11, 0.014, 0, 0.92, hb, 4);
  if (burnt) {
    wheel(0.7, 15, 0.012, 0.09, 0.85, hb, 9);
    // tongues of fire between the wheels
    for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU + 0.1, l = 0.13 + hash(i, 12) * 0.17; b.add(cone(0.034, l, 6, 0.04 * (hash(i, 2) - 0.5)).rz(a - Math.PI / 2).move(HC[0] + Math.cos(a) * 0.72, HC[1] + Math.sin(a) * 0.72, HC[2] + 0.09), ember, { bind: hb }); }
  }
  for (const s of [-1, 1]) b.add(tube(curve([[s * 0.09, cy + 0.12, 0.14], [s * 0.12, cy + 0.3, 0.3], [s * 0.16, hd - 0.16, 0.33], [s * 0.27, HC[1] - 0.32, HC[2] + 0.01]], 10), 0.012, 6), gold, { bind: B.CHEST });
  b.shade = null;
  return m;
}
