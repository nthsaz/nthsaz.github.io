import { describe, expect, test } from 'vitest';
import { FLOORS, GATES, PROPS, SPAWNS, floorAt, groundY } from '../src/shared/world';
import { DISCS, WALLS, barriersFor, slide } from '../src/sim/collision';
import { dist, wrap } from '../src/sim/math';
import { steer } from '../src/sim/nav';
import { Rng } from '../src/sim/rng';
import { alone, foe, run, tap } from '../src/sim/testkit/kit';

const speedOver = (keys: Parameters<typeof run>[2], seconds = 1) => {
  const r = alone(0, 14, 0);
  run(r, .3, keys);
  const z = r.sim.state.player.z, x = r.sim.state.player.x;
  run(r, seconds, keys);
  return Math.hypot(r.sim.state.player.x - x, r.sim.state.player.z - z) / seconds;
};

describe('locomotion', () => {
  test('run, sprint, guard and half-stick speeds', () => {
    expect(speedOver({ mx: 1 })).toBeCloseTo(4.2, 1);
    expect(speedOver({ mx: 1, sprint: true })).toBeCloseTo(6.8, 1);
    expect(speedOver({ mx: 1, block: true })).toBeCloseTo(2, 1);
    expect(speedOver({ mx: .5 })).toBeCloseTo(2.1, 1);
    expect(speedOver({ mx: 3, mz: 4 }, .5)).toBeCloseTo(4.2, 1);
  });
  test('turns towards the stick at a finite rate and settles there', () => {
    const r = alone(0, 9, 0);
    run(r, 1 / 60, { mx: 1 });
    const first = Math.abs(r.sim.state.player.yaw);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(.5);
    run(r, .5, { mx: 1 });
    expect(wrap(r.sim.state.player.yaw + Math.PI / 2)).toBeCloseTo(0, 2);
    expect(r.sim.state.player.moveDir).toBeCloseTo(0, 1);
  });
  test('locked on, it keeps facing the target while strafing', () => {
    const r = alone(0, 12, 0), f = foe(r, 'penitente', 0, 5);
    tap(r, { lock: true });
    expect(r.sim.state.lockId).toBe(f.a.id);
    run(r, .6, { mx: 1 });
    const p = r.sim.state.player;
    expect(p.x).toBeGreaterThan(1.5);
    expect(Math.abs(wrap(Math.atan2(-(f.a.x - p.x), -(f.a.z - p.z)) - p.yaw))).toBeLessThan(.05);
    // Moving to its right: a quarter turn clockwise from where it looks.
    expect(p.moveDir).toBeLessThan(-1.2);
    expect(p.speed).toBeCloseTo(4.2, 1);
  });
  test('previous pose is the last tick, and yaw never jumps a full turn between the two', () => {
    const r = alone(0, 9, 3.1);
    let x = r.sim.state.player.x, z = r.sim.state.player.z;
    run(r, 4, t => {
      const p = r.sim.state.player;
      expect(Math.abs(p.yaw - p.pyaw)).toBeLessThan(1);
      if (t > 0) { expect(p.px).toBe(x); expect(p.pz).toBe(z); }
      x = p.x; z = p.z;
      return { mx: Math.sin(t * 3), mz: Math.cos(t * 3) };
    });
  });
  test('footsteps are reported while moving only', () => {
    const r = alone(0, 14, 0);
    expect(run(r, 2, { mx: 1 }).filter(e => e.type === 'step').length).toBeGreaterThanOrEqual(3);
    expect(run(r, 2).filter(e => e.type === 'step').length).toBe(0);
  });
  test('height follows the ramps', () => {
    const r = alone(0, -20, 0);
    run(r, 2, { mz: -1 });
    const p = r.sim.state.player;
    expect(p.y).toBeCloseTo(groundY(p.x, p.z), 6);
    expect(p.y).toBeLessThan(-.9);
  });
});

describe('walls, props and gates', () => {
  test('the outline of the floors is closed except where rooms meet', () => {
    for (const w of WALLS) {
      const x = (w.x0 + w.x1) / 2, z = (w.z0 + w.z1) / 2, e = .01;
      const sides = w.z0 === w.z1 ? [floorAt(x, z - e), floorAt(x, z + e)] : [floorAt(x - e, z), floorAt(x + e, z)];
      expect(sides.filter(Boolean).length, JSON.stringify(w)).toBe(1);
    }
  });
  test('walking into a wall at an angle slides along it', () => {
    const r = alone(10, -16, 0);
    run(r, 1.5, { mx: .7, mz: -.7 });
    const p = r.sim.state.player;
    expect(p.z).toBeCloseTo(-18 + p.radius, 1);
    expect(p.x).toBeGreaterThan(13);
  });
  test('props are solid and can be slid around', () => {
    const p = PROPS.find(q => q.kind === 'pillar')!, r = alone(p.x + .3, p.z + 4, 0);
    run(r, 2.5, { mz: -1 });
    const a = r.sim.state.player;
    expect(Math.hypot(a.x - p.x, a.z - p.z)).toBeGreaterThanOrEqual(p.r + a.radius - .02);
    expect(a.z).toBeLessThan(p.z);
  });
  test('closed gates stop everyone; opened ones do not', () => {
    const r = alone(0, -196, 0);
    run(r, 2, { mz: -1, sprint: true });
    expect(r.sim.state.player.z).toBeGreaterThan(-200);
    r.sim.state.progress.levers.push('alavanca');
    r.sim.barriers = barriersFor(['nevoa2']);
    run(r, 3, { mz: -1, sprint: true });
    expect(r.sim.state.player.z).toBeLessThan(-205);
    expect(r.sim.state.player.z).toBeGreaterThan(-212);
  });
  test('no speed gets a body through anything', () => {
    const rng = new Rng(5), shut = barriersFor(GATES.map(g => g.id)), broken: string[] = [];
    for (let i = 0; i < 20000; i++) {
      const f = FLOORS[Math.floor(rng.next() * FLOORS.length)], r = rng.range(.35, 1.35);
      const b = { x: rng.range(f.x0 + r, f.x1 - r), z: rng.range(f.z0 + r, f.z1 - r) };
      if (DISCS.some(d => Math.hypot(d.x - b.x, d.z - b.z) < d.r + r) || GATES.some(g => Math.abs(g.z - b.z) < r)) continue;
      const from = { ...b }, a = rng.range(0, 7), len = rng.range(.01, 6);
      slide(b, r, Math.cos(a) * len, Math.sin(a) * len, shut);
      const check = (what: string, ok: boolean) => { if (!ok) broken.push(`${what}: ${JSON.stringify({ from, a, len, r, to: b })}`); };
      check('floor', floorAt(b.x, b.z) !== null);
      for (const d of DISCS) check('prop', Math.hypot(d.x - b.x, d.z - b.z) > d.r + r - .02);
      for (const w of [...WALLS, ...shut]) check('wall', Math.hypot(b.x - Math.min(Math.max(b.x, w.x0), w.x1), b.z - Math.min(Math.max(b.z, w.z0), w.z1)) > r - .02);
      for (const g of GATES) if (Math.abs(from.x) < 4 && Math.abs(from.z - g.z) < 8) check('gate', Math.sign(b.z - g.z) === Math.sign(from.z - g.z));
    }
    expect(broken.slice(0, 5)).toEqual([]);
  });
  test('a path goes round props and corners from anywhere to anywhere', () => {
    const open: string[] = [], goals = [[37, -49], [-34, -181], [0, -300], [31, -303], [35, -180]];
    for (const [i, s] of SPAWNS.entries()) {
      const b = { x: s.x, z: s.z }, mem: { detour: 1 | -1 } = { detour: 1 }, [gx, gz] = goals[i % goals.length];
      let steps = 0;
      while (Math.hypot(b.x - gx, b.z - gz) > .8 && steps++ < 9000) {
        const d = steer(b, .5, gx, gz, mem, open, [])!;
        slide(b, .5, d.x * .07, d.z * .07, []);
      }
      expect(Math.hypot(b.x - gx, b.z - gz), `${s.kind} ${i} to ${gx},${gz}, stopped at ${b.x.toFixed(1)},${b.z.toFixed(1)}`).toBeLessThan(.8);
    }
  });
});

describe('bodies', () => {
  test('actors push apart; the light one gives way', () => {
    const r = alone(0, 9, 0), boss = foe(r, 'coveiro', 0, 7.5);
    run(r, .5);
    const p = r.sim.state.player;
    expect(Math.hypot(p.x - boss.a.x, p.z - boss.a.z)).toBeGreaterThanOrEqual(p.radius + boss.a.radius - .05);
    expect(Math.abs(boss.a.z - 7.5)).toBeLessThan(.1);
  });
  test('a roll that ends inside a big body is eased out, never thrown', () => {
    const r = alone(5, 9, 0), f = foe(r, 'coveiro', 5, 5.6), p = r.sim.state.player;
    let step = 0, near = Infinity;
    run(r, 1.4, (_, i) => { step = Math.max(step, dist(p, { x: p.px, z: p.pz })); near = Math.min(near, dist(p, f.a)); return { mz: i < 20 ? -1 : 0, dodge: i === 1 }; });
    expect(near).toBeLessThan(p.radius + f.a.radius - .2);
    expect(step).toBeLessThan(.3);
    expect(dist(p, f.a)).toBeGreaterThan(p.radius + f.a.radius - .01);
  });
  test('nobody walks through a foe', () => {
    const r = alone(0, 12, 0), f = foe(r, 'guardiao', 0, 6);
    run(r, 2, { mz: -1 });
    expect(r.sim.state.player.z).toBeGreaterThan(f.a.z);
  });
});
