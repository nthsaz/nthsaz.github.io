import { PerspectiveCamera, Vector3, Vector4 } from 'three';
import type { GameState } from '../shared/types';
import { floorAt } from '../shared/world';
import type { ActorView } from './actors/view';
import type { CameraRig } from './api';
import { DEG, clamp, damp, dampAngle, lerp, sat, smooth, wrapPi } from './core/math';
import { visibleY } from './world/ground';
import { POSTS, WALLS } from './world/layout';

const PAD = 0.3;
/** With the wanderer's back to a wall the lens goes through it rather than come nearer than this; what stands in between is not drawn. */
const ROOM = 3.4;
/** How far a wall's relief sticks out into the room. */
const RELIEF = 0.5;
/** Free fraction of the way from a point to where the camera would like to be. Low walls can be looked over, and slim things are seen through unless the camera would sit in them.
 *  A wall gives way up to `room` from the point. */
export function reach(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, closed: string[], room = 0): number {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz) || 1; let t = 1;
  for (const w of WALLS) {
    if (w.gate && !closed.includes(w.gate)) continue;
    const d = w.axis === 'x' ? dx : dz, o = w.axis === 'x' ? x0 : z0, e = w.axis === 'x' ? dz : dx, p = w.axis === 'x' ? z0 : x0; if (Math.abs(d) < 1e-5) continue;
    const side = Math.sign(o - w.at) || 1, k = (w.at + side * PAD - o) / d; if (k < 0 || k >= t || d * side > 0) continue;
    const a = p + e * k, y = y0 + dy * k; if (a > w.a - PAD && a < w.b + PAD && y < w.top + PAD && y > w.base - 1) t = Math.max(0, k);
  }
  const wall = t; t = Math.max(t, Math.min(1, room / len));
  const l2 = dx * dx + dz * dz;
  if (l2 > 1e-4) for (const c of POSTS) {
    if (c.r < 1.3 && Math.hypot(x1 - c.x, z1 - c.z) > c.r + 0.3) continue;
    const ox = x0 - c.x, oz = z0 - c.z, r = c.r + 0.22, C = ox * ox + oz * oz - r * r; if (C <= 0) continue;
    const B = ox * dx + oz * dz; if (B >= 0) continue; const D = B * B - l2 * C; if (D <= 0) continue;
    const k = (-B - Math.sqrt(D)) / l2; if (k > 0 && k < Math.min(t, wall) && y0 + dy * k < c.top) t = k;
  }
  return t === 1 ? 1 : Math.max(0.12, t - 0.06 / len);
}

const F = new Vector3(), O = new Vector3();
/** Turns the camera tries around the wanderer when a wall is in the way. */
const SWING = [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.48, -0.48];
/** Third-person follow. Turns the orbit the player asked for into a smooth, unobstructed and well framed view. */
export class FollowCamera {
  readonly cam = new PerspectiveCamera(50, 1.6, 0.12, 1100); calm = false;
  readonly focus = new Vector3(); private free = 1; private lock = 0; private yaw = 0; private pitch = 0.24; private dist = 5; private look = 0; private extra = 0; private base = 50; private jolt = 0; private kick = 0; private fresh = true; private time = 0; private side = 0; private dead = 0; private aimY = 0; private swing = 0; private narrow = 0;
  /** What `reach` let the lens go through, for the world to leave undrawn: from and to along x, from and to along z; how much of each is gone, and above what height. */
  readonly slab = new Vector4(); readonly slabOn = new Vector3();
  /** How thin the wanderer is drawn because the lens is right behind: all of the body alike, or the face would show through the back of the head. */
  veil = 0;
  shake(k: number): void { if (!this.calm) this.jolt = Math.min(1, Math.max(this.jolt, k * 0.9) + k * 0.12); }
  punch(k: number): void { if (!this.calm) this.kick = Math.max(this.kick, k); }
  cut(): void { this.fresh = true; }
  resize(aspect: number): void { this.base = clamp((2 * Math.atan(Math.tan(21.5 * DEG) / aspect)) / DEG, 50, 74); this.cam.aspect = aspect; this.narrow = sat((1.05 - aspect) / 0.4); this.cam.fov = this.base; this.cam.updateProjectionMatrix(); }

  update(st: GameState, rig: CameraRig, me: ActorView, foe: ActorView | null, dt: number): void {
    const p = me.pos, snap = this.fresh; this.fresh = false; this.time += dt; const c = this.cam, over = st.mode === 'dead' || st.player.action.kind === 'dead';
    // what to follow (a locked foe would stand behind the wanderer's back: the camera climbs and looks over, most of all on a tall screen)
    O.set(p.x, p.y + 1.52, p.z);
    if (snap || O.distanceToSquared(this.focus) > 36) { this.focus.copy(O); this.yaw = rig.yaw; this.pitch = rig.pitch; this.dist = rig.distance; this.free = 1; this.lock = 0; this.look = -rig.pitch; this.dead = 0; } else { this.focus.x = damp(this.focus.x, O.x, 13, dt); this.focus.z = damp(this.focus.z, O.z, 13, dt); this.focus.y = damp(this.focus.y, O.y, 8, dt); }
    this.lock = damp(this.lock, foe ? 1 : 0, foe ? 5 : 3.5, dt); this.dead = damp(this.dead, over ? 1 : 0, 1.1, dt);
    this.yaw = dampAngle(this.yaw, rig.yaw, 26, dt); this.pitch = damp(this.pitch, rig.pitch, 20, dt);
    const tall = foe ? Math.max(0, foe.height - 2.1) : 0; this.extra = damp(this.extra, clamp(tall * 0.75, 0, 2.6), 2.2, dt); this.dist = damp(this.dist, rig.distance, 10, dt);
    const D = this.dist + this.extra * this.lock + this.dead * 1.6, pitch = clamp(this.pitch - this.lock * clamp(tall * 0.03, 0, 0.1) + this.lock * lerp(0.1 * sat(1 - tall / 0.9), 0.19, this.narrow) + this.dead * 0.22, -0.5, 1.25), rest = this.yaw + this.dead * Math.sin(this.time * 0.16) * 0.2;
    this.side = damp(this.side, foe ? 0.62 + Math.min(0.3, tall * 0.2) : 0, 3, dt);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), P = this.focus;
    // a small turn that frees the view beats rushing at the wanderer's back
    let best = 0, worth = -1; for (const d of SWING) { const v = D * reach(P.x, P.y, P.z, P.x + Math.sin(rest + d) * cp * D, P.y + sp * D, P.z + Math.cos(rest + d) * cp * D, st.closedGates, ROOM) - Math.abs(d) * 4.5 + (d * this.swing > 0 ? 0.2 : 0); if (v > worth) { worth = v; best = d; if (!d && v > D * 0.97) break; } }
    this.swing = snap ? best : damp(this.swing, best, 6, dt); const yaw = rest + this.swing, bx = Math.sin(yaw), bz = Math.cos(yaw);
    const room = this.side > 0.02 ? this.side * reach(this.focus.x, this.focus.y, this.focus.z, this.focus.x + bz * (this.side + 0.4), this.focus.y, this.focus.z - bx * (this.side + 0.4), st.closedGates) : 0; F.set(this.focus.x + bz * room, this.focus.y, this.focus.z - bx * room);
    let x = F.x + bx * cp * D, y = F.y + sp * D, z = F.z + bz * cp * D; const low = (floorAt(x, z) ? visibleY(x, z, p.y) : p.y) + 0.32; let max = 1; if (y < low) max = clamp((F.y - low) / Math.max(0.01, F.y - y), 0.15, 1);
    const want = Math.min(max, reach(F.x, F.y, F.z, x, y, z, st.closedGates, ROOM)); this.free = snap ? want : damp(this.free, want, want < this.free ? 22 : 2.6, dt);
    x = F.x + (x - F.x) * this.free; y = F.y + (y - F.y) * this.free; z = F.z + (z - F.z) * this.free;
    // no room at all: look over the shoulder from above
    const up = smooth(0.5, 0.14, this.free) * 0.62; y += up;
    this.part(x, y, z, p.y, st.closedGates, snap ? 1 : dt * 9);
    this.veil = smooth(1.3, 0.7, Math.hypot(x - p.x, y - clamp(y, p.y, p.y + 1.7), z - p.z));
    // where to look: keep the feet and the top of a tall foe on screen
    let look = -pitch - up * 0.45, turn = yaw; const half = (this.base * DEG) / 2;
    if (foe) {
      const hd = Math.max(1.2, Math.hypot(foe.pos.x - x, foe.pos.z - z)), e1 = Math.atan2(foe.pos.y + foe.height * 1.02 - y, hd), e0 = Math.atan2(p.y + 0.15 - y, Math.max(0.8, Math.hypot(p.x - x, p.z - z))), lo = e1 - half * 0.78, hi = e0 + half * 0.86; look = lo > hi ? lerp(hi, lo, 0.62) : clamp(look, lo, hi);
      // the shoulder offset must not push the foe off centre
      const to = Math.atan2(x - foe.pos.x, z - foe.pos.z); turn = yaw + clamp(wrapPi(to - yaw), -0.3, 0.3) * 0.75 * this.lock;
    }
    this.look = snap ? look : damp(this.look, look, foe ? 7 : 16, dt); this.aimY = snap ? turn : dampAngle(this.aimY, turn, 24, dt);
    // blows
    this.jolt = Math.max(0, this.jolt - dt * 1.9); this.kick = Math.max(0, this.kick - dt * 6.5); const j = this.jolt * this.jolt, t = this.time, n = (a: number, b: number): number => Math.sin(t * 47 * a + b) * 0.6 + Math.sin(t * 83 * a + b * 2.3) * 0.4;
    c.position.set(x + n(1, 0) * j * 0.13, y + n(1.1, 2) * j * 0.13, z + n(0.9, 4) * j * 0.13); c.rotation.set(this.look + n(1.05, 1) * j * 0.02, this.aimY + n(0.95, 3) * j * 0.02, n(1.2, 5) * j * 0.026, 'YXZ');
    const fov = this.base * (1 + sat((me.speed - 5) / 2) * 0.045 - smooth(0, 1, this.kick) * 0.05); if (Math.abs(fov - c.fov) > 0.01) { c.fov = snap ? fov : damp(c.fov, fov, this.kick > 0 ? 30 : 6, dt); c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  /** Finds the walls the lens went through, and has them make way. */
  private part(x: number, y: number, z: number, floor: number, closed: string[], step: number): void {
    const P = this.focus, s = this.slab, on = this.slabOn; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const w of WALLS) {
      if (w.gate && !closed.includes(w.gate)) continue;
      const along = w.axis === 'x', o = along ? P.x : P.z, e = along ? x : z, side = Math.sign(o - w.at) || 1, face = w.at + side * RELIEF; if ((face - e) * side <= 0) continue;
      const k = clamp((w.at - o) / (e - o || 1), 0, 1), a = along ? lerp(P.z, z, k) : lerp(P.x, x, k), h = lerp(P.y, y, k); if (a < w.a - PAD || a > w.b + PAD || h > w.top + PAD || h < w.base - 1) continue;
      if (along) { x0 = Math.min(x0, face, e); x1 = Math.max(x1, face, e); } else { z0 = Math.min(z0, face, e); z1 = Math.max(z1, face, e); }
    }
    const inX = x1 > x0, inZ = z1 > z0; if (inX) { s.x = x0; s.y = x1; } if (inZ) { s.z = z0; s.w = z1; }
    on.set(clamp(on.x + (inX ? step : -step), 0, 1), clamp(on.y + (inZ ? step : -step), 0, 1), floor + 0.06);
  }

  /** Slow drift behind the wanderer, with the bell, the drowned roofs and the belfry ahead. */
  title(time: number, x: number, z: number): void {
    const c = this.cam, narrow = c.aspect < 1, a = 0.42 + Math.sin(time * 0.055) * 0.2, d = narrow ? 6.4 : 5.4, y = 1.55 + Math.sin(time * 0.07 + 1) * 0.22; c.position.set(x + Math.sin(a) * d, y, z + Math.cos(a) * d); this.focus.set(x, 1.5, z);
    O.set(x - 1.6 + Math.sin(time * 0.045) * 0.6, narrow ? 3.0 : 3.1, z - 9); c.up.set(0, 1, 0); c.lookAt(O); if (c.fov !== this.base) { c.fov = this.base; c.updateProjectionMatrix(); } c.updateMatrixWorld(); this.slabOn.set(0, 0, 0); this.veil = 0; this.fresh = true;
  }
}
