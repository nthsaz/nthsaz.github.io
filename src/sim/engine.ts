import { EMPTY_INPUT } from '../shared/types';
import type { Command, GameState, InputFrame } from '../shared/types';
import { PICKUPS, PLAYER_START, floorAt, groundY } from '../shared/world';
import { makeActor, settle, snapshot } from './actor';
import { newTape, record, updateEcho } from './echo';
import { announceArea, die, leaveBell, respawn, setMode, tickRest, travel } from './flow';
import { buryDead, populate, separate, updateFoes } from './foes';
import { refreshGates } from './gates';
import { dress, equip } from './gear';
import { updateHazards } from './hazards';
import { newHero, updateHero } from './hero';
import { updateInteract } from './interact';
import { levelUp, newProgress, upgradeWeapon } from './progress';
import { Rng } from './rng';
import { readSave } from './save';
import { emit, inPlay } from './sim';
import type { Sim } from './sim';
import { DT, HERO } from './tuning';
import { norm } from './math';

export function createSim(save?: string, seed?: number): Sim {
  const data = readSave(save), progress = data?.progress ?? newProgress(), at = data?.pos ?? PLAYER_START;
  const player = makeActor(1, 'player', at.x, at.z, at.yaw, { hp: 1, poise: 0, radius: HERO.radius, height: HERO.height });
  const state: GameState = {
    tick: 0, mode: 'playing', modeT: 0, player, stamina: 0, maxStamina: 0, lockId: null, actors: [], hazards: [],
    pickups: PICKUPS.filter(p => !progress.taken.includes(p.id)).map(p => ({ id: p.id, x: p.x, y: groundY(p.x, p.z), z: p.z, item: { ...p.item } })),
    echoMark: data?.mark ?? null, progress, area: floorAt(at.x, at.z)!.area, boss: null, closedGates: [], prompt: null,
  };
  const sim: Sim = {
    state, rng: new Rng(seed !== undefined && Number.isFinite(seed) ? seed : data?.rng ?? 20260101), events: [], nextId: 2,
    hero: newHero(player), foes: [], echo: null, tape: newTape(at.x, at.z), hazards: new Map(), slain: new Set(data?.slain),
    barriers: [], noise: 0, groupCd: 0, announced: '',
    // Whoever left between the last blow and the ending still gets to see it.
    endT: progress.bossesDead.includes('rei_badalo') && !progress.won ? 1.5 : 0,
  };
  dress(sim);
  player.hp = Math.min(data?.hp ?? Infinity, player.maxHp); player.poise = player.maxPoise;
  state.stamina = state.maxStamina;
  refreshGates(sim);
  populate(sim);
  return sim;
}

const finite = (v: number) => (Number.isFinite(v) ? v : 0);
/** A broken axis must not reach the rules: no NaN, never faster than full tilt. */
function clean(i: InputFrame): InputFrame {
  const mx = finite(i.mx), mz = finite(i.mz), k = Math.max(1, norm(mx, mz));
  return { ...i, mx: mx / k, mz: mz / k, camYaw: finite(i.camYaw) };
}

export function step(sim: Sim, input: InputFrame): void {
  const st = sim.state, p = st.player;
  st.tick++; st.modeT += DT; st.progress.playtime += DT;
  snapshot(p);
  for (const a of st.actors) snapshot(a);
  if (st.mode === 'resting') { tickRest(sim); announceArea(sim); return; }

  sim.noise = 0;
  if (inPlay(sim)) updateHero(sim, clean(input)); else p.action.t += DT;
  updateFoes(sim);
  updateEcho(sim);
  updateHazards(sim);
  separate(sim);
  settle(p);
  for (const a of st.actors) settle(a);
  buryDead(sim);
  if (!inPlay(sim)) return;
  if (p.hp <= 0) { die(sim); return; }
  record(sim);
  announceArea(sim);
  updateInteract(sim);
  if (sim.endT > 0 && (sim.endT -= DT) <= 0) { sim.endT = 0; st.progress.won = true; setMode(sim, 'victory'); emit(sim, { type: 'victory' }); }
}
/** One tick with nothing pressed. */
export const idle = (sim: Sim): void => step(sim, EMPTY_INPUT);

export function command(sim: Sim, cmd: Command): boolean {
  switch (cmd?.type) {
    case 'levelUp': return levelUp(sim, cmd.stat);
    case 'upgradeWeapon': return upgradeWeapon(sim, cmd.id);
    case 'equipWeapon': case 'equipShield': case 'equipArmor': case 'equipCharm': return equip(sim, cmd);
    case 'travel': return travel(sim, cmd.bell);
    case 'leaveBell': return leaveBell(sim);
    case 'respawn': return respawn(sim);
    default: return false;
  }
}
