import { describe, expect, test } from 'vitest';
import { ENEMIES } from '../src/shared/content';
import type { EnemyKind } from '../src/shared/types';
import { PROPS } from '../src/shared/world';
import { bearing, dist, wrap } from '../src/sim/math';
import { commitAt } from '../src/sim/swing';
import { FOE } from '../src/sim/tuning';
import { alone, foe, of, order, run, tap, until } from '../src/sim/testkit/kit';
import type { Keys, Rig } from '../src/sim/testkit/kit';

/** A foe standing idle, with its senses working. */
const idle = (r: Rig, kind: EnemyKind, x: number, z: number, yaw = Math.PI) => { const f = foe(r, kind, x, z, { yaw }); f.held = 0; return f; };

describe('noticing the player', () => {
  const noticed = (x: number, z: number, yaw: number, keys: Keys, seconds = 1, kind: EnemyKind = 'penitente') => { const r = alone(5, 9, 0), f = idle(r, kind, x, z, yaw); run(r, seconds, keys); return f.a.aggro; };
  test('by sight, in front and within reach of its eyes', () => {
    expect(noticed(5, 1, Math.PI, {})).toBe(true);
    expect(noticed(5, 1, 0, {})).toBe(false);
    expect(noticed(5, -7, Math.PI, {})).toBe(false);
    expect(noticed(5, -7, Math.PI, {}, 1, 'arqueiro')).toBe(true);
  });
  test('by noise from behind: running and swinging are heard, creeping is not', () => {
    expect(noticed(5, 4.8, 0, { mx: 1 }, .4)).toBe(true);
    expect(noticed(5, 4.8, 0, { mx: .4 }, 1)).toBe(false);
    expect(noticed(5, 2, 0, { light: true }, .5)).toBe(true);
  });
  test('never through a wall', () => {
    // The ossuary and the tomb field share a wall south of their opening.
    const r = alone(21, -40, -Math.PI / 2), f = idle(r, 'lanceiro', 24, -47, Math.PI / 2);
    run(r, 1, { light: true });
    expect(f.a.aggro).toBe(false);
  });
  test('a beat passes before it moves, and it warns whoever is beside it', () => {
    const r = alone(5, 9, 0), f = idle(r, 'penitente', 5, 1), friend = idle(r, 'penitente', 8, 0, 0);
    run(r, .2);
    expect(f.a.aggro).toBe(true);
    expect(f.a.z).toBe(1);
    run(r, 1.2);
    expect(f.a.z).toBeGreaterThan(1.3);
    expect(friend.a.aggro).toBe(true);
  });
  test('an unaware foe can be reached from behind and finished with one blow', () => {
    const r = alone(5, 9, 0), f = idle(r, 'penitente', 5, 3, 0);
    until(r, () => r.sim.state.prompt?.kind === 'riposte', { mz: -.45 }, 6);
    expect(f.a.aggro).toBe(false);
    tap(r, { light: true }, .6);
    expect(f.a.action.kind).toBe('dead');
  });
});

describe('chasing', () => {
  test('goes round what stands in between', () => {
    const tomb = PROPS.find(p => p.kind === 'mausoleum' && Math.abs(p.x) < 15 && p.z < -40)!, r = alone(tomb.x, tomb.z + tomb.r + 1.2, 0), f = foe(r, 'penitente', tomb.x, tomb.z - tomb.r - 1.5, { awake: true });
    f.cd = 9;
    until(r, () => dist(f.a, r.sim.state.player) < 3.6, {}, 9);
  });
  test('follows from one room into another', () => {
    const r = alone(28, -52, 0), f = foe(r, 'lanceiro', 12, -52, { awake: true });
    f.cd = 99;
    until(r, () => f.a.x > 22, {}, 9);
  });
  test('gives up far from home, walks back and recovers', () => {
    const r = alone(0, -40, 0), f = foe(r, 'penitente', 0, -46, { awake: true });
    f.cd = 99; f.a.hp = 50;
    run(r, 3, { mz: 1 });
    expect(dist(f.a, f.home)).toBeGreaterThan(3);
    r.sim.state.player.x = 0; r.sim.state.player.z = 14;
    until(r, () => f.mode === 'return', {}, 40);
    expect(f.a.aggro).toBe(false);
    until(r, () => f.mode === 'idle', {}, 40);
    expect(dist(f.a, f.home)).toBeLessThan(1);
    expect(f.a.hp).toBe(f.a.maxHp);
  });
});

describe('fighting', () => {
  test('waits at a distance, circling, instead of clinging', () => {
    const r = alone(5, 9, 0), f = foe(r, 'lanceiro', 5, 3, { awake: true });
    f.cd = 99;
    run(r, 2);
    const angles: number[] = [];
    run(r, 6, () => {
      const p = r.sim.state.player;
      expect(dist(f.a, p)).toBeGreaterThan(2.2);
      expect(dist(f.a, p)).toBeLessThan(6.5);
      expect(bearing(f.a, p)).toBeLessThan(.4);
      angles.push(Math.atan2(f.a.x - p.x, f.a.z - p.z));
      return {};
    });
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(.25);
  });
  test('picks the move for the distance: the lancer charges from afar and never at arm\'s length', () => {
    const picks = (z: number) => {
      const seen = new Set<string>();
      for (let s = 1; s <= 25; s++) {
        const r = alone(5, 9, 0, undefined, s), f = foe(r, 'lanceiro', 5, z, { awake: true });
        until(r, () => f.a.action.kind === 'attack', {}, 6);
        seen.add(f.a.action.move!.id);
      }
      return seen;
    };
    expect(picks(2.5)).toContain('n3');
    expect(picks(7.5)).not.toContain('n3');
  });
  test('a group takes turns: never more than two swings in the air, never two on the same beat', () => {
    const r = alone(5, 5, 0), st = r.sim.state, fs = [0, 1, 2, 3, 4].map(i => foe(r, i % 2 ? 'lanceiro' : 'penitente', 5 + Math.cos(i * 1.25) * 4, 5 + Math.sin(i * 1.25) * 4, { awake: true }));
    const starts: number[] = [], seen = new Set<unknown>();
    run(r, 40, t => {
      st.player.hp = st.player.maxHp;
      const busy = fs.filter(f => f.a.action.kind === 'attack' && f.a.action.t < f.a.action.move!.windup + f.a.action.move!.active);
      expect(busy.length).toBeLessThanOrEqual(2);
      for (const f of fs) if (f.a.action.kind === 'attack' && f.a.action.t === 0 && !seen.has(f.a.action)) { seen.add(f.a.action); starts.push(t); }
      return {};
    });
    expect(starts.length).toBeGreaterThan(12);
    const beats = starts.slice(1).map((t, i) => t - starts[i]);
    expect(beats.filter(b => b < .3).length).toBeLessThan(starts.length * .1);
  });
  test('an attack stops following well before it lands and goes where it was aimed', () => {
    const r = alone(5, 9, 0), f = foe(r, 'penitente', 5, 7), m = ENEMIES.penitente.moves[1];
    order(r, f, 'p2');
    run(r, commitAt(m) + 1 / 60);
    const yaw = f.a.yaw;
    r.sim.state.player.x += 2;
    const e = run(r, m.windup + m.active - commitAt(m));
    expect(Math.abs(wrap(f.a.yaw - yaw))).toBeLessThan(.15);
    expect(of(e, 'hit').length).toBe(0);
    for (const def of Object.values(ENEMIES)) for (const mv of def.moves) expect(mv.windup - commitAt(mv), mv.id).toBeGreaterThanOrEqual(.15);
  });
  test('a charge meets somebody who only runs away sideways, while a roll at the right time beats it', () => {
    const hits = (roll: boolean) => {
      const r = alone(-8, 9, 0), f = foe(r, 'lanceiro', -6, 1), at = Math.round((ENEMIES.lanceiro.moves[2].windup - .1) * 60);
      run(r, .5, { mx: 1 });
      order(r, f, 'n3');
      return of(run(r, 1.6, (_, i) => ({ mx: 1, dodge: roll && i === at })), 'hit').length;
    };
    expect(hits(false)).toBe(1);
    expect(hits(true)).toBe(0);
  });
  test('but whoever just stands there gets hit, by every kind', () => {
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const r = alone(5, 14, 0), f = foe(r, kind, 5, 4, { awake: true });
      until(r, () => r.sim.state.mode === 'dead', {}, 120);
      expect(f.a.hp, kind).toBe(f.a.maxHp);
    }
  });
  test('the archer keeps away, shoots what it sees and backs off when cornered', () => {
    const r = alone(5, 14, 0), f = foe(r, 'arqueiro', 5, 6, { awake: true });
    f.cd = 99;
    run(r, 3);
    expect(dist(f.a, r.sim.state.player)).toBeGreaterThan(7);
    f.cd = 0;
    until(r, () => r.sim.state.hazards.some(h => h.kind === 'arrow'), {}, 5);
    const h = r.sim.state.hazards[0], p = r.sim.state.player;
    expect(Math.abs(wrap(Math.atan2(-h.vx, -h.vz) - Math.atan2(-(p.x - h.x), -(p.z - h.z))))).toBeLessThan(.1);
  });
});

describe('falling', () => {
  test('souls at once, a body for four seconds, now and then a piece of bronze', () => {
    const r = alone(5, 9, 0), f = foe(r, 'penitente', 5, 7);
    f.a.hp = 1;
    const e = tap(r, { light: true }, .4);
    expect(of(e, 'death')).toMatchObject([{ actorId: f.a.id, kind: 'penitente' }]);
    expect(of(e, 'souls').map(s => s.amount)).toEqual([ENEMIES.penitente.souls]);
    run(r, FOE.corpse - .6);
    expect(r.sim.state.actors.length).toBe(1);
    run(r, 1);
    expect(r.sim.state.actors.length).toBe(0);
    const drops = (seed: number) => { const q = alone(0, 9, 0, undefined, seed); for (let i = 0; i < 100; i++) foe(q, i % 2 ? 'penitente' : 'guardiao', -15 + i % 10 * 3, -15 + Math.floor(i / 10) * 2.6).a.hp = 0; run(q, .1); return q.sim.state.progress.bronze; };
    expect(drops(1)).toBeGreaterThan(15);
    expect(drops(1)).toBeLessThan(60);
    expect(drops(1)).toBe(drops(1));
    expect(new Set([1, 2, 3, 4, 5].map(drops)).size).toBeGreaterThan(1);
  });
});
