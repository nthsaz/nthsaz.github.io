import { WEAPONS, weaponDamage } from '../shared/content';
import type { WeaponDef } from '../shared/content';
import type { AttackMove, EchoFrame, WeaponId } from '../shared/types';
import { down, hold, makeActor, setAction } from './actor';
import { slide } from './collision';
import { strikeFoe } from './combat';
import { wears } from './gear';
import { lockTarget } from './lock';
import { clamp, dist, fwdX, fwdZ, norm, turnTo, yawOf } from './math';
import { steer } from './nav';
import { gainSouls } from './progress';
import { emit } from './sim';
import type { Echo, Foe, Sim, Tape } from './sim';
import { inReach, isLive, lengthOf, lungeSpeed, newSwing } from './swing';
import { CANCEL, DT, ECHO, FOE, HERO } from './tuning';

const STEP = 1 / ECHO.hz, round = (v: number) => Math.round(v * 1000) / 1000;
export const newTape = (x: number, z: number): Tape => ({ frames: [], t: 0, x, z, attack: null, dodge: false });
/** Writes the player's life down, ten times a second, keeping the last twenty seconds. */
export function record(sim: Sim): void {
  const tape = sim.tape, a = sim.state.player;
  tape.t += DT;
  if (tape.t < STEP - 1e-6) return;
  tape.t = 0;
  tape.frames.push({ dx: round(a.x - tape.x), dz: round(a.z - tape.z), yaw: round(a.yaw), attack: tape.attack, dodge: tape.dodge });
  if (tape.frames.length > ECHO.frames) tape.frames.shift();
  tape.x = a.x; tape.z = a.z; tape.attack = null; tape.dodge = false;
}
/** The mark stays exactly where the player fell, inside a boss arena too. It replaces an older one, souls and all. */
export function leaveMark(sim: Sim): void {
  const st = sim.state, a = st.player;
  st.echoMark = { x: a.x, y: a.y, z: a.z, souls: st.progress.souls, frames: sim.tape.frames.slice(), weapon: a.weapon ?? 'espada' };
  st.progress.souls = 0;
}

/** The recorded move, or its counterpart when it belonged to another weapon. */
export function moveFor(weapon: WeaponId, id: string): AttackMove {
  const own = WEAPONS[weapon], role = (w: WeaponDef) => (w.heavy.id === id ? own.heavy : w.running.id === id ? own.running : null);
  for (const w of Object.values(WEAPONS)) {
    const i = w.light.findIndex(m => m.id === id), other = role(w);
    if (i >= 0) return own.light[i % own.light.length];
    if (other) return other;
  }
  return own.light[0];
}
/** Touching the mark: the souls come back and the echo rises. */
export function summon(sim: Sim): void {
  const st = sim.state, m = st.echoMark, p = st.progress;
  if (!m) return;
  dismiss(sim);
  const long = wears(sim, 'badalo'), life = ECHO.life * (long ? ECHO.badaloTime : 1);
  // hp counts the seconds it has left, so a health bar over it is its clock.
  const a = makeActor(sim.nextId++, 'echo', m.x, m.z, st.player.yaw, { hp: life, poise: 0, radius: HERO.radius, height: HERO.height });
  a.weapon = m.weapon; a.armor = st.player.armor; a.aggro = true;
  setAction(a, 'intro', ECHO.rise);
  st.actors.push(a);
  const first = m.frames.findIndex(f => f.attack !== null);
  sim.echo = {
    a, swing: null, weapon: m.weapon, frames: m.frames, i: Math.max(0, first - 5), frameT: 0, left: life,
    power: weaponDamage(m.weapon, p.weapons[m.weapon] ?? 0, p.stats) * ECHO.damage * (long ? ECHO.badaloDamage : 1) * (wears(sim, 'dente') ? 1.12 : 1),
    queued: null, queuedT: 0, restT: 0, combo: 0, roll: { yaw: 0 }, detour: 1,
  };
  st.echoMark = null;
  emit(sim, { type: 'echoSummoned' });
  gainSouls(sim, m.souls);
}
export function dismiss(sim: Sim): void {
  const e = sim.echo;
  if (!e) return;
  const i = sim.state.actors.indexOf(e.a);
  if (i >= 0) sim.state.actors.splice(i, 1);
  sim.echo = null;
}

/** The foe being fought: the locked one, else whoever is fighting closest to the echo. */
function opponent(sim: Sim, e: Echo): Foe | null {
  const lock = lockTarget(sim);
  let best: Foe | null = null, near = 24;
  for (const f of sim.foes) {
    if (f.a.hp <= 0 || f.mode === 'asleep') continue;
    const d = dist(e.a, f.a);
    if (f.a === lock && d < 24) return f;
    if (f.a.aggro && d < near) { near = d; best = f; }
  }
  return best;
}
const NONE: EchoFrame = { dx: 0, dz: 0, yaw: 0, attack: null, dodge: false };
const HOLD = 3, BORED = 1.4;

function start(e: Echo, m: AttackMove): void {
  setAction(e.a, 'attack', lengthOf(m), m);
  e.swing = newSwing(m, e.power * m.dmg, m.poise * .5, m === WEAPONS[e.weapon].heavy);
  e.queued = null; e.queuedT = 0; e.restT = 0;
}
function tickSwing(sim: Sim, e: Echo, foe: Foe | null): void {
  const a = e.a, act = a.action, s = e.swing!, m = s.move;
  act.t += DT;
  if (foe && act.t < m.windup) a.yaw = turnTo(a.yaw, yawOf(foe.a.x - a.x, foe.a.z - a.z), HERO.aimTurn * DT);
  const v = lungeSpeed(s, act.t);
  if (v && !(foe && dist(a, foe.a) - a.radius - foe.a.radius < .4)) slide(a, a.radius, fwdX(a.yaw) * v * DT, fwdZ(a.yaw) * v * DT, sim.barriers);
  if (act.t >= m.windup && !s.live) {
    s.live = true;
    emit(sim, { type: 'swing', actorId: a.id, heavy: s.heavy, x: a.x + fwdX(a.yaw), y: a.y + 1.2, z: a.z + fwdZ(a.yaw) });
  }
  if (isLive(s, act.t)) for (const f of sim.foes) {
    if (s.landed.has(f.a.id) || f.a.hp <= 0 || !inReach(a, m, f.a, sim.barriers)) continue;
    if (strikeFoe(sim, f, { dmg: s.dmg, poise: s.poise, heavy: s.heavy, source: a.id, x: a.x, z: a.z, blockable: false, parryable: false }) !== 'immune') s.landed.add(f.a.id);
  }
  if (act.t >= act.dur) { e.swing = null; setAction(a, 'idle'); }
}
/** Next tenth of a second of the recording. It runs in a loop for as long as the echo lasts. */
function advanceTape(e: Echo, foe: Foe | null): void {
  e.frameT += DT;
  if (e.frameT < STEP - 1e-6 || !e.frames.length) return;
  e.frameT = 0;
  e.i = (e.i + 1) % e.frames.length;
  const f = e.frames[e.i];
  if (!foe) return;
  if (f.attack) { e.queued = f.attack; e.queuedT = 0; }
  else if (f.dodge && !e.swing && norm(f.dx, f.dz) > .01) {
    // Same roll relative to the foe as it was relative to the old facing.
    e.roll.yaw = e.a.yaw + (yawOf(f.dx, f.dz) - f.yaw);
    setAction(e.a, 'dodge', .54);
  }
}

export function updateEcho(sim: Sim): void {
  const e = sim.echo;
  if (!e) return;
  const a = e.a;
  if (down(a)) { a.action.t += DT; if (a.action.t >= FOE.corpse) dismiss(sim); return; }
  const foe = opponent(sim, e), roar = foe !== null && foe.a.action.kind === 'intro';
  // The clock waits while a boss roars, because nothing can hurt it then.
  if (!roar) e.left -= DT;
  a.hp = Math.max(0, e.left);
  if (e.left <= 0) { e.swing = null; a.aggro = false; setAction(a, 'dead', FOE.corpse); emit(sim, { type: 'death', actorId: a.id, kind: 'echo', x: a.x, y: a.y, z: a.z }); return; }
  if (a.action.kind === 'intro') { a.action.t += DT; if (a.action.t >= a.action.dur) setAction(a, 'idle'); return; }

  if (e.queued) e.queuedT += DT; else if (!roar) advanceTape(e, foe);
  if (e.queuedT > HOLD || !foe) { e.queued = null; e.queuedT = 0; }
  if (a.action.kind === 'dodge') {
    a.action.t += DT;
    slide(a, a.radius, fwdX(e.roll.yaw) * 7 * DT, fwdZ(e.roll.yaw) * 7 * DT, sim.barriers);
    if (a.action.t >= a.action.dur) setAction(a, 'idle');
    return;
  }
  if (e.swing) {
    tickSwing(sim, e, foe);
    const m = e.swing?.move;
    // Recorded combos keep their rhythm: the next step may cut the recovery like it did for the player.
    if (!(m && e.queued && foe && a.action.t >= m.windup + m.active + m.recovery * CANCEL.light)) return;
  }
  if (!foe) { follow(sim, e); return; }

  const w = WEAPONS[e.weapon], dx = foe.a.x - a.x, dz = foe.a.z - a.z, d = norm(dx, dz) || 1, gap = d - foe.a.radius;
  const move = e.queued ? moveFor(e.weapon, e.queued) : null, first = w.light[0], reach = (move ?? first).range + (move ?? first).lunge * .7;
  a.yaw = turnTo(a.yaw, yawOf(dx, dz), HERO.turn * DT);
  e.restT += DT;
  if (!roar && gap < reach && Math.abs(Math.atan2(Math.sin(yawOf(dx, dz) - a.yaw), Math.cos(yawOf(dx, dz) - a.yaw))) < .6) {
    if (move) { start(e, move); return; }
    // Nothing recorded for a while: it does what any fighter would.
    if (e.restT > BORED) { start(e, w.light[e.combo++ % w.light.length]); return; }
  }
  shadow(sim, e, foe, gap, first.range * .8);
}
/** Repeats the recorded footwork around the current foe, closing in whenever it would be out of reach. */
function shadow(sim: Sim, e: Echo, foe: Foe, gap: number, want: number): void {
  const a = e.a, f = e.frames[e.i] ?? NONE;
  const ahead = (f.dx * fwdX(f.yaw) + f.dz * fwdZ(f.yaw)) / STEP, right = (f.dx * Math.cos(f.yaw) - f.dz * Math.sin(f.yaw)) / STEP;
  let v = clamp(ahead, -3, HERO.run), side = clamp(right, -HERO.run, HERO.run);
  if (e.queued || gap > want + .6) { v = Math.min(HERO.sprint, (gap - want) * 5); side *= .4; }
  else if (gap < want * .55) v = Math.min(v, -1);
  const len = norm(v, side);
  if (len < .2) { hold(a, 'idle'); return; }
  if (gap > want + 2.5) {
    const dir = steer(a, a.radius, foe.a.x, foe.a.z, e, sim.state.closedGates, sim.barriers);
    if (dir) slide(a, a.radius, dir.x * len * DT, dir.z * len * DT, sim.barriers);
  } else slide(a, a.radius, (fwdX(a.yaw) * v + Math.cos(a.yaw) * side) * DT, (fwdZ(a.yaw) * v - Math.sin(a.yaw) * side) * DT, sim.barriers);
  hold(a, len > 5 ? 'sprint' : 'move');
}
/** With nobody to fight it keeps the player company. */
function follow(sim: Sim, e: Echo): void {
  const a = e.a, p = sim.state.player, d = dist(a, p);
  const dir = d > 2.4 ? steer(a, a.radius, p.x, p.z, e, sim.state.closedGates, sim.barriers) : null;
  if (!dir) { hold(a, 'idle'); return; }
  const v = Math.min(HERO.sprint, (d - 1.8) * 3);
  slide(a, a.radius, dir.x * v * DT, dir.z * v * DT, sim.barriers);
  a.yaw = turnTo(a.yaw, yawOf(dir.x, dir.z), HERO.turn * DT);
  hold(a, v > 5 ? 'sprint' : 'move');
}
