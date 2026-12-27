/** Boss fights between the bot and a boss at a chosen level and gear. */
import { BOSSES } from '../../shared/content';
import type { ArmorId, BossKind, CharmId, GameEvent, ShieldId, Stats, WeaponId } from '../../shared/types';
import { GATES } from '../../shared/world';
import { newProgress } from '../progress';
import type { SaveData } from '../save';
import { SAVE_VERSION } from '../save';
import { Bot, COMPETENT } from './bot';
import type { Skill } from './bot';
import { keys, rig } from './kit';
import type { Keys, Rig } from './kit';

export interface Build { stats?: Partial<Stats>; weapon?: WeaponId; upgrade?: number; armor?: ArmorId; shield?: ShieldId | null; charms?: CharmId[]; flasks?: number }
/** What the explorer bot really has when it first gets there without grinding: levels 5, 11 and 16. */
export const SENSIBLE: Record<BossKind, Build> = {
  coveiro: { stats: { vigor: 10, folego: 8, forca: 9, destreza: 9 }, upgrade: 1, armor: 'peregrino', charms: ['raiz'], flasks: 4 },
  abadessa: { stats: { vigor: 12, folego: 10, forca: 10, destreza: 10 }, upgrade: 3, armor: 'peregrino', charms: ['dente', 'raiz'], flasks: 5 },
  rei_badalo: { stats: { vigor: 15, folego: 10, forca: 11, destreza: 11 }, upgrade: 4, armor: 'sineiro', charms: ['dente', 'raiz'], flasks: 6 },
};
const ORDER: BossKind[] = ['coveiro', 'abadessa', 'rei_badalo'];
/** A save in front of the fog, with the earlier bosses already beaten. */
export function saveFor(boss: BossKind, b: Build, extra: Partial<SaveData> = {}): string {
  const p = newProgress(), fog = GATES.find(g => g.kind === 'fog' && g.boss === boss)!;
  Object.assign(p.stats, b.stats);
  p.level = 1 + p.stats.vigor + p.stats.folego + p.stats.forca + p.stats.destreza - 32;
  const weapon = b.weapon ?? 'espada', armor = b.armor ?? 'trapos', shield = b.shield === undefined ? 'broquel' : b.shield;
  p.weapons[weapon] = b.upgrade ?? 0; p.equip.right[0] = weapon;
  if (!p.armors.includes(armor)) p.armors.push(armor);
  p.equip.armor = armor;
  if (shield && !p.shields.includes(shield)) p.shields.push(shield);
  p.equip.shield = shield;
  p.charms = [...(b.charms ?? [])]; p.equip.charms = [p.charms[0] ?? null, p.charms[1] ?? null];
  p.flasks = p.maxFlasks = b.flasks ?? 3;
  p.bossesDead = ORDER.slice(0, ORDER.indexOf(boss));
  p.levers = ['alavanca'];
  const data: SaveData = { v: SAVE_VERSION, rng: 1, hp: 1e5, pos: { x: 0, z: fog.z + 1.2, yaw: 0 }, slain: [], progress: p, mark: null, ...extra };
  return JSON.stringify(data);
}
export interface Result { won: boolean; seconds: number; hpLeft: number; flasksLeft: number; bossLeft: number; hitsTaken: number; phase2At: number; dealt: number; echoDealt: number }
/** Crosses the fog and plays until somebody falls. `play` overrides the bot, for passive players. */
export function duel(boss: BossKind, build: Build, seed: number, o: { skill?: Partial<Skill>; play?: (r: Rig, t: number) => Keys; limit?: number; save?: string; onTick?: (r: Rig, e: GameEvent[]) => void; onEnd?: (r: Rig) => void } = {}): Result {
  const r = rig(o.save ?? saveFor(boss, build), seed), st = r.game.state, bot = new Bot(r.game, { ...COMPETENT, ...o.skill }, seed * 31 + 5);
  const max = BOSSES[boss].hp;
  r.game.step(keys());
  for (let i = 0; i < 300 && !st.boss; i++) r.game.step(keys({ interact: i % 20 === 0 }));
  if (!st.boss) throw new Error('the fight never started');
  const foe = st.actors.find(a => a.id === st.boss!.id)!, start = st.tick;
  const res: Result = { won: false, seconds: 0, hpLeft: 0, flasksLeft: 0, bossLeft: 0, hitsTaken: 0, phase2At: 0, dealt: 0, echoDealt: 0 };
  r.game.drainEvents();
  while (st.mode === 'playing' && foe.hp > 0 && st.tick - start < (o.limit ?? 400) * 60) {
    const t = (st.tick - start) / 60;
    r.game.step(o.play ? keys(o.play(r, t)) : bot.reclaim(foe) ?? bot.fight(foe));
    const ev = r.game.drainEvents();
    for (const e of ev) {
      if (e.type === 'hit' && e.targetId === st.player.id) res.hitsTaken++;
      if (e.type === 'hit' && e.targetId === foe.id) { if (e.sourceId === st.player.id) res.dealt += e.dmg; else res.echoDealt += e.dmg; }
      if (e.type === 'bossPhase') res.phase2At = t;
    }
    o.onTick?.(r, ev);
  }
  o.onEnd?.(r);
  res.won = foe.hp <= 0; res.seconds = (st.tick - start) / 60; res.hpLeft = Math.max(0, st.player.hp / st.player.maxHp); res.flasksLeft = st.progress.flasks; res.bossLeft = foe.hp / max;
  return res;
}
