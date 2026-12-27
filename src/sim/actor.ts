import type { ActionKind, Actor, ActorKind, AttackMove } from '../shared/types';
import { groundY } from '../shared/world';
import { DT } from './tuning';
import { norm, wrap, yawOf } from './math';

export function makeActor(id: number, kind: ActorKind, x: number, z: number, yaw: number, body: { hp: number; poise: number; radius: number; height: number }): Actor {
  const y = groundY(x, z);
  return {
    id, kind, x, y, z, yaw, px: x, py: y, pz: z, pyaw: yaw, speed: 0, moveDir: 0,
    radius: body.radius, height: body.height, hp: body.hp, maxHp: body.hp, poise: body.poise, maxPoise: body.poise,
    action: { kind: 'idle', t: 0, dur: 1, move: null, charge: 0 },
    hitT: 99, weapon: null, shield: null, twoHand: false, armor: null, phase: 1, aggro: false,
  };
}
export function setAction(a: Actor, kind: ActionKind, dur = 1, move: AttackMove | null = null): void {
  a.action = { kind, t: 0, dur, move, charge: 0 };
}
/** Enters a looping pose, or keeps it running when already in it. */
export function hold(a: Actor, kind: ActionKind): void {
  if (a.action.kind === kind) a.action.t += DT;
  else setAction(a, kind);
}
export const down = (a: Actor): boolean => a.action.kind === 'dead';
/** Start of tick: remembers the pose the renderer interpolates from. */
export function snapshot(a: Actor): void {
  a.yaw = wrap(a.yaw);
  a.px = a.x; a.py = a.y; a.pz = a.z; a.pyaw = a.yaw;
  a.hitT += DT;
}
/** End of tick: height and locomotion from what really moved, and a yaw that a plain blend from pyaw turns the short way. */
export function settle(a: Actor): void {
  a.yaw = a.pyaw + wrap(a.yaw - a.pyaw);
  if (a.x === a.px && a.z === a.pz) { a.speed = 0; a.moveDir = 0; return; }
  a.y = groundY(a.x, a.z);
  const dx = a.x - a.px, dz = a.z - a.pz, v = norm(dx, dz) / DT;
  a.speed = v < .12 ? 0 : v;
  a.moveDir = a.speed ? wrap(yawOf(dx, dz) - a.yaw) : 0;
}
export function teleport(a: Actor, x: number, z: number, yaw: number): void {
  a.x = x; a.z = z; a.yaw = yaw; a.y = groundY(x, z);
  a.px = x; a.py = a.y; a.pz = z; a.pyaw = yaw; a.speed = 0; a.moveDir = 0;
}
