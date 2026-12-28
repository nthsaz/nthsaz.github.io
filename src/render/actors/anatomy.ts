import { type Bind, Builder, L, type Part, type Surf, type V2, type V3, box, curve, ellipsoid, join, lathe, loft, prism, ring, sheet, skinRings, surf, torus, tube } from '../core/sculpt';
import { TAU, fbm3, hash, lerp, noise3, sat, smooth } from '../core/math';
import { B, type ClothSpec, LEFT, type Rig, along, auto, clothBind, clothRest, onBone } from './rig';

/** Everything a character model needs: skinned geometry plus the cloth that hangs from it. */
/** Additional rigid bone outside the humanoid set (spectral arms, halo). `at` is its bind position; `seg` counts from the root of its chain. */
export interface Extra { bone: number; parent: number; at: V3; side: number; seg: number }
export interface Model { rig: Rig; b: Builder; cloths: ClothSpec[]; bones: number; height: number; extras?: Extra[] }
export const newModel = (rig: Rig, height: number): Model => ({ rig, b: new Builder(true), cloths: [], bones: B.N, height });

/** Adds a right-side part and its mirrored left twin. */
export function pair(m: Model, p: Part, s: Surf, bind: (left: boolean) => Parameters<Builder['add']>[2]): void {
  m.b.add(p.clone(), s, bind(false)); m.b.add(p.mirrorX(), s, bind(true));
}
/** Lays a cord on the body: every point within `reach` of it settles on the middle of the vertices nearest to it, `off` outside. Points must start outside. */
export function lay(pts: V3[], on: Part[], off: number, reach = 0.24): V3[] {
  return pts.map(p => {
    let near = 1e9; for (const o of on) for (let k = 0; k < o.p.length; k += 3) near = Math.min(near, (o.p[k] - p[0]) ** 2 + (o.p[k + 1] - p[1]) ** 2 + (o.p[k + 2] - p[2]) ** 2);
    const d = Math.sqrt(near), pull = smooth(reach, reach * 0.7, d); if (pull <= 0) return p;
    let x = 0, y = 0, z = 0, w = 0; for (const o of on) for (let k = 0; k < o.p.length; k += 3) { const q = Math.sqrt((o.p[k] - p[0]) ** 2 + (o.p[k + 1] - p[1]) ** 2 + (o.p[k + 2] - p[2]) ** 2) - d; if (q > 0.09) continue; const g = Math.exp(-q * 45); x += o.p[k] * g; y += o.p[k + 1] * g; z += o.p[k + 2] * g; w += g; }
    x /= w; y /= w; z /= w; const l = Math.hypot(p[0] - x, p[1] - y, p[2] - z) || 1, m = (a: number, b: number): number => lerp(b, a + ((b - a) / l) * off, pull);
    return [m(x, p[0]), m(y, p[1]), m(z, p[2])];
  });
}

// ---- legs

export interface LegStyle { cloth: Surf; boot: Surf; sole: Surf; bootTop: number; wrap?: Surf; k?: number }
export function legs(m: Model, st: LegStyle): void {
  const { rig } = m, d = rig.d, u = d.u, k = st.k ?? 1, x = d.hipX, hip = d.ankle + d.shin + d.thigh, knee = d.ankle + d.shin;
  const sec = (y: number, r: number, z = 0, rz = r) => ({ y, x, z: z * u, rx: r * u * k, rz: rz * u * k });
  const leg = loft([sec(d.ankle * 0.9, 0.046), sec(d.ankle + d.shin * 0.3, 0.052, 0.006), sec(d.ankle + d.shin * 0.68, 0.066, 0.014, 0.07), sec(knee - 0.02 * u, 0.058, -0.002, 0.064), sec(knee + 0.04 * u, 0.064, -0.006, 0.07), sec(knee + d.thigh * 0.5, 0.077, 0, 0.086), { ...sec(hip - 0.04 * u, 0.074, 0.004, 0.098), x: x - 0.02 * u }, { ...sec(hip + 0.04 * u, 0.055, 0.006, 0.085), x: x - 0.034 * u }], 12, 2, true);
  leg.map(p => { const f = fbm3(p[0] * 16 / u, p[1] * 11 / u, p[2] * 16 / u, 2) * 0.012 * u; p[0] += f; p[2] += f * 0.7; });
  const bones = [B.THIGH_R, B.SHIN_R, B.FOOT_R];
  pair(m, leg, st.cloth, l => ({ bind: along(rig, bones.map(q => (l ? LEFT(q) : q)), 0.075 * u) }));
  // boot: foot along -z, then a shaft
  const F: [number, number, number, number][] = [[0.074, 0.05, 0.02, 0.03], [0.062, 0.056, 0.034, 0.046], [0.03, 0.066, 0.038, 0.062], [-0.01, 0.063, 0.038, 0.06], [-0.045, 0.05, 0.04, 0.046], [-0.088, 0.039, 0.046, 0.032], [-0.13, 0.034, 0.045, 0.026], [-0.165, 0.031, 0.036, 0.021], [-0.187, 0.029, 0.021, 0.014], [-0.195, 0.028, 0.006, 0.006]];
  const foot = skinRings(F.map(([z, y, rx, ry]) => ring([x + (z < -0.05 ? (z + 0.05) * -0.07 * u : 0), y * u, z * u], rx * u * k, ry * u, 14, 2.5, undefined, [1, 0, 0], [0, 1, 0])), { cap0: true, cap1: true });
  foot.map(p => { p[1] = Math.max(p[1], 0.02 * u); });
  pair(m, foot, st.boot, l => ({ bind: l ? B.FOOT_L : B.FOOT_R }));
  const out: V2[] = [];
  for (const [w, z] of [[0, 0.082], [0.03, 0.074], [0.041, 0.045], [0.04, 0.0], [0.043, -0.05], [0.051, -0.1], [0.049, -0.145], [0.035, -0.182], [0.012, -0.203], [-0.012, -0.201], [-0.033, -0.176], [-0.044, -0.14], [-0.046, -0.1], [-0.04, -0.05], [-0.038, 0], [-0.04, 0.045], [-0.03, 0.074]]) out.push([w * u * k, z * u]);
  pair(m, join(prism(out, 0.016 * u, 0.004 * u).rx(Math.PI / 2).move(x, 0.018 * u, 0), box(0.074 * u * k, 0.02 * u, 0.07 * u, 0.006 * u).move(x, 0.01 * u, 0.04 * u)), st.sole, l => ({ bind: l ? B.FOOT_L : B.FOOT_R }));
  const top = d.ankle + d.shin * st.bootTop, sh = loft([
    { y: 0.06 * u, x, z: 0.016 * u, rx: 0.042 * u * k, rz: 0.052 * u * k }, { y: d.ankle + 0.03 * u, x, z: 0.008 * u, rx: 0.046 * u * k, rz: 0.051 * u * k },
    { y: lerp(d.ankle, top, 0.55), x, z: 0.01 * u, rx: 0.063 * u * k, rz: 0.07 * u * k }, { y: top - 0.02 * u, x, z: 0.01 * u, rx: 0.074 * u * k, rz: 0.08 * u * k }, { y: top, x, z: 0.01 * u, rx: 0.079 * u * k, rz: 0.085 * u * k }, { y: top - 0.006 * u, x, z: 0.01 * u, rx: 0.067 * u * k, rz: 0.072 * u * k }], 12, 2, false);
  sh.map(p => { p[2] += Math.sin(p[1] * 90 / u) * 0.0022 * u; });
  pair(m, sh, st.boot, l => ({ bind: along(rig, [B.SHIN_R, B.FOOT_R].map(q => (l ? LEFT(q) : q)), 0.045 * u) }));
  if (st.wrap) {
    const lo = st.bootTop < 0.35 ? st.bootTop - 0.02 : st.bootTop - 0.03, w = windings(d.shin * (0.84 - lo), 0.071 * u * k, 0.062 * u * k, st.bootTop < 0.35 ? 6 : 4, 0.008 * u).move(x, d.ankle + d.shin * lo, 0.009 * u);
    pair(m, w, st.wrap, l => ({ bind: along(rig, [B.SHIN_R, B.FOOT_R].map(q => (l ? LEFT(q) : q)), 0.04 * u) }));
  }
}
/** Overlapping bandage turns around a vertical limb of height h (bottom at 0). */
export function windings(h: number, r0: number, r1: number, turns: number, thick: number, seg = 12): Part {
  const out = new Array(turns).fill(0).map((_, i) => {
    const y = (i / turns) * h, hh = (h / turns) * 1.35, r = lerp(r1, r0, (i + 0.5) / turns), tilt = (hash(i, 5) - 0.5) * 0.35;
    return lathe([[r, 0], [r + thick, hh * 0.12], [r + thick * 1.25, hh * 0.5], [r + thick * 0.8, hh * 0.9], [r - thick * 0.6, hh]], seg).map(p => { p[1] += p[0] * tilt + y + noise3(p[0] * 30, i, p[2] * 30) * thick; });
  });
  return join(...out);
}

// ---- torso, arms, hands

export interface TorsoShape { hips: V2; waist: V2; ribs: V2; chest: V2; neck: number; belly?: number }
export const TORSO: TorsoShape = { hips: [0.15, 0.115], waist: [0.128, 0.1], ribs: [0.158, 0.118], chest: [0.176, 0.122], neck: 0.062 };
export function torsoPart(r: Rig, t: TorsoShape, puff = 1, seg = 20): Part {
  const d = r.d, u = d.u, py = r.joint[B.PELVIS][1], cy = r.joint[B.CHEST][1], ny = r.joint[B.NECK][1], s = u * puff;
  const g = loft([
    { y: py - 0.13 * u, rx: t.hips[0] * s * 0.82, rz: t.hips[1] * s * 0.86, z: 0.004 * u }, { y: py - 0.03 * u, rx: t.hips[0] * s, rz: t.hips[1] * s, z: 0.004 * u, n: 2.3 },
    { y: py + 0.1 * u, rx: t.waist[0] * s, rz: t.waist[1] * s, z: -0.004 * u - (t.belly ?? 0) * u * 0.5, n: 2.3 }, { y: cy + 0.02 * u, rx: t.ribs[0] * s, rz: t.ribs[1] * s, z: 0.004 * u - (t.belly ?? 0) * u * 0.3, n: 2.4 },
    { y: cy + 0.12 * u, rx: t.chest[0] * s, rz: t.chest[1] * s, z: 0.008 * u, n: 2.5 }, { y: cy + 0.2 * u, rx: t.chest[0] * s * 0.86, rz: t.chest[1] * s * 0.84, z: 0.012 * u, n: 2.3 },
    { y: ny - 0.015 * u, rx: t.neck * s * 1.32, rz: t.neck * s * 1.22, z: 0.008 * u }, { y: ny + 0.05 * u, rx: t.neck * s, rz: t.neck * s, z: 0.0 }, { y: ny + 0.12 * u, rx: t.neck * s * 0.94, rz: t.neck * s * 0.94, z: -0.006 * u }], seg, 2);
  return g;
}
export const torsoBind = (r: Rig): ReturnType<typeof auto> => auto(r, [B.PELVIS, B.SPINE, B.CHEST, B.NECK], 6);

export interface ArmStyle { sleeve: Surf; glove: Surf; skin?: Surf; k?: number; puff?: number; foreK?: number }
/** Arm in bone space, both sides; returns nothing, adds sleeve and fists. */
export function arms(m: Model, st: ArmStyle): void {
  const { rig } = m, d = rig.d, u = d.u, k = (st.k ?? 1) * u, L1 = d.upper, L2 = d.fore, pf = st.puff ?? 1, fk = (st.foreK ?? 1) * k;
  const arm = loft([
    { y: -(L1 + L2) - 0.005 * u, rx: 0.031 * fk, rz: 0.029 * fk }, { y: -(L1 + L2 * 0.7), rx: 0.038 * fk, rz: 0.037 * fk }, { y: -(L1 + L2 * 0.28), rx: 0.05 * fk * pf, rz: 0.05 * fk * pf, z: 0.004 * u },
    { y: -L1 - 0.01 * u, rx: 0.045 * k * pf, rz: 0.048 * k * pf, z: 0.007 * u }, { y: -L1 * 0.55, rx: 0.056 * k * pf, rz: 0.06 * k * pf }, { y: -L1 * 0.16, rx: 0.069 * k * pf, rz: 0.075 * k * pf, x: -0.004 * u }, { y: 0.035 * u, rx: 0.052 * k, rz: 0.058 * k, x: -0.02 * u }, { y: 0.06 * u, rx: 0.02 * k, rz: 0.026 * k, x: -0.03 * u }], 12, 3);
  arm.map(p => { const el = Math.exp(-Math.pow((p[1] + L1 + 0.02 * u) / (0.085 * u), 2)), wr = Math.exp(-Math.pow((p[1] + L1 + L2 * 0.8) / (0.05 * u), 2)), ang = Math.atan2(p[2], p[0]); const w = Math.sin(p[1] * 125 / u + ang * 1.5) * 0.0052 * u * (el + wr * 0.8) * pf, f = fbm3(p[0] * 20 / u, p[1] * 13 / u, p[2] * 20 / u, 2) * 0.012 * u * pf; p[0] += f + Math.cos(ang) * w; p[2] += f + Math.sin(ang) * w; });
  pair(m, onBone(rig, B.ARM_R, arm), st.sleeve, l => ({ bind: along(rig, [B.ARM_R, B.FORE_R].map(q => (l ? LEFT(q) : q)), 0.06 * u) }));
  pair(m, onBone(rig, B.HAND_R, fist(u * (st.k ?? 1) * 1.08)), st.glove, l => ({ bind: l ? B.HAND_L : B.HAND_R }));
}
/** Closed right hand around the local y axis: knuckles towards -z, wrist towards +z, back of the hand on +x. */
export function fist(s: number): Part {
  const palm = skinRings([
    ring([0.004, 0, 0.098], 0.022, 0.028, 10, 2.2, undefined, [1, 0, 0], [0, 1, 0]), ring([0.008, 0.002, 0.07], 0.022, 0.034, 10, 2.4, undefined, [1, 0, 0], [0, 1, 0]), ring([0.014, 0.001, 0.036], 0.021, 0.043, 10, 2.8, undefined, [1, 0, 0], [0, 1, 0]),
    ring([0.017, 0, 0.004], 0.018, 0.045, 10, 3, undefined, [1, 0, 0], [0, 1, 0]), ring([0.02, 0, -0.018], 0.011, 0.04, 10, 3, undefined, [1, 0, 0], [0, 1, 0])], { cap0: true, cap1: true });
  const parts = [palm];
  for (let i = 0; i < 4; i++) {
    const y = 0.033 - i * 0.0222, l = [0.96, 1.04, 1, 0.86][i];
    parts.push(tube(curve([[0.02, y, 0.0], [0.023, y, -0.026 * l], [0.004, y - 0.001, -0.039 * l], [-0.017, y - 0.002, -0.031 * l], [-0.023, y - 0.002, -0.01], [-0.016, y - 0.002, 0.008]], 9), t => lerp(0.0136, 0.0112, t), 6));
  }
  parts.push(tube(curve([[-0.002, 0.026, 0.052], [-0.018, 0.034, 0.03], [-0.027, 0.03, 0.002], [-0.024, 0.018, -0.026]], 6), t => lerp(0.0145, 0.0105, t), 6));
  return join(...parts).scale(s);
}

// ---- cloth garments

export interface Folds { n: number; amp: number; seed: number }
/** Radial fold offset for angle a (radians) that deepens with v. */
export const fold = (f: Folds, a: number, v: number): number => {
  const c = Math.cos(a), s = Math.sin(a), w = Math.sin(a * f.n + noise3(c * 1.4 + f.seed, s * 1.4, v * 0.8) * 2.6);
  // rounded crests, tight valleys: hanging cloth rather than a sine wave
  return ((1 - 1.7 * Math.pow(1 - Math.abs(w * 0.5 + 0.5), 1.6)) * 0.6 + Math.sin(a * Math.round(f.n * 1.9) + f.seed + v) * 0.26) * f.amp * smooth(0.02, 0.9, v);
};
/** Torn hem: how much of the last stretch is missing at parameter u (0..1). */
export const torn = (seed: number, u: number, amt: number): number => {
  const c = Math.cos(u * TAU), s = Math.sin(u * TAU);
  return amt * Math.pow(Math.abs(noise3(c * 1.9 + seed, s * 1.9, 3)) * 0.8 + Math.abs(noise3(c * 5.2, s * 5.2 + seed, 9)) * 0.55, 1.35);
};

export interface SkirtStyle {
  top: number; bottom: number; r0: V2; r1: V2; s: Surf; lining: Surf; cols: number; rows: number; nu?: number; nv?: number;
  /** opening half-angle at the front, radians (0 = closed ring) */
  open?: number; folds: Folds; torn: number; seed: number; thick?: number; stiff?: number; z0?: number; z1?: number; name?: string; parent?: number;
  /** extra length by angle: 0 front .. 1 back */
  train?: number; bell?: number;
}
/** Skirt, coat tails or gown: hangs from the pelvis as a ring of cloth strips. */
export function skirt(m: Model, st: SkirtStyle): ClothSpec {
  const open = st.open ?? 0, closed = open === 0, span = TAU - open * 2, nu = st.nu ?? 40, nv = st.nv ?? 9, u = m.rig.d.u;
  // u runs front -> right -> back -> left, so with v going down the sheet's outside faces out
  const base = (q: number, v: number, detail: boolean): V3 => {
    const a = Math.PI + open + (1 - q) * span, sx = Math.sin(a), cz = Math.cos(a), back = sat(cz * 0.5 + 0.5);
    const e = Math.pow(v, st.bell ?? 0.85), rx = lerp(st.r0[0], st.r1[0], e), rz = lerp(st.r0[1], st.r1[1], e);
    const f = detail ? 1 + fold(st.folds, a, v) : 1;
    const len = 1 + (st.train ?? 0) * back - (detail ? torn(st.seed, q, st.torn) : 0);
    return [sx * rx * f, lerp(st.top, st.bottom, v * len), cz * rz * f + lerp(st.z0 ?? 0, st.z1 ?? 0, v) + (st.train ?? 0) * back * v * v * 0.5 * u];
  };
  const c: ClothSpec = { name: st.name ?? 'skirt', cols: st.cols, rows: st.rows, closed, parent: new Array(st.cols).fill(st.parent ?? B.PELVIS), rest: clothRest(st.cols, st.rows, closed, (q, v) => base(q, v, false)), stiff: st.stiff ?? 0.18, drag: 0.03, grav: 1, wind: 1, bone: m.bones };
  m.bones += st.cols * st.rows; m.cloths.push(c);
  const p = sheet(nu, nv, (q, v) => base(q, v, true), st.thick ?? 0.012 * u, { closedU: closed });
  addLined(m, p, st.s, st.lining, clothBind(c, st.parent ?? B.PELVIS));
  return c;
}
/** Adds a sheet with a darker inner face. */
export function addLined(m: Model, p: Part, outside: Surf, inside: Surf, bind: Bind): void {
  const half = p.n / 2, a: number[] = [], c: number[] = [];
  for (let i = 0; i < p.i.length; i += 3) { const t = [p.i[i], p.i[i + 1], p.i[i + 2]]; (t.every(q => q >= half) ? c : a).push(...t); }
  const o = p.clone(); o.i = a; const n = p.clone(); n.i = c;
  m.b.add(o, outside, { bind, crease: 62 }); m.b.add(n, inside, { bind, crease: 62 });
}

export interface CapeStyle { w0: number; w1: number; top: number; bottom: number; z: number; curve: number; s: Surf; lining: Surf; cols?: number; rows?: number; folds: Folds; torn: number; seed: number; parent?: number; x?: number; stiff?: number; name?: string; nu?: number; nv?: number; flare?: number }
/** Cape hanging from the upper back. */
export function cape(m: Model, st: CapeStyle): ClothSpec {
  const cols = st.cols ?? 5, rows = st.rows ?? 6, u = m.rig.d.u;
  const base = (q: number, v: number, detail: boolean): V3 => {
    // q 0..1 runs from the wearer's right (+x) to left, so the outside faces backwards
    const e = q * 2 - 1, w = lerp(st.w0, st.w1, Math.pow(v, 0.8)), a = e * st.curve;
    const f = detail ? fold(st.folds, q * Math.PI * 2, v) * 0.32 * u : 0;
    const len = 1 - (detail ? torn(st.seed, q, st.torn) : 0);
    return [(st.x ?? 0) - Math.sin(a) / Math.sin(st.curve) * w, lerp(st.top, st.bottom, v * len) - e * e * 0.03 * u * (1 - v), st.z - (1 - Math.cos(a)) * w * 0.9 + (st.flare ?? 0.1) * u * v + f + smooth(0, 0.16, v) * 0.02 * u];
  };
  const c: ClothSpec = { name: st.name ?? 'cape', cols, rows, closed: false, parent: new Array(cols).fill(st.parent ?? B.CHEST), rest: clothRest(cols, rows, false, (q, v) => base(q, v, false)), stiff: st.stiff ?? 0.06, drag: 0.035, grav: 1, wind: 1.3, bone: m.bones };
  m.bones += cols * rows; m.cloths.push(c);
  addLined(m, sheet(st.nu ?? 20, st.nv ?? 14, (q, v) => { const p = base(q, v, true); return p; }, 0.012 * u), st.s, st.lining, clothBind(c, st.parent ?? B.CHEST));
  return c;
}

// ---- heads

/** Forward lean of the hood rim: the brow juts, the sides sweep back to the throat. */
const brow = (top: number, low: number): number => low * 0.075 - top * top * 0.04;
/** Soft cowl: a rounded crown that slumps backwards into loose folds, never a point. `slump` drops the back, `open` widens the face opening. */
export function hood(m: Model, s: Surf, lining: Surf, o: { k?: number; slump?: number; open?: number; seed?: number; rim?: Surf } = {}): void {
  const { rig } = m, u = rig.d.u * (o.k ?? 1), hy = rig.joint[B.HEAD][1] + 0.07 * rig.d.u, op = o.open ?? 1, sl = o.slump ?? 1, sd = o.seed ?? 0;
  // [v, y, z, rx, ryTop, ryBottom]
  const K: number[][] = [
    [0, -0.012, -0.112, 0.082 * op, 0.118 * op, 0.125], [0.05, -0.012, -0.128, 0.1 * op, 0.137 * op, 0.142], [0.13, -0.01, -0.108, 0.117, 0.145, 0.15], [0.32, 0, -0.035, 0.129, 0.146, 0.165],
    [0.52, -0.004, 0.045, 0.129, 0.138, 0.18], [0.7, -0.034 * sl, 0.112, 0.116, 0.122, 0.17], [0.85, -0.086 * sl, 0.158, 0.09, 0.094, 0.13], [0.95, -0.128 * sl, 0.178, 0.05, 0.05, 0.07], [1, -0.146 * sl, 0.182, 0.0002, 0.0002, 0.0002]];
  const at = (v: number, k: number) => { let i = 0; while (i < K.length - 2 && v > K[i + 1][0]) i++; const t = (v - K[i][0]) / (K[i + 1][0] - K[i][0]), f = smooth(0, 1, t) * 0.5 + t * 0.5; return lerp(K[i][k], K[i + 1][k], f); };
  const p = sheet(32, 16, (q, v) => {
    const a = -q * TAU, c = Math.cos(a), n = Math.sin(a), top = sat(-n), low = sat(n);
    // soft sag lines sweep from the brow back and down
    const sag = Math.sin(v * 15 + n * 4 + sd) * 0.05 * smooth(0.12, 0.5, v) * smooth(1, 0.8, v) * (0.35 + low * 0.9 + Math.abs(c) * 0.3);
    const lump = fbm3(c * 1.9 + sd, n * 1.9, v * 4, 2) * 0.09 * smooth(0.03, 0.4, v);
    const r = 1 + sag + lump, square = 1 - 0.06 * Math.pow(Math.abs(c), 6);
    return [c * at(v, 3) * r * square * (1 - low * low * 0.42 * (1 - smooth(0, 0.35, v))) * u, hy + (-n * (n < 0 ? at(v, 4) : at(v, 5)) * r + at(v, 1)) * u, (at(v, 2) + brow(top, low) * (1 - v) * (1 - v)) * u];
  }, 0.014 * u, { closedU: true });
  addLined(m, p, s, lining, auto(rig, [B.HEAD, B.NECK, B.CHEST], 7));
  // rolled hem round the opening
  const rim = tube([...new Array(27)].map((_, i) => { const a = -(i / 26) * TAU, c = Math.cos(a), n = Math.sin(a), low = sat(n), top = sat(-n); return [c * 0.089 * op * (1 - low * low * 0.42) * u, hy + (-n * (n < 0 ? 0.126 * op : 0.132) - 0.012) * u, (-0.124 + brow(top, low)) * u] as V3; }), 0.0085 * u, 6, { caps: false });
  m.b.add(rim, o.rim ?? s, { bind: auto(rig, [B.HEAD, B.NECK, B.CHEST], 7) });
}
/** Short shoulder mantle laid over chest and upper arms. */
export function mantle(m: Model, s: Surf, lining: Surf, o: { len?: number; wide?: number; torn?: number; seed?: number; amp?: number; n?: number; collar?: number } = {}): void {
  const { rig } = m, d = rig.d, u = d.u, ny = rig.joint[B.NECK][1], len = (o.len ?? 0.2) * u, wd = o.wide ?? 1, sd = o.seed ?? 3, col = (o.collar ?? 0.075) * u;
  const p = sheet(44, 9, (q, v) => {
    const a = -q * TAU, c = Math.sin(a), z = Math.cos(a), side = Math.abs(c), f = 1 + fold({ n: o.n ?? 9, amp: o.amp ?? 0.085, seed: sd }, a, v);
    // neck -> shoulder slope -> drop past the deltoid
    const t = v * 1.0, rx = lerp(0.078, 0.285 * wd, Math.pow(sat(t * 1.45), 0.75)) * u * f, rz = lerp(0.076, 0.178 * wd, Math.pow(sat(t * 1.35), 0.7)) * u * f;
    const drop = smooth(0.42, 1, t) * (len - torn(sd, q, o.torn ?? 0.06) * u) * (0.75 + 0.35 * (1 - side)) + smooth(0, 0.5, t) * 0.075 * u;
    return [c * rx, ny + col * Math.pow(1 - sat(t * 3), 1.5) + 0.025 * u - drop, z * rz + 0.006 * u];
  }, 0.013 * u, { closedU: true });
  addLined(m, p, s, lining, auto(rig, [B.CHEST, B.NECK, B.CLAV_R, B.CLAV_L, B.ARM_R, B.ARM_L], 4));
}

// ---- trim

/** Strap or belt that follows an elliptical body section. `pts` lists angle (0 = front, + = wearer's left), height, and radii. */
export function band(pts: { a: number; y: number; rx: number; rz: number; z?: number }[], w: number, thick: number, steps = 40): Part {
  const at = (t: number) => { const f = t * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(f)), q = f - k, a = pts[k], b = pts[k + 1], l = (x: number, y: number) => lerp(x, y, q); return { a: l(a.a, b.a), y: l(a.y, b.y), rx: l(a.rx, b.rx), rz: l(a.rz, b.rz), z: l(a.z ?? 0, b.z ?? 0) }; };
  return sheet(steps, 2, (q, v) => { const p = at(q); return [-Math.sin(p.a) * p.rx, p.y + (v - 0.5) * w, -Math.cos(p.a) * p.rz + p.z]; }, thick);
}
export const buckle = (w: number, h: number, t: number): Part => join(prism([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], t, t * 0.3, [[[-w * 0.3, -h * 0.28], [w * 0.3, -h * 0.28], [w * 0.3, h * 0.28], [-w * 0.3, h * 0.28]]]), box(w * 0.7, t, t, t * 0.3).move(w * 0.1, 0, t * 0.5));
export const rivet = (r: number): Part => lathe([[r, 0], [r * 0.92, r * 0.45], [r * 0.5, r * 0.8], [0.0005, r * 0.9]], 7).rx(-Math.PI / 2);
/** Little bell, mouth down, hanging from the origin. */
export const handBell = (r: number, seg = 14): Part => join(
  lathe([[r * 0.86, -r * 1.95], [r, -r * 1.98], [r * 1.02, -r * 1.86], [r * 0.82, -r * 1.55], [r * 0.7, -r * 1.05], [r * 0.6, -r * 0.62], [r * 0.4, -r * 0.4], [r * 0.12, -r * 0.33], [0.0006, -r * 0.33]], seg),
  lathe([[0.0006, -r * 0.5], [r * 0.52, -r * 0.7], [r * 0.62, -r * 1.1], [r * 0.86, -r * 1.95]], seg), torus(r * 0.2, r * 0.07, 10, 5).rx(Math.PI / 2).move(0, -r * 0.16, 0), ellipsoid(r * 0.2, r * 0.24, r * 0.2, 8, 5).move(0, -r * 1.95, 0));
/** Curved armour plate laid over a limb: arc of an ellipse in bone space, from y0 (top) to y1, centred on `face` radians (0 = front/-z, + = outward on the right side). */
export function limbPlate(o: { y0: number; y1: number; r0: number; r1: number; arc: number; face: number; thick: number; flare?: number; ridge?: number; nu?: number; nv?: number; z?: number; x?: number; point?: number }): Part {
  const nu = o.nu ?? 10, nv = o.nv ?? 6;
  return sheet(nu, nv, (q, v) => {
    const e = q * 2 - 1, a = o.face + e * o.arc * 0.5, t = 1 - v, r = lerp(o.r0, o.r1, v) + (o.flare ?? 0) * (Math.pow(v, 6) + Math.pow(t, 6)) + (o.ridge ?? 0) * Math.pow(1 - Math.abs(e), 3);
    return [Math.sin(a) * r + (o.x ?? 0), lerp(o.y0, o.y1, v) - (o.point ?? 0) * (1 - Math.abs(e)) * v + (o.point ?? 0) * 0.6 * (1 - Math.abs(e)) * t, -Math.cos(a) * r + (o.z ?? 0)];
  }, o.thick);
}
export const DARK = surf(0x0b0b0d, L.CLOTH, 0.95);
