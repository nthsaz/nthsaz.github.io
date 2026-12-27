import { ARMORS, SHIELDS } from '../shared/content';
import type { Actor } from '../shared/types';
import { setAction } from './actor';
import { bearing, norm, wrap, yawOf } from './math';
import { emit, inPlay, now } from './sim';
import type { Foe, Hero, Sim } from './sim';
import { drain } from './stamina';
import { FOE, GUARD, HERO, HYPER, PARRY, STAMINA } from './tuning';

export interface Strike {
  dmg: number; poise: number; heavy: boolean; source: number;
  /** where it comes from: decides whether a guard covers it and which way it pushes */
  x: number; z: number;
  blockable: boolean; parryable: boolean;
  crit?: boolean;
  /** the foe swinging, so that a parry can open it */
  foe?: Foe;
}
export type Outcome = 'evaded' | 'parried' | 'blocked' | 'broken' | 'hit' | 'immune';

function hurt(sim: Sim, a: Actor, s: Strike, dmg: number): void {
  const yaw = yawOf(s.x - a.x, s.z - a.z), hit = Math.max(1, Math.round(dmg));
  a.hp = Math.max(0, a.hp - hit);
  a.hitT = 0;
  emit(sim, {
    type: 'hit', targetId: a.id, sourceId: s.source, dmg: hit, heavy: s.heavy, crit: !!s.crit,
    x: a.x - Math.sin(yaw) * a.radius * .7, y: a.y + a.height * .58, z: a.z - Math.cos(yaw) * a.radius * .7,
  });
}
function shove(b: { a: Actor; kx: number; kz: number }, s: Strike, speed: number): void {
  const dx = b.a.x - s.x, dz = b.a.z - s.z, d = norm(dx, dz) || 1;
  b.kx = dx / d * speed; b.kz = dz / d * speed;
}

/** Poise lent by a heavy weapon already on its way. */
export function hyperArmor(h: Hero): number {
  const { kind, t, move } = h.a.action;
  if (kind !== 'attack' || !move || !h.a.weapon) return 0;
  return t > move.windup * .3 && t < move.windup + move.active ? HYPER[h.a.weapon] ?? 0 : 0;
}
/** What stands between the player and a frontal hit right now. */
export function guardOf(a: Actor): { block: number; stability: number } {
  const shield = a.shield && !a.twoHand ? SHIELDS[a.shield] : null;
  return shield ?? { block: GUARD.weaponBlock, stability: GUARD.weaponStability };
}

export function strikeHero(sim: Sim, s: Strike): Outcome {
  const h = sim.hero, a = h.a, st = sim.state;
  if (!inPlay(sim) || a.hp <= 0) return 'immune';
  if (h.inv > 0 || h.fog) return 'evaded';
  const off = Math.abs(wrap(yawOf(s.x - a.x, s.z - a.z) - a.yaw)), act = a.action;
  const armor = 1 - (a.armor ? ARMORS[a.armor].defense : 0);

  if (act.kind === 'parry' && s.parryable && s.foe && a.shield && off < PARRY.arc && act.t >= PARRY.from && act.t <= PARRY.from + SHIELDS[a.shield].parry) {
    const f = s.foe;
    f.swing = null; f.next = null;
    setAction(f.a, 'parried', f.boss ? PARRY.boss : PARRY.foe);
    h.inv = Math.max(h.inv, .25);
    // A clean parry frees the hand at once, so the answer can follow.
    act.t = Math.max(act.t, act.dur * .85);
    emit(sim, { type: 'parried', targetId: f.a.id, x: (a.x + f.a.x) / 2, y: a.y + 1.3, z: (a.z + f.a.z) / 2 });
    return 'parried';
  }
  if (act.kind === 'block' && s.blockable && off < GUARD.arc) {
    const g = guardOf(a), cost = s.dmg * STAMINA.guardCost * (1 - g.stability), through = s.dmg * (1 - g.block) * armor;
    const at = { x: a.x - Math.sin(a.yaw) * .5, y: a.y + 1.2, z: a.z - Math.cos(a.yaw) * .5 };
    if (cost > st.stamina) {
      drain(sim, st.stamina);
      hurt(sim, a, s, Math.max(through, s.dmg * .5 * armor));
      setAction(a, 'broken', GUARD.breakDur);
      h.buf = null; h.inv = Math.max(h.inv, .3);
      shove(h, s, 4);
      emit(sim, { type: 'guardBreak', targetId: a.id, ...at });
      return 'broken';
    }
    drain(sim, cost);
    if (through >= 1) hurt(sim, a, s, through);
    shove(h, s, 1.5 + s.poise * .03);
    emit(sim, { type: 'blocked', targetId: a.id, ...at });
    return 'blocked';
  }

  hurt(sim, a, s, s.dmg * armor);
  h.poiseT = 0;
  const extra = hyperArmor(h);
  if (s.poise < a.poise + extra) { a.poise -= Math.max(0, s.poise - extra); return 'hit'; }
  h.swing = null; h.crit = null; h.buf = null; h.combo = 0;
  h.vx = h.vz = 0;
  a.poise = a.maxPoise;
  setAction(a, 'stagger', s.poise >= 70 ? .8 : s.poise >= 40 ? .58 : .42);
  h.inv = Math.max(h.inv, HERO.mercy);
  shove(h, s, 2.5 + Math.min(100, s.poise) * .05);
  return 'hit';
}

/** Makes a foe fight, wherever its attention was. */
export function wake(f: Foe): void {
  if (f.mode === 'asleep' || f.mode === 'fight') return;
  f.mode = 'fight'; f.modeT = 0; f.a.aggro = true;
  f.cd = Math.max(f.cd, .45);
}

export function strikeFoe(sim: Sim, f: Foe, s: Strike): Outcome {
  const a = f.a, kind = a.action.kind;
  if (a.hp <= 0 || f.mode === 'asleep' || kind === 'intro') return 'immune';
  hurt(sim, a, s, s.dmg);
  wake(f);
  if (a.hp <= 0) return 'hit';
  f.poiseT = 0;
  f.provoked++;
  if (f.boss) f.cd -= FOE.haste;
  if (!f.boss) shove(f, s, (1.2 + Math.min(100, s.poise) * .03) * (a.kind === 'guardiao' ? .25 : 1));
  if (s.crit || kind === 'broken' || kind === 'parried') return 'hit';
  a.poise -= s.poise;
  if (a.poise <= 0) {
    a.poise = a.maxPoise;
    f.swing = null; f.next = null;
    setAction(a, 'broken', f.boss ? FOE.bossBroken : FOE.broken);
    emit(sim, { type: 'guardBreak', targetId: a.id, x: a.x, y: a.y + a.height * .6, z: a.z });
    return 'broken';
  }
  // Ordinary foes flinch, unless the blow is light for them or their own swing is already coming down.
  const swinging = kind === 'attack' && f.swing !== null && f.swing.committed;
  if (!f.boss && !swinging && s.poise >= a.maxPoise * FOE.flinchShare && now(sim) >= f.flinchT) {
    f.flinchT = now(sim) + FOE.flinchAgain;
    f.swing = null; f.next = null;
    setAction(a, 'stagger', FOE.flinch);
  }
  return 'hit';
}

/** The player stands behind the foe and looks at it. */
export const isBehind = (a: Actor, foe: Actor): boolean => bearing(foe, a) > 2.15 && bearing(a, foe) < 1;
