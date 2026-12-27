import { L, type Part, type V2, type V3, box, chain, cone, curve, ellipsoid, join, lathe, loft, prism, ring, sheet, skinRings, surf, torus, tube } from '../core/sculpt';
import { TAU, fbm3, hash, lerp, noise3, sat, smooth } from '../core/math';
import { DARK, type Model, TORSO, addLined, arms, band, cape, handBell, legs, limbPlate, mantle, newModel, pair, rivet, skirt, torsoBind, torsoPart, windings } from './anatomy';
import { B, LEFT, auto, human, makeRig, onBone, scaleDims } from './rig';

export const WAX = surf(0xcfc3a4, L.PLAIN, 0.55), FLAME = surf(0xffb45a, L.PLAIN, 0.5, 0, 0.75);
/** Lit candle with melted collar, base at the origin. `h` 0.06..0.3 */
export function candle(m: Model, at: V3, h: number, r: number, bone: number, seed: number, flame = FLAME): void {
  const b = m.b, k = r / 0.02;
  b.add(loft([{ y: -0.012 * k, rx: r * 1.5 }, { y: 0.012 * k, rx: r * 1.15 }, { y: h * 0.6, rx: r }, { y: h, rx: r * 0.92 }, { y: h - 0.006 * k, rx: r * 0.55 }], 8, 1).noise(r * 0.22, 26 / k, seed).move(at[0], at[1], at[2]), WAX, { bind: bone });
  for (let i = 0; i < 3; i++) { const a = seed + i * 2.2, l = h * (0.25 + hash(seed, i) * 0.5); b.add(loft([{ y: h - l, rx: r * 0.2 }, { y: h - l * 0.85, rx: r * 0.36 }, { y: h, rx: r * 0.2 }], 5, 1).move(at[0] + Math.cos(a) * r, at[1], at[2] + Math.sin(a) * r), WAX, { bind: bone }); }
  b.add(loft([{ y: 0, rx: r * 0.12 }, { y: r * 0.7, rx: r * 0.42 }, { y: r * 1.6, rx: r * 0.3 }, { y: r * 3, rx: 0.0006 }], 7, 2).move(at[0], at[1] + h, at[2]), flame, { bind: bone });
}
const mud = (m: Model, h: number, amt = 0.42, k = 1): void => { m.b.shade = (x, y, _z, _a, _b, _c, rgb) => { const d = smooth(h, h * 0.15, y + noise3(x * 8 / k, y * 8 / k, 4) * 0.14 * k) * amt; for (let i = 0; i < 3; i++) rgb[i] = lerp(rgb[i], [0.3, 0.26, 0.21][i], d); }; };

// ---- Penitente: bent under a yoke of candles, face lost in a tied sack

export const PENITENTE_DIMS = human({ thigh: 0.4, shin: 0.4, spine: 0.11, chest: 0.16, neck: 0.25, shX: 0.205, upper: 0.3, fore: 0.29, hipX: 0.095 });
export function buildPenitente(): Model {
  const m = newModel(makeRig(PENITENTE_DIMS), 1.75), r = m.rig, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1];
  const skin = surf(0x877a6b, L.LEATHER, 0.72), rag = surf(0x5b5145, L.CLOTH, 0.96), rag2 = surf(0x2c2621, L.CLOTH, 1), sack = surf(0x8a7a5c, L.CLOTH, 0.97), rope = surf(0x6e5c40, L.CLOTH, 0.95), wood = surf(0x4b3727, L.WOOD, 0.8), iron = surf(0x3d3e42, L.METAL, 0.55, 0.9);
  mud(m, 0.9, 0.5);
  legs(m, { cloth: skin, boot: skin, sole: skin, bootTop: 0.12, wrap: rag, k: 0.86 });
  // ribs under starved skin
  m.b.add(torsoPart(r, { hips: [0.142, 0.11], waist: [0.104, 0.082], ribs: [0.148, 0.114], chest: [0.168, 0.118], neck: 0.052 }).map(p => { const v = smooth(py + 0.12, cy + 0.02, p[1]) * smooth(cy + 0.2, cy + 0.1, p[1]); const g = Math.sin(p[1] * 165 + Math.abs(p[0]) * 26) * 0.0055 * v, l = Math.hypot(p[0], p[2]) || 1; p[0] += p[0] / l * g; p[2] += p[2] / l * g; }), skin, { bind: torsoBind(r) });
  arms(m, { sleeve: skin, glove: skin, k: 0.92, puff: 0.9 });
  for (const [bn, y, h, a] of [[B.FORE_R, -0.25, 0.16, 0.036], [B.ARM_R, -0.2, 0.1, 0.05]] as const) pair(m, onBone(r, bn, windings(h, a + 0.008, a, 4, 0.005, 10).move(0, y, 0.004)), rag, l => ({ bind: l ? LEFT(bn) : bn }));
  skirt(m, { top: py + 0.05, bottom: 0.32, r0: [0.146, 0.116], r1: [0.24, 0.225], s: rag, lining: rag2, cols: 8, rows: 4, open: 0.24, folds: { n: 7, amp: 0.12, seed: 11 }, torn: 0.62, seed: 41, nu: 42, nv: 9 });
  for (let i = 0; i < 3; i++) m.b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: py + 0.035 + i * 0.022 + Math.sin(k * 2.1 + i) * 0.008, rx: 0.148, rz: 0.118 })), 0.02, 0.016, 26), rope, { bind: torsoBind(r) });
  // sack tied at the throat: gathered folds, a slumped top corner, two straps wound over the face
  const bag = sheet(34, 14, (q, v) => {
    const a = -q * TAU, c = Math.sin(a), z = Math.cos(a), e = lerp(1.52, -1.3, v), rr = Math.max(0.03, Math.pow(Math.max(0, Math.cos(e * 0.92)), 0.8));
    const gather = Math.sin(a * 11 + v * 2.5) * 0.085 * smooth(0.45, 0.9, v), crease = -Math.pow(Math.abs(Math.sin(v * 7 + c * 1.8 + z * 1.2)), 6) * 0.07, lump = fbm3(c * 2.2, e * 2, z * 2.2, 3) * 0.2, f = 1 + gather + crease + lump, flare = v > 0.86 ? 1 + smooth(0.88, 1, v) * 0.75 : 1, corner = smooth(0.2, 0, v);
    return [c * 0.108 * rr * f * flare + corner * 0.05, Math.sin(e) * 0.145 * (1 + lump * 0.4) + 0.06 - corner * 0.012, z * 0.118 * rr * f * flare - 0.012 + corner * 0.03];
  }, 0.007, { closedU: true }).move(0, hd, 0);
  m.b.add(bag, sack, { bind: auto(r, [B.HEAD, B.NECK], 6) });
  for (const [t, y] of [[0.55, 0.075], [-0.42, 0.04]]) m.b.add(band([0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => ({ a: (k / 8) * TAU, y: hd + y + Math.sin((k / 8) * TAU) * 0.09 * t + 0.012 * Math.cos(k), rx: 0.112, rz: 0.121, z: -0.012 })), 0.026, 0.008, 30), rag, { bind: B.HEAD });
  m.b.add(torus(0.062, 0.011, 18, 6).move(0, hd - 0.05, -0.006), rope, { bind: B.NECK }); m.b.add(torus(0.065, 0.009, 18, 6).rz(0.12).move(0, hd - 0.034, -0.006), rope, { bind: B.NECK });
  m.b.add(ellipsoid(0.025, 0.018, 0.014, 9, 6).move(0.036, hd + 0.074, -0.119), DARK, { bind: B.HEAD, ao: 0.2 }); m.b.add(ellipsoid(0.0085, 0.0075, 0.006, 7, 5).move(0.036, hd + 0.073, -0.129), surf(0xff8a4a, L.PLAIN, 0.4, 0, 0.9), { bind: B.HEAD });
  // the yoke: a warped beam strapped across the shoulders, candles at both ends
  const Y = cy + 0.245, Z = 0.155;
  const beam = skinRings([-0.62, -0.6, -0.3, 0, 0.32, 0.6, 0.63].map((x, i) => ring([x, Y + 0.03 * Math.cos(x * 2.4) - 0.02 + (i === 2 ? 0.012 : 0), Z - 0.05 * x * x], 0.036, 0.034, 8, 4, undefined, [0, 1, 0], [0, 0, 1])), { cap0: true, cap1: true }).flip().noise(0.006, 11, 3);
  m.b.add(beam, wood, { bind: B.CHEST, crease: 40 });
  for (const s of [-1, 1]) {
    m.b.add(torus(0.048, 0.007, 12, 5).rz(Math.PI / 2).move(s * 0.44, Y - 0.005, Z - 0.012), iron, { bind: B.CHEST });
    m.b.add(tube(curve([[s * 0.07, Y - 0.02, Z - 0.04], [s * 0.12, cy + 0.235, 0.0], [s * 0.13, cy + 0.1, -0.125], [s * 0.15, cy - 0.02, -0.06], [s * 0.1, cy + 0.06, 0.12], [s * 0.07, Y - 0.05, Z + 0.02]], 22), 0.0095, 6), rope, { bind: auto(r, [B.CHEST, B.SPINE], 4) });
    for (let i = 0; i < 4; i++) candle(m, [s * (0.3 + i * 0.087), Y + 0.028 - i * 0.012, Z - 0.012 + (i & 1) * 0.014], 0.07 + hash(i, s + 3) * 0.11, 0.0185, B.CHEST, i * 3 + s + 2);
    m.b.add(chain([[s * 0.57, Y - 0.045, Z - 0.02], [s * 0.575, Y - 0.2, Z - 0.02]], 0.03, 0.004, 6), iron, { bind: B.CHEST });
    m.b.add(handBell(0.034, 11).move(s * 0.575, Y - 0.2, Z - 0.02), surf(0x77603a, L.METAL, 0.5, 0.9), { bind: B.CHEST });
  }
  m.b.shade = null;
  return m;
}

// ---- Lanceiro Juramentado: tall, narrow, faceless; a fan crest like half a bell

export const LANCEIRO_DIMS = human({ thigh: 0.485, shin: 0.475, spine: 0.13, chest: 0.18, neck: 0.28, shX: 0.205, upper: 0.31, fore: 0.285, hipX: 0.1 });
export function buildLanceiro(): Model {
  const m = newModel(makeRig(LANCEIRO_DIMS), 1.95), r = m.rig, d = r.d, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1];
  const steel = surf(0x70757a, L.PLATE, 0.42, 0.95), dark = surf(0x45494e, L.PLATE, 0.5, 0.9), mail = surf(0x4c5054, L.MAIL, 0.55, 0.85), tab = surf(0x6f6147, L.CLOTH, 0.93), tabIn = surf(0x2b251c, L.CLOTH, 1), br = surf(0x9c6d38, L.METAL, 0.4, 1), strap = surf(0x2b211a, L.LEATHER, 0.75);
  mud(m, 0.75, 0.35);
  legs(m, { cloth: mail, boot: dark, sole: strap, bootTop: 0.4 });
  for (const o of [{ y0: -0.04, y1: -0.4, r0: 0.08, r1: 0.058, arc: 3.9, face: 0, thick: 0.009, flare: 0.006, ridge: 0.014, z: 0.012, nv: 7 }, { y0: 0.07, y1: -0.04, r0: 0.08, r1: 0.082, arc: 2.5, face: 0, thick: 0.01, ridge: 0.03, point: 0.03, nv: 5 }]) pair(m, onBone(r, B.SHIN_R, limbPlate(o)), steel, l => ({ bind: l ? B.SHIN_L : B.SHIN_R, crease: 38 }));
  m.b.add(torsoPart(r, TORSO, 1.02), mail, { bind: torsoBind(r) });
  // pigeon-breasted cuirass, waisted hard
  m.b.add(sheet(32, 9, (q, v) => { const a = -q * TAU, s = Math.sin(a), c = Math.cos(a), f = sat(-c), y = lerp(cy + 0.225 + 0.03 * Math.abs(s) - 0.05 * f * f, py + 0.09, v), w = lerp(0.176, 0.128, smooth(0.25, 1, v)) * (1 - 0.18 * smooth(0.2, 0, v)), z = lerp(0.14, 0.108, smooth(0.35, 1, v)); return [s * w, y, c * z - f * Math.pow(1 - Math.abs(s), 2) * 0.045 * Math.sin(sat(v * 1.25) * 2.9)]; }, 0.012, { closedU: true }), steel, { bind: auto(r, [B.SPINE, B.CHEST], 6), crease: 38 });
  // long split tabard over the plates, front and back
  skirt(m, { top: py + 0.11, bottom: 0.27, r0: [0.142, 0.122], r1: [0.265, 0.27], s: tab, lining: tabIn, cols: 9, rows: 5, open: 0.12, folds: { n: 7, amp: 0.09, seed: 22 }, torn: 0.34, seed: 63, nu: 46, nv: 11, bell: 1.1 });
  m.b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: py + 0.1, rx: 0.147, rz: 0.127 })), 0.05, 0.012, 30), strap, { bind: torsoBind(r) }); m.b.add(lathe([[0.034, 0], [0.037, 0.006], [0.027, 0.013], [0.012, 0.018], [0.0006, 0.019]], 14).rx(-Math.PI / 2).move(0, py + 0.1, -0.133), br, { bind: B.PELVIS });
  arms(m, { sleeve: mail, glove: dark, k: 1.0 });
  for (const [bn, o] of [[B.FORE_R, { y0: -0.04, y1: -0.265, r0: 0.062, r1: 0.044, arc: 4.8, face: 0.9, thick: 0.008, flare: 0.012, nv: 6 }], [B.FORE_R, { y0: 0.06, y1: -0.035, r0: 0.062, r1: 0.064, arc: 2.5, face: 2.5, thick: 0.009, ridge: 0.036, nv: 5 }], [B.ARM_R, { y0: -0.13, y1: -0.27, r0: 0.073, r1: 0.063, arc: 3.6, face: 1.3, thick: 0.008, nv: 4 }]] as const) pair(m, onBone(r, bn, limbPlate(o)), steel, l => ({ bind: l ? LEFT(bn) : bn, crease: 38 }));
  // disc-shaped shoulder guards standing proud of the arm
  const disc = join(lathe([[0.0006, 0.045], [0.03, 0.042], [0.045, 0.026], [0.11, 0.006], [0.122, -0.012], [0.117, -0.014], [0.1, -0.004], [0.0006, 0.004]], 18), torus(0.075, 0.005, 20, 5).move(0, 0.022, 0)).rz(-0.95).move(d.shX + 0.055, cy + d.shY + 0.015, 0);
  pair(m, disc, steel, l => ({ bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 3), crease: 40 }));
  mantle(m, surf(0x4b4231, L.CLOTH, 0.95), tabIn, { len: 0.1, torn: 0.05, seed: 9, amp: 0.05, collar: 0.05, wide: 0.72 });
  // helm: a smooth tapering shell with one vertical slit and breaths punched like a grille
  const H = hd + 0.07, helm = sheet(26, 12, (q, v) => { const a = -q * TAU, s = Math.sin(a), c = Math.cos(a), f = sat(-c), e = lerp(1.5, -0.98, v), rr = Math.max(0.03, Math.pow(Math.max(0, Math.cos(e * 0.86)), 0.7)); const keel = Math.pow(f, 5) * 0.034 * smooth(0.2, 0.6, v); return [s * 0.098 * rr * (1 - 0.12 * smooth(0.6, 1, v)), Math.sin(e) * 0.158, c * (0.118 * rr + keel) - 0.01 - keel * 0]; }, 0.01, { closedU: true }).move(0, H, 0);
  m.b.add(helm, steel, { bind: B.HEAD, crease: 38 });
  m.b.add(box(0.009, 0.115, 0.02, 0.003).move(0, H + 0.02, -0.158), surf(0xffab5e, L.PLAIN, 0.5, 0, 0.55), { bind: B.HEAD }); m.b.add(box(0.078, 0.0085, 0.02, 0.003).move(0, H + 0.036, -0.143), surf(0xffab5e, L.PLAIN, 0.5, 0, 0.4), { bind: B.HEAD });
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) m.b.add(ellipsoid(0.004, 0.0095, 0.004, 5, 4).move(s * (0.026 + (i % 3) * 0.014), H - 0.05 - (i > 2 ? 0.026 : 0), -0.137 + (i % 3) * 0.0095), DARK, { bind: B.HEAD });
  // crest: nine flat fins fanned ear to ear, read as a broken halo from any distance
  for (let i = 0; i < 9; i++) { const a = lerp(-1.28, 1.28, i / 8), l = 0.2 + 0.05 * Math.cos(a * 1.4) - (i === 6 ? 0.11 : 0); m.b.add(prism([[-0.012, 0.0], [0.012, 0.0], [0.021, l * 0.8], [0, l], [-0.021, l * 0.8]], 0.009, 0.0028).move(0, 0.1 + 0.036 * Math.pow(Math.cos(a), 2), 0).rz(-a).move(0, H + 0.01, 0.012), i % 2 ? br : steel, { bind: B.HEAD, crease: 30 }); }
  m.b.add(tube(curve([...new Array(9)].map((_, i) => { const a = lerp(-1.4, 1.4, i / 8), q = 0.112 + 0.05 * Math.pow(Math.cos(a), 2); return [Math.sin(a) * q, H + 0.01 + Math.cos(a) * q, 0.012] as V3; }), 24), () => [0.0085, 0.016], 6, { ref: [0, 0, 1] }), br, { bind: B.HEAD });
  m.b.add(tube([[0.1, cy + 0.16, -0.11], [0.02, cy + 0.08, -0.17]], 0.005, 5), br, { bind: B.CHEST });
  m.b.shade = null;
  return m;
}

// ---- Arqueiro Cego: broad reed hat, bound eyes, uneven poncho

export const ARQUEIRO_DIMS = human({ thigh: 0.445, shin: 0.45, shX: 0.18, neck: 0.26, upper: 0.295, fore: 0.29, hipX: 0.09 });
export function buildArqueiro(): Model {
  const m = newModel(makeRig(ARQUEIRO_DIMS), 1.8), r = m.rig, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1];
  const skin = surf(0x9a8a78, L.LEATHER, 0.7), cloth = surf(0x4f5a4a, L.CLOTH, 0.95), in_ = surf(0x20251e, L.CLOTH, 1), under = surf(0x6a5a47, L.CLOTH, 0.93), reed = surf(0x8d774d, L.WOOD, 0.88), reed2 = surf(0x4d3f28, L.WOOD, 0.95), bind_ = surf(0xb9aa8c, L.CLOTH, 0.95), leather = surf(0x443124, L.LEATHER, 0.7), bone = surf(0xbfb294, L.BARK, 0.65);
  mud(m, 0.8, 0.45);
  legs(m, { cloth: under, boot: leather, sole: leather, bootTop: 0.5, wrap: bind_, k: 0.86 });
  m.b.add(torsoPart(r, { ...TORSO, waist: [0.112, 0.09], chest: [0.16, 0.112] }), under, { bind: torsoBind(r) });
  arms(m, { sleeve: under, glove: leather, k: 0.88, puff: 1.04 });
  pair(m, onBone(r, B.FORE_R, windings(0.2, 0.046, 0.036, 6, 0.005, 10).move(0, -0.26, 0.003)), bind_, l => ({ bind: l ? B.FORE_L : B.FORE_R }));
  oneBracer(m, leather);
  skirt(m, { top: py + 0.06, bottom: 0.52, r0: [0.142, 0.115], r1: [0.225, 0.21], s: under, lining: in_, cols: 8, rows: 3, open: 0.25, folds: { n: 7, amp: 0.1, seed: 5 }, torn: 0.3, seed: 15, nu: 38, nv: 7 });
  for (let i = 0; i < 2; i++) m.b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: py + 0.06 + i * 0.03 + Math.sin(k * 1.9 + i) * 0.007, rx: 0.147, rz: 0.12 })), 0.032, 0.012, 26), leather, { bind: torsoBind(r) });
  // poncho: long over the draw shoulder's back, short over the bow arm
  cape(m, { w0: 0.18, w1: 0.34, top: cy + 0.215, bottom: 0.5, z: 0.125, x: 0.05, curve: 0.85, s: cloth, lining: in_, cols: 5, rows: 5, folds: { n: 3.6, amp: 0.2, seed: 44 }, torn: 0.36, seed: 29, nu: 24, nv: 12 });
  mantle(m, cloth, in_, { len: 0.24, torn: 0.12, seed: 21, amp: 0.1, wide: 1.02 });
  // head: gaunt jaw, three turns of cloth over the eyes
  m.b.add(ellipsoid(0.078, 0.112, 0.09, 16, 12, p => { const f = sat(-p[2] / 0.09); p[0] *= 1 - 0.26 * sat(-p[1] / 0.11); p[2] -= f * 0.02 * smooth(0.02, 0, Math.abs(p[0])) * smooth(-0.045, -0.005, p[1]) * smooth(0.03, 0.005, p[1]); p[2] += f * 0.008 * smooth(0.006, 0, Math.abs(p[1] + 0.055)); }).move(0, hd + 0.07, -0.01), skin, { bind: B.HEAD });
  for (let i = 0; i < 3; i++) m.b.add(band([0, 1, 2, 3, 4, 5, 6].map(k => ({ a: (k / 6) * TAU, y: hd + 0.072 + i * 0.021 + Math.sin(k * 1.3 + i * 2) * 0.006, rx: 0.081, rz: 0.094, z: -0.011 })), 0.027, 0.006, 26), bind_, { bind: B.HEAD });
  for (const s of [-1, 1]) m.b.add(ellipsoid(0.009, 0.013, 0.004, 6, 5).move(s * 0.031, hd + 0.075, -0.103), surf(0x5a1a14, L.CLOTH, 0.7), { bind: B.HEAD });
  // hat: a shallow cone a metre across, woven, bitten on one side
  const hat = sheet(40, 6, (q, v) => { const a = -q * TAU, bite = 0.16 * smooth(0.42, 0, Math.abs(((q * TAU + 2.2) % TAU) - Math.PI)) * v, rr = lerp(0.012, 0.4 - bite * 0.7 + Math.sin(a * 23) * 0.006 * v, v); return [Math.sin(a) * rr, 0.118 - Math.pow(v, 0.8) * 0.145 + Math.sin(a * 2 + 1) * 0.013 * v + Math.sin(v * 40) * 0.0018, Math.cos(a) * rr]; }, 0.012, { closedU: true }).rx(-0.05).move(0, hd + 0.145, 0);
  addLined(m, hat, reed, reed2, B.HEAD);
  m.b.add(ellipsoid(0.03, 0.02, 0.03, 10, 6).move(0, hd + 0.262, 0), reed2, { bind: B.HEAD }); m.b.add(torus(0.1, 0.009, 20, 5).move(0, hd + 0.21, 0.0), bind_, { bind: B.HEAD });
  for (let i = 0; i < 9; i++) { const a = 2.0 + i * 0.32; m.b.add(tube([[Math.sin(a) * 0.37, hd + 0.13, Math.cos(a) * 0.37], [Math.sin(a) * 0.38, hd + 0.07 - hash(i, 1) * 0.06, Math.cos(a) * 0.38]], 0.0035, 4), reed2, { bind: B.HEAD }); }
  // quiver on the right hip, tail feathers up
  const q = join(tube([[0, -0.36, 0], [0, 0.1, 0]], t => lerp(0.042, 0.06, t), 10), torus(0.061, 0.008, 14, 5).move(0, 0.1, 0), torus(0.05, 0.007, 14, 5).move(0, -0.2, 0)).rx(-0.5).rz(0.12).move(0.215, py + 0.02, 0.07);
  m.b.add(q, leather, { bind: B.PELVIS });
  for (let i = 0; i < 6; i++) { const a = i * 1.05, ar = join(tube([[0, 0.05, 0], [0, 0.27, 0]], 0.0055, 5), ...[0, 1, 2].map(k => prism([[0.003, 0.18], [0.028, 0.2], [0.028, 0.28], [0.003, 0.26]], 0.003, 0.0008).ry(k * 2.1 + i))).move(Math.cos(a) * 0.03, 0.02 + hash(i, 9) * 0.05, Math.sin(a) * 0.03).rx(-0.5).rz(0.12).move(0.215, py + 0.02, 0.07); m.b.add(ar, i % 2 ? bone : surf(0x8fa0ab, L.CLOTH, 0.9), { bind: B.PELVIS }); }
  for (let i = 0; i < 7; i++) m.b.add(cone(0.01, 0.045 + hash(i, 4) * 0.03, 6).rx(Math.PI).move(-0.09 + i * 0.03, cy + 0.15 - Math.sin(i * 0.52) * 0.045, -0.155 - Math.sin(i * 0.52) * 0.02), bone, { bind: B.CHEST });
  m.b.shade = null;
  return m;
}
/** Archer's forearm guard on the bow arm only. */
function oneBracer(m: Model, s: ReturnType<typeof surf>): void {
  const p = onBone(m.rig, B.FORE_R, limbPlate({ y0: -0.05, y1: -0.24, r0: 0.056, r1: 0.044, arc: 4, face: -1.4, thick: 0.009, flare: 0.004, nv: 5 })); p.mirrorX();
  m.b.add(p, s, { bind: B.FORE_L, crease: 40 });
}

// ---- Guardião de Bronze: a walking bell-foundry furnace

export const GUARDIAO_DIMS = { ...scaleDims(human(), 1.42), thigh: 0.5, shin: 0.48, ankle: 0.17, hipX: 0.27, pelvis: 0.09, spine: 0.2, chest: 0.36, neck: 0.56, head: 0.08, shX: 0.56, shY: 0.36, upper: 0.5, fore: 0.52, hand: 0.14 };
export function buildGuardiao(): Model {
  const m = newModel(makeRig(GUARDIAO_DIMS), 2.8), r = m.rig, d = r.d, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1], b = m.b;
  const br = surf(0x9a6b38, L.METAL, 0.42, 1), dk = surf(0x4d3a28, L.METAL, 0.5, 0.95), vd = surf(0x4f8371, L.METAL, 0.62, 0.6), hot = surf(0xff7a2a, L.PLAIN, 0.5, 0, 0.75), iron = surf(0x3b3c40, L.METAL, 0.55, 0.9);
  b.shade = (x, y, z, nx, ny, _c, rgb) => { // verdigris runs down from every ledge
    const v = smooth(0.12, 0.5, fbm3(x * 2.2, y * 0.8, z * 2.2, 3) + 0.12 + ny * 0.12) * 0.8; const s = smooth(1.1, 0.2, y + nx * 0) * 0.25;
    if (rgb[0] > rgb[2]) for (let k = 0; k < 3; k++) rgb[k] = lerp(rgb[k], [0.26, 0.47, 0.4][k], v * 0.75) * (1 - s);
  };
  // legs: stubby columns with hoof-like shoes
  for (const [bn, part, s] of [
    [B.THIGH_R, lathe([[0.1, -0.5], [0.135, -0.46], [0.15, -0.3], [0.165, -0.08], [0.13, 0.03], [0.0006, 0.05]], 16), dk], [B.THIGH_R, join(torus(0.158, 0.02, 20, 7).move(0, -0.12, 0), torus(0.15, 0.02, 20, 7).move(0, -0.3, 0)), br],
    [B.SHIN_R, join(ellipsoid(0.135, 0.13, 0.145, 14, 9).move(0, 0, -0.01), lathe([[0.19, -0.5], [0.205, -0.47], [0.185, -0.4], [0.145, -0.22], [0.125, -0.08], [0.09, -0.03]], 16)), br], [B.SHIN_R, join(torus(0.196, 0.018, 22, 7).move(0, -0.44, 0), torus(0.14, 0.014, 20, 6).move(0, -0.2, 0)), dk],
  ] as [number, Part, ReturnType<typeof surf>][]) pair(m, onBone(r, bn, part), s, l => ({ bind: l ? LEFT(bn) : bn, crease: 40 }));
  const shoe = prism([[-0.17, 0.2], [0.17, 0.2], [0.2, 0.0], [0.19, -0.2], [0.1, -0.33], [-0.1, -0.33], [-0.19, -0.2], [-0.2, 0]], 0.17, 0.035).rx(Math.PI / 2).map(p => { const t = smooth(0.09, -0.09, p[1]); p[0] *= lerp(0.8, 1.05, t); p[2] = lerp(p[2] * 0.82, p[2], t); }).move(d.hipX, 0.088, 0);
  pair(m, shoe, iron, l => ({ bind: l ? B.FOOT_L : B.FOOT_R, crease: 40 }));
  b.add(join(ellipsoid(0.36, 0.2, 0.3, 20, 10).move(0, py - 0.02, 0), lathe([[0.4, -0.05], [0.43, -0.03], [0.41, 0.05], [0.33, 0.08]], 24).move(0, py + 0.02, 0)), dk, { bind: B.PELVIS });
  for (let i = 0; i < 7; i++) { const a = lerp(-1.1, 1.1, i / 6); b.add(prism([[-0.075, 0], [0.075, 0], [0.068, -0.3], [0, -0.36], [-0.068, -0.3]], 0.03, 0.009).move(0, 0, 0.42).ry(Math.PI + a).move(0, py + 0.02, 0), i % 2 ? br : vd, { bind: B.PELVIS, crease: 35 }); }
  // barrel chest of staves held by riveted hoops; the furnace shows between them
  const prof: V2[] = [[0.34, -0.02], [0.46, 0.06], [0.545, 0.28], [0.56, 0.5], [0.5, 0.72], [0.34, 0.88], [0.2, 0.93]], pr = (t: number): number => { const f = t * (prof.length - 1), k = Math.min(prof.length - 2, Math.floor(f)); return lerp(prof[k][0], prof[k + 1][0], smooth(0, 1, f - k) * 0.4 + (f - k) * 0.6); }, py2 = (t: number): number => { const f = t * (prof.length - 1), k = Math.min(prof.length - 2, Math.floor(f)); return lerp(prof[k][1], prof[k + 1][1], f - k); };
  const base = py + 0.13, chestBind = auto(r, [B.SPINE, B.CHEST], 8);
  b.add(lathe([...new Array(13)].map((_, i) => [pr(i / 12) * 0.93, py2(i / 12)] as V2), 28).move(0, base, 0), hot, { bind: chestBind });
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + 0.224, w = 0.224 * 0.93; b.add(sheet(4, 10, (u, v) => { const t = 1 - v, rr = pr(t) * (1 + 0.02 * Math.sin(u * Math.PI)), aa = a + (0.5 - u) * w * 2 * 0.94; return [-Math.sin(aa) * rr, base + py2(t), -Math.cos(aa) * rr * 0.95]; }, 0.026), i % 5 === 2 ? vd : br, { bind: chestBind, crease: 40 }); }
  for (const t of [0.14, 0.42, 0.72]) { const R = pr(t) + 0.014, y = base + py2(t); b.add(sheet(40, 1, (q, v) => { const a = -q * TAU; return [Math.sin(a) * R, y + (0.5 - v) * 0.075, Math.cos(a) * R * 0.95]; }, 0.03, { closedU: true }), dk, { bind: chestBind, crease: 35 }); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; b.add(rivet(0.02).move(0, 0, -R * 0.97 - 0.012).ry(a).move(0, y, 0), br, { bind: chestBind }); } }
  // firebox door
  b.add(join(torus(0.17, 0.028, 24, 8).rx(Math.PI / 2), ...[-0.08, 0, 0.08].map(x => box(0.022, 0.31, 0.03, 0.007).move(x, 0, 0))).move(0, base + 0.5, -0.565), iron, { bind: B.CHEST }); b.add(lathe([[0.16, 0], [0.0006, 0.004]], 20).rx(-Math.PI / 2).move(0, base + 0.5, -0.552), hot, { bind: B.CHEST });
  // twin stacks on the back
  for (const s of [-1, 1]) { b.add(join(tube(curve([[s * 0.2, base + 0.5, 0.42], [s * 0.24, base + 0.75, 0.58], [s * 0.25, base + 1.1, 0.6]], 9), 0.07, 10), torus(0.078, 0.016, 16, 6).move(s * 0.25, base + 1.1, 0.6), torus(0.076, 0.012, 16, 6).move(s * 0.25, base + 0.92, 0.6)), dk, { bind: B.CHEST }); b.add(ellipsoid(0.05, 0.02, 0.05, 10, 5).move(s * 0.25, base + 1.09, 0.6), hot, { bind: B.CHEST }); }
  // head: a small bell with a slit, half sunk between the shoulders
  b.add(join(lathe([[0.17, -0.07], [0.178, -0.06], [0.17, -0.035], [0.142, 0.03], [0.128, 0.12], [0.112, 0.18], [0.07, 0.215], [0.03, 0.222], [0.03, 0.25], [0.0006, 0.256]], 22), torus(0.146, 0.009, 22, 6).move(0, 0.02, 0), torus(0.12, 0.007, 22, 6).move(0, 0.158, 0)).move(0, hd + 0.02, -0.04), br, { bind: B.HEAD, crease: 40 });
  b.add(join(box(0.15, 0.028, 0.06, 0.006).move(0, 0.085, -0.12), box(0.022, 0.09, 0.06, 0.006).move(0, 0.045, -0.128)).move(0, hd + 0.02, -0.04), hot, { bind: B.HEAD }); b.add(torus(0.2, 0.04, 24, 8).move(0, hd - 0.05, -0.02), dk, { bind: B.CHEST });
  // arms: ball shoulders, sleeved pistons, bucket forearms
  const sh = join(ellipsoid(0.235, 0.215, 0.235, 18, 12), torus(0.215, 0.024, 24, 7).rz(1.2)).move(d.shX - 0.03, cy + d.shY, 0);
  pair(m, sh, br, l => ({ bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 2), crease: 45 }));
  for (const [bn, part, s] of [[B.ARM_R, lathe([[0.085, -0.5], [0.095, -0.42], [0.095, -0.1], [0.08, 0]], 12), iron], [B.ARM_R, join(torus(0.1, 0.02, 16, 6).move(0, -0.2, 0), torus(0.1, 0.02, 16, 6).move(0, -0.31, 0), torus(0.1, 0.02, 16, 6).move(0, -0.42, 0)), dk], [B.FORE_R, join(ellipsoid(0.125, 0.125, 0.125, 14, 9), lathe([[0.1, -0.54], [0.15, -0.52], [0.172, -0.44], [0.165, -0.28], [0.115, -0.08], [0.08, -0.05]], 16)), br], [B.FORE_R, join(torus(0.176, 0.017, 20, 6).move(0, -0.45, 0), torus(0.158, 0.014, 20, 6).move(0, -0.24, 0)), dk]] as [number, Part, ReturnType<typeof surf>][]) pair(m, onBone(r, bn, part), s, l => ({ bind: l ? LEFT(bn) : bn, crease: 40 }));
  const fst: Part[] = [box(0.11, 0.17, 0.17, 0.03).move(0.025, 0, 0.02)];
  for (let i = 0; i < 3; i++) fst.push(tube(curve([[0.05, 0.055 - i * 0.055, -0.03], [0.04, 0.055 - i * 0.055, -0.085], [-0.03, 0.055 - i * 0.055, -0.09], [-0.06, 0.055 - i * 0.055, -0.03], [-0.05, 0.055 - i * 0.055, 0.03]], 8), 0.029, 7));
  fst.push(tube(curve([[-0.02, 0.05, 0.09], [-0.065, 0.075, 0.04], [-0.07, 0.07, -0.03]], 6), 0.03, 7), box(0.13, 0.15, 0.1, 0.02).move(0.01, 0, 0.12));
  pair(m, onBone(r, B.HAND_R, join(...fst)), iron, l => ({ bind: l ? B.HAND_L : B.HAND_R, crease: 42 }));
  b.shade = null;
  return m;
}
