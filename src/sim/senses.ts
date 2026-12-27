import { sees } from './collision';
import { bearing, dist } from './math';
import { inPlay } from './sim';
import type { Foe, Sim } from './sim';
import { DT, FOE } from './tuning';

/** Half of the field of view. */
const EYES = 1.2;
function perceives(sim: Sim, f: Foe): boolean {
  const p = sim.state.player, d = dist(f.a, p), feels = 1.1 + f.a.radius;
  if (sim.hero.fog || d > Math.max(f.def.sight, sim.noise, feels)) return false;
  if (d > sim.noise && d > feels && bearing(f.a, p) > EYES) return false;
  return sees(f.a.x, f.a.z, p.x, p.z, sim.barriers);
}
function notice(f: Foe, delay = 0): void {
  f.mode = 'notice'; f.modeT = -delay; f.a.aggro = true;
}
/** Moves a foe between idling, noticing, fighting and going home. */
export function sense(sim: Sim, f: Foe): void {
  const p = sim.state.player, a = f.a;
  f.modeT += DT;
  if (f.mode === 'idle') {
    if (!inPlay(sim) || !perceives(sim, f)) return;
    notice(f);
    // Whoever stands next to it is warned a moment later.
    for (const o of sim.foes) if (o.mode === 'idle' && o !== f && dist(o.a, a) < 5) notice(o, sim.rng.range(.2, .7));
  } else if (f.mode === 'notice') {
    if (f.modeT < FOE.notice) return;
    f.mode = 'fight'; f.modeT = 0; f.cd = sim.rng.range(.2, .9);
  } else if (f.mode === 'fight' && !f.boss) {
    const lost = dist(a, p) > f.def.sight * 1.6 + 6, far = dist(a, f.home) > FOE.leash || dist(p, f.home) > FOE.leash + 6;
    if (lost || far || !inPlay(sim)) { f.mode = 'return'; f.modeT = 0; a.aggro = false; f.onEcho = false; }
  } else if (f.mode === 'return') {
    if (inPlay(sim) && f.modeT > 2 && dist(p, f.home) < FOE.leash * .7 && dist(a, f.home) < FOE.leash * .8 && perceives(sim, f)) notice(f);
  }
}
