import type { CameraRig } from '../render/api';
import type { Actor, GameState } from '../shared/types';
import { damp, wrapAngle } from './input/analog';
import type { Input } from './input/input';
import type { Settings } from './settings';

/** Pitch in radians: 0 is level, positive looks down on the player from above. */
export const PITCH_MIN = -.45, PITCH_MAX = 1.2, PITCH_REST = .24;

export const lockTarget = (state: GameState): Actor | null => {
  if (state.lockId === null) return null;
  for (const a of state.actors) if (a.id === state.lockId) return a.action.kind === 'dead' ? null : a;
  return null;
};

/** Turns look input into the orbit the renderer follows. The same yaw decides where "forward" is for the player,
 *  so while a target is locked it swings behind the player here too, and not only on screen. */
export class CameraController {
  readonly rig: CameraRig = { yaw: 0, pitch: PITCH_REST, distance: 5 };
  private still = 0; private goal: number | null = null; private zoom = 0;

  /** Cut: new game, respawn, travel. */
  snap(yaw: number) { this.rig.yaw = yaw; this.rig.pitch = PITCH_REST; this.goal = null; this.still = 0; }
  /** Glide behind the player. */
  recenter(yaw: number) { this.goal = yaw; }

  update(state: GameState, input: Input, s: Settings, alpha: number, dt: number, portrait: boolean) {
    const r = this.rig, p = state.player, lx = input.look.x, ly = input.look.y;
    input.look.x = input.look.y = 0;
    this.zoom = Math.min(2.2, Math.max(-1.6, this.zoom + input.zoom * .3)); input.zoom = 0;
    r.distance += (Math.max(2.8, s.camDistance + this.zoom + (portrait ? .9 : 0)) - r.distance) * damp(8, dt);

    const t = lockTarget(state);
    input.targetLocked = t !== null;
    if (t) {
      const x = t.px + (t.x - t.px) * alpha - (p.px + (p.x - p.px) * alpha), z = t.pz + (t.z - t.pz) * alpha - (p.pz + (p.z - p.pz) * alpha);
      if (x * x + z * z > .04) r.yaw = wrapAngle(r.yaw + wrapAngle(Math.atan2(-x, -z) - r.yaw) * damp(9, dt));
      r.pitch += ly; r.pitch += (PITCH_REST - r.pitch) * damp(4, dt);
      this.goal = null; this.still = 0;
      return;
    }
    if (lx || ly) { this.goal = null; this.still = 0; } else this.still += dt;
    r.yaw = wrapAngle(r.yaw - lx);
    r.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, r.pitch + ly));
    if (this.goal !== null) {
      const d = wrapAngle(this.goal - r.yaw);
      r.yaw = wrapAngle(r.yaw + d * damp(12, dt)); r.pitch += (PITCH_REST - r.pitch) * damp(12, dt);
      if (Math.abs(d) < .02) this.goal = null;
    } else if (s.autoCamera && input.device !== 'keys' && this.still > .7) {
      // One-thumb play: walking sideways slowly brings the view around, as if the camera trailed behind.
      const f = input.frame, side = f.mx * Math.cos(r.yaw) - f.mz * Math.sin(r.yaw), fwd = Math.hypot(f.mx, f.mz);
      r.yaw = wrapAngle(r.yaw - side * 1.15 * dt);
      if (fwd > .3 && this.still > 2) r.pitch += (PITCH_REST - r.pitch) * damp(.8, dt);
    }
  }
}
