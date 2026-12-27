import type { Actor, AttackMove } from '../shared/types';
import { throughStone, walled } from './collision';
import type { Segment } from './collision';
import { TAU, dist, wrap, yawOf } from './math';
import type { Swing } from './sim';

export const lengthOf = (m: AttackMove): number => m.windup + m.active + m.recovery;
export const newSwing = (move: AttackMove, dmg: number, poise: number, heavy: boolean): Swing =>
  ({ move, heavy, dmg, poise, lunge: move.lunge, landed: new Set(), live: false, committed: false });

/** When a foe stops tracking its target. After this the attack goes where it was aimed, so a dodge can beat it. */
export function commitAt(m: AttackMove): number {
  if (m.anim === 'leap') return m.windup * .5;
  if (m.anim === 'charge') return m.windup * .7;
  if (m.anim === 'shoot' || m.anim === 'cast') return m.windup * .82;
  // Narrow blows lock earlier than wide ones: they are the ones a side step should beat.
  return Math.min(m.windup - .2, m.windup * (m.anim === 'overhead' || m.anim === 'thrust' ? .5 : .62));
}
/** Speed of the lunge at time t: the end of the windup and the active phase, leaps land as they go active. */
export function lungeSpeed(s: Swing, t: number): number {
  const m = s.move;
  if (!s.lunge) return 0;
  const from = m.anim === 'leap' ? m.windup * .5 : m.anim === 'charge' ? m.windup * .78 : m.windup * .64;
  const to = m.windup + m.active * (m.anim === 'leap' ? .25 : 1);
  return t > from && t <= to ? s.lunge / (to - from) : 0;
}
export const isLive = (s: Swing, t: number): boolean => s.live && t < s.move.windup + s.move.active;

/** `b` is inside the range and arc of the move, with no wall and no pillar in between. */
export function inReach(a: Actor, m: AttackMove, b: Actor, barriers: Segment[]): boolean {
  const d = dist(a, b);
  if (d - b.radius > m.range || Math.abs(a.y - b.y) > 2.6) return false;
  const off = m.arc >= TAU - .01 ? 0 : Math.abs(wrap(yawOf(b.x - a.x, b.z - a.z) - a.yaw));
  return off <= m.arc / 2 + Math.asin(Math.min(1, b.radius / Math.max(d, b.radius))) && !walled(a.x, a.z, b.x, b.z, barriers) && !throughStone(a.x, a.z, b.x, b.z);
}
