import type { Gate } from '../shared/world';
import { hold } from './actor';
import { startFight } from './bosses';
import { clamp, turnTo } from './math';
import type { Sim } from './sim';
import { DT, HERO } from './tuning';

const PACE = 2.6, INSIDE = 2.2;
/** Steps into a fog gate. Until the far side is reached nothing can touch the player. */
export function enterFog(sim: Sim, gate: Gate): void {
  const h = sim.hero;
  h.fog = gate; h.swing = null; h.buf = null; h.vx = h.vz = h.kx = h.kz = 0;
  sim.state.lockId = null;
}
export function walkThroughFog(sim: Sim): void {
  const h = sim.hero, a = h.a, g = h.fog!;
  a.yaw = turnTo(a.yaw, 0, HERO.turn * DT);
  a.x += clamp(clamp(a.x, g.x0 + 1, g.x1 - 1) - a.x, -PACE * DT, PACE * DT);
  a.z -= PACE * DT;
  hold(a, 'move');
  if (a.z > g.z - INSIDE) return;
  h.fog = null;
  if (g.boss) startFight(sim, g.boss);
}
