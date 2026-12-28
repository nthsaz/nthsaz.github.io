import type { ArmorId } from '../../shared/types';
import { L, type Part, type V3, box, chain, curve, ellipsoid, join, lathe, loft, prism, ring, sheet, skinRings, surf, torus, tube } from '../core/sculpt';
import { TAU, lerp, noise3, sat, smooth } from '../core/math';
import { DARK, type Model, TORSO, arms, band, buckle, cape, handBell, hood, legs, limbPlate, mantle, newModel, pair, rivet, skirt, torsoBind, torsoPart, windings } from './anatomy';
import { B, LEFT, auto, human, makeRig, onBone } from './rig';

/** The wanderer. One silhouette (deep hood, uneven cape, bell at the hip), four very different outfits. */
export const PLAYER_DIMS = human({ thigh: 0.455, shin: 0.445, shX: 0.2 });

/** A face sunk in the hood: only a brow, a nose ridge and two dim eyes catch light. */
function shadowFace(m: Model, skin = 0x1a1714, eyes = 0xffd9a0, glow = 0.5): void {
  const h = m.rig.joint[B.HEAD], y = h[1] + 0.07;
  const head = ellipsoid(0.082, 0.112, 0.094, 16, 12, p => { const f = sat(-p[2] / 0.094); p[0] *= 1 - 0.18 * sat(-p[1] / 0.11); p[2] -= f * (0.016 * smooth(0.02, 0, Math.abs(p[0])) * smooth(-0.05, 0, p[1]) * smooth(0.035, 0.01, p[1])); p[2] += f * 0.016 * smooth(0.022, 0.005, Math.hypot(Math.abs(p[0]) - 0.032, (p[1] - 0.016) * 1.4)); }).move(0, y, -0.012);
  m.b.add(head, surf(skin, L.CLOTH, 1), { bind: B.HEAD, ao: 0.3 });
  for (const s of [-1, 1]) m.b.add(ellipsoid(0.0095, 0.006, 0.006, 8, 5).move(s * 0.031, y + 0.016, -0.091), surf(eyes, L.PLAIN, 0.4, 0, glow), { bind: B.HEAD });
}
const hipBell = (m: Model, r: number, side = -1): void => {
  const y = m.rig.joint[B.PELVIS][1], p: V3 = [side * 0.172, y + 0.0, -0.055];
  m.b.add(handBell(r).move(p[0], p[1], p[2]), surf(0xd09a4c, L.METAL, 0.32, 1, 0.05), { bind: B.PELVIS });
  m.b.add(tube([[p[0], p[1] - r * 0.2, p[2]], [p[0] * 0.94, y + 0.05, p[2] + 0.005]], 0.004, 5), surf(0x3a2a1c, L.LEATHER, 0.8), { bind: B.PELVIS });
};
const belt = (m: Model, y: number, rx: number, rz: number, w: number, s = surf(0x4a3322, L.LEATHER, 0.62), metal = surf(0xb98f55, L.METAL, 0.4, 1)): void => {
  const pts = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ a: (i / 8) * TAU + 0.02, y: y + Math.sin((i / 8) * TAU) * 0.012 - 0.008 * Math.cos((i / 8) * TAU), rx, rz }));
  m.b.add(band(pts, w, 0.01), s, { bind: torsoBind(m.rig) });
  m.b.add(buckle(w * 1.5, w * 1.35, 0.012).move(0, y - 0.008, -rz - 0.01), metal, { bind: B.PELVIS });
};
const pouch = (w: number, h: number, d: number): Part => join(box(w, h, d, d * 0.35, 0.92, 0.8), sheet(6, 5, (u, v) => [(0.5 - u) * w * 1.06, h * 0.52 - (v > 0.4 ? (v - 0.4) * h * 0.95 : 0), v > 0.4 ? -d * 0.54 : d * 0.5 - (v / 0.4) * d * 1.04], 0.006));

function shroud(m: Model): void { // Mortalha
  const linen = surf(0x6f685a, L.CLOTH, 0.94), wrap = surf(0xada188, L.CLOTH, 0.95), lin = surf(0x26221e, L.CLOTH, 1), cowl = surf(0x4d4a45, L.CLOTH, 0.95), sash = surf(0x74231f, L.CLOTH, 0.9), skin = surf(0x9a8672, L.LEATHER, 0.72), r = m.rig, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1];
  m.b.shade = (x, y, _z, _a, _b, _c, rgb) => { const mud = smooth(0.75, 0.1, y + noise3(x * 9, y * 9, 1) * 0.12); for (let k = 0; k < 3; k++) rgb[k] *= 1 - mud * (0.34 + k * 0.05); };
  legs(m, { cloth: wrap, boot: surf(0x8d7f69, L.CLOTH, 0.95), sole: surf(0x3a3026, L.LEATHER, 0.9), bootTop: 0.3, wrap: surf(0xb5a88d, L.CLOTH, 0.95) });
  m.b.add(torsoPart(r, TORSO), linen, { bind: torsoBind(r) });
  // burial bands crossing the chest
  for (const s of [-1, 1]) m.b.add(band([{ a: s * -0.9, y: cy + 0.215, rx: 0.13, rz: 0.115 }, { a: s * -0.3, y: cy + 0.11, rx: 0.178, rz: 0.132 }, { a: s * 0.5, y: cy - 0.02, rx: 0.17, rz: 0.132 }, { a: s * 1.4, y: cy - 0.1, rx: 0.152, rz: 0.12 }], 0.055, 0.012, 22).map(p => { p[1] += noise3(p[0] * 40, p[1] * 40, 2) * 0.003; }), wrap, { bind: torsoBind(r) });
  arms(m, { sleeve: linen, glove: skin, puff: 1.16, foreK: 0.96 });
  pair(m, onBone(r, B.FORE_R, windings(0.2, 0.043, 0.034, 6, 0.005, 10).move(0, -0.255, 0.003)), wrap, l => ({ bind: l ? B.FORE_L : B.FORE_R }));
  pair(m, onBone(r, B.HAND_R, windings(0.05, 0.034, 0.036, 2, 0.004, 10).rx(Math.PI / 2).move(0.004, 0, 0.042)), wrap, l => ({ bind: l ? B.HAND_L : B.HAND_R }));
  skirt(m, { top: py + 0.07, bottom: 0.42, r0: [0.15, 0.12], r1: [0.265, 0.25], s: linen, lining: lin, cols: 9, rows: 4, open: 0.13, folds: { n: 7, amp: 0.1, seed: 4 }, torn: 0.34, seed: 21, nu: 46, nv: 9 });
  // wound sash with a long loose end
  for (let i = 0; i < 3; i++) m.b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: py + 0.055 + i * 0.026 + Math.sin((k / 6) * TAU + i * 2) * 0.012, rx: 0.154 + (i & 1) * 0.004, rz: 0.124 })), 0.036, 0.012, 30), sash, { bind: torsoBind(r) });
  cape(m, { name: 'sash', w0: 0.035, w1: 0.05, top: py + 0.06, bottom: 0.52, z: 0, curve: 0.3, s: sash, lining: surf(0x4c1a18, L.CLOTH, 0.95), cols: 2, rows: 5, folds: { n: 1, amp: 0.03, seed: 8 }, torn: 0.2, seed: 5, parent: B.PELVIS, nu: 4, nv: 12, flare: 0.05 });
  shiftCloth(m, -0.13, 0, -0.095);
  // the rest of the shroud still trails from the left shoulder
  cape(m, { w0: 0.13, w1: 0.23, top: cy + 0.225, bottom: 0.2, z: 0.135, x: -0.045, curve: 0.75, s: cowl, lining: lin, cols: 4, rows: 6, folds: { n: 3, amp: 0.17, seed: 31 }, torn: 0.62, seed: 77, nu: 22, nv: 15 });
  // loose ends of bandage at the elbow and hip
  mantle(m, cowl, lin, { len: 0.2, torn: 0.13, seed: 12, amp: 0.09 });
  hood(m, cowl, lin, { seed: 2 });
  shadowFace(m, 0x201c18, 0xffd9a0, 0.45);
  hipBell(m, 0.034, 1);
}
/** Moves the last added cape (cloth rest + geometry share the same offset). */
function shiftCloth(m: Model, x: number, y: number, z: number): void {
  const c = m.cloths[m.cloths.length - 1];
  for (const p of c.rest) { p[0] += x; p[1] += y; p[2] += z; }
  m.b.shiftLast(x, y, z, 2);
}

function pilgrim(m: Model): void { // Manto do Peregrino
  const wool = surf(0x68392a, L.CLOTH, 0.92), wool2 = surf(0x2c1912, L.CLOTH, 0.98), tunic = surf(0x575a49, L.CLOTH, 0.92), leather = surf(0x553924, L.LEATHER, 0.62), r = m.rig, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1];
  m.b.shade = (x, y, _z, _a, _b, _c, rgb) => { const d = smooth(0.7, 0.1, y + noise3(x * 8, y * 8, 4) * 0.14) * 0.42; for (let k = 0; k < 3; k++) rgb[k] = lerp(rgb[k], [0.4, 0.34, 0.27][k], d); };
  legs(m, { cloth: surf(0x3d3a33, L.CLOTH, 0.92), boot: leather, sole: surf(0x1f1712, L.LEATHER, 0.9), bootTop: 0.72 });
  for (const f of [0.35, 0.62]) pair(m, torus(0.079, 0.007, 16, 6).map(p => { p[2] *= 1.07; p[1] += p[0] * 0.06; }).move(r.d.hipX, 0.085 + 0.445 * f, 0.01), surf(0x2f2016, L.LEATHER, 0.6), l => ({ bind: l ? B.SHIN_L : B.SHIN_R }));
  m.b.add(torsoPart(r, TORSO, 1.05), tunic, { bind: torsoBind(r) });
  arms(m, { sleeve: tunic, glove: leather, puff: 1.12 });
  pair(m, onBone(r, B.FORE_R, loft([{ y: -0.262, rx: 0.038, rz: 0.038 }, { y: -0.2, rx: 0.046, rz: 0.046 }, { y: -0.1, rx: 0.056, rz: 0.057 }, { y: -0.075, rx: 0.064, rz: 0.064 }, { y: -0.08, rx: 0.05, rz: 0.05 }], 12, 2, false)), leather, l => ({ bind: l ? B.FORE_L : B.FORE_R }));
  skirt(m, { top: py + 0.06, bottom: 0.44, r0: [0.156, 0.125], r1: [0.27, 0.25], s: tunic, lining: surf(0x2b2a22, L.CLOTH, 1), cols: 9, rows: 4, open: 0.2, folds: { n: 8, amp: 0.08, seed: 9 }, torn: 0.08, seed: 3, nu: 42, nv: 8 });
  belt(m, py + 0.075, 0.162, 0.131, 0.05);
  // cross strap with satchel and bedroll
  m.b.add(band([{ a: -0.75, y: cy + 0.235, rx: 0.135, rz: 0.125 }, { a: -0.3, y: cy + 0.13, rx: 0.19, rz: 0.142 }, { a: 0.35, y: cy + 0.01, rx: 0.185, rz: 0.142 }, { a: 1.15, y: cy - 0.1, rx: 0.17, rz: 0.134 }, { a: 1.75, y: py + 0.03, rx: 0.176, rz: 0.135 }], 0.04, 0.009, 26), leather, { bind: torsoBind(r) });
  m.b.add(pouch(0.15, 0.13, 0.06).ry(-Math.PI / 2 - 0.25).move(-0.205, py - 0.045, 0.03), leather, { bind: B.PELVIS });
  m.b.add(pouch(0.07, 0.08, 0.035).ry(0.6).move(0.115, py + 0.03, -0.12), surf(0x6b4a2e, L.LEATHER, 0.65), { bind: B.PELVIS });
  cape(m, { w0: 0.17, w1: 0.36, top: cy + 0.225, bottom: 0.3, z: 0.135, curve: 0.75, s: wool, lining: wool2, cols: 5, rows: 6, folds: { n: 3.4, amp: 0.2, seed: 6 }, torn: 0.09, seed: 17, nu: 24, nv: 14 });
  const roll = skinRings([-0.2, -0.19, -0.1, 0, 0.1, 0.19, 0.2].map((x, i) => ring([x, 0, 0], 0.052 + (i % 6 ? 0.006 : -0.012) - (i === 3 ? 0.007 : 0), 0.052 + (i % 6 ? 0.006 : -0.012) - (i === 3 ? 0.007 : 0), 14, 2, undefined, [0, 1, 0], [0, 0, -1])), { cap0: true, cap1: true });
  m.b.add(roll.move(0, cy + 0.27, 0.205), surf(0x7d7258, L.CLOTH, 0.95), { bind: B.CHEST });
  for (const x of [-0.1, 0.1]) m.b.add(torus(0.06, 0.007, 14, 5).rz(Math.PI / 2).move(x, cy + 0.27, 0.205), leather, { bind: B.CHEST });
  mantle(m, wool, wool2, { len: 0.21, torn: 0.035, seed: 5, amp: 0.075, n: 10, wide: 1.05 });
  m.b.add(join(lathe([[0.034, 0], [0.036, 0.004], [0.03, 0.009], [0.0005, 0.011]], 16).rx(-Math.PI / 2), handBell(0.014, 8).move(0, 0.014, -0.012)).move(0, cy + 0.2, -0.155), surf(0xc99b55, L.METAL, 0.38, 1), { bind: B.CHEST });
  hood(m, wool, wool2, { seed: 7, slump: 1.15 });
  // scarf over nose and mouth
  shadowFace(m, 0x1d1713, 0xffd9a0, 0.4);
  m.b.add(loft([{ y: 0, rx: 0.076, rz: 0.08, z: -0.004 }, { y: 0.03, rx: 0.084, rz: 0.098, z: -0.012 }, { y: 0.062, rx: 0.086, rz: 0.106, z: -0.012 }, { y: 0.068, rx: 0.078, rz: 0.09, z: -0.008 }], 16, 2, false).move(0, r.joint[B.HEAD][1] - 0.01, 0), surf(0x6d6c57, L.CLOTH, 0.95), { bind: B.HEAD });
  hipBell(m, 0.032, 1);
}

/** Overlapping plates down a limb (greaves, sabatons, tassets). */
function plateSet(m: Model, bone: number, plates: Parameters<typeof limbPlate>[0][], s: ReturnType<typeof surf>): void {
  for (const o of plates) pair(m, onBone(m.rig, bone, limbPlate(o)), s, l => ({ bind: l ? LEFT(bone) : bone, crease: 40 }));
}
function oathknight(m: Model): void { // Arnês do Juramentado
  const steel = surf(0x8f979e, L.PLATE, 0.36, 1), edge = surf(0xb79a62, L.METAL, 0.4, 1), mail = surf(0x5f666c, L.MAIL, 0.5, 0.9), tab = surf(0x323e4b, L.CLOTH, 0.9), tabIn = surf(0x181d24, L.CLOTH, 1), strap = surf(0x33261c, L.LEATHER, 0.7), r = m.rig, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1];
  legs(m, { cloth: mail, boot: steel, sole: surf(0x1c1a18, L.LEATHER, 0.9), bootTop: 0.4, k: 1.04 });
  plateSet(m, B.SHIN_R, [{ y0: -0.045, y1: -0.36, r0: 0.082, r1: 0.062, arc: 3.6, face: 0, thick: 0.009, flare: 0.007, ridge: 0.008, z: 0.012, nv: 8 }], steel);
  plateSet(m, B.SHIN_R, [{ y0: 0.075, y1: -0.05, r0: 0.082, r1: 0.084, arc: 2.6, face: 0, thick: 0.011, ridge: 0.026, z: 0.002, point: 0.03, nv: 6 }, { y0: 0.045, y1: -0.02, r0: 0.075, r1: 0.075, arc: 1.5, face: 1.5, thick: 0.009, ridge: 0.03, nv: 4 }], steel);
  plateSet(m, B.THIGH_R, [{ y0: -0.1, y1: -0.37, r0: 0.108, r1: 0.088, arc: 3.2, face: 0.25, thick: 0.01, flare: 0.005, ridge: 0.006, nv: 6 }], steel);
  m.b.add(torsoPart(r, TORSO, 1.03), mail, { bind: torsoBind(r) });
  // breastplate and backplate from one shell with a central keel and rolled neck
  const cuirass = sheet(36, 10, (q, v) => { const a = -q * TAU, s = Math.sin(a), c = Math.cos(a), front = sat(-c), y = lerp(cy + 0.215 - 0.05 * Math.pow(front, 2) + 0.03 * Math.abs(s), py + 0.075, v), w = [0.142, 0.188, 0.196, 0.178, 0.15], z = [0.115, 0.15, 0.162, 0.148, 0.128], f = v * 4, k = Math.min(3, Math.floor(f)), t = smooth(0, 1, f - k); return [s * lerp(w[k], w[k + 1], t) * (1 - 0.1 * smooth(0.25, 0, v) * Math.abs(s)), y, c * lerp(z[k], z[k + 1], t) - front * Math.pow(1 - Math.abs(s), 4) * 0.028 * Math.sin(v * 2.6 + 0.3)]; }, 0.012, { closedU: true });
  m.b.add(cuirass, steel, { bind: auto(r, [B.SPINE, B.CHEST], 6), crease: 40 });
  // broken-circle oath mark, inlaid
  m.b.add(torus(0.052, 0.0055, 24, 6, TAU * 0.78, 0.9).rx(Math.PI / 2).map(p => { p[2] -= 0.166 + (0.012 - p[0] * p[0] * 1.6); }).move(0, cy + 0.075, -0.004), edge, { bind: B.CHEST });
  m.b.add(prism([[-0.0045, -0.085], [0.0045, -0.085], [0.0045, 0.03], [-0.0045, 0.03]], 0.008, 0.002).move(0, cy + 0.075, -0.183), edge, { bind: B.CHEST });
  // fauld: three lames
  for (let i = 0; i < 3; i++) m.b.add(sheet(32, 2, (q, v) => { const a = -q * TAU, g = 0.158 + i * 0.014 + v * 0.016; return [Math.sin(a) * g, py + 0.085 - i * 0.042 - v * 0.052, Math.cos(a) * (g - 0.026)]; }, 0.008, { closedU: true }), steel, { bind: B.PELVIS });
  skirt(m, { top: py + 0.02, bottom: 0.46, r0: [0.17, 0.14], r1: [0.26, 0.245], s: tab, lining: tabIn, cols: 9, rows: 4, open: 0.42, folds: { n: 7, amp: 0.07, seed: 2 }, torn: 0.24, seed: 33, nu: 40, nv: 8 });
  belt(m, py + 0.07, 0.17, 0.142, 0.04, strap, edge);
  arms(m, { sleeve: mail, glove: surf(0x7f878e, L.PLATE, 0.4, 1), k: 1.06 });
  plateSet(m, B.FORE_R, [{ y0: -0.05, y1: -0.25, r0: 0.062, r1: 0.045, arc: 4.6, face: 0.9, thick: 0.008, flare: 0.008, ridge: 0.004, nv: 6 }], steel);
  plateSet(m, B.FORE_R, [{ y0: 0.06, y1: -0.045, r0: 0.066, r1: 0.066, arc: 2.6, face: 2.5, thick: 0.009, ridge: 0.026, nv: 5 }], steel);
  plateSet(m, B.ARM_R, [{ y0: -0.12, y1: -0.25, r0: 0.076, r1: 0.066, arc: 3.4, face: 1.3, thick: 0.008, nv: 4 }], steel);
  // layered pauldrons: a closed cap over the joint and three lames sliding under it, the rims gilt; the left one is larger
  for (const l of [false, true]) for (let i = 0; i < 4; i++) {
    const g = 0.104 + (l ? 0.013 : 0) - i * 0.0045, from = i ? 0.62 + i * 0.36 : 0.02, to = from + (i ? 0.52 : 0.98), wide = i ? 1.72 : 2.3;
    const at = (q: number, v: number, out = 0): V3 => { const a = lerp(-wide, wide, q), e = lerp(from, to, v), R = e > 1.4 ? 0.985 - (e - 1.4) * 0.1 : Math.sin(e), y = e > 1.4 ? 0.17 - (e - 1.4) * 1.05 : Math.cos(e); return [Math.cos(a) * (g * R * 0.92 + out), y * g * 0.86, Math.sin(a) * (g * R * 1.06 + out)]; };
    const put = (p: Part): Part => { p.rz(-0.3).move(r.d.shX - 0.012, cy + r.d.shY - 0.004, 0); return l ? p.mirrorX() : p; }, bind = { bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 3), crease: 40 };
    m.b.add(put(sheet(14, i ? 3 : 6, (q, v) => at(q, v), 0.009)), steel, bind); if (i !== 2) m.b.add(put(tube([...Array(13)].map((_, k) => at(k / 12, 1, 0.002)), 0.005, 5)), edge, bind);
  }
  // helm: rounded skull, keel, pierced visor drawn to a blunt point
  const helm = sheet(28, 12, (q, v) => { const a = -q * TAU, s = Math.sin(a), c = Math.cos(a), f = sat(-c), e = lerp(1.52, -0.72, v), rr = Math.max(0.02, Math.cos(e * 0.98)), y = Math.sin(e) * 0.142; const pt = Math.pow(f, 3) * smooth(0.45, 0.75, v) * 0.04; return [s * 0.104 * rr, y, c * (0.122 * rr + pt)]; }, 0.01, { closedU: true }).move(0, hd + 0.075, -0.012);
  m.b.add(helm, steel, { bind: B.HEAD, crease: 40 });
  m.b.add(tube(curve([[0, 0.02, -0.158], [0, 0.09, -0.128], [0, 0.146, -0.03], [0, 0.13, 0.07], [0, 0.03, 0.118]], 14), t => [0.006, 0.012 + 0.012 * Math.sin(t * 3.14)], 6).move(0, hd + 0.075, -0.012), edge, { bind: B.HEAD });
  for (const s of [-1, 1]) m.b.add(box(0.062, 0.0095, 0.018, 0.003).ry(s * -0.42).move(s * 0.038, hd + 0.088, -0.128), surf(0xffd9a0, L.PLAIN, 0.6, 0, 0.1), { bind: B.HEAD });
  for (let i = 0; i < 5; i++) m.b.add(ellipsoid(0.0045, 0.011, 0.004, 6, 4).move(0.018 + (i % 3) * 0.013, hd + 0.022 + (i > 2 ? 0.024 : 0), -0.146 + (i % 3) * 0.009), DARK, { bind: B.HEAD });
  m.b.add(torsoPart(r, { ...TORSO, neck: 0.078 }).map(p => { if (p[1] < cy + 0.2) p[1] = cy + 0.2; }), mail, { bind: torsoBind(r) });
  // cloth cowl thrown back over the helm so the hooded outline survives
  hood(m, tab, tabIn, { k: 1.12, open: 1.08, seed: 11 });
  cape(m, { w0: 0.16, w1: 0.31, top: cy + 0.215, bottom: 0.36, z: 0.165, curve: 0.7, s: tab, lining: tabIn, folds: { n: 3, amp: 0.18, seed: 12 }, torn: 0.3, seed: 44, nu: 22, nv: 13 });
  m.b.add(chain(curve([[0.15, cy + 0.2, -0.13], [0.06, cy + 0.12, -0.185], [-0.07, cy + 0.15, -0.18], [-0.17, cy + 0.225, -0.1]], 20), 0.026, 0.004, 7), edge, { bind: B.CHEST });
  for (const x of [-0.14, 0.14]) m.b.add(rivet(0.012).move(x, cy + 0.21, -0.112), edge, { bind: B.CHEST });
  hipBell(m, 0.03, 1);
}

function ringer(m: Model): void { // Vestes do Sineiro
  const cloth = surf(0x1f4a4a, L.CLOTH, 0.88), cloth2 = surf(0x0f2626, L.CLOTH, 1), bronze = surf(0xb67f43, L.METAL, 0.36, 1), bright = surf(0xd9a55c, L.METAL, 0.28, 1), under = surf(0x6d6250, L.CLOTH, 0.92), leather = surf(0x3c2c20, L.LEATHER, 0.66), r = m.rig, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1];
  m.b.shade = (_x, y, _z, _a, _b, _c, rgb) => { const g = smooth(0.62, 0.2, y) * 0.3; for (let k = 0; k < 3; k++) rgb[k] *= 1 - g; };
  legs(m, { cloth: surf(0x2c332f, L.CLOTH, 0.92), boot: leather, sole: surf(0x17120f, L.LEATHER, 0.9), bootTop: 0.66 });
  plateSet(m, B.SHIN_R, [0, 1, 2, 3].map(i => ({ y0: -0.06 - i * 0.07, y1: -0.145 - i * 0.07, r0: 0.085 - i * 0.005, r1: 0.083 - i * 0.005, arc: 2.3, face: 0, thick: 0.007, ridge: 0.008, z: 0.012, point: 0.012, nv: 3 })), bronze);
  m.b.add(torsoPart(r, TORSO, 1.05), under, { bind: torsoBind(r) });
  // lamellar coat: rows of small bronze leaves sewn on teal cloth
  const row = (y: number, rx: number, rz: number, n: number, h: number, s: ReturnType<typeof surf>, gap = 0) => {
    const g = join(...new Array(n).fill(0).map((_, i) => { const a = gap + ((i + 0.5) / n) * (TAU - 2 * gap), w = ((TAU - 2 * gap) * (rx + rz)) / 2 / n; return prism([[-w * 0.5, h * 0.5], [-w * 0.5, -h * 0.28], [0, -h * 0.56], [w * 0.5, -h * 0.28], [w * 0.5, h * 0.5]], 0.007, 0.0022).rx(0.13).move(0, 0, -1).map(p => { const z = -p[2] - 1; const t = a + p[0] / ((rx + rz) / 2); p[2] = -Math.cos(t) * (rz + z); p[0] = -Math.sin(t) * (rx + z); }).flip().move(0, y, 0); }));
    m.b.add(g, s, { bind: torsoBind(r), crease: 35 });
  };
  for (let i = 0; i < 6; i++) { const t = i / 5; row(lerp(cy + 0.125, py + 0.05, t), lerp(0.19, 0.166, Math.sin(t * 2.4)), lerp(0.142, 0.13, Math.sin(t * 2.4)), 17, 0.062, i & 1 ? bronze : bright); }
  skirt(m, { top: py + 0.05, bottom: 0.36, r0: [0.162, 0.132], r1: [0.31, 0.28], s: cloth, lining: cloth2, cols: 9, rows: 4, open: 0.16, folds: { n: 8, amp: 0.075, seed: 14 }, torn: 0.05, seed: 8, nu: 44, nv: 9, bell: 1.25 });
  for (let i = 0; i < 2; i++) row(py + 0.01 - i * 0.052, 0.178 + i * 0.012, 0.15 + i * 0.012, 15, 0.066, i ? bronze : bright, 0.3);
  belt(m, py + 0.065, 0.178, 0.146, 0.045, leather, bright);
  arms(m, { sleeve: cloth, glove: leather, puff: 1.2 });
  plateSet(m, B.FORE_R, [0, 1, 2].map(i => ({ y0: -0.07 - i * 0.055, y1: -0.14 - i * 0.055, r0: 0.063 - i * 0.004, r1: 0.06 - i * 0.004, arc: 3, face: 1.3, thick: 0.007, ridge: 0.006, point: 0.008, nv: 3 })), bronze);
  mantle(m, cloth, cloth2, { len: 0.13, torn: 0.0, seed: 4, amp: 0.04, n: 12 });
  // bell-shaped shoulder caps with hanging bells
  for (const l of [false, true]) {
    const cap = join(lathe([[0.128, -0.11], [0.134, -0.114], [0.128, -0.1], [0.108, -0.066], [0.094, -0.02], [0.074, 0.016], [0.04, 0.034], [0.012, 0.036], [0.012, 0.052], [0.0006, 0.056]], 18), torus(0.112, 0.005, 20, 5).move(0, -0.07, 0)).rz(-0.42).move(r.d.shX + 0.012, cy + r.d.shY + 0.028, 0);
    if (l) cap.mirrorX();
    m.b.add(cap, bright, { bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 3), crease: 45 });
    for (let i = 0; i < 3; i++) { const p = handBell(0.0145, 9).move(r.d.shX + 0.075, cy + r.d.shY - 0.105, -0.075 + i * 0.075); if (l) p.mirrorX(); m.b.add(p, bronze, { bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 3) }); }
  }
  // stole down the back with a woven bell motif
  cape(m, { w0: 0.105, w1: 0.15, top: cy + 0.21, bottom: 0.28, z: 0.15, curve: 0.45, s: surf(0x8c5a2c, L.CLOTH, 0.85), lining: cloth2, cols: 3, rows: 6, folds: { n: 2, amp: 0.05, seed: 3 }, torn: 0.0, seed: 1, nu: 10, nv: 14 });
  hood(m, cloth, cloth2, { seed: 5, slump: 0.8, open: 1.03, rim: bright });
  m.b.add(torus(0.108, 0.006, 26, 6).rx(Math.PI / 2).map(p => { p[1] *= 1.36; }).move(0, hd + 0.079, -0.126), bright, { bind: B.HEAD });
  shadowFace(m, 0x171310, 0xffc67a, 0.7);
  // half mask: a smooth bronze lower face cut like a bell's lip
  m.b.add(sheet(14, 7, (q, v) => { const a = lerp(-1.25, 1.25, q), y = lerp(0.032 - 0.02 * Math.cos(a * 1.6), -0.092, v), w = 1 - 0.32 * v * v; return [Math.sin(a) * 0.092 * w, y, -Math.cos(a) * (0.108 * w + 0.014 * smooth(0.5, 0, Math.abs(a)) * (1 - v))]; }, 0.007).move(0, hd + 0.07, -0.004), bright, { bind: B.HEAD });
  hipBell(m, 0.042, 1); hipBell(m, 0.026, -1);
}

export function buildPlayer(armor: ArmorId): Model {
  const m = newModel(makeRig(PLAYER_DIMS), 1.85);
  ({ trapos: shroud, peregrino: pilgrim, cavaleiro: oathknight, sineiro: ringer })[armor](m);
  m.b.shade = null;
  return m;
}
