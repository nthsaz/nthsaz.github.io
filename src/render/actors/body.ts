import { Matrix4, Quaternion, Vector3 } from 'three';
import { DEG, TAU, clamp, damp, dampAngle, lerp, sat, smooth, wrapPi } from '../core/math';
import { C, type Pose } from './pose';
import { B, type Rig, limbQuat } from './rig';

/** How a creature walks. */
export interface Gait {
  /** stride length multiplier, step height, hip sway and bounce multipliers */
  stride: number; lift: number; sway: number; bob: number;
  /** >0 drags one leg */
  limp: number;
  /** no visible legs: skims over the ground */
  glide: boolean;
  /** degrees of forward lean at full run, arm swing multiplier */
  lean: number; swing: number;
}
export const GAIT: Gait = { stride: 1, lift: 1, sway: 1, bob: 1, limp: 0, glide: false, lean: 13, swing: 1 };
export type Ground = (x: number, z: number, y: number) => number;
/** What the body is told besides the pose. `end` is the point of the weapon farthest out, as height and depth in its own frame. */
export interface Hands { gaited: boolean; hurry: number; grip2: number; tip: number; butt: number; end: readonly [number, number]; offGrip: boolean; /** the blow should come this far from the middle of the body, metres */ reach: number; /** how much of the shaft may run out through the hands for that, and how much of it is asked for now, 0..1 */ slack: number; out: number }

interface Foot { x: number; z: number; y: number; yaw: number; pitch: number; lift: number; sx: number; sz: number; syaw: number; t: number; dur: number; moving: boolean; swing: boolean }
const foot = (): Foot => ({ x: 0, z: 0, y: 0, yaw: 0, pitch: 0, lift: 0, sx: 0, sz: 0, syaw: 0, t: 0, dur: 0.2, moving: false, swing: false });

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), ONE = new Vector3(1, 1, 1);
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3(), v6 = new Vector3(), piv = new Vector3(), org = new Vector3();
const q1 = new Quaternion(), q2 = new Quaternion(), qRT = new Quaternion(), qYaw = new Quaternion(), qPel = new Quaternion(), qSpi = new Quaternion(), qChe = new Quaternion(), qHead = new Quaternion();
const anchorV = new Vector3(), axisL = new Vector3();
const m1 = new Matrix4();

/** Weapon rotation from azimuth, elevation and edge roll (radians): +y along the blade, -z along the leading edge. */
export function bladeQuat(az: number, el: number, roll: number, out: Quaternion): Quaternion {
  const sa = Math.sin(az), ca = Math.cos(az), se = Math.sin(el), ce = Math.cos(el), cr = Math.cos(roll), sr = Math.sin(roll);
  v4.set(-sa * ce, se, -ca * ce); // tip
  v5.set(cr * -ca + sr * sa * se, sr * ce, cr * sa + sr * ca * se).negate(); // -edge
  v6.crossVectors(v4, v5);
  return out.setFromRotationMatrix(m1.makeBasis(v6, v4, v5));
}
/** Two-bone IK: bend point between `a` and `c` with the joint pushed towards `pole`. Returns the direction the joint bulges to in `bend`. */
export function elbow(a: Vector3, c: Vector3, l1: number, l2: number, pole: Vector3, out: Vector3, bend: Vector3): void {
  v1.subVectors(c, a);
  const d = clamp(v1.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  v1.normalize();
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  bend.copy(pole).addScaledVector(v1, -pole.dot(v1));
  if (bend.lengthSq() < 1e-8) bend.set(v1.y, -v1.x, 0.01);
  bend.normalize();
  out.copy(a).addScaledVector(v1, k).addScaledVector(bend, h);
}
/** Fist rotation: closed round `axis` with the wrist towards `back`; the fist may sit up to ~50 degrees oblique on the shaft. */
function fistQuat(axis: Vector3, back: Vector3, out: Quaternion): Quaternion {
  const s = clamp(back.dot(axis), -1, 1);
  v5.copy(back).addScaledVector(axis, -s);
  if (v5.lengthSq() < 1e-6) v5.set(axis.y, -axis.x, 0.01);
  v5.normalize();
  const a = clamp(Math.asin(s), -0.85, 0.85), ca = Math.cos(a), sa = Math.sin(a);
  v6.copy(v5).multiplyScalar(ca).addScaledVector(axis, sa); // z
  v4.copy(axis).multiplyScalar(ca).addScaledVector(v5, -sa); // y
  v5.crossVectors(v4, v6);
  return out.setFromRotationMatrix(m1.makeBasis(v5, v4, v6));
}

/** Turns a Pose into bone matrices: spine, arms by IK to the weapon, legs by IK to planted feet. */
export class Body {
  readonly world: Matrix4[] = [];
  readonly weapon = new Matrix4(); readonly off = new Matrix4();
  readonly weaponQ = new Quaternion(); readonly grip = new Vector3(); readonly offPos = new Vector3(); readonly offQ = new Quaternion();
  readonly head = new Vector3(); readonly chest = new Vector3(); readonly pelvis = new Vector3();
  readonly feet: [Foot, Foot] = [foot(), foot()];
  readonly u: number; readonly lu: number; readonly au: number;
  /** how much of the shaft has run out through the hands, metres */
  out = 0;
  phase = 0; private drop = 0; private seen = false; private leanF = 0; private leanS = 0; private spd = 0; private walk = 0;
  /** set for one update when a foot lands; the view turns it into dust */
  landed = -1;
  private lastX = 0; private lastZ = 0;
  private readonly sR = new Vector3(); private readonly sL = new Vector3(); private readonly eR = new Vector3(); private readonly eL = new Vector3(); private readonly wR = new Vector3(); private readonly wL = new Vector3();
  private readonly bR = new Vector3(); private readonly bL = new Vector3(); private readonly hL = new Vector3(); private readonly axis = new Vector3(); private readonly qH = new Quaternion(); private readonly pole = new Vector3();
  private readonly hip = new Vector3(); private readonly ank = new Vector3(); private readonly kne = new Vector3();

  constructor(readonly rig: Rig, readonly gait: Gait = GAIT) {
    const d = rig.d;
    this.u = d.u; this.lu = (d.shin + d.thigh) / 0.87; this.au = (d.upper + d.fore + d.hand) / 0.645;
    for (let i = 0; i < B.N; i++) this.world.push(rig.bind[i].clone());
  }

  reset(): void { this.seen = false; this.drop = 0; }

  private set(b: number, p: Vector3, q: Quaternion): void { this.world[b].compose(p, q, ONE); }

  /** Moves the feet. (x,z,yaw) is the body, (vx,vz) its velocity in m/s. */
  private step(p: Pose, x: number, y: number, z: number, yaw: number, vx: number, vz: number, dt: number, ground: Ground, gaited: boolean, hurry: number): void {
    const lu = this.lu, g = this.gait, speed = Math.hypot(vx, vz), sr = speed / Math.sqrt(lu), ca = Math.cos(yaw), sa = Math.sin(yaw), jump = Math.hypot(x - this.lastX, z - this.lastZ);
    this.lastX = x; this.lastZ = z; this.landed = -1;
    const fresh = !this.seen || jump > 2.5;
    this.seen = true;
    const walking = gaited && sr > 0.3;
    this.walk = damp(this.walk, walking ? 1 : 0, 10, dt);
    const stride = lu * (0.74 + 0.35 * Math.min(sr, 7.5)) * g.stride, duty = lerp(0.62, 0.27, smooth(1.4, 5.6, sr)), cyc = stride > 0 ? speed / stride : 0;
    if (walking) this.phase = (this.phase + cyc * dt) % 1;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = this.feet[1 - i], side = i === 0 ? 1 : -1;
      const near = g.glide ? 0.5 : 1, ox = p[i === 0 ? C.RX : C.LX] * lu * near, oz = p[i === 0 ? C.RZ : C.LZ] * lu * near;
      // narrow the track when walking, feet fall under the hips
      const wx = walking ? lerp(ox, side * 0.075 * lu, 0.7) : ox, wz = walking ? 0 : oz;
      const nx = x + wx * ca + wz * sa, nz = z - wx * sa + wz * ca, ny = yaw - side * (walking ? 0.06 : 0.2);
      if (fresh) { f.x = nx; f.z = nz; f.yaw = ny; f.lift = f.pitch = 0; f.moving = f.swing = false; f.y = ground(nx, nz, y); continue; }
      if (walking) {
        f.moving = false;
        const ph = (this.phase + (i ? 0.5 : 0)) % 1, lim = g.limp && i === 1 ? g.limp : 0;
        if (ph < duty) {
          if (f.swing) { f.swing = false; f.lift = 0; this.landed = i; }
          const s = ph / duty;
          f.pitch = s < 0.18 ? -0.26 * (1 - s / 0.18) * Math.min(1, sr * 0.4) : smooth(0.55, 1, s) * (0.42 + 0.3 * smooth(2, 6, sr)) * (1 - lim);
          f.yaw = dampAngle(f.yaw, ny, 3, dt);
        } else {
          const s = (ph - duty) / (1 - duty), per = 1 / Math.max(cyc, 0.01);
          if (!f.swing) { f.swing = true; f.sx = f.x; f.sz = f.z; f.syaw = f.yaw; }
          const ahead = duty * per * 0.5 + (1 - s) * (1 - duty) * per, e = s * s * (3 - 2 * s), k = lerp(s, e, 0.65);
          f.x = lerp(f.sx, nx + vx * ahead, k); f.z = lerp(f.sz, nz + vz * ahead, k); f.yaw = f.syaw + wrapPi(ny - f.syaw) * e;
          f.lift = Math.sin(Math.pow(s, 0.85) * Math.PI) * lu * (0.055 + 0.13 * smooth(1.5, 6.5, sr)) * g.lift * (1 - lim * 0.8);
          f.pitch = lerp(0.62, -0.26, smooth(0.1, 0.92, s)) * Math.min(1, 0.35 + sr * 0.25) * (1 - lim);
        }
      } else {
        f.swing = false;
        const ex = nx - f.x, ez = nz - f.z, err = Math.hypot(ex, ez), ey = Math.abs(wrapPi(ny - f.yaw));
        if (f.moving) {
          f.t += dt / f.dur;
          const s = sat(f.t), e = s * s * (3 - 2 * s), left = (1 - s) * f.dur;
          f.x = lerp(f.sx, nx + vx * left, e); f.z = lerp(f.sz, nz + vz * left, e); f.yaw = f.syaw + wrapPi(ny - f.syaw) * e;
          f.lift = Math.sin(s * Math.PI) * lu * Math.min(0.11, 0.03 + err * 0.12); f.pitch = Math.sin(s * Math.PI) * 0.3;
          if (s >= 1) { f.moving = false; f.lift = f.pitch = 0; this.landed = i; }
        } else {
          f.lift = damp(f.lift, 0, 25, dt); f.pitch = damp(f.pitch, 0, 18, dt);
          const tol = lu * lerp(0.09, 0.05, hurry);
          if ((err > tol || ey > 0.6) && (!o.moving || o.t > 0.6 || err > lu * 0.4)) { f.moving = true; f.t = 0; f.sx = f.x; f.sz = f.z; f.syaw = f.yaw; f.dur = lerp(0.26, 0.13, hurry) * Math.sqrt(lu); }
          // never let a planted foot trail out of reach
          const mx = lu * 0.54; if (err > mx) { f.x += ex * (1 - mx / err); f.z += ez * (1 - mx / err); }
        }
      }
      f.y = damp(f.y, ground(f.x, f.z, y), f.lift > 0.01 ? 22 : 40, dt);
    }
  }

  update(p: Pose, x: number, y: number, z: number, yaw: number, vx: number, vz: number, dt: number, time: number, ground: Ground, o: Hands): void {
    const d = this.rig.d, u = this.u, lu = this.lu, au = this.au, J = this.rig.joint, W = this.world, g = this.gait, spin = p[C.SPIN] * DEG;
    this.step(p, x, y, z, yaw + spin * (p[C.LOCK] < 0.5 ? 1 : 0), vx, vz, dt, ground, o.gaited, o.hurry);
    // velocity in body space drives lean
    const fw = -(vx * Math.sin(yaw) + vz * Math.cos(yaw)), sd = vx * Math.cos(yaw) - vz * Math.sin(yaw), sq = Math.sqrt(lu);
    this.spd = damp(this.spd, Math.hypot(vx, vz) / sq, 12, dt);
    this.leanF = damp(this.leanF, o.gaited ? clamp(fw / sq / 6.5, -0.6, 1) * g.lean : 0, 7, dt); this.leanS = damp(this.leanS, o.gaited ? clamp(sd / sq / 5, -1, 1) * g.lean * 0.4 : 0, 7, dt);
    const wk = this.walk * (0.35 + 0.65 * p[C.GAIT]), run = smooth(1.8, 5.5, this.spd), ph = this.phase * TAU, sinP = Math.sin(ph), cos2 = Math.cos(ph * 2);
    const breath = Math.sin(time * 1.75 + u * 3), sway = g.sway * wk;
    // --- root frame
    qYaw.setFromAxisAngle(Y, yaw + spin); q1.setFromAxisAngle(X, -p[C.TUM] * DEG); q2.setFromAxisAngle(Z, -p[C.SIDE] * DEG);
    qRT.copy(qYaw).multiply(q1).multiply(q2);
    piv.set(0, p[C.PV] * lu, 0); org.set(x, y + p[C.LIFT] * u, z);
    const place = (q: Vector3): Vector3 => { q.sub(piv).applyQuaternion(q1).add(piv).applyQuaternion(qYaw).add(org); return q; };
    // --- pelvis
    const rest = J[B.PELVIS][1], bob = (g.glide ? 0.004 : lerp(-0.012 * (1 + cos2), 0.026 * (cos2 - 0.5), run)) * g.bob * wk * lu - Math.abs(Math.sin(ph)) * 0.02 * g.limp * wk * lu + breath * 0.0022 * u * (1 - wk);
    const hipY = rest + p[C.PY] * lu * (g.glide ? 0.4 : 1) + bob - this.drop; // under a long habit no knee may show
    this.pelvis.set(p[C.PX] * lu + sinP * 0.014 * sway * lu, hipY, p[C.PZ] * lu); place(this.pelvis);
    const tw = p[C.TW], ln = p[C.LN] + this.leanF + breath * 0.5, rl = p[C.RL] + this.leanS;
    const eul = (out: Quaternion, base: Quaternion, a: number, b: number, c: number): Quaternion => { out.copy(base); if (a) out.multiply(q2.setFromAxisAngle(Y, a * DEG)); if (b) out.multiply(q2.setFromAxisAngle(X, -b * DEG)); if (c) out.multiply(q2.setFromAxisAngle(Z, -c * DEG)); return out; };
    eul(qPel, qRT, tw * 0.3 + sinP * lerp(4, 7, run) * sway, ln * 0.25, rl * 0.3 + sinP * 2.6 * sway);
    this.set(B.PELVIS, this.pelvis, qPel); W[B.ROOT].compose(org, qYaw, ONE);
    eul(qSpi, qPel, tw * 0.3 - sinP * lerp(4, 8, run) * sway, ln * 0.35, rl * 0.35 - sinP * 3.4 * sway);
    v2.set(0, J[B.SPINE][1] - J[B.PELVIS][1], 0).applyQuaternion(qPel).add(this.pelvis); this.set(B.SPINE, v2, qSpi);
    eul(qChe, qSpi, tw * 0.4 - sinP * lerp(4, 9, run) * sway, ln * 0.4 - breath * 0.7, rl * 0.35);
    this.chest.set(0, J[B.CHEST][1] - J[B.SPINE][1], 0).applyQuaternion(qSpi).add(v2); this.set(B.CHEST, this.chest, qChe);
    // --- head keeps looking where the actor faces
    v3.set(0, J[B.NECK][1] - J[B.CHEST][1], 0).applyQuaternion(qChe).add(this.chest);
    eul(qHead, qRT, p[C.HD], -p[C.HP], 0); q1.copy(qChe).slerp(qHead, 0.82); qHead.copy(q1); q1.copy(qChe).slerp(qHead, 0.45);
    this.set(B.NECK, v3, q1); this.head.set(0, J[B.HEAD][1] - J[B.NECK][1], 0).applyQuaternion(q1).add(v3); this.set(B.HEAD, this.head, qHead);

    // --- arms
    const anchor = anchorV.set(0, d.shY, 0).applyQuaternion(qChe).add(this.chest);
    const ha = p[C.HA] * DEG, la = p[C.LA] * DEG, sw = sinP * g.swing * wk;
    this.grip.set(-Math.sin(ha) * p[C.HR] * au, p[C.HY] * au + breath * 0.004 * u, -Math.cos(ha) * p[C.HR] * au + sw * lerp(0.03, 0.09, run) * au).applyQuaternion(qRT).add(anchor);
    bladeQuat(p[C.BA] * DEG, p[C.BE] * DEG + breath * 0.012, p[C.BR] * DEG, q1); this.weaponQ.copy(qRT).multiply(q1);
    this.axis.set(0, 1, 0).applyQuaternion(this.weaponQ); this.out = o.out > 0.001 ? this.letOut(x, z, o) * o.out : 0;
    // keep long weapons out of the floor
    const long = o.tip + this.out;
    if (o.tip > 0) {
      const ty = this.grip.y + this.axis.y * long, fl = y + 0.03 * u;
      if (ty < fl) {
        const ny = clamp((fl - this.grip.y) / long, -1, 1), h = Math.hypot(this.axis.x, this.axis.z) || 1, k = Math.sqrt(1 - ny * ny) / h;
        v2.set(this.axis.x * k, ny, this.axis.z * k); q2.setFromUnitVectors(this.axis, v2); this.weaponQ.premultiply(q2); this.axis.copy(v2);
      }
    }
    this.arm(false, this.grip, this.axis, p[C.HE], anchor);
    this.weapon.compose(v2.copy(this.grip).addScaledVector(this.axis, this.out), this.weaponQ, ONE);

    const two = p[C.TWO], runArm = o.offGrip ? 0 : run * wk * 0.6;
    this.hL.set(-Math.sin(la) * p[C.LR] * au, lerp(p[C.LY], -0.36, runArm) * au + breath * 0.004 * u, -Math.cos(la) * p[C.LR] * au - sw * lerp(0.1, 0.24, run) * au * (o.offGrip ? 0.2 : 1)).applyQuaternion(qRT).add(anchor);
    this.offQ.copy(qRT).multiply(q1.setFromAxisAngle(Y, p[C.SA] * DEG)).multiply(q1.setFromAxisAngle(X, p[C.SE] * DEG));
    if (o.offGrip) v6.set(0, 1, 0).applyQuaternion(this.offQ); else v6.set(0.12, 0.3 + p[C.LY] * 0.4, -1).normalize().applyQuaternion(qRT);
    const ax = v2.copy(v6);
    if (two > 0.001) {
      // slide the second hand up or down the shaft until the arm reaches it
      const sh = v4.set(-d.shX, 0, 0).applyQuaternion(qChe).add(anchor), reach = (d.upper + d.fore + d.hand * 0.9) * 0.98;
      const want = o.grip2 > 0 ? o.grip2 * p[C.SLIDE] : Math.max(o.grip2, o.butt + this.out + 0.09 * u), near = Math.sign(want || 1) * 0.1 * au; let s = want;
      for (let i = 0; i < 6; i++) { v5.copy(this.grip).addScaledVector(this.axis, s); if (v5.distanceTo(sh) <= reach || Math.abs(s) <= Math.abs(near)) break; s = lerp(s, near, 0.34); }
      this.hL.lerp(v5, two); ax.lerp(this.axis, two).normalize();
    }
    this.arm(true, this.hL, axisL.copy(ax), p[C.LE], anchor);
    this.offPos.copy(this.hL); this.off.compose(this.offPos, this.offQ, ONE);

    // --- legs
    const lock = p[C.LOCK]; let need = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], side = i === 0 ? 1 : -1, th = i === 0 ? B.THIGH_R : B.THIGH_L;
      this.hip.set(side * d.hipX, J[B.THIGH_R][1] - J[B.PELVIS][1], 0).applyQuaternion(qPel).add(this.pelvis);
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), pt = f.pitch, ball = 0.11 * lu, up = pt > 0;
      const bx = up ? -ball * Math.cos(pt) + d.ankle * Math.sin(pt) + ball : 0, by = up ? ball * Math.sin(pt) + d.ankle * Math.cos(pt) : d.ankle;
      this.ank.set(f.x - s * bx, f.y + f.lift + by, f.z - c * bx);
      q1.setFromAxisAngle(Y, f.yaw).multiply(q2.setFromAxisAngle(X, -pt));
      if (lock < 0.999) { // airborne, tumbling or lying: feet travel with the body
        v2.set(p[i === 0 ? C.RX : C.LX] * lu * (g.glide ? 0.5 : 1), d.ankle, p[i === 0 ? C.RZ : C.LZ] * lu * (g.glide ? 0.5 : 1));
        const tuck = p[C.TUM] % 360, bent = p[C.PY] < -0.3 && tuck !== 0 ? 1 : 0;
        if (bent) v2.y = hipY - 0.42 * lu; // knees up to the chest
        place(v2.add(v4.set(0, 0, 0)));
        // place() leaves q1 as the tumble, so rebuild the foot frame afterwards
        this.ank.lerp(v2, 1 - lock);
        q2.setFromAxisAngle(X, bent ? -0.9 : p[C.LIFT] > 0.05 ? -0.5 : 0); v6.set(0, 0, 0);
        this.qH.copy(qRT).multiply(q2);
        q1.setFromAxisAngle(Y, f.yaw).multiply(q2.setFromAxisAngle(X, -pt)).slerp(this.qH, 1 - lock);
      }
      const max = (d.thigh + d.shin) * 0.992, hx = Math.hypot(this.ank.x - this.hip.x, this.ank.z - this.hip.z);
      if (lock > 0.5 && !g.glide) need = Math.max(need, (this.hip.y - this.ank.y - Math.sqrt(Math.max(0.01, max * max - hx * hx))) * (f.lift > 0.01 * lu ? 0.3 : 1));
      v2.subVectors(this.ank, this.hip); const dl = v2.length(); if (dl > max) this.ank.copy(this.hip).addScaledVector(v2, max / dl);
      this.pole.set(side * 0.16, 0, -1).applyQuaternion(lock > 0.5 ? this.qH.copy(qPel).slerp(q2.setFromAxisAngle(Y, f.yaw), 0.6) : qRT);
      elbow(this.hip, this.ank, d.thigh, d.shin, this.pole, this.kne, this.bR);
      if (g.glide) this.kne.lerpVectors(this.hip, this.ank, d.thigh / (d.thigh + d.shin)); // no knee pushes through the habit
      this.bR.negate();
      limbQuat(v2.subVectors(this.kne, this.hip), this.bR, q2); this.set(th, this.hip, q2);
      limbQuat(v2.subVectors(this.ank, this.kne), this.bR, q2); this.set(th + 1, this.kne, q2);
      this.set(th + 2, this.ank, q1);
    }
    this.drop = clamp(damp(this.drop, clamp(this.drop + need, 0, 0.16 * lu), need > 0 ? 24 : 9, dt), 0, 0.16 * lu);
  }

  /** How far a shaft must run out through the hands for its end to come `reach` metres from the middle of the body. */
  private letOut(x: number, z: number, o: Hands): number {
    const a = this.axis, aa = a.x * a.x + a.z * a.z; let s = o.slack; if (s < 0.01 || aa < 0.04) return 0;
    for (let i = 0; i < 2; i++) {
      v1.set(0, i ? o.end[0] : o.tip, i ? o.end[1] : 0).applyQuaternion(this.weaponQ).add(this.grip);
      const tx = v1.x - x, tz = v1.z - z, b = tx * a.x + tz * a.z, q = b * b - aa * (tx * tx + tz * tz - o.reach * o.reach);
      s = Math.min(s, q > 0 ? Math.max(0, (Math.sqrt(q) - b) / aa) : 0);
    }
    return s;
  }

  /** Clavicle, two-bone arm and fist for one side. Pulls `at` back when the arm cannot reach it. */
  private arm(left: boolean, at: Vector3, axis: Vector3, swivel: number, anchor: Vector3): void {
    const d = this.rig.d, s = left ? -1 : 1, S = left ? this.sL : this.sR, E = left ? this.eL : this.eR, Wr = left ? this.wL : this.wR, bend = left ? this.bL : this.bR, o = left ? 4 : 0, u = this.u;
    S.set(s * d.shX, 0, 0).applyQuaternion(qChe).add(anchor);
    // the shoulder follows a far or high hand
    v1.subVectors(at, S); const dist = v1.length(), reach = d.upper + d.fore + d.hand; v1.divideScalar(dist || 1);
    S.addScaledVector(v1, u * 0.06 * smooth(0.6, 1.0, dist / reach)); S.y += u * 0.05 * smooth(0.0, 0.9, v1.y);
    const max = d.upper + d.fore + d.hand * 0.86;
    v1.subVectors(at, S); const dd = v1.length(); if (dd > max) at.copy(S).addScaledVector(v1, max / dd);
    const high = smooth(-0.35, 0.55, (at.y - S.y) / (reach * 0.8));
    this.pole.set(s * lerp(0.62, 0.95, high), lerp(-0.9, -0.12, high), lerp(0.42, -0.3, high)).applyQuaternion(qRT);
    if (swivel) { v1.subVectors(at, S).normalize(); this.pole.applyAxisAngle(v1, s * swivel * DEG); }
    // first guess: forearm straight from the grip to the shoulder, then refine once with the real elbow
    v3.subVectors(S, at).normalize();
    for (let k = 0; k < 2; k++) {
      fistQuat(axis, v3, this.qH);
      Wr.set(0, 0, d.hand).applyQuaternion(this.qH).add(at);
      elbow(S, Wr, d.upper, d.fore, this.pole, E, bend);
      v3.subVectors(E, at).normalize();
    }
    v2.set(s * 0.035 * u, d.shY - 0.01 * u, 0).applyQuaternion(qChe).add(this.chest);
    // clavicle: bind direction is outwards, slightly up
    const J = this.rig.joint[B.CLAV_R + o], T = this.rig.tipOf[B.CLAV_R + o];
    v4.set(T[0] - J[0], T[1] - J[1], T[2] - J[2]).normalize().applyQuaternion(qChe); v5.subVectors(S, v2).normalize();
    q2.setFromUnitVectors(v4, v5).multiply(qChe); this.set(B.CLAV_R + o, v2, q2);
    limbQuat(v4.subVectors(E, S), bend, q2); this.set(B.ARM_R + o, S, q2);
    limbQuat(v4.subVectors(Wr, E), bend, q2); this.set(B.FORE_R + o, E, q2);
    this.set(B.HAND_R + o, at, this.qH);
  }
}

