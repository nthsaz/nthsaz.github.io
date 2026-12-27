import { type Bind, L, type Part, type V2, type V3, box, cone, curve, ellipsoid, join, lathe, loft, prism, sheet, surf, torus, tube } from '../core/sculpt';
import { TAU, fbm3, hash, lerp, noise3, sat, smooth } from '../core/math';
import { DARK, type Model, addLined, cape, handBell, limbPlate, newModel, pair } from './anatomy';
import { B, LEFT, auto, human, makeRig, onBone, scaleDims } from './rig';

/** The King without a Clapper: a cathedral bell that learned to walk. The bell is his ribcage, its canons are his crown,
 *  and the light inside is all that is left of a head. Phase 2: the bronze splits and what it held shines out. */
export const REI_DIMS = { ...scaleDims(human(), 2.3), ankle: 0.22, shin: 0.62, thigh: 0.62, hipX: 0.4, pelvis: 0.06, spine: 0.26, chest: 0.4, neck: 0.98, head: 0.12, shX: 0.98, shY: 0.74, upper: 0.86, fore: 0.84, hand: 0.2 };

/** Bell silhouette: radius by height above the lip. */
const PROF: V2[] = [[1.1, 0], [1.14, 0.05], [1.1, 0.2], [0.96, 0.42], [0.83, 0.75], [0.755, 1.15], [0.715, 1.5], [0.66, 1.78], [0.52, 1.98], [0.3, 2.07], [0.0006, 2.09]];
const bellR = (h: number): number => { for (let i = 1; i < PROF.length; i++) if (h <= PROF[i][1]) { const t = (h - PROF[i - 1][1]) / (PROF[i][1] - PROF[i - 1][1]); return lerp(PROF[i - 1][0], PROF[i][0], t); } return 0; };

export function buildRei(phase: number): Model {
  const m = newModel(makeRig(REI_DIMS), 4.4), r = m.rig, d = r.d, b = m.b, cy = r.joint[B.CHEST][1], hd = r.joint[B.HEAD][1], split = phase > 1;
  const bronze = surf(0x8a5f34, L.METAL, 0.4, 1), bright = surf(0xd0a058, L.METAL, 0.28, 1), dark = surf(0x4a3524, L.METAL, 0.5, 0.95), iron = surf(0x34353a, L.METAL, 0.5, 0.92), under = surf(0x201c1c, L.CLOTH, 0.98), robe = surf(split ? 0x4a1512 : 0x651d1f, L.CLOTH, 0.85), robeIn = surf(0x1f0b0c, L.CLOTH, 0.98), fur = surf(0xb9ad97, L.GRASS, 0.98), gold = surf(0xd9ac5e, L.METAL, 0.25, 1);
  const inner = split ? surf(0xffa040, L.PLAIN, 0.5, 0, 1) : surf(0xffc27a, L.PLAIN, 0.5, 0, 0.5), melt = surf(0xff7a26, L.PLAIN, 0.6, 0, 0.95);
  const Y0 = 1.22, at = (a: number, h: number, o = 0): V3 => { const q = bellR(h) + o; return [-Math.sin(a) * q, Y0 + h, -Math.cos(a) * q]; };
  b.shade = (x, y, z, _a, ny, _c, rgb) => {
    if (rgb[0] <= rgb[2] || rgb[3] > 0) return;
    const run = fbm3(Math.atan2(x, z) * 4.5, y * 0.55, 3, 3), v = smooth(0.04, 0.42, run + 0.1 - ny * 0.1) * (rgb[0] > 0.45 && rgb[1] > 0.3 ? 0.75 : 0);
    for (let k = 0; k < 3; k++) rgb[k] = lerp(rgb[k], [0.27, 0.45, 0.39][k], v * 0.72);
  };
  // legs: short, plated, planted wide
  const leg = loft([{ y: d.ankle, x: d.hipX, rx: 0.13 }, { y: d.ankle + 0.4, x: d.hipX, rx: 0.17 }, { y: d.ankle + 0.64, x: d.hipX, rx: 0.15 }, { y: d.ankle + 1.0, x: d.hipX, rx: 0.21 }, { y: d.ankle + 1.3, x: d.hipX - 0.08, rx: 0.2 }], 12, 2);
  pair(m, leg, under, l => ({ bind: auto(r, l ? [B.THIGH_L, B.SHIN_L] : [B.THIGH_R, B.SHIN_R], 6) }));
  for (const [bn, o] of [[B.SHIN_R, { y0: 0.02, y1: -0.6, r0: 0.215, r1: 0.19, arc: 4.4, face: 0, thick: 0.03, flare: 0.03, ridge: 0.035, z: 0.02, nv: 8, nu: 14 }], [B.SHIN_R, { y0: 0.17, y1: -0.12, r0: 0.22, r1: 0.235, arc: 2.6, face: 0, thick: 0.034, ridge: 0.08, point: 0.08, nv: 6, nu: 12 }], [B.THIGH_R, { y0: -0.12, y1: -0.42, r0: 0.255, r1: 0.235, arc: 4, face: 0.3, thick: 0.03, flare: 0.015, nv: 5, nu: 14 }], [B.THIGH_R, { y0: -0.32, y1: -0.56, r0: 0.25, r1: 0.23, arc: 3.4, face: 0.2, thick: 0.026, point: 0.05, nv: 4, nu: 12 }]] as const) pair(m, onBone(r, bn, limbPlate(o)), bronze, l => ({ bind: l ? LEFT(bn) : bn, crease: 38 }));
  const foot = prism([[-0.15, 0.24], [0.15, 0.24], [0.17, 0.0], [0.2, -0.25], [0.12, -0.44], [0, -0.5], [-0.12, -0.44], [-0.2, -0.25], [-0.17, 0]], 0.2, 0.045).rx(Math.PI / 2).map(p => { const t = smooth(0.11, -0.1, p[1]); p[0] *= lerp(0.7, 1.05, t); p[1] *= lerp(1, 0.75, smooth(-0.1, -0.5, p[2])); p[1] -= smooth(-0.1, -0.5, p[2]) * 0.024; }).move(d.hipX, 0.102, 0);
  pair(m, foot, dark, l => ({ bind: l ? B.FOOT_L : B.FOOT_R, crease: 40 }));
  for (let i = 0; i < 3; i++) pair(m, sheet(12, 2, (q, v) => { const a = (q - 0.5) * 2.7, z = -0.1 - i * 0.13 - v * 0.1; return [Math.sin(a) * (0.195 - i * 0.008), Math.cos(a) * (0.2 - i * 0.045) + 0.05, z]; }, 0.02).flip().move(d.hipX, 0, 0), bronze, l => ({ bind: l ? B.FOOT_L : B.FOOT_R, crease: 40 }));
  // hips and a dark spine seen from below, so the bell is visibly hollow
  b.add(ellipsoid(0.52, 0.26, 0.4, 18, 10).move(0, r.joint[B.PELVIS][1] + 0.02, 0), under, { bind: B.PELVIS });
  b.add(loft([{ y: r.joint[B.PELVIS][1], rx: 0.28 }, { y: cy + 0.2, rx: 0.2 }, { y: cy + 0.75, rx: 0.3 }], 10, 2), under, { bind: auto(r, [B.PELVIS, B.SPINE, B.CHEST], 6) });
  // the bell: outside, inside, and the great lip
  const bell: Bind = B.CHEST, SEG = 56;
  b.add(lathe(PROF.map(([q, h]) => [q, Y0 + h]), SEG).map(p => { const f = fbm3(p[0] * 3, p[1] * 3, p[2] * 3, 2) * 0.012; p[0] *= 1 + f; p[2] *= 1 + f; }), bronze, { bind: bell, crease: 48 });
  b.add(lathe([[0.0006, Y0 + 1.95], [0.4, Y0 + 1.9], [0.6, Y0 + 1.6], [0.66, Y0 + 1.1], [0.8, Y0 + 0.5], [0.94, Y0 + 0.16], [1.1, Y0]], 36), split ? surf(0x8a3c14, L.METAL, 0.6, 0.3, 0.12) : dark, { bind: bell });
  for (const [h, t, s] of [[0.24, 0.02, bright], [0.31, 0.013, bronze], [0.86, 0.017, bright], [0.93, 0.01, bronze], [1.42, 0.012, bronze], [1.48, 0.018, bright], [1.7, 0.014, bright]] as const) b.add(torus(bellR(h) + 0.006, t, SEG, 6).move(0, Y0 + h, 0), s, { bind: bell });
  // frieze: sixteen arches, each with a bowed figure
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.196, h = 1.0, [x, y, z] = at(a, h + 0.16, 0.0), lean = Math.atan2(bellR(1.0) - bellR(1.35), 0.35);
    const put = (p: Part): Part => p.rx(-lean).ry(a).move(x, y, z);
    const arch: V2[] = [[-0.115, -0.18], [0.115, -0.18], [0.115, 0.08], [0.08, 0.17], [0, 0.215], [-0.08, 0.17], [-0.115, 0.08]], hole = arch.map(([u, v]) => [u * 0.76, (v - 0.01) * 0.82] as V2);
    b.add(put(prism(arch, 0.035, 0.009, [hole])), i % 4 === 0 ? bright : bronze, { bind: bell, crease: 35 });
    b.add(put(join(ellipsoid(0.027, 0.032, 0.02, 7, 5).move((hash(i, 2) - 0.5) * 0.03, 0.055, -0.004), loft([{ y: -0.15, rx: 0.058, rz: 0.018 }, { y: -0.03, rx: 0.045, rz: 0.022 }, { y: 0.028, rx: 0.03, rz: 0.018 }], 7, 1).rz((hash(i, 3) - 0.5) * 0.24))), bronze, { bind: bell });
  }
  // inscription band: worn glyph ticks
  for (let i = 0; i < 64; i++) { if (hash(i, 7) < 0.14) continue; const a = (i / 64) * TAU, [x, y, z] = at(a, 0.595, 0.004), lean = 0.36, k = hash(i, 8); const g = k < 0.35 ? join(box(0.012, 0.11, 0.016, 0.004), box(0.044, 0.012, 0.016, 0.004).move(0.016, 0.03, 0)) : k < 0.7 ? join(box(0.012, 0.11, 0.016, 0.004).move(-0.018, 0, 0), box(0.012, 0.11, 0.016, 0.004).move(0.018, 0, 0), box(0.044, 0.012, 0.016, 0.004).move(0, -0.045, 0)) : join(box(0.012, 0.075, 0.016, 0.004), torus(0.02, 0.006, 8, 4).rx(Math.PI / 2).move(0, 0.045, 0)); b.add(g.rx(-lean).ry(a).move(x, y, z), bright, { bind: bell }); }
  // cracks from the lip: black scars, or open wounds in phase 2
  const crack = (a0: number, pts: V2[], w: number) => { const c = curve(pts.map(([da, h]) => at(a0 + da, h, -0.004)), pts.length * 4); b.add(tube(c, t => [w * (1 - t * 0.8) * (0.7 + 0.6 * hash(Math.round(t * 40), a0 * 10)), 0.016], 5), split ? melt : DARK, { bind: bell, ao: split ? 1 : 0.2 }); };
  crack(0.35, [[0, 0.0], [0.05, 0.22], [-0.04, 0.46], [0.07, 0.7], [0.01, 1.05], [0.09, 1.4]], split ? 0.055 : 0.03); crack(0.35, [[-0.02, 0.46], [-0.14, 0.62], [-0.2, 0.9]], split ? 0.034 : 0.016); crack(0.35, [[0.06, 0.72], [0.2, 0.84], [0.24, 1.06]], split ? 0.03 : 0.013); crack(3.6, [[0, 0], [-0.06, 0.3], [0.03, 0.62], [-0.05, 0.95]], split ? 0.045 : 0.02);
  if (split) {
    crack(-0.7, [[0, 0], [0.07, 0.25], [-0.05, 0.6], [0.04, 1.0], [-0.06, 1.4], [0.0, 1.75]], 0.05); crack(1.9, [[0, 0.1], [-0.08, 0.5], [0.05, 0.9], [-0.03, 1.35]], 0.045); crack(-1.9, [[0, 0], [0.06, 0.4], [-0.06, 0.8]], 0.04);
    // a bite torn out of the front, jagged bronze curled round molten light
    const hole: V2[] = []; for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; hole.push([-0.42 + Math.cos(a) * (0.3 + noise3(i, 2, 1) * 0.16), 1.12 + Math.sin(a) * (0.34 + noise3(i, 5, 1) * 0.18)]); }
    const n = 14; b.add(sheet(n, 4, (q, v) => { const f = q * 11, i = Math.floor(f) % 11, j = (i + 1) % 11, t = f - Math.floor(f), ha = lerp(hole[i][0], hole[j][0], t), hh = lerp(hole[i][1], hole[j][1], t); return at(lerp(ha, -0.42, v), lerp(hh, 1.12, v), 0.012); }, 0.02, { closedU: true }), melt, { bind: bell });
    for (let i = 0; i < 11; i++) { const [ha, hh] = hole[i], p = at(ha, hh, 0.0), o = norm([p[0], 0, p[2]]), l = 0.16 + hash(i, 4) * 0.14; b.add(cone(0.085, l, 4, 0.05).aim(p, norm([o[0] + (ha + 0.42) * -0.9 * Math.cos(ha), (hh - 1.12) * 1.1, o[2] + (ha + 0.42) * 0.9 * Math.sin(ha)]), [o[0], o[1], o[2]]), bronze, { bind: bell, crease: 30 }); }
  }
  // crown: six canons rising into a cage, spikes between, a light where a face should be
  const H = hd + 0.02;
  b.add(join(lathe([[0.34, -0.12], [0.37, -0.09], [0.355, -0.02], [0.3, 0.02], [0.24, 0.02]], 28), torus(0.345, 0.03, 30, 7).move(0, -0.02, 0)).move(0, H, 0), bright, { bind: B.HEAD, crease: 40 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.52, s = Math.sin(a), c = Math.cos(a); b.add(tube(curve([[s * 0.31, H, c * 0.31], [s * 0.38, H + 0.24, c * 0.38], [s * 0.3, H + 0.47, c * 0.3], [s * 0.1, H + 0.6, c * 0.1], [0, H + 0.62, 0]], 14), t => 0.05 * (1 - t * 0.35), 8), bronze, { bind: B.HEAD }); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, l = (i % 2 ? 0.34 : 0.56) * (i === 4 ? 0.45 : 1); b.add(prism([[-0.052, 0], [0.052, 0], [0.033, l * 0.62], [0, l], [-0.033, l * 0.62]], 0.03, 0.009).rx(0.2).move(0, 0, -0.355).ry(a).move(0, H - 0.02, 0), i % 2 ? bright : gold, { bind: B.HEAD, crease: 30 }); if (!(i % 2)) b.add(ellipsoid(0.03, 0.036, 0.022, 9, 6).move(0, 0.05, -0.385).ry(a).move(0, H - 0.03, 0), i % 4 ? surf(0x3f8f86, L.PLAIN, 0.15) : surf(0x8a2028, L.PLAIN, 0.15), { bind: B.HEAD }); }
  b.add(join(ellipsoid(0.07, 0.09, 0.07, 10, 7).move(0, 0.65, 0), lathe([[0.045, 0.7], [0.012, 0.78], [0.05, 0.84], [0.0006, 0.9]], 8)).move(0, H, 0), gold, { bind: B.HEAD });
  b.add(loft([{ y: -0.02, rx: 0.1 }, { y: 0.12, rx: 0.17 }, { y: 0.26, rx: 0.15, z: 0.01 }, { y: 0.4, rx: 0.08, z: 0.02 }, { y: split ? 0.62 : 0.52, rx: 0.004, z: 0.03 }], 12, 2).noise(0.04, 7, 3).move(0, H, 0), inner, { bind: B.HEAD });
  for (const s of [-1, 1]) b.add(ellipsoid(0.036, 0.02, 0.02, 10, 6).rz(s * 0.35).move(s * 0.068, H + 0.17, -0.17), DARK, { bind: B.HEAD, ao: 0.1 });
  if (split) for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + 0.2, l = 0.3 + hash(i, 6) * 0.4; b.add(cone(0.06, l, 6, 0.1 * (hash(i, 9) - 0.5)).move(Math.sin(a) * 0.33, H + 0.08, Math.cos(a) * 0.33), melt, { bind: B.HEAD }); }
  // arms: shoulder bells, ribbed sleeves, great gauntlets
  const cap = join(lathe([[0.42, -0.36], [0.44, -0.34], [0.42, -0.26], [0.34, -0.12], [0.3, 0.04], [0.23, 0.17], [0.1, 0.23], [0.0006, 0.235]], 28), torus(0.385, 0.018, 30, 6).move(0, -0.2, 0), torus(0.312, 0.014, 28, 6).move(0, 0.01, 0), torus(0.09, 0.028, 14, 7).rx(Math.PI / 2).move(0, 0.29, 0)).rz(-0.62).move(d.shX - 0.01, cy + d.shY + 0.04, 0);
  pair(m, cap, bright, l => ({ bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 2.5), crease: 42 }));
  pair(m, lathe([[0.36, -0.3], [0.29, -0.1], [0.0006, 0.05]], 22).flip().rz(-0.62).move(d.shX - 0.01, cy + d.shY + 0.04, 0), DARK, l => ({ bind: auto(r, l ? [B.CLAV_L, B.ARM_L] : [B.CLAV_R, B.ARM_R], 2.5) }));
  for (const [bn, part, s] of [
    [B.ARM_R, lathe([[0.13, -0.86], [0.15, -0.7], [0.17, -0.3], [0.15, 0.04]], 14), under], [B.ARM_R, join(...[0, 1, 2, 3].map(i => lathe([[0.165, -0.05], [0.205, -0.035], [0.215, 0.02], [0.18, 0.06]], 18).move(0, -0.34 - i * 0.115, 0))), bronze],
    [B.FORE_R, join(ellipsoid(0.185, 0.18, 0.185, 16, 10), prism([[-0.07, 0.03], [0.07, 0.03], [0, 0.26]], 0.05, 0.014).rx(Math.PI / 2 + 0.5).move(0, -0.02, 0.14)), bright],
    [B.FORE_R, join(lathe([[0.15, -0.85], [0.2, -0.84], [0.23, -0.78], [0.225, -0.6], [0.24, -0.4], [0.21, -0.2], [0.15, -0.1]], 20, a => 1 + 0.03 * Math.cos(a * 6)), torus(0.238, 0.02, 24, 6).move(0, -0.76, 0), torus(0.245, 0.018, 24, 6).move(0, -0.42, 0)), bronze],
  ] as [number, Part, ReturnType<typeof surf>][]) pair(m, onBone(r, bn, part), s, l => ({ bind: l ? LEFT(bn) : bn, crease: 42 }));
  const hand: Part[] = [box(0.14, 0.25, 0.22, 0.045).move(0.04, 0, 0.03), box(0.17, 0.27, 0.15, 0.04).move(0.02, 0, 0.17)];
  for (let i = 0; i < 4; i++) { const y = 0.1 - i * 0.067; hand.push(tube(curve([[0.075, y, 0.0], [0.085, y, -0.08], [0.02, y, -0.125], [-0.07, y, -0.105], [-0.1, y, -0.03], [-0.07, y, 0.045]], 10), 0.037, 7), box(0.06, 0.062, 0.05, 0.014).move(0.075, y, -0.055)); }
  hand.push(tube(curve([[-0.01, 0.085, 0.14], [-0.09, 0.12, 0.07], [-0.115, 0.1, -0.03], [-0.08, 0.075, -0.09]], 7), 0.042, 7));
  pair(m, onBone(r, B.HAND_R, join(...hand)), dark, l => ({ bind: l ? B.HAND_L : B.HAND_R, crease: 42 }));
  // royal mantle: fur collar, long torn train, clasp chain
  const fr = sheet(48, 5, (q, v) => { const a = lerp(-2.25, 2.25, q), e = (v - 0.5) * 2, rr = 0.9 + Math.cos(e * 1.5) * 0.13, ruff = 1 + fbm3(q * 30, v * 5, 1, 2) * 0.06; return [Math.sin(a) * rr * ruff * 1.08, cy + d.shY + 0.2 - Math.abs(Math.sin(a)) * 0.02 + e * -0.16 - 0.14 * sat(-Math.cos(a)), Math.cos(a) * rr * ruff * 0.74 + 0.04]; }, 0.05);
  b.add(fr, fur, { bind: B.CHEST });
  for (let i = 0; i < 26; i++) { const a = lerp(-2.15, 2.15, i / 25); b.add(cone(0.017, 0.1, 5).rx(Math.PI).move(Math.sin(a) * 1.12, cy + d.shY + 0.17 - 0.14 * sat(-Math.cos(a)), Math.cos(a) * 0.79 + 0.04), DARK, { bind: B.CHEST }); }
  cape(m, { name: 'mantle', w0: 0.86, w1: 1.42, top: cy + d.shY + 0.14, bottom: 0.1, z: 0.74, curve: 1.15, s: robe, lining: robeIn, cols: 8, rows: 7, folds: { n: 5, amp: 0.24, seed: 5 }, torn: split ? 0.6 : 0.2, seed: 13, nu: 48, nv: 18, flare: 0.26, stiff: 0.1 });
  addTrim(m, gold, split);
  b.add(tube(curve([[-0.84, cy + d.shY - 0.02, -0.4], [-0.4, cy + d.shY - 0.2, -0.76], [0, cy + d.shY - 0.29, -0.79], [0.4, cy + d.shY - 0.2, -0.76], [0.84, cy + d.shY - 0.02, -0.4]], 18), 0.028, 7), gold, { bind: B.CHEST });
  for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5, x = lerp(-0.7, 0.7, t); b.add(handBell(0.05, 11).move(x, cy + d.shY - 0.11 - 0.2 * (1 - Math.pow(Math.abs(x) / 0.84, 1.7)), -0.79 + Math.abs(x) * 0.33), gold, { bind: B.CHEST }); }
  b.shade = null;
  return m;
}
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Gold bullion down both edges of the mantle. */
function addTrim(m: Model, s: ReturnType<typeof surf>, thin: boolean): void {
  const c = m.cloths[m.cloths.length - 1];
  for (const col of [0, c.cols - 1]) {
    const pts: V3[] = []; for (let k = 0; k <= c.rows - (thin ? 2 : 0); k++) pts.push(c.rest[col * (c.rows + 1) + k]);
    const cv = curve(pts, 20), t = tube(cv, () => [0.05, 0.018], 6, { ref: [0, 0, 1] });
    m.b.add(t, s, { bind: (_x, _y, _z, out, _u, v) => { const f = Math.min(c.rows - 1.001, Math.max(0, v * pts.length - 1)), k = Math.floor(f); out[0] = c.bone + col * c.rows + k; out[1] = 1 - (f - k); out[2] = c.bone + col * c.rows + k + 1; out[3] = f - k; } });
  }
}
export const _r = [addLined];
