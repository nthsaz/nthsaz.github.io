import { L, type V2, type V3, box, chain, cone, curve, ellipsoid, join, lathe, loft, prism, sheet, surf, torus, tube } from '../core/sculpt';
import { TAU, fbm3, hash, lerp, noise3, sat, smooth } from '../core/math';
import { DARK, type Model, addLined, arms, band, cape, handBell, lay, legs, newModel, pair, skirt, torsoBind, torsoPart, windings } from './anatomy';
import { B, auto, human, makeRig, onBone, scaleDims } from './rig';

/** Osório, who dug every grave in the city. Broad, bent, arms to his knees; carries a coffin lid as his only armour.
 *  Phase 2: the lid has burst and what was under it holds the halves open like wings. */
export const COVEIRO_DIMS = { ...scaleDims(human(), 2.02), thigh: 0.78, shin: 0.76, hipX: 0.27, shX: 0.56, shY: 0.36, upper: 0.74, fore: 0.7, neck: 0.5, chest: 0.42, spine: 0.3, head: 0.13 };
export const GHOST = surf(0x2fc79a, L.BARK, 0.6, 0, 0.2);

export function buildCoveiro(phase: number): Model {
  const m = newModel(makeRig(COVEIRO_DIMS), 3.6), r = m.rig, d = r.d, b = m.b, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1], wild = phase > 1;
  const skin = surf(0x66594a, L.LEATHER, 0.72), shirt = surf(0x5a5347, L.CLOTH, 0.96), trou = surf(0x3b372f, L.CLOTH, 0.95), leather = surf(0x51341f, L.LEATHER, 0.6), leather2 = surf(0x2a1a10, L.LEATHER, 0.85), rope = surf(0x7b6a49, L.CLOTH, 0.95), felt = surf(0x2d2a26, L.CLOTH, 0.97), felt2 = surf(0x15130f, L.CLOTH, 1), iron = surf(0x505357, L.METAL, 0.5, 0.92), wood = surf(0x5d4029, L.WOOD, 0.75), brass = surf(0xa9793e, L.METAL, 0.38, 1), beard = surf(0x9c968a, L.BARK, 0.9), eye = wild ? surf(0x59ffd0, L.PLAIN, 0.4, 0, 1) : surf(0xffd08a, L.PLAIN, 0.4, 0, 0.75);
  b.shade = (x, y, z, _a, _b, _c, rgb) => { const g = smooth(1.7, 0.2, y + fbm3(x * 2, y * 2, z * 2, 2) * 0.6) * 0.6; for (let k = 0; k < 3; k++) rgb[k] = lerp(rgb[k], [0.27, 0.23, 0.17][k], g); };
  legs(m, { cloth: trou, boot: leather2, sole: felt2, bootTop: 0.58, k: 1.22 });
  for (const y of [0.3, 0.42]) pair(m, torus(0.175, 0.013, 18, 6).map(p => { p[2] *= 1.08; }).move(d.hipX, d.ankle + 0.76 * y, 0.02), rope, l => ({ bind: l ? B.SHIN_L : B.SHIN_R }));
  // barrel torso with a digger's hump
  const trunk = torsoPart(r, { hips: [0.18, 0.15], waist: [0.19, 0.155], ribs: [0.225, 0.17], chest: [0.25, 0.175], neck: 0.088, belly: 0.035 }, 1).map(p => { const h = smooth(cy - 0.1, cy + 0.32, p[1]) * smooth(cy + 0.75, cy + 0.42, p[1]) * sat(p[2] * 3 + 0.2); p[2] += h * 0.17; p[1] += h * 0.05; const f = fbm3(p[0] * 7, p[1] * 5, p[2] * 7, 2) * 0.028; p[0] += f; p[2] += f; }); b.add(trunk, shirt, { bind: torsoBind(r) });
  arms(m, { sleeve: skin, glove: skin, k: 1.32, puff: 1.06, foreK: 1.2 });
  // rolled shirt sleeves, cord round the forearms, a digger's knotted shoulders
  const sleeve = onBone(r, B.ARM_R, loft([{ y: -0.5, rx: 0.17, rz: 0.18 }, { y: -0.44, rx: 0.2, rz: 0.21 }, { y: -0.4, rx: 0.185, rz: 0.195 }, { y: -0.2, rx: 0.222, rz: 0.235 }, { y: 0.03, rx: 0.2, rz: 0.225, x: -0.04 }, { y: 0.15, rx: 0.1, rz: 0.12, x: -0.1 }], 16, 2).noise(0.02, 7, 5)), sleeves = [sleeve, sleeve.clone().mirrorX()];
  pair(m, sleeve.clone(), shirt, l => ({ bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 5) }));
  pair(m, onBone(r, B.FORE_R, windings(0.44, 0.16, 0.112, 7, 0.015, 14).move(0, -0.62, 0.006)), rope, l => ({ bind: l ? B.FORE_L : B.FORE_R }));
  // leather apron, split and scarred, plus trouser skirt behind
  skirt(m, { top: py + 0.22, bottom: 0.62, r0: [0.385, 0.32], r1: [0.56, 0.54], s: shirt, lining: felt2, cols: 9, rows: 4, open: 0.62, folds: { n: 7, amp: 0.09, seed: 3 }, torn: 0.36, seed: 18, nu: 40, nv: 9, name: 'coat' });
  cape(m, { name: 'apron', w0: 0.3, w1: 0.4, top: py + 0.25, bottom: 0.42, z: 0, curve: 0.75, s: leather, lining: leather2, cols: 4, rows: 5, folds: { n: 1.6, amp: 0.06, seed: 6 }, torn: 0.1, seed: 5, parent: B.PELVIS, nu: 16, nv: 12, flare: 0.12, stiff: 0.2 });
  frontCloth(m, 0.375);
  const bib = sheet(12, 8, (u, v) => { const e = 1 - u * 2, y = lerp(cy + 0.3, py + 0.2, v), w = lerp(0.2, 0.33, v), a = e * 0.85; return [Math.sin(a) / Math.sin(0.85) * w, y, -lerp(0.38, 0.375, v) - 0.045 * Math.sin(v * 3.1) + (1 - Math.cos(a)) * 0.42]; }, 0.024);
  b.add(bib, leather, { bind: auto(r, [B.SPINE, B.CHEST, B.PELVIS], 6) });
  const worn = [trunk, bib, ...sleeves];
  for (const s of [-1, 1]) b.add(tube(lay(curve([[s * 0.19, cy + 0.29, -0.395], [s * 0.26, cy + 0.46, -0.22], [s * 0.24, cy + 0.54, 0.06], [s * 0.1, cy + 0.35, 0.44], [s * -0.12, cy - 0.05, 0.4]], 18), worn, 0.007), () => [0.03, 0.009], 6, { ref: [0, 1, 0.2] }), leather2, { bind: auto(r, [B.CHEST, B.SPINE], 4) });
  b.add(band([0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ a: (k / 7) * TAU, y: py + 0.17 + Math.sin(k) * 0.015, rx: 0.41, rz: 0.345, z: -0.01 })), 0.11, 0.025, 40), leather2, { bind: torsoBind(r) });
  b.add(box(0.17, 0.14, 0.035, 0.012).move(0, py + 0.17, -0.375), brass, { bind: B.PELVIS });
  // lantern at the hip: his only light, always on the reading side
  const LX = 0.47, LY = py - 0.12;
  b.add(join(lathe([[0.075, -0.3], [0.085, -0.29], [0.085, -0.265], [0.06, -0.255]], 12), lathe([[0.066, -0.06], [0.09, -0.05], [0.06, 0.0], [0.02, 0.025], [0.02, 0.05], [0.0006, 0.052]], 12), torus(0.035, 0.007, 12, 5).rx(Math.PI / 2).move(0, 0.075, 0), ...[0, 1, 2, 3].map(i => tube([[Math.cos(i * TAU / 4) * 0.074, -0.27, Math.sin(i * TAU / 4) * 0.074], [Math.cos(i * TAU / 4) * 0.074, -0.05, Math.sin(i * TAU / 4) * 0.074]], 0.0075, 5))).move(LX, LY, -0.06), iron, { bind: B.PELVIS });
  b.add(lathe([[0.03, -0.255], [0.058, -0.24], [0.058, -0.08], [0.03, -0.065]], 12).move(LX, LY, -0.06), wild ? surf(0x5affd0, L.PLAIN, 0.4, 0, 0.7) : surf(0xffb457, L.PLAIN, 0.4, 0, 0.7), { bind: B.PELVIS });
  b.add(chain([[LX, LY + 0.09, -0.06], [LX - 0.04, py + 0.16, -0.05]], 0.05, 0.007, 6), iron, { bind: B.PELVIS });
  for (let i = 0; i < 4; i++) b.add(join(torus(0.035, 0.006, 10, 5).rx(Math.PI / 2), box(0.014, 0.14 + i * 0.01, 0.01, 0.003).move(0, -0.11, 0), box(0.04, 0.03, 0.009, 0.003).move(0.018, -0.16 - i * 0.006, 0)).rz((i - 1.5) * 0.22).move(-0.38 - i * 0.012, py + 0.07, -0.16 + i * 0.03), i % 2 ? iron : brass, { bind: B.PELVIS });
  b.add(handBell(0.06).move(-0.27, py + 0.1, -0.33), brass, { bind: B.PELVIS });
  // head: long jaw buried in beard, eyes under the brim
  const H = hd + 0.12;
  b.add(ellipsoid(0.165, 0.225, 0.19, 18, 14, p => { const f = sat(-p[2] / 0.19); p[0] *= 1 - 0.18 * sat(-p[1] / 0.2); p[2] -= f * (0.075 * smooth(0.05, 0.005, Math.abs(p[0])) * smooth(-0.09, -0.03, p[1]) * smooth(0.06, -0.01, p[1]) + 0.03 * smooth(0.045, 0.06, p[1]) * smooth(0.1, 0.07, p[1])); }).move(0, H, -0.03), skin, { bind: B.HEAD });
  for (const s of [-1, 1]) { b.add(ellipsoid(0.034, 0.022, 0.012, 10, 6).move(s * 0.066, H + 0.022, -0.2), DARK, { bind: B.HEAD, ao: 0.3 }); b.add(ellipsoid(0.017, 0.013, 0.01, 8, 5).move(s * 0.066, H + 0.022, -0.212), eye, { bind: B.HEAD }); }
  for (let i = 0; i < 15; i++) { const a = lerp(-1.25, 1.25, i / 14), l = 0.34 + 0.18 * Math.cos(a) + hash(i, 3) * 0.12; b.add(tube(curve([[Math.sin(a) * 0.145, H - 0.055 - 0.05 * Math.cos(a), -0.03 - Math.cos(a) * 0.17], [Math.sin(a) * 0.17, H - 0.17, -0.05 - Math.cos(a) * 0.22], [Math.sin(a) * 0.13 + (hash(i, 1) - 0.5) * 0.06, H - 0.1 - l * 0.7, -0.05 - Math.cos(a) * 0.23], [Math.sin(a) * 0.07 + (hash(i, 2) - 0.5) * 0.09, H - 0.1 - l, -0.04 - Math.cos(a) * 0.21]], 8), t => [0.046 * (1 - t * 0.75), 0.03 * (1 - t * 0.7)], 6), beard, { bind: auto(r, [B.HEAD, B.CHEST], 3) }); }
  // the hat: flat crown, brim as wide as his shoulders, one side chewed away
  const brim = sheet(44, 6, (q, v) => { const a = -q * TAU, bite = Math.max(0, Math.cos(a - 2.1) - 0.86) * 1.9 * v, rr = lerp(0.17, 0.53, v) * (1 - bite) * (1 + Math.sin(a * 13) * 0.012 * v), sag = -0.075 * v * v * (0.7 + 0.5 * Math.sin(a * 2 + 0.6)) - 0.05 * v * sat(-Math.cos(a)); return [Math.sin(a) * rr, sag, Math.cos(a) * rr * 0.96]; }, 0.018, { closedU: true }).rx(-0.05).move(0, H + 0.11, 0.0);
  addLined(m, brim, felt, felt2, B.HEAD);
  b.add(lathe([[0.185, 0], [0.19, 0.05], [0.178, 0.16], [0.16, 0.235], [0.12, 0.262], [0.0006, 0.245]], 20).noise(0.018, 7, 4).rx(-0.05).move(0, H + 0.105, 0.0), felt, { bind: B.HEAD }); b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: H + 0.145, rx: 0.194, rz: 0.194 })), 0.045, 0.012, 26), leather, { bind: B.HEAD });
  for (let i = 0; i < 3; i++) b.add(join(tube([[0, 0, 0], [0.02, 0.17, 0.03]], 0.006, 5), sheet(3, 5, (u, v) => [0.02 + (u - 0.5) * 0.045 * Math.sin(v * 3.1), 0.1 + v * 0.16, 0.02 + v * 0.03], 0.004)).rz(-0.5 + i * 0.3).move(0.17, H + 0.14, 0.05), i === 1 ? beard : felt2, { bind: B.HEAD });

  // coffin lid
  const lid: V2[] = [[-0.23, -0.98], [0.23, -0.98], [0.42, 0.42], [0.25, 0.92], [-0.25, 0.92], [-0.42, 0.42]], Z = 0.56, LYc = cy + 0.1;
  const face = (part: V2[], place: (p: import('../core/sculpt').Part) => import('../core/sculpt').Part, bind: number | ReturnType<typeof auto>) => {
    b.add(place(prism(part, 0.075, 0.02)), wood, { bind, crease: 35 });
  };
  if (!wild) {
    const put = (p: import('../core/sculpt').Part) => p.rx(0.1).move(0, LYc, Z);
    face(lid, put, B.CHEST);
    b.add(put(prism(lid.map(([x, y]) => [x * 1.06, y * 1.03]), 0.05, 0.015, [lid.map(([x, y]) => [x * 0.8, y * 0.88])]).move(0, 0, 0.035)), surf(0x3f2b1b, L.WOOD, 0.8), { bind: B.CHEST, crease: 35 });
    b.add(put(join(box(0.055, 1.1, 0.04, 0.012), box(0.36, 0.055, 0.04, 0.012).move(0, 0.26, 0)).move(0, 0.0, 0.06)), iron, { bind: B.CHEST });
    b.add(put(join(lathe([[0.1, 0], [0.12, 0.02], [0.08, 0.04], [0.0006, 0.045]], 18).rx(Math.PI / 2).move(0, 0.26, 0.075), handBell(0.055).move(0, 0.22, 0.12))), brass, { bind: B.CHEST });
    for (const [x, y] of lid) b.add(put(ellipsoid(0.026, 0.026, 0.02, 8, 5).move(x * 0.92, y * 0.94, 0.066)), iron, { bind: B.CHEST });
    for (let i = 0; i < 7; i++) b.add(put(box(0.006, 0.2 + hash(i, 2) * 0.4, 0.008, 0.002).rz((hash(i, 5) - 0.5) * 0.3).move((hash(i, 1) - 0.5) * 0.5, (hash(i, 3) - 0.5) * 1.2, 0.04)), felt2, { bind: B.CHEST });
    // ropes that hold it across the chest
    for (const s of [-1, 1]) b.add(tube(lay(curve([[s * 0.3, LYc + 0.42, Z - 0.03], [s * 0.34, cy + 0.53, 0.2], [s * 0.3, cy + 0.44, -0.2], [s * 0.12, cy + 0.2, -0.43], [-s * 0.14, cy - 0.02, -0.44], [-s * 0.43, cy - 0.16, -0.16], [-s * 0.42, cy - 0.2, 0.25], [-s * 0.3, LYc - 0.35, Z - 0.02]], 34), worn, s > 0 ? 0.021 : 0.026), 0.027, 7), rope, { bind: auto(r, [B.CHEST, B.SPINE], 4) });
  } else {
    // torn stumps of rope, an open back full of light
    for (const s of [-1, 1]) b.add(tube(lay(curve([[s * 0.34, cy + 0.53, 0.2], [s * 0.3, cy + 0.44, -0.2], [s * 0.14, cy + 0.22, -0.43], [s * 0.1, cy - 0.12, -0.45]], 16), worn, 0.021), t => 0.026 * (1 - t * 0.4), 6), rope, { bind: B.CHEST });
    b.add(ellipsoid(0.27, 0.36, 0.08, 16, 10).noise(0.05, 6, 3).move(0, cy + 0.22, 0.42), GHOST, { bind: B.CHEST });
    for (let i = 0; i < 6; i++) { const a = i * 1.05; b.add(cone(0.05, 0.34, 6, 0.1).rx(Math.PI / 2 - 0.3 + hash(i) * 0.6).rz(a).move(Math.cos(a) * 0.26, cy + 0.22 + Math.sin(a) * 0.33, 0.44), surf(0x4c3b2c, L.BARK, 0.85), { bind: B.CHEST }); }
    // two arms made of roots and grave-light, each holding half of the lid
    for (const s of [1, -1]) {
      const e0 = m.bones, J: V3[] = [[s * 0.22, cy + 0.42, 0.42], [s * 0.85, cy + 0.95, 0.85], [s * 1.35, cy + 0.35, 0.72]];
      m.extras ??= []; J.forEach((p, i) => m.extras!.push({ bone: e0 + i, parent: i ? e0 + i - 1 : B.CHEST, at: p, side: s, seg: i })); m.bones += 3;
      const bnd = (x: number, y: number, z: number, out: Float32Array) => { const w = J.map((p, i) => { const q: V3 = i < 2 ? J[i + 1] : [p[0] + s * 0.1, p[1] - 0.5, p[2]]; const t = sat(((x - p[0]) * (q[0] - p[0]) + (y - p[1]) * (q[1] - p[1]) + (z - p[2]) * (q[2] - p[2])) / ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2)); return Math.pow(1 / (Math.hypot(x - lerp(p[0], q[0], t), y - lerp(p[1], q[1], t), z - lerp(p[2], q[2], t)) + 0.03), 5); }); for (let i = 0; i < 3; i++) { out[i * 2] = e0 + i; out[i * 2 + 1] = w[i]; } };
      for (let k = 0; k < 4; k++) { const o = (i: number, q: number) => noise3(i * 2.1 + s, k * 3.3, q) * 0.16; b.add(tube(curve([[J[0][0], J[0][1], J[0][2]], [lerp(J[0][0], J[1][0], 0.5) + o(1, 0), lerp(J[0][1], J[1][1], 0.6) + o(1, 1), lerp(J[0][2], J[1][2], 0.5) + o(1, 2)], [J[1][0] + o(2, 0) * 0.5, J[1][1] + o(2, 1) * 0.5, J[1][2] + o(2, 2) * 0.5], [lerp(J[1][0], J[2][0], 0.5) + o(3, 0), lerp(J[1][1], J[2][1], 0.5) + o(3, 1), lerp(J[1][2], J[2][2], 0.5) + o(3, 2)], J[2]], 18), t => 0.062 * (1 - t * 0.45) * (k ? 0.75 : 1), 6), k % 2 ? GHOST : surf(0x4c3b2c, L.BARK, 0.85), { bind: bnd }); }
      for (let k = 0; k < 5; k++) { const a = -0.9 + k * 0.45; b.add(tube(curve([J[2], [J[2][0] + s * 0.1 * Math.cos(a), J[2][1] - 0.02 + Math.sin(a) * 0.16, J[2][2] + 0.09], [J[2][0] + s * 0.02 * Math.cos(a), J[2][1] - 0.1 + Math.sin(a) * 0.24, J[2][2] + 0.14]], 7), t => 0.034 * (1 - t * 0.7), 5), GHOST, { bind: e0 + 2 }); }
      const half: V2[] = s > 0 ? [[0.02, -0.98], [0.23, -0.98], [0.42, 0.42], [0.25, 0.92], [0.1, 0.92], [0.03, 0.55], [0.12, 0.2], [-0.02, -0.25]] : [[-0.06, -0.98], [-0.23, -0.98], [-0.42, 0.42], [-0.25, 0.92], [0.02, 0.92], [-0.06, 0.5], [0.04, 0.12], [-0.08, -0.35]];
      const put = (p: import('../core/sculpt').Part) => p.move(-s * 0.18, -0.1, 0).ry(s * 0.35).rz(-s * 0.28).move(J[2][0], J[2][1], J[2][2] + 0.02);
      face(half, put, e0 + 2);
      b.add(put(prism(half.map(([x, y]) => [x + s * 0.02, y * 1.02]), 0.03, 0.01).move(0, 0, 0.045)), surf(0x3f2b1b, L.WOOD, 0.8), { bind: e0 + 2, crease: 35 });
      for (let i = 0; i < 6; i++) b.add(put(cone(0.02, 0.16 + hash(i, 7) * 0.12, 4).rz(s * 1.57).move(s * 0.03, -0.7 + i * 0.27, 0)), wood, { bind: e0 + 2 });
    }
  }
  b.shade = null;
  return m;
}
/** Turns the last cape into a front panel by mirroring it to -z. */
export function frontCloth(m: Model, z: number): void {
  const c = m.cloths[m.cloths.length - 1];
  for (const p of c.rest) { p[0] = -p[0]; p[2] = -p[2] - z; }
  m.b.flipLast(z, 2);
}
