import { ARMORS, CHARMS, SHIELDS, WEAPONS, maxHpFor, maxStaminaFor, weaponDamage } from '../shared/content';
import type { CharmId, Command, PlayerProgress } from '../shared/types';
import { HERO, LOAD } from './tuning';
import type { Sim } from './sim';

export type LoadClass = keyof typeof LOAD;
export const loadOf = (p: PlayerProgress): LoadClass => {
  const w = ARMORS[p.equip.armor].weight + (p.equip.shield ? SHIELDS[p.equip.shield].weight : 0);
  return w < 10 ? 'light' : w < 20 ? 'medium' : 'heavy';
};
export const wears = (sim: Sim, id: CharmId): boolean => sim.state.progress.equip.charms.includes(id);

/** Copies stats and equipment onto the player actor. In the middle of a blow, a roll or a sip the body finishes first, with what it holds. */
export function dress(sim: Sim): void {
  const st = sim.state, a = st.player, p = st.progress;
  a.maxHp = maxHpFor(p.stats); a.hp = Math.min(a.hp, a.maxHp);
  st.maxStamina = maxStaminaFor(p.stats); st.stamina = Math.min(st.stamina, st.maxStamina);
  if (calm(sim)) wear(sim); else sim.hero.late = true;
}
/** Takes in hand and puts on what the bag says is equipped. */
export function wear(sim: Sim): void {
  const a = sim.state.player, e = sim.state.progress.equip, h = sim.hero;
  if (a.weapon !== e.right[e.rightIdx]) h.combo = 0;
  a.weapon = e.right[e.rightIdx]; a.shield = e.shield; a.armor = e.armor;
  a.maxPoise = ARMORS[e.armor].poise; a.poise = Math.min(a.poise, a.maxPoise);
  h.late = false;
}

/** Damage of a neutral hit with what is in hand. */
export function heroPower(sim: Sim): number {
  const p = sim.state.progress, id = sim.state.player.weapon ?? 'espada';
  return weaponDamage(id, p.weapons[id] ?? 0, p.stats) * (sim.state.player.twoHand ? HERO.twoHand : 1) * (wears(sim, 'dente') ? 1.12 : 1);
}

/** The body is free to put a weapon away or change clothes. */
function calm(sim: Sim): boolean {
  if (sim.state.mode === 'resting') return true;
  if (sim.state.mode === 'dead' || sim.hero.fog) return false;
  return ['idle', 'move', 'sprint', 'block'].includes(sim.state.player.action.kind);
}
const known = (table: object, id: string) => Object.prototype.hasOwnProperty.call(table, id);

/** Puts `id` in one of two slots. The same thing can never be in both: taking it from a full pair swaps the two. */
function place<T>(pair: [T | null, T | null], slot: 0 | 1, id: T | null): boolean {
  const other = slot === 0 ? 1 : 0;
  if (id !== null && pair[other] === id) {
    if (pair[slot] === null) return false;
    pair[other] = pair[slot];
  }
  pair[slot] = id;
  return true;
}

export function equip(sim: Sim, cmd: Extract<Command, { type: `equip${string}` }>): boolean {
  if (sim.state.mode === 'dead') return false;
  const p = sim.state.progress, e = p.equip;
  if ('slot' in cmd && cmd.slot !== 0 && cmd.slot !== 1) return false;
  switch (cmd.type) {
    case 'equipWeapon':
      if (cmd.id !== null && (!known(WEAPONS, cmd.id) || p.weapons[cmd.id] === undefined)) return false;
      if (cmd.id === null && e.right[cmd.slot === 0 ? 1 : 0] === null) return false;
      if (!place(e.right, cmd.slot, cmd.id)) return false;
      if (e.right[e.rightIdx] === null) e.rightIdx = e.rightIdx === 0 ? 1 : 0;
      break;
    case 'equipShield':
      if (cmd.id !== null && !p.shields.includes(cmd.id)) return false;
      e.shield = cmd.id;
      break;
    case 'equipArmor':
      if (!p.armors.includes(cmd.id)) return false;
      e.armor = cmd.id;
      break;
    case 'equipCharm':
      if (cmd.id !== null && (!known(CHARMS, cmd.id) || !p.charms.includes(cmd.id))) return false;
      if (!place(e.charms, cmd.slot, cmd.id)) return false;
      break;
  }
  dress(sim);
  return true;
}
/** Swap button: the other hand slot, when there is something in it. */
export function swapWeapon(sim: Sim): boolean {
  const e = sim.state.progress.equip, to = e.rightIdx === 0 ? 1 : 0;
  if (e.right[to] === null) return false;
  e.rightIdx = to;
  sim.hero.combo = 0;
  dress(sim);
  return true;
}
