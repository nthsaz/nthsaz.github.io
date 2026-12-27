import { START_STATS, levelCost, upgradeCost } from '../shared/content';
import type { Command, ItemRef, PlayerProgress } from '../shared/types';
import { dress } from './gear';
import { emit } from './sim';
import type { Sim } from './sim';

export const MAX_STAT = 60, MAX_UPGRADE = 5;
export const newProgress = (): PlayerProgress => ({
  level: 1, stats: { ...START_STATS }, souls: 0, bronze: 0, flasks: 3, maxFlasks: 3,
  weapons: { espada: 0 }, shields: ['broquel'], armors: ['trapos'], charms: [],
  equip: { right: ['espada', null], rightIdx: 0, shield: 'broquel', armor: 'trapos', charms: [null, null] },
  bells: [], lastBell: 'adro', bossesDead: [], taken: [], levers: [], deaths: 0, playtime: 0, won: false,
});

export function gainSouls(sim: Sim, amount: number): void {
  if (amount <= 0) return;
  sim.state.progress.souls += amount;
  emit(sim, { type: 'souls', amount });
}
/** Adds an item. A first spare weapon or charm goes straight into an empty slot. */
export function giveItem(sim: Sim, item: ItemRef): void {
  const p = sim.state.progress, e = p.equip;
  const fill = <T>(pair: [T | null, T | null], id: T) => { const i = pair.indexOf(null); if (i >= 0 && !pair.includes(id)) pair[i] = id; };
  switch (item.type) {
    case 'weapon': if (p.weapons[item.id] === undefined) { p.weapons[item.id] = 0; fill(e.right, item.id); } break;
    case 'shield': if (!p.shields.includes(item.id)) p.shields.push(item.id); break;
    case 'armor': if (!p.armors.includes(item.id)) p.armors.push(item.id); break;
    case 'charm': if (!p.charms.includes(item.id)) { p.charms.push(item.id); fill(e.charms, item.id); } break;
    case 'bronze': p.bronze += item.n; break;
    case 'flask': p.maxFlasks++; p.flasks++; break;
  }
  dress(sim);
  emit(sim, { type: 'pickup', item });
}

export function levelUp(sim: Sim, stat: Extract<Command, { type: 'levelUp' }>['stat']): boolean {
  const st = sim.state, p = st.progress, cost = levelCost(p.level);
  if (st.mode !== 'resting' || !Object.prototype.hasOwnProperty.call(p.stats, stat) || p.stats[stat] >= MAX_STAT || p.souls < cost) return false;
  p.souls -= cost; p.level++; p.stats[stat]++;
  dress(sim);
  st.player.hp = st.player.maxHp; st.stamina = st.maxStamina;
  emit(sim, { type: 'levelUp' });
  return true;
}
export function upgradeWeapon(sim: Sim, id: Extract<Command, { type: 'upgradeWeapon' }>['id']): boolean {
  const st = sim.state, p = st.progress, lvl = Object.prototype.hasOwnProperty.call(p.weapons, id) ? p.weapons[id] : undefined;
  if (st.mode !== 'resting' || lvl === undefined || lvl >= MAX_UPGRADE) return false;
  const cost = upgradeCost(lvl);
  if (p.souls < cost.souls || p.bronze < cost.bronze) return false;
  p.souls -= cost.souls; p.bronze -= cost.bronze; p.weapons[id] = lvl + 1;
  emit(sim, { type: 'weaponUpgraded' });
  return true;
}
