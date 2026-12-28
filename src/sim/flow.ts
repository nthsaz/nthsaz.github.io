import type { GameState } from '../shared/types';
import { AREA_NAMES, BELLS, floorAt } from '../shared/world';
import type { AreaId, Bell } from '../shared/world';
import { setAction, teleport } from './actor';
import { dismiss, leaveMark, newTape } from './echo';
import { populate } from './foes';
import { wear } from './gear';
import { clearHazards } from './hazards';
import { newHero } from './hero';
import { turnTo, yawOf } from './math';
import { emit } from './sim';
import type { Sim } from './sim';
import { DT } from './tuning';

export function setMode(sim: Sim, mode: GameState['mode']): void { sim.state.mode = mode; sim.state.modeT = 0; }
/** Where one stands when getting up from a bell. */
export const besideBell = (b: Bell) => ({ x: b.x, z: b.z + 1.7, yaw: 0 });
const bellOf = (id: string): Bell => BELLS.find(b => b.id === id) ?? BELLS[0];

/** Full health, full flasks, and every ordinary foe back at its post. */
function renew(sim: Sim): void {
  const st = sim.state;
  st.player.hp = st.player.maxHp; st.player.poise = st.player.maxPoise; st.player.hitT = 99;
  st.stamina = st.maxStamina;
  st.progress.flasks = st.progress.maxFlasks;
  sim.slain.clear(); sim.groupCd = 0;
  dismiss(sim); clearHazards(sim); populate(sim);
  st.boss = null; st.lockId = null; st.prompt = null;
}
/** Puts the player somewhere else, standing, with nothing pending. */
export function moveHero(sim: Sim, x: number, z: number, yaw: number): void {
  const a = sim.state.player;
  teleport(a, x, z, yaw);
  setAction(a, 'idle');
  sim.hero = newHero(a); wear(sim); // what was chosen in the middle of the last blow, too
  sim.tape = newTape(x, z);
}

export function rest(sim: Sim, bell: Bell): void {
  const a = sim.state.player;
  sim.state.progress.lastBell = bell.id;
  renew(sim);
  sim.hero = newHero(a); wear(sim);
  a.speed = a.moveDir = 0;
  setAction(a, 'rest');
  setMode(sim, 'resting');
  emit(sim, { type: 'rest', name: bell.name });
}
/** One tick of sitting there: nothing happens but turning to the bell. */
export function tickRest(sim: Sim): void {
  const a = sim.state.player, bell = bellOf(sim.state.progress.lastBell);
  a.action.t += DT;
  a.yaw = turnTo(a.yaw, yawOf(bell.x - a.x, bell.z - a.z), 7 * DT);
}
/** Gets up from the bell, or closes the ending and goes on. */
export function leaveBell(sim: Sim): boolean {
  if (sim.state.mode !== 'resting' && sim.state.mode !== 'victory') return false;
  if (sim.state.mode === 'resting') setAction(sim.state.player, 'idle');
  setMode(sim, 'playing');
  return true;
}
export function travel(sim: Sim, id: string): boolean {
  const st = sim.state, p = st.progress;
  if (st.mode !== 'resting' || !p.bells.includes(id) || id === p.lastBell || !BELLS.some(b => b.id === id)) return false;
  const at = besideBell(bellOf(id));
  p.lastBell = id;
  moveHero(sim, at.x, at.z, at.yaw);
  setMode(sim, 'playing');
  return true;
}
export function die(sim: Sim): void {
  const st = sim.state, a = st.player;
  leaveMark(sim);
  st.progress.deaths++;
  sim.hero.swing = null; sim.hero.crit = null; sim.hero.buf = null;
  for (const f of sim.foes) f.held = 0;
  dismiss(sim);
  st.lockId = null; st.boss = null; st.prompt = null;
  setAction(a, 'dead', 3);
  setMode(sim, 'dead');
  emit(sim, { type: 'death', actorId: a.id, kind: 'player', x: a.x, y: a.y, z: a.z });
  emit(sim, { type: 'playerDied' });
}
export function respawn(sim: Sim): boolean {
  if (sim.state.mode !== 'dead' && sim.state.mode !== 'victory') return false;
  const at = besideBell(bellOf(sim.state.progress.lastBell));
  renew(sim);
  moveHero(sim, at.x, at.z, at.yaw);
  setMode(sim, 'playing');
  emit(sim, { type: 'respawned' });
  return true;
}

export function announceArea(sim: Sim): void {
  const st = sim.state, area: AreaId | undefined = floorAt(st.player.x, st.player.z)?.area;
  if (!area || area === sim.announced) return;
  sim.announced = st.area = area;
  emit(sim, { type: 'areaEnter', name: AREA_NAMES[area] });
}
