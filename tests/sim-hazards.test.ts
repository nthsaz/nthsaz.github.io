import { describe, expect, test } from 'vitest';
import type { AttackMove, HazardKind } from '../src/shared/types';
import { floorAt } from '../src/shared/world';
import { cast, waveFront } from '../src/sim/hazards';
import { dist } from '../src/sim/math';
import { alone, foe, of, run } from '../src/sim/testkit/kit';
import type { Keys, Rig } from '../src/sim/testkit/kit';

type Spawn = NonNullable<AttackMove['spawn']>;
const lay = (r: Rig, x: number, z: number, sp: Partial<Spawn> & { kind: HazardKind; pattern: Spawn['pattern'] }) => {
  const f = foe(r, 'penitente', x, z);
  cast(r.sim, f.a, { count: 1, radius: 1.5, delay: .8, dmg: 20, ...sp }, r.sim.state.player, new Set(), true);
  return f;
};
/** The caster stands `away` metres north of the player, clear of the bell in the middle of the yard. */
const hurtBy = (sp: Parameters<typeof lay>[3], away: number, keys: Keys | ((t: number) => Keys) = {}, seconds = 3) => {
  const r = alone(5, 9, 0);
  lay(r, 5, 9 - away, sp);
  const e = run(r, seconds, keys);
  return { r, e, hits: of(e, 'hit').length, lost: r.sim.state.player.maxHp - r.sim.state.player.hp };
};

describe('telegraph', () => {
  test('counts from -delay to 0, does nothing before that, then lives and goes away', () => {
    const r = alone(0, 9, 0), st = r.sim.state;
    lay(r, 0, 4, { kind: 'pillar', pattern: 'target' });
    expect(st.hazards[0]).toMatchObject({ kind: 'pillar', x: 0, z: 9, t: -.8, delay: .8, dmg: 20, hostile: true });
    expect(of(run(r, .75), 'hazardLive').length).toBe(0);
    expect(st.player.hp).toBe(st.player.maxHp);
    const e = run(r, .1);
    expect(of(e, 'hazardLive')[0]).toMatchObject({ kind: 'pillar', x: 0, z: 9, radius: 1.5 });
    expect(of(e, 'hit').length).toBe(1);
    run(r, 1);
    expect(st.hazards.length).toBe(0);
    expect(st.player.hp).toBe(st.player.maxHp - 20);
  });
  test('walking out in time is enough', () => {
    expect(hurtBy({ kind: 'pillar', pattern: 'target' }, 5, { mx: 1 }).hits).toBe(0);
    expect(hurtBy({ kind: 'gravehand', pattern: 'target' }, 5, { mx: 1 }).hits).toBe(0);
    expect(hurtBy({ kind: 'gravehand', pattern: 'target' }, 5).hits).toBe(1);
  });
  test('a roll through the eruption is safe', () => {
    expect(hurtBy({ kind: 'pillar', pattern: 'target', radius: 4 }, 5, t => ({ dodge: Math.abs(t - .7) < .009 })).hits).toBe(0);
  });
});

describe('patterns', () => {
  const layout = (sp: Parameters<typeof lay>[3], at: [number, number] = [0, 3]) => { const r = alone(0, 9, 0), f = lay(r, ...at, sp); return { hs: r.sim.state.hazards, f, p: r.sim.state.player }; };
  test('ring: evenly around the caster, at the distance of the target', () => {
    const { hs, f, p } = layout({ kind: 'pillar', pattern: 'ring', count: 9, radius: 1.7 });
    expect(hs.length).toBe(9);
    for (const h of hs) expect(dist(h, f.a)).toBeCloseTo(6, 5);
    expect(Math.min(...hs.map(h => dist(h, p)))).toBeLessThan(.01);
  });
  test('target: one underfoot, the others around without piling up, rising in sequence', () => {
    const { hs, p } = layout({ kind: 'gravehand', pattern: 'target', count: 6 });
    expect(hs.length).toBe(6);
    expect(dist(hs[0], p)).toBeCloseTo(0, 5);
    for (const a of hs) for (const b of hs) if (a !== b) expect(dist(a, b)).toBeGreaterThan(a.radius * 1.5);
    expect(hs.map(h => h.t)).toEqual([...hs.map(h => h.t)].sort((a, b) => b - a));
  });
  test('line: marches away from the caster where it faces', () => {
    const { hs } = layout({ kind: 'pillar', pattern: 'line', count: 5, radius: 1 });
    expect(hs.length).toBe(5);
    for (const h of hs) expect(h.x).toBeCloseTo(0, 5);
    expect(hs.map(h => h.z)).toEqual([...hs.map(h => h.z)].sort((a, b) => a - b));
    expect(hs[4].delay).toBeGreaterThan(hs[0].delay);
  });
  test('nothing is laid where there is no floor', () => {
    const r = alone(17.4, 17.4, 0);
    lay(r, 14, 14, { kind: 'pillar', pattern: 'target', count: 12, radius: 1.8 });
    expect(r.sim.state.hazards.length).toBeLessThan(12);
    for (const h of r.sim.state.hazards) expect(floorAt(h.x, h.z)).toBeTruthy();
  });
});

describe('shockwave', () => {
  const wave = { kind: 'shockwave', pattern: 'self', radius: 7, delay: 0 } as const;
  test('its front travels outwards and strikes once when it arrives', () => {
    const r = alone(0, 9, 0);
    lay(r, 0, 4, wave);
    const h = r.sim.state.hazards[0];
    let at = 0;
    run(r, 1, () => { if (!at && r.sim.state.player.hp < r.sim.state.player.maxHp) at = waveFront(h); return {}; });
    expect(at).toBeGreaterThan(4);
    expect(at).toBeLessThan(5.5);
    expect(r.sim.state.player.hp).toBe(r.sim.state.player.maxHp - 20);
  });
  test('ends at its radius and can be rolled through', () => {
    expect(hurtBy(wave, 8).hits).toBe(0);
    expect(hurtBy(wave, 5).hits).toBe(1);
    expect(hurtBy(wave, 5, t => (Math.abs(t - .28) < .009 ? { dodge: true, mz: -1 } : {})).hits).toBe(0);
  });
});

describe('projectiles', () => {
  const arrow = { kind: 'arrow', pattern: 'bolt', radius: .35, delay: 0 } as const, bolts = { kind: 'bolt', pattern: 'bolt', count: 3, radius: .5, delay: 0 } as const;
  test('an arrow flies straight at the target; stepping aside avoids it', () => {
    const { r, hits } = hurtBy(arrow, 11);
    expect(hits).toBe(1);
    expect(r.sim.state.hazards.length).toBe(0);
    expect(hurtBy(arrow, 11, { mx: 1 }).hits).toBe(0);
  });
  test('bolts leave one after another and bend towards whoever stands still', () => {
    const r = alone(5, 9, 0);
    lay(r, 5, -4, bolts);
    expect(r.sim.state.hazards.map(h => h.t < 0)).toEqual([false, true, true]);
    const e = run(r, 3);
    expect(of(e, 'hazardLive').length).toBe(3);
    expect(of(e, 'hit').length).toBe(3);
  });
  test('a guard stops them from the front, not from behind', () => {
    const lost = (yaw: number) => { const r = alone(5, 9, yaw); lay(r, 5, -2, arrow); run(r, 1.5, { block: true }); return r.sim.state.player.maxHp - r.sim.state.player.hp; };
    expect(lost(0)).toBe(6);
    expect(lost(Math.PI)).toBe(20);
  });
  test('scenery stops them', () => {
    // A pillar of the nave stands between the two.
    const r = alone(9.5, -170, 0);
    lay(r, 9.5, -188, arrow);
    expect(of(run(r, 2), 'hit').length).toBe(0);
  });
  test('friendly ones hit foes and never the player', () => {
    const r = alone(0, 9, 0), f = foe(r, 'penitente', 0, 7);
    cast(r.sim, r.sim.state.player, { kind: 'shockwave', pattern: 'self', count: 1, radius: 4, delay: 0, dmg: 15 }, f.a, new Set(), false);
    run(r, 1);
    expect(f.a.hp).toBe(f.a.maxHp - 15);
    expect(r.sim.state.player.hp).toBe(r.sim.state.player.maxHp);
  });
});
