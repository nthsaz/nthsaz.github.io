import type { Actor, InputFrame } from '../shared/types';
import { sees } from './collision';
import { dist, wrap, yawOf } from './math';
import { emit } from './sim';
import type { Foe, Sim } from './sim';

const REACH = 22, BOSS_REACH = 46, CHAIN = 10;
const lockable = (sim: Sim, f: Foe, max = f.boss ? BOSS_REACH : REACH): boolean => {
  const p = sim.state.player;
  return f.a.hp > 0 && f.mode !== 'asleep' && dist(p, f.a) < max && sees(p.x, p.z, f.a.x, f.a.z, sim.barriers);
};
/** Angle on screen, positive to the left. */
const onScreen = (sim: Sim, f: Foe, camYaw: number) => wrap(yawOf(f.a.x - sim.state.player.x, f.a.z - sim.state.player.z) - camYaw);

export function lockTarget(sim: Sim): Actor | null {
  const id = sim.state.lockId;
  return id === null ? null : sim.foes.find(f => f.a.id === id)?.a ?? null;
}
const best = (list: Foe[], score: (f: Foe) => number): Foe | null =>
  list.reduce<Foe | null>((b, f) => (b === null || score(f) < score(b) ? f : b), null);

export function updateLock(sim: Sim, inp: InputFrame): void {
  const st = sim.state, p = st.player;
  if (st.lockId !== null) {
    const cur = sim.foes.find(f => f.a.id === st.lockId);
    if (!cur || cur.a.hp <= 0) {
      // The target fell: go to whoever is still fighting nearby.
      const next = best(sim.foes.filter(f => f.a.aggro && lockable(sim, f, CHAIN)), f => dist(p, f.a));
      st.lockId = next ? next.a.id : null;
    } else if (dist(p, cur.a) > (cur.boss ? BOSS_REACH : REACH) + 5) st.lockId = null;
  }
  if (inp.lock) {
    if (st.lockId !== null) { st.lockId = null; return; }
    const pick = best(sim.foes.filter(f => lockable(sim, f) && (Math.abs(onScreen(sim, f, inp.camYaw)) < 1.25 || dist(p, f.a) < 4)),
      f => Math.abs(onScreen(sim, f, inp.camYaw)) * 7 + dist(p, f.a) * .6);
    if (pick) { st.lockId = pick.a.id; emit(sim, { type: 'lockOn' }); }
  } else if (inp.lockNext && st.lockId !== null) {
    const cur = sim.foes.find(f => f.a.id === st.lockId)!, from = onScreen(sim, cur, inp.camYaw);
    const others = sim.foes.filter(f => f !== cur && lockable(sim, f));
    // Next one over in the flicked direction; past the last one it comes round from the other side.
    const step = (f: Foe) => { const d = (from - onScreen(sim, f, inp.camYaw)) * inp.lockNext; return d > 0 ? d : d + 20; };
    const pick = best(others, step);
    if (pick) { st.lockId = pick.a.id; emit(sim, { type: 'lockOn' }); }
  }
}
