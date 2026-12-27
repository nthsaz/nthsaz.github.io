/** A plain, competent player for tests and balance. It sees only the public state, reacts with a human delay and sometimes mistimes. */
import { WEAPONS } from '../../shared/content';
import type { Actor, Game, GameState, Hazard, InputFrame } from '../../shared/types';
import { barriersFor, sees } from '../collision';
import { bearing, dist, norm, yawOf } from '../math';
import { steer } from '../nav';
import { Rng } from '../rng';
import { keys } from './kit';
import type { Keys } from './kit';

export interface Skill {
  /** seconds before it can answer something it sees */
  react: number;
  /** spread of the dodge timing, seconds */
  jitter: number;
  /** chance of reading an attack plainly wrong */
  blunder: number;
  /** light attacks it dares per opening, on average */
  greed: number;
  /** health share below which it wants a flask */
  caution: number;
}
export const COMPETENT: Skill = { react: .28, jitter: .07, blunder: .2, greed: 1.6, caution: .45 };
/** Late, greedy and wrong half of the time. */
export const NEWCOMER: Skill = { react: .42, jitter: .14, blunder: .5, greed: 2.4, caution: .35 };

const alive = (a: Actor) => a.action.kind !== 'dead' && a.kind !== 'echo';
const toward = (from: { x: number; z: number }, to: { x: number; z: number }, side = 0): Keys => {
  const dx = to.x - from.x, dz = to.z - from.z, d = norm(dx, dz) || 1, c = Math.cos(side), s = Math.sin(side);
  return { mx: (dx * c - dz * s) / d, mz: (dx * s + dz * c) / d };
};

export class Bot {
  readonly rng: Rng;
  private plan: { action: Actor['action']; at: number } | null = null;
  /** hazard id -> how far off it reads the timing, seconds */
  private misread = new Map<number, number>();
  private hits = 0; private dare = 1; private opening: Actor['action'] | null = null;
  private side: 1 | -1 = 1; private sideT = 0; private mem: { detour: 1 | -1 } = { detour: 1 };
  private holdBack = 0;
  constructor(readonly game: Game, readonly skill: Skill = COMPETENT, seed = 7) { this.rng = new Rng(seed); }
  private get st(): GameState { return this.game.state; }

  /** Walks towards a point, round corners and props. */
  go(x: number, z: number, sprint = false): Keys {
    const p = this.st.player, d = steer(p, p.radius, x, z, this.mem, this.st.closedGates, barriersFor(this.st.closedGates));
    return d ? { mx: d.x, mz: d.z, sprint } : {};
  }
  /** One tick of fighting `foe`. */
  fight(foe: Actor): InputFrame {
    const st = this.st, p = st.player, camYaw = yawOf(foe.x - p.x, foe.z - p.z), k = this.think(foe);
    if (st.lockId !== foe.id && !k.lock) k.lock = st.tick % 12 === 0 && dist(p, foe) < 18;
    return keys({ camYaw, ...k });
  }

  /** Goes for the echo it left in this fight, as soon as the foe gives it a moment. Null when there is none in reach. */
  reclaim(foe: Actor): InputFrame | null {
    const st = this.st, p = st.player, m = st.echoMark;
    if (!m || dist(p, m) > 34 || foe.action.kind === 'attack') return null;
    return keys({ ...this.go(m.x, m.z, st.stamina > 25), interact: st.tick % 6 === 0 && dist(p, m) < 1.9 });
  }
  /** Ticks into an attack at which it will press dodge, decided once per attack. */
  private dodgeTime(a: Actor): number {
    if (this.plan?.action === a.action) return this.plan.at;
    const m = a.action.move!, { react, jitter, blunder } = this.skill;
    let at = m.windup - .12 + (this.rng.next() + this.rng.next() - 1) * jitter * 2;
    if (this.rng.chance(blunder)) at += this.rng.chance(.5) ? .22 : -.4;
    this.plan = { action: a.action, at: Math.max(react, at) };
    return this.plan.at;
  }
  /** Hazards are misjudged as often as blows are, decided once for each. */
  private slip(h: Hazard): number {
    let e = this.misread.get(h.id);
    if (e === undefined) {
      if (this.misread.size > 200) this.misread.clear();
      e = (this.rng.next() + this.rng.next() - 1) * this.skill.jitter * 2;
      if (this.rng.chance(this.skill.blunder)) e += this.rng.chance(.5) ? .2 : -.2;
      this.misread.set(h.id, e);
    }
    return e;
  }
  private danger(): Keys | null {
    const st = this.st, p = st.player;
    for (const h of st.hazards) { const k = this.avoid(h); if (k) return k; }
    for (const a of st.actors) {
      const { kind, t, move } = a.action;
      if (!alive(a) || kind !== 'attack' || !move || !move.dmg || t >= move.windup + move.active) continue;
      const gap = dist(a, p) - p.radius;
      if (gap > move.range + move.lunge + .4 || bearing(a, p) > move.arc / 2 + .5) continue;
      const at = this.dodgeTime(a);
      if (t >= at && t < at + .1) return { ...toward(p, a, (move.anim === 'charge' || move.anim === 'leap' || move.anim === 'overhead' || move.anim === 'thrust' ? 1.35 : .9) * this.side), dodge: true };
    }
    return null;
  }
  private avoid(h: Hazard): Keys | null {
    const p = this.st.player, d = dist(h, p);
    if (!h.hostile || d > 24) return null;
    const slip = this.slip(h);
    if (h.kind === 'shockwave') {
      const eta = (d - h.radius * Math.max(0, h.t) / h.life) / (h.radius / h.life);
      return d < h.radius + .5 && eta > 0 && eta < .13 + slip && p.action.kind !== 'dodge' ? { ...toward(p, h), dodge: true } : null;
    }
    if (h.kind === 'bolt' || h.kind === 'arrow') {
      if (h.t < 0) return null;
      const v = norm(h.vx, h.vz), closing = ((p.x - h.x) * h.vx + (p.z - h.z) * h.vz) / (d * v || 1);
      return closing > .9 && d / v < .16 + slip ? { mx: -h.vz / v * this.side, mz: h.vx / v * this.side, dodge: true } : null;
    }
    if (d > h.radius + .6) return null;
    if (h.t > -.1 - slip) return d < h.radius + .3 ? { ...toward(h, p), dodge: true } : null;
    return h.delay + h.t > this.skill.react + Math.abs(slip) * 2 ? { ...toward(h, d > .1 ? p : { x: h.x + this.side, z: h.z }), sprint: true } : null;
  }

  private think(foe: Actor): Keys {
    const st = this.st, p = st.player, act = p.action, gap = dist(p, foe) - foe.radius, weapon = WEAPONS[p.weapon ?? 'espada'], light = weapon.light[0];
    if ((this.sideT -= 1 / 60) <= 0) { this.side = this.rng.chance(.5) ? 1 : -1; this.sideT = this.rng.range(1.5, 4); }
    const danger = this.danger();
    if (danger) return danger;
    const f = foe.action, broken = f.kind === 'broken' || f.kind === 'parried', spent = f.kind === 'attack' && f.move !== null && f.t > f.move.windup + f.move.active;
    const left = f.dur - f.t, resting = f.kind === 'idle' || f.kind === 'move' || f.kind === 'stagger';
    if (f !== this.opening) {
      this.opening = f;
      if (!resting) { this.hits = 0; this.dare = Math.max(0, Math.round(this.skill.greed + this.rng.range(-1.2, 1.2))); }
    }

    // Drink when hurt and the foe has just spent itself or stands far off.
    const hurt = p.hp < p.maxHp * this.skill.caution, calm = !st.actors.some(a => alive(a) && a.aggro && a.action.kind === 'attack' && !(a.action.t > (a.action.move?.windup ?? 0) + (a.action.move?.active ?? 0)));
    if (hurt && st.progress.flasks > 0 && calm && ((spent && left > .6) || gap > 5.5 || broken || (resting && gap > 3.5))) return { heal: true, ...toward(p, foe, Math.PI) };
    if (hurt && st.progress.flasks > 0 && gap < 6 && !spent) return { ...toward(p, foe, Math.PI - .5 * this.side), sprint: st.stamina > 30 };

    const reach = light.range + light.lunge * .5 - .15, allowed = broken ? 6 : this.dare, tired = st.stamina < light.stamina + 18;
    const open = broken || (spent && left > light.windup + .1) || (resting && this.hits < allowed && this.holdBack <= 0);
    this.holdBack = Math.max(0, this.holdBack - 1 / 60);
    if (open && !tired && this.hits < allowed) {
      if (gap > reach) return { ...toward(p, foe), sprint: gap > 4.5 && st.stamina > 50 };
      if (act.kind === 'attack' && act.move && act.t < act.move.windup + act.move.active) return {};
      if (bearing(p, foe) > .7) return toward(p, foe);
      if (st.tick % 4 === 0) {
        this.hits++;
        if (this.hits >= allowed) this.holdBack = this.rng.range(.8, 1.6);
        return { light: true };
      }
      return {};
    }
    // Between openings: keep just outside the usual reach, circling.
    if (this.holdBack <= 0 && resting) this.hits = 0;
    const keep = foe.radius > .8 ? 4.4 : 3.2;
    if (gap > keep + 1) return toward(p, foe, .2 * this.side);
    return toward(p, foe, (gap < keep - .6 ? 2.3 : 1.5) * this.side);
  }
  /** The foe worth dealing with first, or null when nobody is after the player. */
  threat(range = 16): Actor | null {
    const st = this.st, p = st.player, walls = barriersFor(st.closedGates);
    return st.actors.filter(a => alive(a) && a.aggro && dist(a, p) < range && sees(a.x, a.z, p.x, p.z, walls)).sort((a, b) => dist(a, p) - dist(b, p))[0] ?? null;
  }
}
