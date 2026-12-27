/** Plays the whole game through step() and command() alone, from the first bell to the last. */
import { levelCost, upgradeCost, WEAPONS } from '../../shared/content';
import type { Game, GameEvent, InputFrame, Stats, WeaponId } from '../../shared/types';
import { BELLS, GATES, LEVERS, PICKUPS } from '../../shared/world';
import { dist, norm } from '../math';
import { Bot, COMPETENT } from './bot';
import type { Skill } from './bot';
import { keys } from './kit';

export type Goal = { do: 'bell' | 'item' | 'lever' | 'boss'; id: string; x: number; z: number };
const bell = (id: string): Goal => { const b = BELLS.find(o => o.id === id)!; return { do: 'bell', id, x: b.x, z: b.z + 1.5 }; };
const item = (id: string): Goal => { const p = PICKUPS.find(o => o.id === id)!; return { do: 'item', id, x: p.x, z: p.z }; };
const boss = (gate: string): Goal => { const g = GATES.find(o => o.id === gate)!; return { do: 'boss', id: g.boss!, x: 0, z: g.z + 1.2 }; };
const lever: Goal = { do: 'lever', id: LEVERS[0].id, x: LEVERS[0].x + 1, z: LEVERS[0].z };
/** Straight through: every bell, the lever and the bosses. */
export const SHORT: Goal[] = [bell('adro'), bell('tumulos'), boss('nevoa1'), bell('nave'), lever, boss('nevoa2'), bell('terraco'), boss('nevoa3')];
/** The way of someone who looks into every corner. */
export const THOROUGH: Goal[] = [
  bell('adro'), item('p_lamina'), item('p_manto'), item('p_raiz'), item('p_lanca'), bell('tumulos'), item('p_br1'), item('p_espadao'), item('p_fr1'), bell('tumulos'), boss('nevoa1'),
  bell('nave'), item('p_torre'), item('p_arnes'), bell('nave'), item('p_martelo'), lever, bell('nave'), item('p_br2'), item('p_fr2'), bell('nave'), boss('nevoa2'),
  bell('terraco'), item('p_fr3'), item('p_sineiro'), item('p_badalo'), item('p_br3'), bell('terraco'), boss('nevoa3'),
];
export interface Diary { at: number; what: string; level: number; deaths: number }

export class Explorer {
  readonly bot: Bot;
  readonly diary: Diary[] = [];
  private i = 0; private stuck = 0; private lx = 0; private lz = 0;
  constructor(readonly game: Game, readonly goals: Goal[], o: { skill?: Partial<Skill>; seed?: number; weapon?: WeaponId } = {}) {
    this.weapon = o.weapon ?? 'espada';
    this.bot = new Bot(game, { ...COMPETENT, ...o.skill }, o.seed ?? 11);
    // Taking up a saved game: go on after the last thing already done, without resting again where it just rested.
    const p = game.state.progress;
    goals.forEach((g, i) => { if (this.reached(g)) this.i = i + 1; });
    while (goals[this.i]?.do === 'bell' && goals[this.i].id === p.lastBell && p.bells.includes(p.lastBell)) this.i++;
  }
  readonly weapon: WeaponId;
  get finished(): boolean { return this.game.state.progress.won && this.game.state.mode !== 'dead'; }
  private note(what: string): void { const p = this.game.state.progress; this.diary.push({ at: Math.round(p.playtime), what, level: p.level, deaths: p.deaths }); }

  private reached(g: Goal): boolean {
    const p = this.game.state.progress;
    return g.do === 'bell' ? false : g.do === 'item' ? p.taken.includes(g.id) : g.do === 'lever' ? p.levers.includes(g.id) : (p.bossesDead as string[]).includes(g.id);
  }
  /** Spends everything at the bell: weapon first, then health, damage and stamina in turn. */
  private shop(): void {
    const p = this.game.state.progress, g = this.game, w = WEAPONS[this.weapon];
    const lvl = () => p.weapons[this.weapon] ?? 0;
    while (lvl() < 5 && p.bronze >= upgradeCost(lvl()).bronze && p.souls >= upgradeCost(lvl()).souls && g.command({ type: 'upgradeWeapon', id: this.weapon }));
    const dmg: keyof Stats = w.forca > w.destreza ? 'forca' : 'destreza', plan: (keyof Stats)[] = ['vigor', dmg, 'vigor', dmg === 'forca' ? 'destreza' : 'forca', 'folego'];
    while (p.souls >= levelCost(p.level) && g.command({ type: 'levelUp', stat: plan[p.level % plan.length] }));
    for (const armor of ['sineiro', 'peregrino'] as const) if (p.armors.includes(armor)) { g.command({ type: 'equipArmor', id: armor }); break; }
    for (const [slot, id] of (['dente', 'raiz'] as const).entries()) if (p.charms.includes(id) && !p.equip.charms.includes(id)) g.command({ type: 'equipCharm', slot: slot as 0 | 1, id });
    if (p.weapons[this.weapon] !== undefined && p.equip.right[p.equip.rightIdx] !== this.weapon) g.command({ type: 'equipWeapon', slot: p.equip.rightIdx, id: this.weapon });
  }

  /** Decides one tick. Returns the input to feed to step(). */
  next(): InputFrame {
    const g = this.game, st = g.state, p = st.player;
    if (st.mode === 'dead') { if (st.modeT > 1) g.command({ type: 'respawn' }); return keys(); }
    if (st.mode === 'resting') { this.shop(); this.note(`rest ${st.progress.lastBell}`); this.i++; g.command({ type: 'leaveBell' }); return keys(); }
    if (st.boss) {
      const foe = st.actors.find(a => a.id === st.boss!.id)!;
      return this.bot.reclaim(foe) ?? this.bot.fight(foe);
    }
    while (this.i < this.goals.length && this.reached(this.goals[this.i])) { const q = this.goals[this.i++]; this.note(`${q.do} ${q.id}`); }
    const threat = this.bot.threat(), goal = this.goals[this.i];
    if (threat && dist(threat, p) < 14) return this.bot.fight(threat);
    if (p.hp < p.maxHp * .55 && st.progress.flasks > 0 && !threat) return keys({ heal: st.tick % 10 === 0 });
    if (st.echoMark && dist(p, st.echoMark) < 30) {
      if (dist(p, st.echoMark) < 1.8) return keys({ interact: st.tick % 6 === 0 });
      const k = this.bot.go(st.echoMark.x, st.echoMark.z);
      if (k.mx !== undefined) return keys(k);
    }
    if (!goal) return keys();
    const d = dist(p, goal), near = goal.do === 'boss' ? 1.3 : .6;
    if (d < near) return keys({ interact: st.tick % 12 === 0, ...(goal.do === 'boss' ? { mz: -1 } : {}) });
    // Unlock while travelling so that it looks where it walks.
    const free = st.lockId !== null ? { lock: true } : {};
    return keys({ ...this.bot.go(goal.x, goal.z, st.stamina > 40 && d > 8), ...free, ...this.unstick() });
  }
  private unstick(): Partial<InputFrame> {
    const p = this.game.state.player;
    if (this.game.state.tick % 60) return {};
    const moved = norm(p.x - this.lx, p.z - this.lz);
    this.lx = p.x; this.lz = p.z;
    this.stuck = moved < .5 ? this.stuck + 1 : 0;
    if (this.stuck > 40) throw new Error(`stuck at ${p.x.toFixed(1)},${p.z.toFixed(1)} on the way to ${this.goals[this.i]?.id}`);
    return this.stuck > 2 ? { dodge: true } : {};
  }
  /** Plays until the last boss falls. */
  play(limitMinutes: number, onTick?: (events: GameEvent[]) => void): void {
    const st = this.game.state;
    for (let n = limitMinutes * 3600; n > 0 && !this.finished; n--) {
      const deaths = st.progress.deaths;
      this.game.step(this.next());
      const ev = this.game.drainEvents();
      onTick?.(ev);
      if (st.progress.deaths > deaths) this.note(`died at ${st.player.x.toFixed(0)},${st.player.z.toFixed(0)}`);
    }
  }
}
