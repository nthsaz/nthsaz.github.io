import type { Actor, AttackMove } from '../shared/types';
import { hold, setAction } from './actor';
import { BEHAVIOR, CHAINS, CHAIN_CUT, REST, WEIGHT, minGap, reachOf } from './behavior';
import { sees, slide, throughStone, walled } from './collision';
import { strikeHero } from './combat';
import { cast } from './hazards';
import { bearing, clamp, dist, fwdX, fwdZ, norm, turnTo, yawOf } from './math';
import { steer } from './nav';
import { emit, now } from './sim';
import type { Foe, Sim } from './sim';
import { commitAt, inReach, isLive, lengthOf, lungeSpeed, newSwing } from './swing';
import { DT, FOE } from './tuning';

type Kind = keyof typeof BEHAVIOR;
export const behaviorOf = (f: Foe) => BEHAVIOR[f.a.kind as Kind];
export const movesOf = (f: Foe): AttackMove[] => (f.a.phase === 2 && f.def.phase2 ? [...f.def.moves, ...f.def.phase2] : f.def.moves);
export const targetOf = (sim: Sim, f: Foe): Actor => (f.onEcho && sim.echo && sim.echo.left > 0 ? sim.echo.a : sim.state.player);
const edge = (f: Foe, t: Actor) => dist(f.a, t) - t.radius;

/** A living echo draws part of the attacks. */
function retarget(sim: Sim, f: Foe): void {
  const e = sim.echo;
  if (!e || e.left <= 0 || dist(f.a, e.a) > 14) { f.onEcho = false; return; }
  f.onEcho = sim.rng.chance(dist(f.a, e.a) < dist(f.a, sim.state.player) ? .55 : .35);
}

/** Ordinary foes take turns: at most two swing at once and never two on the same beat. */
function mayStart(sim: Sim, f: Foe): boolean {
  if (f.boss) return true;
  if (f.a.kind === 'arqueiro') return !sim.foes.some(o => o !== f && o.a.kind === 'arqueiro' && o.a.action.kind === 'attack' && o.a.action.t < .5);
  return sim.groupCd <= 0 && sim.foes.filter(o => !o.boss && o.a.kind !== 'arqueiro' && o.swing && o.a.action.t < o.swing.move.windup + o.swing.move.active).length < 2;
}

export function chooseMove(sim: Sim, f: Foe, t: Actor): AttackMove | null {
  const a = f.a, gap = edge(f, t), off = bearing(a, t), turn = behaviorOf(f).turn;
  if (walled(a.x, a.z, t.x, t.z, sim.barriers)) return null;
  const stone = throughStone(a.x, a.z, t.x, t.z), options: { m: AttackMove; w: number }[] = [];
  let sum = 0;
  // Whoever keeps a pillar in between for long meets what no pillar stops, even before its time.
  for (const m of stone && f.hiding > FOE.patience ? [...f.def.moves, ...(f.def.phase2 ?? [])] : movesOf(f)) {
    if (gap > reachOf(m) || gap < minGap(m) || (f.ready[m.id] ?? 0) > now(sim)) continue;
    // Skip what could not be brought to bear before the aim locks.
    if (off > m.arc / 2 + turn * commitAt(m) * .8 && !m.spawn) continue;
    if (stone && !m.spawn) continue; // go round it first; what falls from above or runs along the ground gets there anyway
    if ((m.anim === 'shoot' || m.spawn?.pattern === 'bolt') && !sees(a.x, a.z, t.x, t.z, sim.barriers)) continue;
    let w = WEIGHT[m.id] ?? 1;
    if (m.id === f.last) w *= .4;
    if (off > 1.6) w *= m.arc > 5 ? 3 : .5;
    if (m.anim === 'cast' && gap < 4) w *= .4;
    options.push({ m, w }); sum += w;
  }
  let r = sim.rng.next() * sum;
  for (const o of options) if ((r -= o.w) <= 0) return o.m;
  return options.length ? options[options.length - 1].m : null;
}

export function startFoeSwing(sim: Sim, f: Foe, m: AttackMove): void {
  setAction(f.a, 'attack', lengthOf(m), m);
  f.swing = newSwing(m, m.dmg, m.poise, m.poise >= 50);
  f.last = m.id; f.next = null; f.vx = f.vz = 0; f.provoked = 0;
  if (REST[m.id]) f.ready[m.id] = now(sim) + REST[m.id];
  for (const c of CHAINS[m.id] ?? []) if (sim.rng.chance(f.a.phase === 2 ? c.p2 : c.p1)) f.next = c.to;
  if (!f.boss) sim.groupCd = Math.max(sim.groupCd, sim.rng.range(.7, 1.2));
}
/** How far the lunge should go now that the aim is locked: up to the target, except for charges, which run through. */
function plannedLunge(f: Foe, m: AttackMove, t: Actor): number {
  if (m.anim === 'charge') return Math.min(m.lunge, dist(f.a, t) + 2.5);
  const room = dist(f.a, t) - f.a.radius - t.radius - (m.anim === 'leap' ? .4 : .7);
  return clamp(room, 0, m.lunge);
}
/** Where to aim. Charges and leaps lead a running target a little, so running alone does not beat them; dodging does. */
function aimAt(a: Actor, m: AttackMove, t: Actor): number {
  const lead = m.anim === 'charge' || m.anim === 'leap' ? FOE.lead / DT : 0;
  return yawOf(t.x + (t.x - t.px) * lead - a.x, t.z + (t.z - t.pz) * lead - a.z);
}
export function tickFoeSwing(sim: Sim, f: Foe): void {
  const a = f.a, act = a.action, s = f.swing;
  if (!s) { setAction(a, 'idle'); return; }
  const m = s.move, t = targetOf(sim, f), to = aimAt(a, m, t);
  act.t += DT;
  if (act.t < commitAt(m)) a.yaw = turnTo(a.yaw, to, behaviorOf(f).turn * DT);
  else if (!s.committed) { s.committed = true; s.lunge = plannedLunge(f, m, t); }
  else if (act.t < m.windup) a.yaw = turnTo(a.yaw, to, .3 * DT);
  const v = lungeSpeed(s, act.t);
  if (v) slide(a, a.radius, fwdX(a.yaw) * v * DT, fwdZ(a.yaw) * v * DT, sim.barriers);
  if (act.t >= m.windup && !s.live) {
    s.live = true;
    emit(sim, { type: 'swing', actorId: a.id, heavy: s.heavy, x: a.x + fwdX(a.yaw), y: a.y + a.height * .6, z: a.z + fwdZ(a.yaw) });
    if (m.spawn) cast(sim, a, m.spawn, t, s.landed, true);
  }
  if (m.dmg > 0 && isLive(s, act.t) && !s.landed.has(sim.state.player.id) && inReach(a, m, sim.state.player, sim.barriers)) {
    const r = strikeHero(sim, { dmg: s.dmg, poise: s.poise, heavy: s.heavy, source: a.id, x: a.x, z: a.z, blockable: true, parryable: !!m.parryable, foe: f });
    // Dodging through a swing settles it: that swing is over for the player.
    s.landed.add(sim.state.player.id);
    if (r === 'parried') return;
  }
  const rest = (act.t - m.windup - m.active) / m.recovery;
  if (f.next && rest >= CHAIN_CUT) {
    const next = movesOf(f).find(o => o.id === f.next);
    retarget(sim, f);
    if (next && edge(f, targetOf(sim, f)) < reachOf(next) + 1.5) { startFoeSwing(sim, f, next); return; }
    f.next = null;
  }
  if (act.t >= act.dur) endSwing(sim, f);
}
function endSwing(sim: Sim, f: Foe): void {
  const b = behaviorOf(f), gap = f.a.phase === 2 && b.gap2 ? b.gap2 : b.gap;
  f.swing = null; f.cd = sim.rng.range(gap[0], gap[1]) - (f.boss ? Math.min(.75, f.provoked * FOE.haste) : 0);
  setAction(f.a, 'idle');
}

/** Walks with some inertia; heavier bodies get going more slowly. */
function go(sim: Sim, f: Foe, x: number, z: number, speed: number): void {
  const wx = x * speed - f.vx, wz = z * speed - f.vz, d = norm(wx, wz), step = (f.boss ? 14 : 20) * DT, k = d <= step ? 1 : step / d;
  f.vx += wx * k; f.vz += wz * k;
  slide(f.a, f.a.radius, f.vx * DT, f.vz * DT, sim.barriers);
  hold(f.a, norm(f.vx, f.vz) > .25 ? 'move' : 'idle');
}
export function stand(sim: Sim, f: Foe): void { go(sim, f, 0, 0, 0); }
/** Follows the way round corners and props. False when there is none. */
export function chase(sim: Sim, f: Foe, tx: number, tz: number, speed: number): boolean {
  const dir = steer(f.a, f.a.radius, tx, tz, f, sim.state.closedGates, sim.barriers);
  if (!dir) { stand(sim, f); return false; }
  go(sim, f, dir.x, dir.z, speed);
  return true;
}

export function think(sim: Sim, f: Foe): void {
  const a = f.a, b = behaviorOf(f);
  f.cd -= DT; f.sideT -= DT;
  const prey = targetOf(sim, f);
  f.hiding = throughStone(a.x, a.z, prey.x, prey.z) ? f.hiding + DT : 0;
  if (f.sideT <= 0) { f.side = sim.rng.chance(.5) ? 1 : -1; f.sideT = sim.rng.range(1.1, 2.6); }
  if (f.cd <= 0 && mayStart(sim, f)) {
    retarget(sim, f);
    const m = chooseMove(sim, f, targetOf(sim, f));
    if (m) { startFoeSwing(sim, f, m); return; }
  }
  const t = targetOf(sim, f), dx = t.x - a.x, dz = t.z - a.z, d = norm(dx, dz) || 1, gap = d - t.radius;
  const keep = a.kind === 'arqueiro' ? b.hover : f.cd <= 0 ? Math.min(...movesOf(f).filter(m => minGap(m) === 0).map(m => m.range)) * .8 : b.hover;
  const clear = sees(a.x, a.z, t.x, t.z, sim.barriers);
  if (gap > keep + 1.5 || !clear) {
    if (!chase(sim, f, t.x, t.z, f.def.speed * (f.boss && gap > 9 ? 1.3 : 1)) && f.modeT > 6 && !f.boss) { f.mode = 'return'; f.modeT = 0; a.aggro = false; }
    a.yaw = turnTo(a.yaw, gap > 6 && norm(f.vx, f.vz) > .5 ? yawOf(f.vx, f.vz) : yawOf(dx, dz), b.turn * 1.4 * DT);
    return;
  }
  a.yaw = turnTo(a.yaw, yawOf(dx, dz), b.turn * DT);
  // Close enough: hold the distance and drift sideways, always facing the target.
  const crowd = a.kind === 'arqueiro' && gap < 6.5;
  const radial = crowd ? -1 : clamp((gap - keep) * .9, -.35, 1), side = f.cd <= 0 && !crowd ? 0 : .42 * f.side;
  const ux = dx / d, uz = dz / d, vx = ux * radial - uz * side, vz = uz * radial + ux * side, len = norm(vx, vz);
  if (len < .08) stand(sim, f); else go(sim, f, vx / len, vz / len, f.def.speed * Math.min(1, len) * (crowd ? .95 : .8));
}
