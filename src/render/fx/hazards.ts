import { type BufferGeometry, Matrix4, Quaternion, type Scene, Vector3 } from 'three';
import type { GameState, Hazard } from '../../shared/types';
import type { Kits } from '../actors/kits';
import type { Quality } from '../api';
import { bakeAO, toGeometry } from '../core/bake';
import type { Glow } from '../core/glsl';
import { type Globals, type UberMaterial, createUber } from '../core/materials';
import { Rigid } from '../core/rigid';
import { TAU, easeOut, hash, lerp, sat, smooth } from '../core/math';
import { Builder, L, type V3, box, curve, ellipsoid, surf, tube } from '../core/sculpt';
import { WATER_Y } from '../world/water';
import { D, type Decals } from './decals';
import { P, type Particles } from './particles';
import { RAY, Rays } from './rays';

/** Hue of whatever hurts, and of whatever is on the player's side. */
export const HOT: V3 = [1, 0.3, 0.07], KIND: V3 = [0.2, 1, 0.82];
export const surfaceY = (y: number): number => (y < WATER_Y + 0.02 ? WATER_Y + 0.02 : y + 0.03);

/** A dead hand reaching out of the ground, palm towards -z. */
function hand(): BufferGeometry {
  const b = new Builder(), bone = surf(0xb8ab8c, L.BARK, 0.8), dirt = surf(0x2b2722, L.ROCK, 0.95), grime = surf(0x8f8266, L.BARK, 0.85);
  b.add(tube(curve([[-0.1, -0.9, 0.12], [-0.07, 0, 0.1], [-0.09, 0.75, 0.02]], 7), q => lerp(0.13, 0.085, q) + (q < 0.1 ? 0.04 : 0), 8), bone); b.add(tube(curve([[0.13, -0.9, 0.1], [0.1, 0, 0.1], [0.1, 0.75, 0.0]], 7), q => lerp(0.1, 0.07, q), 7), bone);
  b.add(ellipsoid(0.24, 0.13, 0.13, 10, 7).move(0, 0.8, 0), grime);
  for (let i = 0; i < 5; i++) { // fingers curl over whatever stands inside
    const thumb = i === 4, x = thumb ? -0.24 : -0.21 + i * 0.14, sp = thumb ? -0.62 : (i - 1.5) * 0.2, l = thumb ? 0.62 : [0.92, 1.05, 1.0, 0.82][i], y0 = thumb ? 0.86 : 1.24;
    if (!thumb) b.add(tube([[x * 0.55, 0.84, 0], [x, y0, 0.02]], 0.055, 6), bone);
    const p: V3[] = [[thumb ? -0.16 : x, thumb ? 0.86 : y0, 0.02], [x + sp * 0.34 * l, y0 + 0.36 * l, -0.06], [x + sp * 0.62 * l, y0 + 0.6 * l, -0.3 * l], [x + sp * 0.68 * l, y0 + 0.5 * l, -0.66 * l]];
    for (let k = 0; k < 3; k++) { b.add(tube([p[k], [(p[k][0] + p[k + 1][0]) / 2, (p[k][1] + p[k + 1][1]) / 2, (p[k][2] + p[k + 1][2]) / 2], p[k + 1]], q => (0.056 - k * 0.011) * (1 + Math.abs(q - 0.5) * 0.7) * (k === 2 ? 1.25 - q * 1.05 : 1), 6), bone); b.add(ellipsoid(0.064 - k * 0.01, 0.064 - k * 0.01, 0.064 - k * 0.01, 7, 5).move(...p[k]), bone); }
  }
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + hash(i, 5, 3) * 0.4, k = 0.1 + hash(i, 3, 3) * 0.17, d = 0.34 + hash(i, 4, 3) * 0.24; b.add(box(k * 1.7, k * 0.7, k * 1.3, 0.02).rx(0.5 + hash(i, 6, 3) * 0.7).ry(-a).move(Math.cos(a) * d, 0.0, Math.sin(a) * d), dirt); }
  return toGeometry(bakeAO(b.bake(), { cells: 40, strength: 0.9 }));
}

const MAXC = 14;
/** Everything dangerous that is not a body: drawn from the state each frame. */
export class HazardView {
  private readonly hand: BufferGeometry; private readonly hands: Rigid[]; private readonly arrows: Rigid[]; private readonly mat: UberMaterial; private readonly cols: Rays; private readonly waves: Rays; private acc = 0;
  constructor(scene: Scene, G: Globals, kits: Kits, q: Quality, private readonly px: Particles, private readonly dc: Decals, private readonly top: Decals, rays: Glow, private readonly orbs: Rays) {
    this.mat = createUber(G, 'body', q); this.mat.u.uRim.value.set(0.8, 0.3, 0.1, 3);
    this.hand = hand(); const pool = (geo: BufferGeometry, n: number): Rigid[] => Array.from({ length: n }, () => { const m = new Rigid(geo, this.mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); return m; }); this.hands = pool(this.hand, MAXC); this.arrows = pool(kits.arm('flecha').geo, 12);
    this.cols = new Rays(rays, MAXC, 67, 20, 6); this.waves = new Rays(rays, 6, 68, 96, 3); scene.add(this.cols.mesh, this.waves.mesh);
  }

  /** A tail of light behind something in flight, never longer than the way it has come. */
  private streak(h: Hazard, x: number, z: number, len: number, w: number, r: number, g: number, b: number, k: number): void { const v = Math.hypot(h.vx, h.vz), l = Math.min(len, 0.2 + v * h.t) / v; if (v > 0.1) this.orbs.put(RAY.TAIL, x, h.y, z, w, r, g, b, k, h.vx * l, 0, h.vz * l); }

  update(st: GameState, alpha: number, dt: number): void {
    let nh = 0, na = 0; this.cols.begin(); this.waves.begin(); this.acc += dt; const puff = this.acc > 0.018; if (puff) this.acc = 0; const lag = (1 - alpha) / 60;
    for (const h of st.hazards) {
      const c = h.hostile ? HOT : KIND, y = surfaceY(h.y), warm = h.delay > 0 && h.t < 0, t = h.t - lag, prog = h.delay > 0 ? sat(1 + t / h.delay) : 1, R = h.radius;
      if (h.kind === 'shockwave') {
        if (warm) this.top.put(D.WARN, h.x, y, h.z, R, ...c, prog); else { const q = sat(t / h.life); this.top.put(D.FRONT, h.x, y, h.z, R * 1.08, ...c, q / 1.08, 1 - q * 0.45); this.waves.put(RAY.WAVE, h.x, y - 0.03, h.z, Math.max(0.2, R * q), 1, 1, 1, (1 - smooth(0.75, 1, q)) * 1.1, 0.75 * (1 - q * 0.35));
          if (puff) for (let i = 0; i < 4; i++) { const a = Math.random() * TAU, r = R * q; this.px.emit(P.SMOKE, h.x + Math.cos(a) * r, y + 0.15, h.z + Math.sin(a) * r, Math.cos(a) * 2.4, 0.9, Math.sin(a) * 2.4, 0.7, 0.25, 0.95, 0.16, 0.13, 0.11, 0.4, -0.6, 2); } }
      } else if (h.kind === 'pillar') {
        if (warm) { this.top.put(D.WARN, h.x, y, h.z, R, ...c, prog); if (puff && Math.random() < 0.28 + prog * 0.4) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R; this.px.emit(P.SPARK, h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r, 0, 1.2 + prog * 3, 0, 0.6, 0.025, 0.01, 1, 0.45, 0.12, 0, 0, 1); } }
        else { const q = sat(t / h.life), rise = easeOut(q / 0.22, 3), out = 1 - smooth(0.55, 1, q); this.cols.put(RAY.PILLAR, h.x, y - 0.05, h.z, R * 0.95, 1, 1, 1, 1.25 * out * smooth(0, 0.08, q), 6.8 * rise + 0.2, lerp(1.12, 0.86, q), (h.id % 17) * 0.13); this.dc.put(D.CRACK, h.x, y, h.z, R * 1.25, ...c, q * 0.6, 1.2); }
      } else if (h.kind === 'gravehand') {
        if (warm) { this.top.put(D.WARN, h.x, y, h.z, R, ...c, prog); if (puff && Math.random() < 0.5) { const a = Math.random() * TAU, r = Math.random() * R * 0.6; this.px.emit(P.SMOKE, h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r, 0, 0.8, 0, 0.6, 0.12, 0.4, 0.1, 0.08, 0.06, 0.6, 0, 1); } }
        else if (nh < MAXC) { const q = sat(t / h.life), up = easeOut(q / 0.2, 4) * (1 - smooth(0.62, 1, q)), k = R * 1.08; Q.setFromAxisAngle(UP, h.yaw + (h.id % 7) * 0.9); const grab = 1 - smooth(0.16, 0.34, q) * 0.16; M.compose(V.set(h.x, y - (1 - up) * 2.6 * k * 0.62, h.z), Q, W.set(k * grab, k * (0.94 + up * 0.1), k * grab)); this.hands[nh++].matrix.copy(M); this.dc.put(D.CRACK, h.x, y, h.z, R * 1.15, ...c, q * 0.7, 1); }
      } else {
        const x = h.x - h.vx * lag * (warm ? 0 : 1), z = h.z - h.vz * lag * (warm ? 0 : 1);
        if (h.kind === 'bolt') {
          const s = warm ? 0.5 + prog * 0.75 : 1.25, g = c[1] + (h.hostile ? 0.08 : 0); if (!warm) this.streak(h, x, z, 2.7, 0.3, c[0], g, c[2], 0.9);
          this.orbs.put(RAY.SEED, x, h.y + (warm ? Math.sin(st.tick * 0.12 + h.id) * 0.06 : 0), z, s, c[0], g, c[2], 1, (h.id % 13) * 0.17);
          if (!warm && puff) { this.px.emit(P.GLOW, x + (Math.random() - 0.5) * 0.2, h.y + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.2, h.vx * 0.08, 0.3, h.vz * 0.08, 0.42, 0.3, 0.05, c[0] * 0.9, c[1] * 1.3, c[2], 0); if (Math.random() < 0.5) this.px.emit(P.ASH, x, h.y, z, (Math.random() - 0.5) * 1.4, 0.4, (Math.random() - 0.5) * 1.4, 0.8, 0.05, 0.02, 0.05, 0.04, 0.04, 1, -1, 1); }
        } else if (na < 12) { V.set(h.vx, 0, h.vz).normalize(); Q.setFromUnitVectors(UP, V); M.compose(V.set(x, h.y, z), Q, W.set(1.6, 1.25, 1.6)); this.arrows[na++].matrix.copy(M); if (!warm) { this.streak(h, x, z, 3.6, 0.085, 1, 0.62, 0.3, 1.15); this.orbs.put(RAY.HALO, x, h.y, z, 1.1, 1, 0.6, 0.28, 0.55); } if (puff && !warm) this.px.emit(P.SPARK, x, h.y, z, h.vx * 0.3, 0, h.vz * 0.3, 0.16, 0.035, 0.01, 0.9, 0.5, 0.25, 0, 0, 0); }
      }
    }
    const done = (p: Rigid[], n: number): void => p.forEach((m, i) => { m.visible = i < n; if (i < n) m.matrixWorldNeedsUpdate = true; }); done(this.hands, nh); done(this.arrows, na);
    this.cols.end(); this.waves.end();
  }
  dispose(): void { for (const m of [...this.hands, ...this.arrows]) m.removeFromParent(); this.hand.dispose(); this.mat.dispose(); this.cols.dispose(); this.waves.dispose(); }
}
const M = new Matrix4(), Q = new Quaternion(), V = new Vector3(), W = new Vector3(), UP = new Vector3(0, 1, 0);
export type { Hazard };
