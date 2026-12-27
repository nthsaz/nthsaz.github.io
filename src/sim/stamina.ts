import { wears, loadOf } from './gear';
import { emit } from './sim';
import type { Sim } from './sim';
import { DT, LOAD, STAMINA } from './tuning';

export function drain(sim: Sim, cost: number, delay = STAMINA.delay): void {
  const st = sim.state, h = sim.hero;
  st.stamina = Math.max(0, st.stamina - cost);
  h.regenT = Math.max(h.regenT, delay);
  if (st.stamina <= 0) { h.tired = true; h.regenT = Math.max(h.regenT, STAMINA.tiredDelay); }
}
/** Any stamina left pays for an action, but running dry leaves the player winded until some returns. */
export function spend(sim: Sim, cost: number): boolean {
  const st = sim.state, a = st.player;
  if (sim.hero.tired || st.stamina < 1) { emit(sim, { type: 'noStamina', x: a.x, y: a.y, z: a.z }); return false; }
  drain(sim, cost);
  return true;
}
export function regen(sim: Sim): void {
  const st = sim.state, h = sim.hero, kind = st.player.action.kind;
  if (h.regenT > 0) { h.regenT -= DT; return; }
  if (kind === 'attack' || kind === 'dodge' || kind === 'parry' || kind === 'sprint') return;
  const rate = STAMINA.regen * LOAD[loadOf(st.progress)].regen * (wears(sim, 'raiz') ? 1.2 : 1) * (kind === 'block' ? STAMINA.guardRegen : 1);
  st.stamina = Math.min(st.maxStamina, st.stamina + rate * DT);
  if (st.stamina >= st.maxStamina * STAMINA.tiredUntil) h.tired = false;
}
