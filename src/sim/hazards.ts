import type { Actor, AttackMove, Hazard, HazardKind } from '../shared/types';
import { floorAt, groundY } from '../shared/world';
import { hitsScenery, walled } from './collision';
import { strikeFoe, strikeHero } from './combat';
import type { Strike } from './combat';
import { TAU, dist, fwdX, fwdZ, turnTo, yawOf } from './math';
import { emit } from './sim';
import type { Sim } from './sim';
import { DT } from './tuning';

type Spawn = NonNullable<AttackMove['spawn']>;
/** Seconds a hazard stays live, projectile speed, homing (rad/s), poise damage, and whether a guard can stop it. */
const KIND: Record<HazardKind, { life: number; speed: number; homing: number; poise: number; guard: boolean }> = {
  shockwave: { life: 0, speed: 12, homing: 0, poise: 45, guard: true },
  pillar: { life: .55, speed: 0, homing: 0, poise: 60, guard: false },
  gravehand: { life: .8, speed: 0, homing: 0, poise: 50, guard: false },
  bolt: { life: 2.4, speed: 12.5, homing: .8, poise: 30, guard: true },
  arrow: { life: 1.5, speed: 19, homing: 0, poise: 18, guard: true },
};
/** The ring of a shockwave travels from the centre to `radius` over its life. */
export const waveFront = (h: Hazard): number => h.radius * Math.max(0, h.t) / h.life;

function add(sim: Sim, src: Actor, sp: Spawn, x: number, z: number, yaw: number, delay: number, landed: Set<number>, hostile: boolean): void {
  const k = KIND[sp.kind], flies = sp.kind === 'bolt' || sp.kind === 'arrow';
  if (!floorAt(x, z)) return;
  const id = sim.nextId++;
  const h: Hazard = {
    id, kind: sp.kind, x, y: flies ? src.y + (sp.kind === 'arrow' ? 1.35 : 1.3) : groundY(x, z), z, yaw, radius: sp.radius, t: -delay, delay,
    life: sp.kind === 'shockwave' ? sp.radius / k.speed : k.life, dmg: sp.dmg, vx: flies ? fwdX(yaw) * k.speed : 0, vz: flies ? fwdZ(yaw) * k.speed : 0, hostile,
  };
  sim.state.hazards.push(h);
  sim.hazards.set(id, { source: src.id, landed, poise: k.poise, speed: k.speed, homing: k.homing });
  if (delay <= 0) emit(sim, { type: 'hazardLive', kind: h.kind, x, y: h.y, z, radius: h.radius });
}

/** Lays out the hazards of a move. `landed` is shared with the swing, so whoever dodged the blow has dodged its wave too. */
export function cast(sim: Sim, src: Actor, sp: Spawn, target: Actor, landed: Set<number>, hostile: boolean): void {
  const to = yawOf(target.x - src.x, target.z - src.z), n = sp.count;
  if (sp.pattern === 'self') {
    for (let i = 0; i < n; i++) add(sim, src, sp, src.x, src.z, src.yaw, sp.delay + i * .45, i ? new Set() : landed, hostile);
  } else if (sp.pattern === 'ring') {
    // Around the caster, at the distance of the target: step in or step out.
    const r = Math.min(Math.max(dist(src, target), src.radius + sp.radius * 1.6), n * sp.radius * .5);
    for (let i = 0; i < n; i++) { const a = to + i / n * TAU; add(sim, src, sp, src.x + fwdX(a) * r, src.z + fwdZ(a) * r, a, sp.delay, new Set(), hostile); }
  } else if (sp.pattern === 'target') {
    // One where the target stands, the rest spiralling out from it and rising one after the other.
    const spin = sim.rng.next() * TAU;
    for (let i = 0; i < n; i++) { const a = spin + i * 2.399963, r = sp.radius * 1.95 * Math.sqrt(i); add(sim, src, sp, target.x + fwdX(a) * r, target.z + fwdZ(a) * r, a, sp.delay + i * .07, new Set(), hostile); }
  } else if (sp.pattern === 'line') {
    for (let i = 0; i < n; i++) { const r = src.radius + sp.radius * (1 + i * 1.8); add(sim, src, sp, src.x + fwdX(src.yaw) * r, src.z + fwdZ(src.yaw) * r, src.yaw, sp.delay + i * .1, new Set(), hostile); }
  } else {
    // Projectiles leave from the caster's side; the later ones hang in the air until their turn and then aim again.
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i - (n - 1) / 2) * 1.1, out = src.radius + .35;
      add(sim, src, sp, src.x + fwdX(src.yaw) * out + Math.cos(src.yaw) * off, src.z + fwdZ(src.yaw) * out - Math.sin(src.yaw) * off, src.yaw, sp.delay + i * .38, new Set(), hostile);
    }
  }
}

function touches(sim: Sim, h: Hazard, a: Actor): boolean {
  const d = dist(h, a);
  if (Math.abs(a.y - h.y) > 3) return false;
  if (h.kind === 'shockwave') return Math.abs(d - waveFront(h)) <= a.radius + .25 && d <= h.radius + a.radius && !walled(h.x, h.z, a.x, a.z, sim.barriers);
  return d <= h.radius + a.radius * (h.kind === 'bolt' || h.kind === 'arrow' ? 1 : .5);
}
/** Returns true when the hazard is used up. */
function resolve(sim: Sim, h: Hazard): boolean {
  const info = sim.hazards.get(h.id)!, flies = h.kind === 'bolt' || h.kind === 'arrow';
  const strike: Strike = {
    dmg: h.dmg, poise: info.poise, heavy: h.kind === 'pillar', source: info.source, blockable: KIND[h.kind].guard, parryable: false,
    x: flies ? h.x - h.vx * .2 : h.x, z: flies ? h.z - h.vz * .2 : h.z,
  };
  if (h.hostile) {
    const p = sim.state.player;
    if (info.landed.has(p.id) || !touches(sim, h, p)) return false;
    info.landed.add(p.id);
    return strikeHero(sim, strike) !== 'evaded' && flies;
  }
  for (const f of sim.foes) {
    if (info.landed.has(f.a.id) || !touches(sim, h, f.a)) continue;
    info.landed.add(f.a.id);
    if (strikeFoe(sim, f, strike) !== 'immune' && flies) return true;
  }
  return false;
}
export function updateHazards(sim: Sim): void {
  const list = sim.state.hazards, p = sim.state.player;
  let kept = 0;
  for (const h of list) {
    const info = sim.hazards.get(h.id)!, waiting = h.t < 0;
    const aim = (max: number) => { h.yaw = turnTo(h.yaw, yawOf(p.x - h.x, p.z - h.z), max); h.vx = fwdX(h.yaw) * info.speed; h.vz = fwdZ(h.yaw) * info.speed; };
    h.t += DT;
    if (waiting && h.t >= 0) {
      h.t = 0;
      if (h.hostile && h.kind === 'bolt') aim(Math.PI);
      emit(sim, { type: 'hazardLive', kind: h.kind, x: h.x, y: h.y, z: h.z, radius: h.radius });
    }
    let gone = h.t > h.life;
    if (h.t >= 0 && !gone) {
      if (h.vx || h.vz) {
        // Bolts bend towards the player until they are dodged.
        if (info.homing && h.hostile && !info.landed.size) aim(info.homing * DT);
        const x = h.x + h.vx * DT, z = h.z + h.vz * DT;
        gone = hitsScenery(h.x, h.z, x, z, sim.barriers);
        if (!gone) { h.x = x; h.z = z; h.y += (groundY(x, z) + 1.3 - h.y) * .1; }
      }
      gone ||= resolve(sim, h);
    }
    if (gone) sim.hazards.delete(h.id); else list[kept++] = h;
  }
  list.length = kept;
}
export function clearHazards(sim: Sim): void { sim.state.hazards.length = 0; sim.hazards.clear(); }
