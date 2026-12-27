import { BOSSES, ENEMIES } from '../shared/content';
import type { BossKind, EnemyKind } from '../shared/types';
import { BOSS_SPAWNS, SPAWNS } from '../shared/world';
import { down, makeActor, setAction } from './actor';
import { slide } from './collision';
import { bossDown, roaring } from './bosses';
import { behaviorOf, chase, stand, think, tickFoeSwing } from './brain';
import { dist, norm, turnTo, yawOf } from './math';
import { gainSouls, giveItem } from './progress';
import { sense } from './senses';
import { emit, inPlay } from './sim';
import type { Foe, Sim } from './sim';
import { DT, FOE } from './tuning';

const isBoss = (k: EnemyKind | BossKind): k is BossKind => k in BOSSES;
export function addFoe(sim: Sim, kind: EnemyKind | BossKind, x: number, z: number, yaw: number, spawn = -1): Foe {
  const boss = isBoss(kind) ? kind : null, def = isBoss(kind) ? BOSSES[kind] : ENEMIES[kind];
  const f: Foe = {
    a: makeActor(sim.nextId++, kind, x, z, yaw, def), def, swing: null, boss, spawn, home: { x, z, yaw }, mode: boss ? 'asleep' : 'idle', modeT: 0,
    cd: .5, provoked: 0, ready: {}, last: '', next: null, side: 1, sideT: 0, detour: 1, hiding: 0, onEcho: false, poiseT: 99, flinchT: 0, critT: 0, held: 0, vx: 0, vz: 0, kx: 0, kz: 0,
  };
  sim.foes.push(f);
  sim.state.actors.push(f.a);
  return f;
}
/** Puts every foe back at its post, except the slain and the bosses already beaten. */
export function populate(sim: Sim): void {
  sim.foes = [];
  sim.state.actors.length = 0;
  SPAWNS.forEach((s, i) => { if (!sim.slain.has(i)) addFoe(sim, s.kind, s.x, s.z, s.yaw, i); });
  for (const kind of Object.keys(BOSS_SPAWNS) as BossKind[]) {
    const s = BOSS_SPAWNS[kind];
    if (!sim.state.progress.bossesDead.includes(kind)) addFoe(sim, kind, s.x, s.z, s.yaw);
  }
}

function slay(sim: Sim, f: Foe): void {
  const a = f.a;
  setAction(a, 'dead', FOE.corpse);
  a.aggro = false; f.swing = null; f.held = 0;
  if (f.spawn >= 0) sim.slain.add(f.spawn);
  emit(sim, { type: 'death', actorId: a.id, kind: a.kind, x: a.x, y: a.y, z: a.z });
  gainSouls(sim, f.def.souls);
  if (f.boss) bossDown(sim, f.boss);
  else if (sim.rng.chance(behaviorOf(f).bronze)) giveItem(sim, { type: 'bronze', n: 1 });
}

function recover(f: Foe): void {
  const a = f.a, delay = f.boss ? FOE.bossPoiseDelay : FOE.poiseDelay;
  f.poiseT += DT; f.critT = Math.max(0, f.critT - DT);
  if (f.poiseT > delay) a.poise = Math.min(a.maxPoise, a.poise + a.maxPoise * (f.boss ? FOE.bossPoiseRegen : FOE.poiseRegen) * DT);
}
function updateFoe(sim: Sim, f: Foe): void {
  const a = f.a, act = a.action;
  recover(f);
  if (Math.abs(f.kx) + Math.abs(f.kz) > .05) { slide(a, a.radius, f.kx * DT, f.kz * DT, sim.barriers); f.kx *= .85; f.kz *= .85; }
  if (f.held > 0) { f.held -= DT; return; }
  if (f.boss && f.mode === 'fight' && roaring(sim, f)) return;
  if (act.kind === 'attack') { tickFoeSwing(sim, f); return; }
  if (act.kind === 'stagger' || act.kind === 'parried' || act.kind === 'broken') {
    act.t += DT;
    if (act.t < act.dur) return;
    setAction(a, 'idle');
    f.cd = Math.max(f.cd, f.boss ? .5 : .35);
  }
  sense(sim, f);
  if (f.mode === 'fight') { if (inPlay(sim)) think(sim, f); else stand(sim, f); }
  else if (f.mode === 'notice') { a.yaw = turnTo(a.yaw, yawOf(sim.state.player.x - a.x, sim.state.player.z - a.z), 5 * DT); stand(sim, f); }
  else if (f.mode === 'return') goHome(sim, f);
  else a.action.t += DT;
}
function goHome(sim: Sim, f: Foe): void {
  const a = f.a;
  if (dist(a, f.home) > .6 && f.modeT < 40) {
    chase(sim, f, f.home.x, f.home.z, f.def.speed * .75);
    if (norm(f.vx, f.vz) > .3) a.yaw = turnTo(a.yaw, yawOf(f.vx, f.vz), 4 * DT);
    return;
  }
  stand(sim, f);
  a.yaw = turnTo(a.yaw, f.home.yaw, 3 * DT);
  a.hp = a.maxHp; a.poise = a.maxPoise;
  if (!f.vx && !f.vz) { f.mode = 'idle'; f.modeT = 0; }
}
export function updateFoes(sim: Sim): void {
  sim.groupCd = Math.max(0, sim.groupCd - DT);
  for (const f of sim.foes) if (!down(f.a)) updateFoe(sim, f);
}
/** Turns empty health into deaths and drops old corpses. */
export function buryDead(sim: Sim): void {
  let gone = false;
  for (const f of sim.foes) {
    if (down(f.a)) { f.a.action.t += DT; gone ||= f.a.action.t >= FOE.corpse; }
    else if (f.a.hp <= 0) slay(sim, f);
  }
  if (!gone) return;
  const old = (f: Foe) => down(f.a) && f.a.action.t >= FOE.corpse;
  const ids = new Set(sim.foes.filter(old).map(f => f.a.id));
  sim.foes = sim.foes.filter(f => !old(f));
  const list = sim.state.actors;
  list.splice(0, list.length, ...list.filter(a => !ids.has(a.id)));
}

/** Pushes overlapping bodies apart. The light one gives way; a rolling player slips past legs and is eased out if the roll ends among them. */
export function separate(sim: Sim): void {
  const h = sim.hero, bodies = sim.foes.filter(f => f.a.hp > 0);
  const part = (a: Foe['a'], ma: number, b: Foe['a'], mb: number, ease: number) => {
    const dx = b.x - a.x, dz = b.z - a.z, min = (a.radius + b.radius) * ease, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2), ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0, push = Math.min(min - d, FOE.shove * DT);
    slide(a, a.radius, -ux * push * mb / (ma + mb), -uz * push * mb / (ma + mb), sim.barriers);
    slide(b, b.radius, ux * push * ma / (ma + mb), uz * push * ma / (ma + mb), sim.barriers);
  };
  if (!h.fog && inPlay(sim)) for (const f of bodies) part(h.a, 1, f.a, behaviorOf(f).mass, h.a.action.kind === 'dodge' ? .45 : 1);
  // Only somebody on the move can bump into others, so the many at their posts cost nothing.
  for (let i = 0; i < bodies.length; i++) {
    const f = bodies[i];
    if (f.mode === 'idle' || f.mode === 'asleep') continue;
    for (let j = 0; j < bodies.length; j++) {
      const o = bodies[j], resting = o.mode === 'idle' || o.mode === 'asleep';
      if (o !== f && (resting || j > i) && Math.abs(f.a.z - o.a.z) < 3) part(f.a, behaviorOf(f).mass, o.a, behaviorOf(o).mass, 1);
    }
  }
}
