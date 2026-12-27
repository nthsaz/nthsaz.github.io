import { BOSSES } from '../shared/content';
import type { BossKind } from '../shared/types';
import { setAction } from './actor';
import { refreshGates } from './gates';
import { turnTo, yawOf } from './math';
import { giveItem } from './progress';
import { emit } from './sim';
import type { Foe, Sim } from './sim';
import { DT } from './tuning';

const INTRO = 2.1, TURN = 1.7, ENDING = 4;
export function startFight(sim: Sim, kind: BossKind): void {
  const f = sim.foes.find(o => o.boss === kind);
  if (!f || f.a.hp <= 0) return;
  f.mode = 'fight'; f.modeT = 0; f.a.aggro = true; f.cd = .15;
  setAction(f.a, 'intro', INTRO);
  sim.state.boss = { id: f.a.id, kind, name: BOSSES[kind].name };
  emit(sim, { type: 'bossStart', kind, name: BOSSES[kind].name });
}
/** Roars: the entrance and the change of phase. True while the boss is busy with one. Nothing hurts it meanwhile. */
export function roaring(sim: Sim, f: Foe): boolean {
  const a = f.a, act = a.action, p = sim.state.player;
  if (a.phase === 1 && f.def.phase2 && a.hp <= a.maxHp / 2 && ['idle', 'move', 'attack'].includes(act.kind)) {
    a.phase = 2; a.poise = a.maxPoise;
    f.swing = null; f.next = null; f.cd = .1; f.vx = f.vz = 0;
    setAction(a, 'intro', TURN);
    emit(sim, { type: 'bossPhase', kind: f.boss!, name: f.def.name });
    return true;
  }
  if (act.kind !== 'intro') return false;
  act.t += DT;
  a.yaw = turnTo(a.yaw, yawOf(p.x - a.x, p.z - a.z), 2.5 * DT);
  if (act.t >= act.dur) setAction(a, 'idle');
  return true;
}
export function bossDown(sim: Sim, kind: BossKind): void {
  const st = sim.state, p = st.progress, { reward, name } = BOSSES[kind];
  p.bossesDead.push(kind);
  // Nothing the boss left in the air may take the victory back.
  for (const h of st.hazards) sim.hazards.delete(h.id);
  st.hazards.length = 0;
  st.boss = null;
  refreshGates(sim);
  emit(sim, { type: 'bossDead', kind, name });
  if (reward.weapon) giveItem(sim, { type: 'weapon', id: reward.weapon });
  if (reward.charm) giveItem(sim, { type: 'charm', id: reward.charm });
  if (kind === 'rei_badalo') { p.won = true; sim.endT = ENDING; }
}
