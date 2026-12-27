import type { AttackMove, BossKind, EnemyKind } from '../shared/types';

/** How each foe carries itself. Its moves, health and speed are in shared/content. */
export interface Behavior {
  /** turning speed, rad/s */
  turn: number;
  mass: number;
  /** seconds of breathing room between attack strings, [min, max]; gap2 in phase 2 */
  gap: [number, number]; gap2?: [number, number];
  /** distance to the target's edge it keeps while waiting */
  hover: number;
  /** chance of leaving one bronze */
  bronze: number;
}
export const BEHAVIOR: Record<EnemyKind | BossKind, Behavior> = {
  penitente: { turn: 4.2, mass: 1, gap: [1.1, 2.2], hover: 2.9, bronze: .1 },
  lanceiro: { turn: 3.8, mass: 1.6, gap: [1, 2], hover: 4, bronze: .18 },
  arqueiro: { turn: 4.5, mass: 1, gap: [1.1, 2.1], hover: 11, bronze: .14 },
  guardiao: { turn: 2.1, mass: 9, gap: [.9, 1.6], hover: 3.6, bronze: .6 },
  coveiro: { turn: 2.9, mass: 40, gap: [.7, 1.4], gap2: [.45, 1.05], hover: 4, bronze: 0 },
  abadessa: { turn: 3.6, mass: 30, gap: [.65, 1.3], gap2: [.4, 1], hover: 5, bronze: 0 },
  rei_badalo: { turn: 2.7, mass: 60, gap: [.6, 1.2], gap2: [.35, .95], hover: 4.6, bronze: 0 },
};
/** Moves that may follow another at once, cutting its recovery: chance in phase 1 and 2. */
export const CHAINS: Record<string, { to: string; p1: number; p2: number }[]> = {
  c1: [{ to: 'c2', p1: .7, p2: .8 }], c2: [{ to: 'c3', p1: .2, p2: .45 }], c4: [{ to: 'c3', p1: 0, p2: .4 }],
  b1: [{ to: 'b2', p1: .6, p2: .7 }], b3: [{ to: 'b1', p1: .4, p2: .55 }], b2: [{ to: 'b3', p1: 0, p2: .35 }], b6: [{ to: 'b1', p1: 0, p2: .5 }],
  k1: [{ to: 'k2', p1: .8, p2: .9 }], k2: [{ to: 'k3', p1: .4, p2: .6 }], k4: [{ to: 'k1', p1: .25, p2: .4 }], k7: [{ to: 'k3', p1: 0, p2: .3 }],
  n2: [{ to: 'n1', p1: .3, p2: .3 }], p1: [{ to: 'p1', p1: .25, p2: .25 }],
};
/** Share of the recovery played before a chained move starts. */
export const CHAIN_CUT = .45;
/** Seconds before a showy move may be used again. */
export const REST: Record<string, number> = { n3: 6, u3: 7, c4: 7, c5: 10, c6: 8, b3: 3, b4: 7, b5: 11, b6: 7, k4: 7, k5: 9, k6: 12, k7: 7, k8: 9 };
export const WEIGHT: Record<string, number> = { p2: .7, u3: .7, n3: 1.4, c3: .8, c4: 1.6, c5: 1.4, c6: 1.6, b2: .7, b4: 1.3, b5: 1.5, b6: 1.6, k2: .5, k3: .8, k4: 1.6, k6: 1.5, k8: 1.6 };

/** Distance to the target's edge from which a move can still connect. */
export function reachOf(m: AttackMove): number {
  const s = m.spawn;
  if (s?.pattern === 'target') return 15;
  if (s?.pattern === 'ring') return 13;
  if (s?.pattern === 'bolt' || s?.pattern === 'line') return m.range;
  return Math.max(m.range + m.lunge * .8, s ? s.radius * .75 : 0);
}
/** Closer than this the move would overshoot or make no sense. */
export function minGap(m: AttackMove): number {
  if (m.anim === 'charge') return 3.4;
  if (m.anim === 'leap') return 3;
  if (m.anim === 'shoot') return 2.6;
  return m.spawn?.pattern === 'bolt' ? 4.5 : 0;
}
