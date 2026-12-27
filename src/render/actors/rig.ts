import { Matrix4, Quaternion, Vector3 } from 'three';
import { type Bind, type Part, type V3, add3, cross3, norm3 } from '../core/sculpt';
import { clamp } from '../core/math';

/** Bone indices shared by every humanoid. Cloth bones follow from B.N upwards. */
export const B = {
  ROOT: 0, PELVIS: 1, SPINE: 2, CHEST: 3, NECK: 4, HEAD: 5,
  CLAV_R: 6, ARM_R: 7, FORE_R: 8, HAND_R: 9, CLAV_L: 10, ARM_L: 11, FORE_L: 12, HAND_L: 13,
  THIGH_R: 14, SHIN_R: 15, FOOT_R: 16, THIGH_L: 17, SHIN_L: 18, FOOT_L: 19, N: 20,
} as const;
/** Right-side bone to its left twin. */
export const LEFT = (b: number): number => (b >= 6 && b <= 9 ? b + 4 : b >= 14 && b <= 16 ? b + 3 : b);

/** Joint layout in metres. `u` scales poses (1 = a 1.8 m person). */
export interface Dims {
  u: number; hipX: number; ankle: number; shin: number; thigh: number;
  pelvis: number; spine: number; chest: number; neck: number; head: number;
  shX: number; shY: number; upper: number; fore: number; hand: number;
}
export const human = (o: Partial<Dims> = {}): Dims => ({
  u: 1, hipX: 0.1, ankle: 0.085, shin: 0.43, thigh: 0.44, pelvis: 0.03, spine: 0.12, chest: 0.17, neck: 0.27, head: 0.1,
  shX: 0.195, shY: 0.19, upper: 0.29, fore: 0.27, hand: 0.085, ...o,
});
export const scaleDims = (d: Dims, k: number): Dims => { const o = { ...d }; for (const key of Object.keys(o) as (keyof Dims)[]) o[key] *= k; return o; };

/** A-pose: arms hang 42 degrees off the body so sleeves and torso do not fuse while baking. */
const ARM_OUT = 0.73;
export interface Rig { d: Dims; joint: V3[]; axes: [V3, V3, V3][]; bind: Matrix4[]; inv: Matrix4[]; tipOf: V3[] }

export function makeRig(d: Dims): Rig {
  const hipY = d.ankle + d.shin + d.thigh, J: V3[] = [], A: [V3, V3, V3][] = [], T: V3[] = [];
  const I: [V3, V3, V3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const set = (b: number, p: V3, tip: V3, ax = I) => { J[b] = p; T[b] = tip; A[b] = ax; };
  const pel = hipY + d.pelvis, sp = pel + d.spine, ch = sp + d.chest, nk = ch + d.neck, hd = nk + d.head;
  set(B.ROOT, [0, 0, 0], [0, 0.1, 0]);
  set(B.PELVIS, [0, pel, 0], [0, sp, 0]); set(B.SPINE, [0, sp, 0], [0, ch, 0]); set(B.CHEST, [0, ch, 0], [0, nk, 0]);
  set(B.NECK, [0, nk, 0], [0, hd, 0]); set(B.HEAD, [0, hd, 0], [0, hd + 0.2 * d.u, 0]);
  for (const s of [1, -1]) {
    const o = s > 0 ? 0 : 4, l = s > 0 ? 0 : 3;
    const dir: V3 = [s * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0];
    const y: V3 = [-dir[0], -dir[1], 0], z: V3 = [0, 0, 1], ax: [V3, V3, V3] = [cross3(y, z), y, z];
    const sh: V3 = [s * d.shX, ch + d.shY, 0], el = add3(sh, dir, d.upper), wr = add3(el, dir, d.fore), gr = add3(wr, dir, d.hand);
    set(B.CLAV_R + o, [s * 0.035 * d.u, ch + d.shY - 0.01 * d.u, 0], sh);
    set(B.ARM_R + o, sh, el, ax); set(B.FORE_R + o, el, wr, ax);
    const hy: V3 = [0, 0, -1], hz: V3 = [-dir[0], -dir[1], 0];
    set(B.HAND_R + o, gr, add3(gr, dir, 0.05 * d.u), [cross3(hy, hz), hy, hz]);
    set(B.THIGH_R + l, [s * d.hipX, hipY, 0], [s * d.hipX, hipY - d.thigh, 0]);
    set(B.SHIN_R + l, [s * d.hipX, hipY - d.thigh, 0], [s * d.hipX, d.ankle, 0]);
    set(B.FOOT_R + l, [s * d.hipX, d.ankle, 0], [s * d.hipX, d.ankle * 0.3, -0.16 * d.u]);
  }
  const bind = J.map((p, i) => { const [x, y, z] = A[i]; return new Matrix4().set(x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2], 0, 0, 0, 1); });
  return { d, joint: J, axes: A, bind, inv: bind.map(m => m.clone().invert()), tipOf: T };
}
/** Moves a part from bone-local space (bone runs down -y) into the bind pose. */
export const onBone = (r: Rig, b: number, p: Part): Part => p.frame(r.joint[b], r.axes[b][0], r.axes[b][1], r.axes[b][2]);

const segDist = (x: number, y: number, z: number, a: V3, b: V3): number => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t);
};
/** Smooth skinning by distance to the listed bone segments. Higher `p` = tighter joints. */
export function auto(r: Rig, bones: number[], p = 5): Bind {
  const w = new Float32Array(bones.length);
  return (x, y, z, out) => {
    for (let k = 0; k < bones.length; k++) w[k] = Math.pow(1 / (segDist(x, y, z, r.joint[bones[k]], r.tipOf[bones[k]]) + 0.012 * r.d.u), p);
    for (let o = 0; o < 4; o++) {
      let m = -1, best = 0;
      for (let k = 0; k < bones.length; k++) if (w[k] > best) { best = w[k]; m = k; }
      if (m < 0) break;
      out[o * 2] = bones[m]; out[o * 2 + 1] = best; w[m] = 0;
    }
  };
}
/** Limb skinning: blends a chain of bones by distance along it, `soft` metres either side of each joint. */
export function along(r: Rig, bones: number[], soft: number): Bind {
  const a = r.joint[bones[0]], dir = norm3([r.tipOf[bones[0]][0] - a[0], r.tipOf[bones[0]][1] - a[1], r.tipOf[bones[0]][2] - a[2]]);
  const at = bones.map(b => { const j = r.joint[b]; return (j[0] - a[0]) * dir[0] + (j[1] - a[1]) * dir[1] + (j[2] - a[2]) * dir[2]; });
  return (x, y, z, out) => {
    const t = (x - a[0]) * dir[0] + (y - a[1]) * dir[1] + (z - a[2]) * dir[2];
    let k = 0;
    while (k + 1 < bones.length && t > at[k + 1]) k++;
    let k2 = k, f = 0;
    if (k + 1 < bones.length && at[k + 1] - t < soft) { k2 = k + 1; f = 0.5 - 0.5 * ((at[k + 1] - t) / soft); }
    else if (k > 0 && t - at[k] < soft) { k2 = k - 1; f = 0.5 - 0.5 * ((t - at[k]) / soft); }
    out[0] = bones[k]; out[1] = 1 - f; out[2] = bones[k2]; out[3] = f;
  };
}

/** Rest layout of a cloth grid: `cols` strips of `rows` segments hanging from a parent bone. */
export interface ClothSpec {
  name: string; cols: number; rows: number; closed: boolean; parent: number[];
  /** (cols) x (rows + 1) points in bind space, column major */
  rest: V3[];
  /** pull back to the rest shape 0..1, air drag, gravity scale, wind response */
  stiff: number; drag: number; grav: number; wind: number;
  /** first bone index, assigned by the model */
  bone: number;
  /** rows that stay glued to the parent, and a second bone the lower rows drift towards (veils: head, then chest) */
  hold?: number; low?: number;
}
/** Binding for a sheet whose q = (u, v) matches the cloth grid. */
export function clothBind(c: ClothSpec, pinned: Bind, pin = 0.06): Bind {
  const tmp = new Float32Array(8);
  return (x, y, z, out, u, v) => {
    const cu = c.closed ? u * c.cols : u * (c.cols - 1), c0 = Math.floor(cu), fu = cu - c0;
    const a = c.closed ? c0 % c.cols : Math.min(c0, c.cols - 1), b = c.closed ? (c0 + 1) % c.cols : Math.min(c0 + 1, c.cols - 1);
    const t = clamp(v * c.rows - 0.5, 0, c.rows - 1), r0 = Math.floor(t), fr = t - r0, r1 = Math.min(r0 + 1, c.rows - 1);
    if (v < pin) { tmp.fill(0); if (typeof pinned === 'number') { out[0] = pinned; out[1] = 1; } else pinned(x, y, z, out, u, v); return; }
    out[0] = c.bone + a * c.rows + r0; out[1] = (1 - fu) * (1 - fr); out[2] = c.bone + b * c.rows + r0; out[3] = fu * (1 - fr);
    out[4] = c.bone + a * c.rows + r1; out[5] = (1 - fu) * fr; out[6] = c.bone + b * c.rows + r1; out[7] = fu * fr;
  };
}
/** Samples a sheet function on the cloth grid to get matching rest points. */
export function clothRest(cols: number, rows: number, closed: boolean, fn: (u: number, v: number) => V3): V3[] {
  const out: V3[] = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r <= rows; r++) out.push(fn(closed ? c / cols : c / Math.max(1, cols - 1), r / rows));
  return out;
}

const _x = new Vector3(), _y = new Vector3(), _z = new Vector3();
/** Rotation whose -y points along `dir` and whose z leans to `back`. */
export function limbQuat(dir: Vector3, back: Vector3, out: Quaternion): Quaternion {
  _y.copy(dir).negate().normalize(); _x.crossVectors(_y, back);
  if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
  _x.normalize(); _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}
const _m = new Matrix4();
