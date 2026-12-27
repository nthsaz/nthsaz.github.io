import { TICK } from '../shared/types';
/** Feel knobs. Damage, health and the timing of each move live in shared/content. */
export const DT = TICK;

export const HERO = {
  radius: .38, height: 1.78,
  run: 4.2, sprint: 6.8, guard: 2, sip: 1.3,
  accel: 42, turn: 13, sprintTurn: 9, aimTurn: 11,
  /** how long an early press is remembered */
  buffer: .25,
  /** a light attack this soon after sprinting is a running attack */
  sprintGrace: .15,
  /** time after a combo step in which the next press continues the combo */
  comboGrace: .4,
  chargeTime: .9, chargeBonus: .5,
  twoHand: 1.2,
  /** short mercy after being staggered, so two foes cannot land on the same instant */
  mercy: .38,
  poiseDelay: 3,
};
/** Share of a move's recovery that must pass before each action may cut it short. */
export const CANCEL = { light: .4, heavy: .45, dodge: .45, parry: .6, heal: .7, move: .85 };

export const STAMINA = { regen: 42, delay: .5, tiredDelay: 1.1, tiredUntil: .2, guardRegen: .35, sprint: 11, parry: 9, guardCost: 1.1 };

export const LOAD = {
  light: { dur: .54, inv: .34, dist: 4.4, cost: 16, regen: 1 },
  medium: { dur: .6, inv: .3, dist: 3.9, cost: 18, regen: .9 },
  heavy: { dur: .8, inv: .2, dist: 2.9, cost: 24, regen: .75 },
};

export const GUARD = { arc: 1.35, weaponBlock: .45, weaponStability: .1, breakDur: 1.25 };
export const PARRY = { dur: .52, from: .05, arc: 1.3, foe: 2.3, boss: 2 };
export const HEAL = { dur: 1.25, at: .72, flat: 80, share: .22, vela: 1.3 };
export const CRIT = { windup: .34, active: .1, recovery: .42, reach: 1.7, backReach: 1, down: 1.15, again: 3 };
/** Extra poise while a heavy weapon is on its way down. */
export const HYPER = { espadao: 60, martelo: 60, foice: 26 } as Record<string, number>;

export const FOE = {
  flinch: .4, flinchShare: .4, flinchAgain: 1.1,
  broken: 2.6, bossBroken: 3.2,
  poiseDelay: 4, bossPoiseDelay: 6, poiseRegen: .3, bossPoiseRegen: .05,
  notice: .45, corpse: 4,
  /** seconds each hit takes off a boss's next pause */
  haste: .25,
  /** m/s at which overlapping bodies come apart: above any walking speed, so nobody wades into a foe, yet never a visible jump */
  shove: 9.6,
  /** seconds of the target's movement that charges and leaps aim ahead */
  lead: .3,
  /** seconds a boss puts up with somebody who keeps a pillar in between */
  patience: 1.6,
  /** metres from home before an ordinary foe gives up */
  leash: 26,
};
export const ECHO = { life: 20, rise: .8, damage: .36, badaloTime: 2, badaloDamage: 1.5, hz: 10, frames: 200, reach: 2 };
