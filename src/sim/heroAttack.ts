import { WEAPONS } from '../shared/content';
import type { Actor, AttackMove, InputFrame } from '../shared/types';
import { setAction } from './actor';
import { slide, walled } from './collision';
import { isBehind, strikeFoe } from './combat';
import { heroPower } from './gear';
import { lockTarget } from './lock';
import { TAU, bearing, dist, fwdX, fwdZ, norm, turnTo, wrap, yawOf } from './math';
import { emit } from './sim';
import type { Foe, Sim } from './sim';
import { spend } from './stamina';
import { inReach, isLive, lengthOf, lungeSpeed, newSwing } from './swing';
import { CRIT, DT, HERO } from './tuning';

const RIPOSTE: AttackMove = { id: 'riposte', anim: 'riposte', windup: CRIT.windup, active: CRIT.active, recovery: CRIT.recovery, range: 3.6, arc: TAU, dmg: 1, stamina: 0, poise: 0, lunge: 0 };
const alive = (f: Foe) => f.a.hp > 0 && f.mode !== 'asleep';

/** Where the swing should go: the locked foe, else the stick, corrected towards a foe almost in line. */
function aim(sim: Sim, inp: InputFrame, m: AttackMove): number {
  const a = sim.hero.a, lock = lockTarget(sim);
  if (lock) return yawOf(lock.x - a.x, lock.z - a.z);
  const want = norm(inp.mx, inp.mz) > .2 ? yawOf(inp.mx, inp.mz) : a.yaw, max = m.range + m.lunge + 1;
  let best = want, score = Infinity;
  for (const f of sim.foes) {
    if (!alive(f)) continue;
    const d = dist(a, f.a) - f.a.radius, yaw = yawOf(f.a.x - a.x, f.a.z - a.z), off = Math.abs(wrap(yaw - want));
    if (d < max && off < 1 && d + off * 2 < score) { score = d + off * 2; best = yaw; }
  }
  return best;
}

/** A foe that can be finished with one blow: opened by a parry or a poise break, or an ordinary one seen from behind. */
export function findCrit(sim: Sim): { foe: Foe; back: boolean } | null {
  const a = sim.hero.a;
  let found: { foe: Foe; back: boolean } | null = null, near = Infinity;
  for (const f of sim.foes) {
    if (!alive(f)) continue;
    const gap = dist(a, f.a) - a.radius - f.a.radius, kind = f.a.action.kind;
    const open = (kind === 'parried' || kind === 'broken') && gap < CRIT.reach && bearing(a, f.a) < 1.9;
    const back = !open && !f.boss && gap < CRIT.backReach && f.critT <= 0 && isBehind(a, f.a);
    if ((open || back) && gap < near && !walled(a.x, a.z, f.a.x, f.a.z, sim.barriers)) { near = gap; found = { foe: f, back }; }
  }
  return found;
}

function begin(sim: Sim, inp: InputFrame, m: AttackMove, heavy: boolean): boolean {
  const h = sim.hero;
  if (!spend(sim, m.stamina)) return false;
  setAction(h.a, 'attack', lengthOf(m), m);
  h.swing = newSwing(m, 0, m.poise, heavy);
  h.vx = h.vz = 0; h.crit = null;
  sim.tape.attack = m.id;
  h.a.yaw = turnTo(h.a.yaw, aim(sim, inp, m), HERO.aimTurn * DT);
  return true;
}
export function startLight(sim: Sim, inp: InputFrame): boolean {
  const h = sim.hero, w = WEAPONS[h.a.weapon ?? 'espada'], crit = findCrit(sim);
  if (crit) return startCrit(sim, crit.foe, crit.back);
  if (h.sinceSprint <= HERO.sprintGrace) { h.combo = 0; return begin(sim, inp, w.running, false); }
  const i = h.combo % w.light.length;
  if (!begin(sim, inp, w.light[i], false)) return false;
  h.combo = (i + 1) % w.light.length;
  h.comboT = h.a.action.dur + HERO.comboGrace;
  return true;
}
export function startHeavy(sim: Sim, inp: InputFrame): boolean {
  sim.hero.combo = 0;
  return begin(sim, inp, WEAPONS[sim.hero.a.weapon ?? 'espada'].heavy, true);
}
export function startCrit(sim: Sim, f: Foe, back: boolean): boolean {
  const h = sim.hero, a = h.a, m = RIPOSTE;
  setAction(a, 'attack', lengthOf(m), m);
  h.swing = newSwing(m, 0, 0, true);
  h.crit = f; h.combo = 0; h.vx = h.vz = 0;
  h.inv = Math.max(h.inv, lengthOf(m) + .05);
  f.held = m.windup + .15; f.swing = null; f.next = null;
  if (back) setAction(f.a, 'broken', 1);
  // The echo has no victim held open for it, so it remembers a finishing blow as a heavy.
  sim.tape.attack = WEAPONS[a.weapon ?? 'espada'].heavy.id;
  return true;
}

/** Moves forward, but not into the arms of whoever is being hit. */
function advance(sim: Sim, a: Actor, speed: number): void {
  for (const f of sim.foes) if (f.a.hp > 0 && dist(a, f.a) - a.radius - f.a.radius < .3 && bearing(a, f.a) < .9) return;
  slide(a, a.radius, fwdX(a.yaw) * speed * DT, fwdZ(a.yaw) * speed * DT, sim.barriers);
}

export function tickSwing(sim: Sim, inp: InputFrame): void {
  const h = sim.hero, a = h.a, act = a.action, s = h.swing, m = act.move;
  if (!s || !m) { setAction(a, 'idle'); return; }
  const face = (rate: number) => { a.yaw = turnTo(a.yaw, h.crit ? yawOf(h.crit.a.x - a.x, h.crit.a.z - a.z) : aim(sim, inp, m), rate * DT); };
  // A held heavy waits at the top of its windup, gathering strength.
  if (s.heavy && !h.crit && !s.live && inp.heavyHeld && act.charge < 1 && act.t + DT >= m.windup) {
    act.charge = Math.min(1, act.charge + DT / HERO.chargeTime);
    act.t = m.windup - 1e-3;
    face(HERO.aimTurn * .5);
    return;
  }
  act.t += DT;
  if (act.t < m.windup * .85) face(HERO.aimTurn * (h.crit ? 2 : 1));
  if (h.crit && !s.live) {
    // Step to the right distance for the finishing blow.
    const gap = dist(a, h.crit.a) - a.radius - h.crit.a.radius - .55;
    if (Math.abs(gap) > .05) slide(a, a.radius, fwdX(a.yaw) * Math.sign(gap) * Math.min(4 * DT, Math.abs(gap)), fwdZ(a.yaw) * Math.sign(gap) * Math.min(4 * DT, Math.abs(gap)), sim.barriers);
  }
  const v = lungeSpeed(s, act.t);
  if (v) advance(sim, a, v);
  if (act.t >= m.windup && !s.live) {
    const boost = 1 + act.charge * HERO.chargeBonus;
    s.live = true;
    s.dmg = heroPower(sim) * (h.crit ? WEAPONS[a.weapon ?? 'espada'].critical : m.dmg) * boost;
    s.poise = m.poise * boost;
    sim.noise = Math.max(sim.noise, 9);
    emit(sim, { type: 'swing', actorId: a.id, heavy: s.heavy, x: a.x + fwdX(a.yaw), y: a.y + 1.2, z: a.z + fwdZ(a.yaw) });
    if (h.crit) finish(sim, h.crit, s.dmg);
  }
  if (!h.crit && isLive(s, act.t)) for (const f of sim.foes) {
    if (s.landed.has(f.a.id) || !inReach(a, m, f.a, sim.barriers)) continue;
    const r = strikeFoe(sim, f, { dmg: s.dmg, poise: s.poise, heavy: s.heavy, source: a.id, x: a.x, z: a.z, blockable: false, parryable: false });
    if (r !== 'immune') s.landed.add(f.a.id);
  }
  if (act.t >= act.dur) { h.swing = null; h.crit = null; setAction(a, 'idle'); }
}
function finish(sim: Sim, f: Foe, dmg: number): void {
  const a = sim.hero.a;
  strikeFoe(sim, f, { dmg, poise: 0, heavy: true, crit: true, source: a.id, x: a.x, z: a.z, blockable: false, parryable: false });
  f.held = 0; f.critT = CRIT.again;
  f.a.poise = f.a.maxPoise;
  if (f.a.hp > 0) setAction(f.a, 'stagger', CRIT.down);
}
