import { Bone, BufferAttribute, BufferGeometry, Matrix4, Mesh, Quaternion, type Scene, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { Actor, ActorKind, ShieldId } from '../../shared/types';
import { TICK } from '../../shared/types';
import type { Quality } from '../api';
import { DEG, clamp, damp, dampAngle, lerpAngle, sat, smooth, wrapPi } from '../core/math';
import { type Globals, type UberMaterial, createUber, cloneUber } from '../core/materials';
import type { ArmId } from '../items/weapons';
import { CAST } from '../core/mirror';
import { BODY_DEPTH, Rigid } from '../core/rigid';
import { visibleY } from '../world/ground';
import { Animator, fallTime } from './animator';
import { Body, GAIT, type Gait, type Hands } from './body';
import { Cloth, type ClothWorld } from './cloth';
import { type ArmKit, type Kit, type Kits, kitKey } from './kits';
import { C, CONTACT, type Key, type Style, makeStyle } from './pose';
import { B, type Rig } from './rig';

// ---- who holds what, and how

interface Hold { fam: Style['fam']; mass: number; two: boolean }
const HOLD: Partial<Record<ArmId, Hold>> = {
  espada: { fam: 'sword', mass: 0.35, two: false }, espadao: { fam: 'sword', mass: 1, two: true }, lamina: { fam: 'sword', mass: 0.12, two: false }, lanca: { fam: 'pole', mass: 0.4, two: true }, martelo: { fam: 'maul', mass: 0.85, two: true }, foice: { fam: 'crook', mass: 0.55, two: true },
  castical: { fam: 'maul', mass: 0.5, two: false }, partasana: { fam: 'pole', mass: 0.6, two: true }, arco: { fam: 'bow', mass: 0.3, two: false }, maco: { fam: 'maul', mass: 1, two: true }, pa: { fam: 'maul', mass: 0.95, two: true }, foice_ines: { fam: 'crook', mass: 0.6, two: true }, badalo_rei: { fam: 'maul', mass: 1, two: true },
};
interface Look { arm: ArmId | null; post: Key; gait: Gait; rim: [number, number, number]; /** share of the fill light */ key?: number; candle?: [number, number, number] }
const LOOK: Record<ActorKind, Look> = {
  player: { arm: null, post: {}, gait: GAIT, rim: [0.5, 0.82, 1.0] },
  echo: { arm: null, post: {}, gait: GAIT, rim: [0.32, 1.25, 1.05] },
  penitente: { arm: 'castical', post: { LN: 11, HP: -5, PY: -0.03, RL: 3 }, gait: { ...GAIT, stride: 0.82, lift: 0.6, sway: 1.5, bob: 1.1, limp: 0.35, lean: 8, swing: 0.6 }, rim: [0.3, 0.42, 0.5], candle: [1, 0.55, 0.2] },
  lanceiro: { arm: 'partasana', post: { LN: 1 }, gait: { ...GAIT, stride: 0.95, sway: 0.7, bob: 0.8, lean: 9 }, rim: [0.32, 0.44, 0.52] },
  arqueiro: { arm: 'arco', post: { LN: 6, PY: -0.03, HD: 5 }, gait: { ...GAIT, stride: 0.92, lift: 1.15 }, rim: [0.3, 0.42, 0.5] },
  guardiao: { arm: 'maco', post: { LN: 4 }, gait: { ...GAIT, stride: 0.95, lift: 0.8, sway: 1.7, bob: 1.5, lean: 4, swing: 1.1 }, rim: [0.32, 0.4, 0.46] },
  coveiro: { arm: 'pa', post: { LN: 13, HP: -3, PY: -0.04 }, gait: { ...GAIT, stride: 0.95, sway: 1.4, bob: 1.4, lift: 0.9, limp: 0.2, lean: 8 }, rim: [0.46, 0.64, 0.72], key: 1.9 },
  abadessa: { arm: 'foice_ines', post: { PY: 0.02 }, gait: { ...GAIT, glide: true, stride: 0.8, lift: 0.4, sway: 0.35, bob: 0.2, lean: 11, swing: 0.3 }, rim: [0.46, 0.58, 0.66], key: 1.7 },
  rei_badalo: { arm: 'badalo_rei', post: { LN: 4, PY: -0.02 }, gait: { ...GAIT, stride: 1, lift: 0.9, sway: 1.2, bob: 1.2, lean: 7, swing: 0.6 }, rim: [0.5, 0.52, 0.56], key: 2.1 },
};

// ---- skinned body with its cloth

class FlatSkeleton extends Skeleton {
  constructor(n: number) { const b = new Bone(); super(new Array(n).fill(b), new Array(n).fill(IDENT)); this.computeBoneTexture(); }
  /** matrices are written straight into the texture data by the owner */
  override update(): void { if (this.boneTexture) this.boneTexture.needsUpdate = true; }
}
const IDENT = new Matrix4();
const mT = new Matrix4(), mR = new Matrix4(), mA = new Matrix4(), q1 = new Quaternion(), q2 = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), one = new Vector3(1, 1, 1);
const ax = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

/** One outfit: mesh, skeleton texture and cloth. Bosses own two, one per phase. */
export class Skin {
  readonly mesh: SkinnedMesh; /** seen only by the sun */ readonly cast: SkinnedMesh | null = null; readonly cloths: Cloth[]; private readonly sk: FlatSkeleton; readonly shell: SkinnedMesh | null = null;
  private readonly sway: { x: number; y: number; z: number; vx: number; vy: number; vz: number }[] = []; private turn = 0;
  constructor(readonly kit: Kit, mat: UberMaterial, ghost: boolean, order: number) {
    this.sk = new FlatSkeleton(kit.bones);
    this.mesh = new SkinnedMesh(kit.geo, mat); this.mesh.bind(this.sk, IDENT);
    this.mesh.castShadow = false; this.mesh.receiveShadow = !ghost; this.mesh.renderOrder = order;
    if (!ghost) { const c = this.cast = new SkinnedMesh(kit.lo, mat); c.bind(this.sk, IDENT); c.customDepthMaterial = BODY_DEPTH; c.castShadow = true; c.frustumCulled = false; c.matrixAutoUpdate = false; c.layers.set(CAST); }
    if (ghost) { // depth first, so only the front of the ghost is seen
      const m = cloneUber(mat); m.colorWrite = false; m.transparent = true;
      this.shell = new SkinnedMesh(kit.geo, m); this.shell.bind(this.sk, IDENT); this.shell.renderOrder = order - 1; this.shell.frustumCulled = false; this.shell.matrixAutoUpdate = false;
    }
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.cloths = kit.cloths.map(c => new Cloth(c, kit.rig.d.u));
    for (const _ of kit.extras) this.sway.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  }
  addTo(s: Scene): void { s.add(this.mesh); if (this.shell) s.add(this.shell); if (this.cast) s.add(this.cast); }
  show(on: boolean): void { this.mesh.visible = on; if (this.shell) this.shell.visible = on; if (this.cast) this.cast.visible = on; }
  restart(): void { for (const c of this.cloths) c.fresh = true; }

  pose(skin: Matrix4[], dt: number, time: number, w: ClothWorld, ex: number, vx: number, vz: number, yaw: number, simulate: boolean): void {
    const out = this.sk.boneMatrices as Float32Array, u = this.kit.rig.d.u;
    for (let i = 0; i < B.N; i++) out.set(skin[i].elements, i * 16);
    for (const c of this.cloths) { if (simulate || c.fresh) { c.step(dt, b => skin[b], w); } c.write(out); }
    // rigid extras: spectral arms unfold with `ex`, a halo turns slowly and trails behind
    const E = this.kit.extras;
    for (let i = 0; i < E.length; i++) {
      const e = E[i], s = this.sway[i], p = e.at, lx = -(vx * Math.cos(yaw) - vz * Math.sin(yaw)), lz = -(vx * Math.sin(yaw) + vz * Math.cos(yaw));
      const spring = (cur: number, v: number, want: number, k: number, d: number): [number, number] => { const a = (want - cur) * k - v * d; v += a * dt; return [cur + v * dt, v]; };
      if (e.seg === 9) {
        this.turn += dt * (0.12 + ex * 1.7);
        [s.x, s.vx] = spring(s.x, s.vx, clamp(lz * 0.03, -0.25, 0.25) + Math.sin(time * 0.9) * 0.025, 46, 7); [s.z, s.vz] = spring(s.z, s.vz, clamp(lx * 0.035, -0.25, 0.25), 46, 7); [s.y, s.vy] = spring(s.y, s.vy, Math.sin(time * 1.3) * 0.02 * u + ex * 0.06 * u, 30, 6);
        q1.setFromAxisAngle(ax.x, s.x).multiply(q2.setFromAxisAngle(ax.z, s.z + this.turn)); mA.compose(v1.set(p[0], p[1] + s.y, p[2]), q1, one).multiply(mT.makeTranslation(-p[0], -p[1], -p[2]));
        mR.multiplyMatrices(skin[e.parent], mA);
      } else {
        const sd = e.side, k = e.seg, ph = time * 1.1 + sd * 0.7 - k * 0.8, amp = [0.1, 0.16, 0.24][k];
        const wantZ = sd * (Math.sin(ph) * amp + ex * [0.42, 0.35, 0.1][k] - 0.05), wantX = Math.cos(ph * 0.8) * amp * 0.7 - ex * [0.5, 0.2, -0.3][k] + clamp(lz * 0.035, -0.4, 0.4), wantY = sd * (ex * [0.35, 0.3, 0.3][k]) + clamp(lx * 0.02, -0.25, 0.25);
        [s.x, s.vx] = spring(s.x, s.vx, wantX, 60, 9); [s.y, s.vy] = spring(s.y, s.vy, wantY, 60, 9); [s.z, s.vz] = spring(s.z, s.vz, wantZ, 60, 9);
        q1.setFromAxisAngle(ax.y, s.y).multiply(q2.setFromAxisAngle(ax.z, s.z)).multiply(q2.setFromAxisAngle(ax.x, s.x)); mA.compose(v1.set(p[0], p[1], p[2]), q1, one).multiply(mT.makeTranslation(-p[0], -p[1], -p[2]));
        if (e.parent < B.N) mR.multiplyMatrices(skin[e.parent], mA); else { mT.fromArray(out, e.parent * 16); mR.multiplyMatrices(mT, mA); }
      }
      out.set(mR.elements, e.bone * 16);
    }
  }
  dispose(): void { this.mesh.removeFromParent(); this.cast?.removeFromParent(); this.shell?.removeFromParent(); (this.shell?.material as UberMaterial | undefined)?.dispose(); this.sk.dispose(); }
}

/** The bow string follows the drawing hand: three rings of a thin prism, rewritten each frame. */
class BowString {
  readonly mesh: Mesh; private readonly p = new Float32Array(27);
  constructor(mat: UberMaterial) {
    const g = new BufferGeometry(), idx: number[] = []; g.setAttribute('position', new BufferAttribute(this.p, 3)); g.setAttribute('normal', new BufferAttribute(new Int16Array(new Array(9).fill([0, 32767, 0, 0]).flat()), 4, true)); g.setAttribute('uv', new BufferAttribute(new Float32Array(18), 2));
    g.setAttribute('aTint', new BufferAttribute(new Uint8Array(new Array(9).fill([205, 196, 170, 255]).flat()), 4, true)); g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(new Array(9).fill([8, 190, 0, 0]).flat()), 4, true));
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) { const a = r * 3 + k, b = r * 3 + ((k + 1) % 3); idx.push(a, b, b + 3, a, b + 3, a + 3); }
    g.setIndex(idx); this.mesh = new Rigid(g, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
  }
  set(bow: Matrix4, nock: Vector3 | null): void {
    for (let r = 0; r < 3; r++) {
      if (r === 1 && nock) v1.copy(nock); else v1.set(0, (r - 1) * 0.93, 0.15).applyMatrix4(bow);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283, i = (r * 3 + k) * 3; this.p[i] = v1.x + Math.cos(a) * 0.004; this.p[i + 1] = v1.y; this.p[i + 2] = v1.z + Math.sin(a) * 0.004; }
    }
    (this.mesh.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

// ---- the actor

export interface ViewCtx { scene: Scene; kits: Kits; G: Globals; q: Quality; time: number; dt: number; alpha: number; air: { x: number; z: number; t: number }; /** upgrade level of the player's weapon */ level: number }

const capL = new Float32Array(28), capB = new Float32Array(14), capA = new Float32Array(14);
const cw: ClothWorld = { air: { x: 0, z: 0, t: 0 }, floor: 0, legs: capL, body: capB, arms: capA, backX: 0, backZ: 1, midX: 0, midZ: 0, u: 1 };
const rigid = (geo: BufferGeometry, mat: UberMaterial, ghost: boolean, order: number): Mesh => { const m = new Rigid(geo, mat); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = !ghost; m.renderOrder = order; return m; };
/** What the player holds, with the light twin that throws its shadow. */
interface Held { mesh: Mesh; cast: Mesh | null; hi: BufferGeometry; lo: BufferGeometry }

export class ActorView {
  readonly pos = new Vector3(); yaw = 0; readonly vel = new Vector3(); readonly body: Body; readonly anim: Animator; readonly bound = new Sphere(new Vector3(), 2);
  readonly mat: UberMaterial; private readonly matW: UberMaterial; private readonly ghost: boolean; private readonly look: Look; private readonly rig: Rig;
  private readonly skins = new Map<string, Skin>(); private skin!: Skin; private key = '';
  private readonly skinM: Matrix4[] = [];
  private armId: ArmId | null = null; private arm: ArmKit | null = null; private armMesh: Mesh | null = null; private shieldId: ShieldId | null = null; private shieldMesh: Mesh | null = null; private flask: Mesh | null = null; private arrow: Mesh | null = null; private bow: Mesh | null = null; private string: BowString | null = null;
  private readonly held: Held[] = []; private shadow = true; private styleKey = ''; private vyaw = 0; private hip = 0; private first = true; private readonly ground: (x: number, z: number, y: number) => number;
  /** set while the weapon is cutting: two points on its edge, in the world */
  cutting = 0; readonly edgeA = new Vector3(); readonly edgeB = new Vector3(); heavy = false;
  /** a foot touched down at this spot this frame */
  stepped = false; readonly stepAt = new Vector3(); speed = 0;
  /** 0 near, 1 lost in the distance */
  fade = 0; gone = 0; readonly u: number; visible = true; readonly height: number; private dieT = -1; private sting = 9; private hitWas = 99;

  constructor(readonly id: number, readonly kind: ActorKind, a: Actor, private readonly x: ViewCtx) {
    this.look = LOOK[kind]; this.ghost = kind === 'echo';
    this.mat = createUber(x.G, 'body', x.q, this.ghost); this.matW = createUber(x.G, 'body', x.q, this.ghost);
    this.wear(kitKey(a)); const kit = this.skin.kit;
    this.rig = kit.rig; this.u = kit.rig.d.u; this.height = kit.height;
    this.body = new Body(this.rig, this.look.gait);
    for (let i = 0; i < B.N; i++) this.skinM.push(new Matrix4());
    this.equip(a);
    this.anim = new Animator(this.styleOf(a), kind, this.u, id);
    const [r, g, b] = this.look.rim, k = kind === 'player' ? 1 : 0.9; for (const m of [this.mat, this.matW]) { m.u.uRim.value.set(r * k, g * k, b * k, this.ghost ? 2 : 3); m.u.uDissolve.value.set(0, 5, kit.height, 0); m.u.uDissolveCol.value.setRGB(0.45, 1, 0.88); m.u.uKey.value = this.look.key ?? 1; }
    if (kind === 'coveiro' || kind === 'abadessa' || kind === 'rei_badalo') for (const m of [this.mat, this.matW]) m.u.uDissolveCol.value.setRGB(1, 0.6, 0.25);
    this.ground = (gx, gz, gy) => visibleY(gx, gz, gy);
    this.vyaw = a.yaw;
  }

  /** Swaps to another outfit or boss phase. */
  private wear(key: string): void {
    if (key === this.key) return;
    this.key = key;
    if (this.skin) this.skin.show(false);
    let s = this.skins.get(key);
    if (!s) { s = new Skin(this.x.kits.kit(key), this.mat, this.ghost, this.ghost ? 60 : 0); s.addTo(this.x.scene); this.skins.set(key, s); if (this.kind === 'player') for (const [k, o] of this.skins) if (k !== key) { o.dispose(); this.skins.delete(k); } }
    s.restart(); s.show(this.visible); this.skin = s;
  }
  private rigidOf(k: { geo: BufferGeometry; lo: BufferGeometry }): Mesh {
    const m = rigid(k.geo, this.matW, this.ghost, this.ghost ? 61 : 0); let cast: Mesh | null = null; this.x.scene.add(m);
    if (!this.ghost) { cast = rigid(k.lo, this.matW, false, 0); cast.castShadow = true; cast.receiveShadow = false; cast.layers.set(CAST); cast.matrixWorld = m.matrixWorld; this.x.scene.add(cast); }
    this.held.push({ mesh: m, cast, hi: k.geo, lo: k.lo }); return m;
  }
  private letGo(m: Mesh | null): void { if (!m) return; const i = this.held.findIndex(h => h.mesh === m); if (i >= 0) { this.held[i].cast?.removeFromParent(); this.held.splice(i, 1); } m.removeFromParent(); }
  private equip(a: Actor): void {
    const id = a.kind === 'player' || a.kind === 'echo' ? a.weapon : this.look.arm;
    if (id !== this.armId) {
      this.letGo(this.armMesh); this.letGo(this.bow); this.letGo(this.arrow); this.string?.dispose(); this.armMesh = this.bow = this.arrow = null; this.string = null; this.armId = id; this.arm = id ? this.x.kits.arm(id) : null;
      if (id && this.arm) { const m = this.rigidOf(this.arm); if (id === 'arco') { this.bow = m; this.arrow = this.rigidOf(this.x.kits.arm('flecha')); this.string = new BowString(this.matW); this.x.scene.add(this.string.mesh); } else this.armMesh = m; }
    }
    if (a.shield !== this.shieldId) { this.letGo(this.shieldMesh); this.shieldMesh = null; this.shieldId = a.shield; if (a.shield) this.shieldMesh = this.rigidOf(this.x.kits.shield(a.shield)); }
  }
  private styleOf(a: Actor): Style {
    const id = this.armId, h = id ? HOLD[id] : undefined, sh = a.shield && !a.twoHand ? (a.shield === 'broquel' ? 1 : 2) : 0;
    this.styleKey = `${id}/${sh}/${a.twoHand}`;
    if (!h) return makeStyle('none', 0.2, false, sh, 0.4, this.look.post);
    return makeStyle(h.fam, h.mass, !sh && h.fam !== 'bow' && (h.two || a.twoHand), sh, (this.arm?.tip ?? 1) / this.u, this.look.post, clamp(Math.atan2(this.rig.joint[B.CHEST][1] + this.rig.d.shY - 0.25 * this.u - 1.2, (this.arm?.tip ?? 1) + this.slack(sh > 0) + 0.25 * this.u) * 57.3, 0, 30));
  }
  /** How much of the weapon can run out through the hands before they come to its end. */
  private slack(one: boolean): number { const a = this.arm; return !a || this.bow ? 0 : Math.max(0, -a.butt - (a.grip2 > 0 ? 0.12 : 0.28) * this.u) * (one ? 0.6 : 1); }

  update(a: Actor, fight: boolean): void {
    const x = this.x, { dt, alpha, time } = x, A = a.action, boss = this.skins.size > 0 && /\d$/.test(this.key);
    // --- place
    const jump = Math.hypot(a.x - a.px, a.z - a.pz) > 2, k = jump ? 1 : alpha;
    v1.set(a.px + (a.x - a.px) * k, a.py + (a.y - a.py) * k, a.pz + (a.z - a.pz) * k);
    if (this.first || v1.distanceToSquared(this.pos) > 9) { this.body.reset(); this.skin.restart(); this.pos.copy(v1); this.vel.set(0, 0, 0); this.first = false; this.vyaw = a.yaw; }
    this.pos.set(v1.x, damp(this.pos.y, v1.y, 26, dt), v1.z); if (Math.abs(this.pos.y - v1.y) > 0.4) this.pos.y = v1.y;
    const tvx = jump ? 0 : (a.x - a.px) / TICK, tvz = jump ? 0 : (a.z - a.pz) / TICK;
    this.vel.x = damp(this.vel.x, tvx, 22, dt); this.vel.z = damp(this.vel.z, tvz, 22, dt); this.speed = Math.hypot(this.vel.x, this.vel.z);
    const yaw0 = lerpAngle(a.pyaw, a.yaw, alpha), yawing = wrapPi(a.yaw - a.pyaw) / TICK;
    // --- dress
    if (boss) { const p2 = a.phase > 1 && (A.kind !== 'intro' || A.t / A.dur > 0.46); this.wear(a.kind + (p2 ? 2 : 1)); } else if (a.kind === 'player' || a.kind === 'echo') this.wear(kitKey(a));
    this.equip(a);
    const id = this.armId, sh = a.shield && !a.twoHand ? (a.shield === 'broquel' ? 1 : 2) : 0;
    if (this.styleKey !== `${id}/${sh}/${a.twoHand}`) this.anim.setStyle(this.styleOf(a));
    // --- pose
    const t = Math.max(0, A.t - (A.kind === 'attack' && A.charge > 0 && A.charge < 1 ? 0 : TICK * (1 - alpha)));
    const pose = this.anim.update(a, t, dt, time, fight, yawing);
    const gaited = (A.kind === 'idle' || A.kind === 'move' || A.kind === 'sprint' || A.kind === 'block' || A.kind === 'heal') && this.speed > 0.15;
    // the hips turn into a strafe while the shoulders keep facing the foe; a roll turns the whole body
    let hip = 0, want = yaw0; const md = this.speed > 0.4 ? wrapPi(Math.atan2(-this.vel.x, -this.vel.z) - yaw0) : 0;
    if (gaited && A.kind !== 'sprint') hip = Math.abs(md) < 1.92 ? clamp(md * 0.62, -0.95, 0.95) : wrapPi(md - Math.PI) * 0.62;
    if (A.kind === 'dodge' && Math.abs(pose[C.TUM]) > 5 && Math.abs(pose[C.TUM]) < 330) want = yaw0 + md;
    this.vyaw = A.kind === 'dodge' ? dampAngle(this.vyaw, want, 30, dt) : dampAngle(this.vyaw, want, 40, dt); this.yaw = this.vyaw;
    this.hip = dampAngle(this.hip, hip, 9, dt); const hd = this.hip / DEG;
    if (Math.abs(hd) > 0.05) { pose[C.HA] -= hd; pose[C.BA] -= hd; pose[C.LA] -= hd; pose[C.SA] -= hd; pose[C.HD] -= hd; pose[C.TW] -= hd; }
    // a long weapon is let out through the hands, so that it strikes where the blow counts
    const arm = this.bow ? null : this.arm, m = A.kind === 'attack' ? A.move : null, ph = this.anim.phase, cut = m && m.anim !== 'cast' && m.anim !== 'shoot' && m.anim !== 'riposte' ? smooth(m.anim === 'charge' ? 0.78 : 0.87, CONTACT[m.anim] ?? 1, ph) * (1 - smooth(2.1, 2.55, ph)) : 0;
    hands.gaited = gaited; hands.hurry = A.kind === 'attack' || A.kind === 'dodge' || A.kind === 'stagger' ? 1 : 0.3; hands.grip2 = this.arm?.grip2 ?? 0; hands.tip = arm?.tip ?? 0; hands.butt = arm?.butt ?? 0; hands.offGrip = !!this.bow || sh > 0;
    hands.end = arm ? arm.end : NOWHERE; hands.reach = cut > 0 ? m!.range - 0.05 : 0; hands.slack = cut > 0 ? this.slack(sh > 0) : 0; hands.out = cut;
    this.body.update(pose, this.pos.x, this.pos.y, this.pos.z, this.vyaw + this.hip, this.vel.x, this.vel.z, dt, time, this.ground, hands);
    this.stepped = this.body.landed >= 0 && !this.look.gait.glide; if (this.stepped) { const f = this.body.feet[this.body.landed]; this.stepAt.set(f.x, f.y, f.z); }
    for (let i = 0; i < B.N; i++) this.skinM[i].multiplyMatrices(this.body.world[i], this.rig.inv[i]);
    // hide what is off screen, but keep cloth moving
    this.bound.center.set(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z); this.bound.radius = this.height * 0.95 + (this.arm?.tip ?? 0) * 0.6;
    this.volumes();
    this.skin.pose(this.skinM, dt, time, cw, pose[C.EX], this.vel.x, this.vel.z, this.vyaw, true);
    this.items(a, t);
    this.surface(a, t);
  }

  /** Capsules around legs and torso for the cloth. */
  private volumes(): void {
    const W = this.body.world, u = this.u, k = this.rig.d.hipX / 0.1 / u > 1.2 ? 1.25 : 1;
    const cap = (o: Float32Array, i: number, a: Matrix4, b: Matrix4, r: number, over = 0): void => {
      const p = a.elements, q = b.elements; let bx = q[12], by = q[13], bz = q[14]; if (over) { bx += (bx - p[12]) * over; by += (by - p[13]) * over; bz += (bz - p[14]) * over; }
      o[i] = p[12]; o[i + 1] = p[13]; o[i + 2] = p[14]; o[i + 3] = bx; o[i + 4] = by; o[i + 5] = bz; o[i + 6] = r;
    };
    cap(capL, 0, W[B.THIGH_R], W[B.SHIN_R], 0.088 * u * k); cap(capL, 7, W[B.THIGH_L], W[B.SHIN_L], 0.088 * u * k); cap(capL, 14, W[B.SHIN_R], W[B.FOOT_R], 0.074 * u * k); cap(capL, 21, W[B.SHIN_L], W[B.FOOT_L], 0.074 * u * k);
    cap(capB, 0, W[B.PELVIS], W[B.CHEST], 0.15 * u * k); cap(capB, 7, W[B.CHEST], W[B.NECK], 0.14 * u * k); cap(capA, 0, W[B.ARM_R], W[B.FORE_R], 0.075 * u); cap(capA, 7, W[B.ARM_L], W[B.FORE_L], 0.075 * u);
    const e = W[B.CHEST].elements, l = Math.hypot(e[8], e[10]) || 1, p = W[B.PELVIS].elements;
    cw.backX = e[8] / l; cw.backZ = e[10] / l; cw.midX = p[12]; cw.midZ = p[14]; cw.floor = this.pos.y; cw.u = u; cw.air = this.x.air;
  }

  private put(m: Mesh, w: Matrix4): void { m.matrixWorld.copy(w); }
  private items(a: Actor, t: number): void {
    const b = this.body, A = a.action, vis = this.visible; this.cutting = 0;
    if (this.armMesh && this.arm) {
      this.put(this.armMesh, b.weapon); this.armMesh.visible = vis;
      const m = A.move, ph = m && A.kind === 'attack' ? this.anim.phase : 0;
      if (m && ph > 0.92 && ph < 2.12 && m.anim !== 'cast' && m.anim !== 'shoot') { this.cutting = smooth(0.92, 1.04, ph) * (1 - smooth(1.9, 2.12, ph)); this.heavy = m.poise >= 45; const tr = this.arm.trail; this.edgeA.set(0, tr[0], tr[1]).applyMatrix4(b.weapon); this.edgeB.set(0, tr[2], tr[3]).applyMatrix4(b.weapon);
        // the smear goes on past the tip, to where the blow still counts
        v1.set(this.pos.x, this.pos.y + 1.25 * this.u, this.pos.z); v2.subVectors(this.edgeB, v1); const d = v2.length() || 1; this.edgeB.addScaledVector(v2, clamp((m.anim === 'riposte' ? 0 : m.range) - d, 0.1, 0.55 * Math.sqrt(this.u)) / d); }
    }
    if (this.shieldMesh) {
      const drinking = A.kind === 'heal' && a.shield === 'escudo_torre';
      if (a.twoHand || drinking) { // slung on the back
        const big = a.shield === 'escudo_torre', j = this.rig.joint[B.CHEST];
        mA.makeRotationY(Math.PI).setPosition(0, j[1] + (big ? -0.12 : 0.07), big ? 0.17 : 0.2); mR.multiplyMatrices(this.skinM[B.CHEST], mA); mA.makeRotationZ(big ? 0.06 : 0.25); mR.multiply(mA); if (big) { mA.makeScale(0.86, 0.86, 0.86); mR.multiply(mA); } this.put(this.shieldMesh, mR);
      } else this.put(this.shieldMesh, b.off);
      this.shieldMesh.visible = vis;
    }
    const sip = A.kind === 'heal' && t / A.dur > 0.12 && t / A.dur < 0.86;
    if (sip && !this.flask) this.flask = this.rigidOf(this.x.kits.arm('frasco'));
    if (this.flask) { this.flask.visible = sip && vis; if (sip) { // tips up as it reaches the mouth
      const tip = smooth(0.24, 0.42, t / A.dur) * (1 - smooth(0.68, 0.84, t / A.dur)); mA.makeRotationX(-tip * 1.5); mR.multiplyMatrices(b.off, mA); mR.copyPosition(b.off); this.put(this.flask, mR); } }
    if (this.bow && this.string && this.arrow) {
      this.put(this.bow, b.off); this.bow.visible = this.string.mesh.visible = vis;
      const m = A.move, ph = m && A.kind === 'attack' ? this.anim.phase : 0, shoot = m?.anim === 'shoot', nocked = shoot && ph > 0.38 && ph < 1.0, stab = m?.anim === 'slashR' && ph < 2.8;
      if (nocked) {
        v2.copy(b.grip); // fingers on the nock
        this.string.set(b.off, v2); v3.subVectors(b.offPos, v2).normalize(); q1.setFromUnitVectors(ax.y, v3); mA.compose(v2, q1, one); this.put(this.arrow, mA);
      } else { this.string.set(b.off, null); if (stab || (shoot && ph > 0.18 && ph <= 0.38)) { mA.makeRotationZ(0); mR.multiplyMatrices(b.weapon, mA); mA.makeTranslation(0, -0.3, 0); mR.multiply(mA); this.put(this.arrow, mR); } }
      this.arrow.visible = vis && (nocked || stab || (shoot && ph > 0.18 && ph <= 0.38));
      if (stab && m && ph > 0.95 && ph < 2.05) { this.cutting = 0.6; this.edgeA.copy(b.grip); this.edgeB.set(0, 0.55, 0).applyMatrix4(b.weapon); }
    }
  }

  /** Flash, dissolve, upgrade sheen. */
  private surface(a: Actor, t: number): void {
    const u = this.mat.u, w = this.matW.u, A = a.action, player = a.kind === 'player';
    // the flash of a blow is over in real time, even while the game holds its breath
    if (a.hitT < this.hitWas - 0.01 && a.hitT < 0.1) this.sting = 0; else this.sting += this.x.dt; this.hitWas = a.hitT;
    const fl = this.sting < 0.09 ? Math.exp(-this.sting * 34) : 0; if (player) u.uFlash.value.set(0.62, 0.22, 0.15, fl); else u.uFlash.value.set(0.74, 0.66, 0.54, fl); w.uFlash.value.w = 0;
    let d = 0;
    if (A.kind === 'dead') {
      this.dieT = t; const f = fallTime(this.u), start = player ? 1.5 : f * 0.92, len = player ? 1.4 : this.u > 1.6 ? 1.5 : 1.35; d = sat((t - start) / len); if (this.ghost) d = sat(t / 0.9);
    } else if (this.ghost && A.kind === 'intro') d = 1 - sat((t / A.dur) * 1.15);
    this.gone = d; u.uDissolve.value.w = w.uDissolve.value.w = this.fade; u.uDissolve.value.x = d; w.uDissolve.value.x = d > 0 ? sat(d * 1.4 - 0.1) : 0;
    if (this.arm) w.uDissolve.value.z = this.arm.tip;
    if (player) { const l = this.x.level; w.uSheen.value.set(1, 0.66, 0.32, l > 0 ? 0.05 + l * 0.05 : 0); }
    // shadows follow what is shown
    const cast = this.shadow && d < 0.5; if (this.skin.cast) this.skin.cast.visible = cast && this.visible; for (const h of this.held) if (h.cast) h.cast.visible = cast && h.mesh.visible;
  }
  /** Lets the viewer see through, evenly, on top of the fading at the edge of sight. */
  thin(k: number): void { this.mat.u.uDissolve.value.w = this.matW.u.uDissolve.value.w = Math.max(this.fade, k); }
  /** Fully dissolved: can be recycled. */
  get dead(): boolean { return this.dieT >= 0 && this.gone >= 1; }
  setVisible(v: boolean): void { this.visible = v; this.skin.show(v && this.gone < 1); if (!v) { for (const h of this.held) { h.mesh.visible = false; if (h.cast) h.cast.visible = false; } if (this.string) this.string.mesh.visible = false; } }
  /** Swaps in the light meshes when the viewer is far. */
  setFar(on: boolean): void { const g = on ? this.skin.kit.lo : this.skin.kit.geo; if (this.skin.mesh.geometry !== g) { this.skin.mesh.geometry = g; if (this.skin.shell) this.skin.shell.geometry = g; } for (const h of this.held) { const w = on ? h.lo : h.hi; if (h.mesh.geometry !== w) h.mesh.geometry = w; } }
  setShadow(on: boolean): void { this.shadow = on; }
  dispose(): void {
    for (const s of this.skins.values()) s.dispose();
    for (const h of this.held) { h.mesh.removeFromParent(); h.cast?.removeFromParent(); } this.held.length = 0;
    this.string?.dispose(); this.mat.dispose(); this.matW.dispose();
  }
}
const NOWHERE: readonly [number, number] = [0, 0];
const hands: Hands = { gaited: false, hurry: 0, grip2: 0, tip: 0, butt: 0, end: NOWHERE, offGrip: false, reach: 0, slack: 0, out: 0 };
