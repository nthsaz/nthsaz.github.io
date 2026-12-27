import { ARMORS, CHARMS, SHIELDS, START_STATS, WEAPONS } from '../shared/content';
import type { EchoFrame, EchoMark, PlayerProgress, Stats, WeaponId } from '../shared/types';
import { BELLS, BOSS_SPAWNS, GATES, LEVERS, PICKUPS, SPAWNS, floorAt } from '../shared/world';
import { MAX_STAT, MAX_UPGRADE } from './progress';
import { besideBell } from './flow';
import type { Sim } from './sim';
import { ECHO } from './tuning';

export const SAVE_VERSION = 1;
export interface SaveData { v: number; rng: number; hp: number; pos: { x: number; z: number; yaw: number }; slain: number[]; progress: PlayerProgress; mark: EchoMark | null }

/** A living boss keeps its arena: whoever stopped in there comes back in front of the fog. */
function safeSpot(x: number, z: number, yaw: number, dead: string[]): SaveData['pos'] {
  const arena = floorAt(x, z)?.arena;
  if (!arena || dead.includes(arena)) return { x, z, yaw };
  const fog = GATES.find(g => g.kind === 'fog' && g.boss === arena)!;
  return { x: 0, z: fog.z + 3, yaw: 0 };
}
export function writeSave(sim: Sim): string {
  const st = sim.state, a = st.player, p = st.progress, dead = st.mode === 'dead';
  const pos = dead ? besideBell(BELLS.find(b => b.id === p.lastBell) ?? BELLS[0]) : safeSpot(a.x, a.z, a.yaw, p.bossesDead);
  // An ending nobody closed has not been seen yet: the journey comes back to it.
  const progress = dead ? { ...p, flasks: p.maxFlasks } : st.mode === 'victory' ? { ...p, won: false } : p;
  const data: SaveData = { v: SAVE_VERSION, rng: sim.rng.seed, hp: dead ? a.maxHp : a.hp, pos, slain: dead ? [] : [...sim.slain], progress, mark: st.echoMark };
  return JSON.stringify(data);
}

type Obj = Record<string, unknown>;
class Bad extends Error {}
const need = (ok: boolean): void => { if (!ok) throw new Bad(); };
const obj = (v: unknown): Obj => { need(typeof v === 'object' && v !== null && !Array.isArray(v)); return v as Obj; };
const num = (v: unknown, lo = -1e9, hi = 1e9): number => { need(typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi); return v as number; };
const int = (v: unknown, lo = 0, hi = 1e9): number => { need(Number.isInteger(v)); return num(v, lo, hi); };
const bool = (v: unknown): boolean => { need(typeof v === 'boolean'); return v as boolean; };
const list = (v: unknown, max: number): unknown[] => { need(Array.isArray(v) && v.length <= max); return v as unknown[]; };
const one = <T extends string>(v: unknown, of: readonly T[]): T => { need(typeof v === 'string' && of.includes(v as T)); return v as T; };
/** Distinct values out of a known set. */
const some = <T extends string>(v: unknown, of: readonly T[]): T[] => { const r = list(v, of.length).map(x => one(x, of)); need(new Set(r).size === r.length); return r; };
const keys = <K extends string>(o: Record<K, unknown>): K[] => Object.keys(o) as K[];

function progressFrom(v: unknown): PlayerProgress {
  const o = obj(v), s = obj(o.stats), stats = {} as Stats;
  let spent = 0;
  for (const k of keys(START_STATS)) { stats[k] = int(s[k], START_STATS[k], MAX_STAT); spent += stats[k] - START_STATS[k]; }
  const level = int(o.level, 1);
  need(level === 1 + spent);
  const weapons: PlayerProgress['weapons'] = {}, wo = obj(o.weapons);
  for (const k of keys(wo)) weapons[one(k, keys(WEAPONS))] = int(wo[k], 0, MAX_UPGRADE);
  const shields = some(o.shields, keys(SHIELDS)), armors = some(o.armors, keys(ARMORS)), charms = some(o.charms, keys(CHARMS));
  const e = obj(o.equip), right = list(e.right, 2), worn = list(e.charms, 2), held = keys(weapons as Record<WeaponId, number>);
  need(right.length === 2 && worn.length === 2);
  const pair = <T extends string>(xs: unknown[], of: readonly T[]): [T | null, T | null] => {
    const [a, b] = xs.map(x => (x === null ? null : one(x, of)));
    need(a === null || a !== b);
    return [a, b];
  };
  const equip: PlayerProgress['equip'] = {
    right: pair(right, held), rightIdx: int(e.rightIdx, 0, 1) as 0 | 1, shield: e.shield === null ? null : one(e.shield, shields),
    armor: one(e.armor, armors), charms: pair(worn, charms),
  };
  need(equip.right[equip.rightIdx] !== null);
  const maxFlasks = int(o.maxFlasks, 1, 20), bells = BELLS.map(b => b.id);
  return {
    level, stats, souls: int(o.souls), bronze: int(o.bronze), flasks: int(o.flasks, 0, maxFlasks), maxFlasks, weapons, shields, armors, charms, equip,
    bells: some(o.bells, bells), lastBell: one(o.lastBell, bells), bossesDead: some(o.bossesDead, keys(BOSS_SPAWNS)),
    taken: some(o.taken, PICKUPS.map(p => p.id)), levers: some(o.levers, LEVERS.map(l => l.id)),
    deaths: int(o.deaths), playtime: num(o.playtime, 0), won: bool(o.won),
  };
}
function frameFrom(v: unknown): EchoFrame {
  const o = obj(v);
  need(o.attack === null || (typeof o.attack === 'string' && o.attack.length < 16));
  return { dx: num(o.dx, -20, 20), dz: num(o.dz, -20, 20), yaw: num(o.yaw, -20, 20), attack: o.attack as string | null, dodge: bool(o.dodge) };
}
function markFrom(v: unknown): EchoMark | null {
  if (v === null) return null;
  const o = obj(v), x = num(o.x), z = num(o.z);
  need(floorAt(x, z) !== null);
  return { x, y: num(o.y), z, souls: int(o.souls), frames: list(o.frames, ECHO.frames).map(frameFrom), weapon: one(o.weapon, keys(WEAPONS)) };
}
/** Reads a save, or returns null for anything that is not exactly one: empty, cut short, edited or from another version. */
export function readSave(text: string | undefined): SaveData | null {
  if (typeof text !== 'string' || !text) return null;
  try {
    const o = obj(JSON.parse(text)), at = obj(o.pos), progress = progressFrom(o.progress);
    need(o.v === SAVE_VERSION);
    const x = num(at.x), z = num(at.z);
    need(floorAt(x, z) !== null);
    const slain = list(o.slain, SPAWNS.length).map(i => int(i, 0, SPAWNS.length - 1));
    return { v: SAVE_VERSION, rng: num(o.rng, -(2 ** 31), 2 ** 31), hp: num(o.hp, 1, 1e5), pos: safeSpot(x, z, num(at.yaw, -100, 100), progress.bossesDead), slain, progress, mark: markFrom(o.mark) };
  } catch { return null; }
}
