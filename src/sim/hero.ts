import { SHIELDS } from '../shared/content';
import type { Actor, InputFrame } from '../shared/types';
import { hold, setAction } from './actor';
import { walkThroughFog } from './fog';
import { slide } from './collision';
import { loadOf, swapWeapon, wear, wears } from './gear';
import { startHeavy, startLight, tickSwing } from './heroAttack';
import { lockTarget, updateLock } from './lock';
import { fwdX, fwdZ, norm, turnTo, yawOf } from './math';
import { emit } from './sim';
import type { Hero, Press, Sim } from './sim';
import { drain, regen, spend } from './stamina';
import { CANCEL, DT, HEAL, HERO, LOAD, PARRY, STAMINA } from './tuning';

export const isFree = (a: Actor): boolean => a.action.kind === 'idle' || a.action.kind === 'move' || a.action.kind === 'sprint' || a.action.kind === 'block';
const here = (a: Actor) => ({ x: a.x, y: a.y, z: a.z });
const deny = (sim: Sim) => emit(sim, { type: 'uiDenied', ...here(sim.hero.a) });

export function newHero(a: Actor): Hero {
  return {
    a, swing: null, buf: null, use: 0, swap: 0, grip: 0, combo: 0, comboT: 0, inv: 0, regenT: 0, tired: false, poiseT: 99,
    roll: { yaw: 0, dist: 0, hop: false }, vx: 0, vz: 0, kx: 0, kz: 0, stride: 0, sinceSprint: 9, crit: null, late: false, fog: null,
  };
}

/** The action under way can be cut short by this one now. */
export function yields(a: Actor, to: Press): boolean {
  const { kind, t, dur, move } = a.action;
  switch (kind) {
    case 'idle': case 'move': case 'sprint': case 'block': return true;
    case 'attack': return move !== null && move.id !== 'riposte' && t >= move.windup + move.active + move.recovery * CANCEL[to];
    case 'dodge': return t >= dur * (to === 'dodge' ? .92 : .8);
    case 'parry': case 'heal': return t >= dur * .85;
    case 'stagger': return to === 'dodge' && t >= dur * .6;
    default: return false;
  }
}

function age(sim: Sim): void {
  const h = sim.hero, a = h.a;
  h.inv = Math.max(0, h.inv - DT);
  h.use = Math.max(0, h.use - DT); h.swap = Math.max(0, h.swap - DT); h.grip = Math.max(0, h.grip - DT);
  h.sinceSprint += DT; h.poiseT += DT;
  if (h.poiseT > HERO.poiseDelay) a.poise = Math.min(a.maxPoise, a.poise + a.maxPoise * DT);
  h.comboT = Math.max(0, h.comboT - DT);
  if (!h.comboT) h.combo = 0;
  // A press made while the blade is already falling waits for the follow-up, however slow the weapon.
  const committed = a.action.kind === 'attack' && a.action.move !== null && a.action.t >= a.action.move.windup;
  if (h.buf && !committed && (h.buf.t -= DT) <= 0) h.buf = null;
}
function listen(h: Hero, inp: InputFrame): void {
  const press: Press | null = inp.dodge ? 'dodge' : inp.heal ? 'heal' : inp.parry ? 'parry' : inp.heavy ? 'heavy' : inp.light ? 'light' : null;
  if (press) h.buf = { kind: press, t: HERO.buffer };
  if (inp.interact) h.use = HERO.buffer;
  if (inp.swapWeapon) h.swap = HERO.buffer * 2;
  if (inp.twoHand) h.grip = HERO.buffer * 2;
}

function startDodge(sim: Sim, inp: InputFrame): boolean {
  const h = sim.hero, a = h.a, load = LOAD[loadOf(sim.state.progress)];
  if (!spend(sim, load.cost)) return false;
  // Without a direction it is a short hop backwards that keeps facing the danger.
  const hop = norm(inp.mx, inp.mz) < .2;
  h.roll = hop ? { yaw: a.yaw + Math.PI, dist: load.dist * .62, hop } : { yaw: yawOf(inp.mx, inp.mz), dist: load.dist, hop };
  setAction(a, 'dodge', hop ? load.dur * .85 : load.dur);
  h.inv = Math.max(h.inv, load.inv);
  h.swing = null; h.combo = 0; h.vx = h.vz = 0;
  sim.tape.dodge = true;
  sim.noise = Math.max(sim.noise, 5);
  emit(sim, { type: 'dodge', ...here(a) });
  return true;
}
function startHeal(sim: Sim): boolean {
  if (sim.state.progress.flasks <= 0) { deny(sim); return false; }
  setAction(sim.hero.a, 'heal', HEAL.dur);
  return true;
}
function startParry(sim: Sim): boolean {
  const a = sim.hero.a;
  if (!a.shield || a.twoHand) { deny(sim); return false; }
  if (!spend(sim, STAMINA.parry)) return false;
  setAction(a, 'parry', Math.max(PARRY.dur, PARRY.from + SHIELDS[a.shield].parry + .2));
  return true;
}
function startPress(sim: Sim, inp: InputFrame): void {
  const h = sim.hero;
  if (!h.buf || !yields(h.a, h.buf.kind)) return;
  const kind = h.buf.kind;
  h.buf = null;
  if (h.late) wear(sim); // one action is over and the next has not begun
  if (kind === 'light') startLight(sim, inp);
  else if (kind === 'heavy') startHeavy(sim, inp);
  else if (kind === 'dodge') startDodge(sim, inp);
  else if (kind === 'heal') startHeal(sim);
  else startParry(sim);
}

/** Accelerates towards the wanted velocity and walks with it. */
function walk(sim: Sim, inp: InputFrame, speed: number): void {
  const h = sim.hero, len = norm(inp.mx, inp.mz) || 1;
  const dx = inp.mx / len * speed - h.vx, dz = inp.mz / len * speed - h.vz, d = norm(dx, dz), k = d <= HERO.accel * DT ? 1 : HERO.accel * DT / d;
  h.vx += dx * k; h.vz += dz * k;
  slide(h.a, h.a.radius, h.vx * DT, h.vz * DT, sim.barriers);
}
function footsteps(sim: Sim, speed: number): void {
  const h = sim.hero;
  h.stride += speed * DT;
  if (speed > 5) sim.noise = Math.max(sim.noise, 9); else if (speed > 3) sim.noise = Math.max(sim.noise, 4.5);
  if (h.stride < (speed > 5 ? 2.3 : speed > 3 ? 1.75 : 1.2)) return;
  h.stride = 0;
  emit(sim, { type: 'step', ...here(h.a) });
}
function locomote(sim: Sim, inp: InputFrame): void {
  const h = sim.hero, a = h.a, st = sim.state, len = Math.min(1, norm(inp.mx, inp.mz)), moving = len > .12;
  const sprinting = moving && inp.sprint && !inp.block && !h.tired && st.stamina > 0;
  const speed = !moving ? 0 : sprinting ? HERO.sprint : (inp.block ? HERO.guard : HERO.run) * len;
  walk(sim, inp, speed);
  const lock = lockTarget(sim);
  if (lock && !sprinting) a.yaw = turnTo(a.yaw, yawOf(lock.x - a.x, lock.z - a.z), HERO.turn * DT);
  else if (moving) a.yaw = turnTo(a.yaw, yawOf(inp.mx, inp.mz), (sprinting ? HERO.sprintTurn : HERO.turn) * DT);
  hold(a, inp.block ? 'block' : sprinting ? 'sprint' : moving ? 'move' : 'idle');
  if (sprinting) { drain(sim, STAMINA.sprint * DT, .25); h.sinceSprint = 0; }
  if (moving) footsteps(sim, speed); else h.stride = 0;
}

/** Advances whatever the player is committed to. */
function act(sim: Sim, inp: InputFrame): void {
  const h = sim.hero, a = h.a, A = a.action;
  if (isFree(a)) return;
  if (A.kind === 'attack') {
    tickSwing(sim, inp);
    const m = A.move;
    if (a.action === A && m && m.id !== 'riposte' && norm(inp.mx, inp.mz) > .3 && A.t >= m.windup + m.active + m.recovery * CANCEL.move) { h.swing = null; setAction(a, 'idle'); }
    return;
  }
  A.t += DT;
  if (A.kind === 'dodge') {
    // Fast out, easing into the landing; the integral over the roll is exactly its distance.
    const v = h.roll.dist / A.dur * (1.6 - 1.2 * Math.min(1, A.t / A.dur));
    slide(a, a.radius, fwdX(h.roll.yaw) * v * DT, fwdZ(h.roll.yaw) * v * DT, sim.barriers);
    if (!h.roll.hop) a.yaw = turnTo(a.yaw, h.roll.yaw, 26 * DT);
  } else if (A.kind === 'heal') {
    walk(sim, inp, HERO.sip * Math.min(1, norm(inp.mx, inp.mz)));
    const lock = lockTarget(sim);
    if (lock) a.yaw = turnTo(a.yaw, yawOf(lock.x - a.x, lock.z - a.z), HERO.turn * .5 * DT);
    if (A.t >= HEAL.at && A.t - DT < HEAL.at) {
      sim.state.progress.flasks--;
      a.hp = Math.min(a.maxHp, a.hp + Math.round((HEAL.flat + a.maxHp * HEAL.share) * (wears(sim, 'vela') ? HEAL.vela : 1)));
      emit(sim, { type: 'heal', ...here(a) });
    }
  }
  if (A.t >= A.dur) setAction(a, 'idle');
}

export function updateHero(sim: Sim, inp: InputFrame): void {
  const h = sim.hero, a = h.a;
  age(sim);
  if (h.fog) { walkThroughFog(sim); return; }
  listen(h, inp);
  updateLock(sim, inp);
  act(sim, inp);
  if (h.late && isFree(a)) wear(sim);
  startPress(sim, inp);
  if (isFree(a)) {
    if (h.swap > 0) { h.swap = 0; if (!swapWeapon(sim)) deny(sim); }
    if (h.grip > 0) { h.grip = 0; a.twoHand = !a.twoHand; h.combo = 0; }
    locomote(sim, inp);
  }
  if (Math.abs(h.kx) + Math.abs(h.kz) > .05) { slide(a, a.radius, h.kx * DT, h.kz * DT, sim.barriers); h.kx *= .86; h.kz *= .86; }
  regen(sim);
}
