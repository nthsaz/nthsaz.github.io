import { describe, expect, test } from 'vitest';
import { BOSSES } from '../src/shared/content';
import type { BossKind, GameEvent } from '../src/shared/types';
import { BELLS, BOSS_SPAWNS, FLOORS, GATES } from '../src/shared/world';
import { CHAINS } from '../src/sim/behavior';
import { movesOf } from '../src/sim/brain';
import { dist } from '../src/sim/math';
import { commitAt } from '../src/sim/swing';
import { FOE } from '../src/sim/tuning';
import { SENSIBLE, saveFor } from '../src/sim/testkit/duel';
import { of, order, rig, run, tap, until } from '../src/sim/testkit/kit';
import type { Rig } from '../src/sim/testkit/kit';

const KINDS: BossKind[] = ['coveiro', 'abadessa', 'rei_badalo'];
const bossOf = (r: Rig, k: BossKind) => r.sim.foes.find(f => f.boss === k)!;
const arena = (k: BossKind) => FLOORS.find(f => f.arena === k)!;
/** In front of the fog, then through it. */
function enter(k: BossKind, seed = 1) {
  const r = rig(saveFor(k, SENSIBLE[k]), seed);
  run(r, 1 / 60);
  const events = tap(r, { interact: true });
  events.push(...until(r, () => r.sim.state.boss !== null, {}, 4));
  return { r, f: bossOf(r, k), events };
}
const undying = (r: Rig) => { r.sim.state.player.hp = r.sim.state.player.maxHp; };

describe('the way in', () => {
  test('a boss sleeps, unseen and untouchable, until the fog is crossed', () => {
    const r = rig(saveFor('coveiro', SENSIBLE.coveiro)), f = bossOf(r, 'coveiro');
    run(r, 5, { mz: -1, light: true });
    expect(r.sim.state.player.z).toBeGreaterThan(-90);
    expect(r.sim.state.boss).toBeNull();
    expect(f.a).toMatchObject({ aggro: false, hp: BOSSES.coveiro.hp });
  });
  test.each(KINDS)('%s: the fog lets the player in, then holds until one of them falls', k => {
    const gate = GATES.find(g => g.kind === 'fog' && g.boss === k)!, r = rig(saveFor(k, SENSIBLE[k])), st = r.sim.state;
    run(r, 1 / 60);
    expect(st.prompt).toEqual({ kind: 'gate', text: 'Atravessar a névoa' });
    const e = tap(r, { interact: true });
    e.push(...until(r, () => st.boss !== null, {}, 4));
    expect(of(e, 'bossStart')).toEqual([{ type: 'bossStart', kind: k, name: BOSSES[k].name }]);
    expect(st.boss).toEqual({ id: bossOf(r, k).a.id, kind: k, name: BOSSES[k].name });
    expect(st.player.z).toBeLessThan(gate.z - 1);
    expect(st.closedGates).toContain(gate.id);
    run(r, 1.5, () => { undying(r); return { mz: 1, interact: true }; });
    expect(st.player.z).toBeLessThan(gate.z);
    expect(st.prompt).toBeNull();
  });
  test('it announces itself before attacking, and nothing hurts it meanwhile', () => {
    const { r, f } = enter('coveiro');
    expect(f.a.action.kind).toBe('intro');
    r.sim.state.player.z = f.a.z + 2.2; r.sim.state.player.x = f.a.x;
    const e = run(r, 1.6, (_, i) => ({ light: i % 5 === 0 }));
    expect(of(e, 'hit').length).toBe(0);
    expect(f.a.hp).toBe(f.a.maxHp);
  });
});

describe('the fight', () => {
  test.each(KINDS)('%s changes at half health, once, and only then uses its second set of moves', k => {
    const { r, f } = enter(k), second = new Set(BOSSES[k].phase2!.map(m => m.id)), before = new Set<string>(), after = new Set<string>(), p = r.sim.state.player;
    const watch = (into: Set<string>) => (t: number, i: number) => {
      undying(r);
      // What a boss does to somebody who hides behind a pillar is its own matter: see the walls in sim-combat.
      if (f.a.action.kind === 'attack' && f.hiding <= FOE.patience) into.add(f.a.action.move!.id);
      // Wander in and out, so that every distance comes up.
      const away = Math.sin(t / 5) > 0 ? 1 : -1, dx = f.a.x - p.x, dz = f.a.z - p.z, d = Math.hypot(dx, dz) || 1;
      return { mx: -dx / d * away + dz / d * .5, mz: -dz / d * away - dx / d * .5, sprint: i % 300 < 60 };
    };
    run(r, 60, watch(before));
    expect([...before].sort()).toEqual(BOSSES[k].moves.map(m => m.id).sort());
    expect(f.a.phase).toBe(1);
    f.a.hp = f.a.maxHp / 2;
    const e = until(r, () => f.a.phase === 2, () => { undying(r); return {}; }, 4);
    expect(of(e, 'bossPhase')).toEqual([{ type: 'bossPhase', kind: k, name: BOSSES[k].name }]);
    expect(f.a.action.kind).toBe('intro');
    const more = run(r, 90, watch(after));
    expect(of(more, 'bossPhase').length).toBe(0);
    for (const id of second) expect(after, `${k} ${id}`).toContain(id);
  });
  test('strings: a chained move cuts the recovery of the one before', () => {
    const { r, f } = enter('coveiro');
    let shortest = 9, chained = 0, prev = f.a.action, prevT = 0;
    run(r, 60, () => {
      undying(r);
      const a = f.a.action;
      if (a !== prev) {
        if (prev.move && a.move && CHAINS[prev.move.id]?.some(c => c.to === a.move!.id)) { chained++; shortest = Math.min(shortest, (prevT - prev.move.windup - prev.move.active) / prev.move.recovery); }
        prev = a;
      }
      prevT = a.t;
      return {};
    });
    expect(chained).toBeGreaterThan(3);
    expect(shortest).toBeGreaterThan(.3);
    expect(shortest).toBeLessThan(.6);
  });
  test('every chain leads to a move the boss has in that phase', () => {
    for (const k of KINDS) {
      const { f } = enter(k), one = movesOf(f).map(m => m.id);
      f.a.phase = 2;
      const both = movesOf(f).map(m => m.id);
      for (const id of both) for (const c of CHAINS[id] ?? []) { expect(both).toContain(c.to); if (c.p1 && one.includes(id)) expect(one).toContain(c.to); }
    }
  });
  test('every blow commits before it lands', () => {
    for (const k of KINDS) for (const m of [...BOSSES[k].moves, ...BOSSES[k].phase2!]) expect(m.windup - commitAt(m), m.id).toBeGreaterThanOrEqual(.15);
  });
  test.each([['coveiro', 'c5', 'gravehand', 6], ['coveiro', 'c6', 'shockwave', 1], ['abadessa', 'b4', 'bolt', 3], ['abadessa', 'b5', 'pillar', 9], ['rei_badalo', 'k5', 'shockwave', 1], ['rei_badalo', 'k6', 'pillar', 12], ['rei_badalo', 'k8', 'shockwave', 1]] as const)('%s %s calls its %s', (k, id, kind, n) => {
    const { r, f } = enter(k);
    until(r, () => f.a.action.kind !== 'intro', {}, 4);
    r.sim.state.player.x = 0; r.sim.state.player.z = f.a.z + 6; f.a.phase = 2;
    order(r, f, id);
    until(r, () => r.sim.state.hazards.length > 0, () => { undying(r); return {}; }, 3);
    expect(r.sim.state.hazards.every(h => h.kind === kind && h.hostile)).toBe(true);
    expect(r.sim.state.hazards.length).toBeGreaterThan(n * .6);
    expect(r.sim.state.hazards.length).toBeLessThanOrEqual(n);
  });
  test.each(KINDS)('%s never leaves its arena, wherever the player drags it', k => {
    const { r, f } = enter(k), a = arena(k), p = r.sim.state.player;
    f.a.hp = f.a.maxHp * .45;
    run(r, 60, t => { undying(r); return { mx: Math.cos(t * .7), mz: Math.sin(t * .9), sprint: true, dodge: p.speed < 1 }; });
    expect(f.a.x).toBeGreaterThan(a.x0); expect(f.a.x).toBeLessThan(a.x1);
    expect(f.a.z).toBeGreaterThan(a.z0); expect(f.a.z).toBeLessThan(a.z1);
    expect(p.z).toBeGreaterThan(a.z0); expect(p.z).toBeLessThan(a.z1);
  });
  test('greed is answered: each hit it takes shortens its next pause', () => {
    const { r, f } = enter('coveiro');
    until(r, () => f.a.action.kind !== 'intro', {}, 4);
    f.cd = 3;
    const p = r.sim.state.player;
    p.x = f.a.x; p.z = f.a.z + 2.6; p.yaw = 0;
    tap(r, { light: true }, .35);
    expect(f.cd).toBeLessThan(3 - .38);
  });
});

describe('the end of a fight', () => {
  const win = (k: BossKind) => { const { r, f } = enter(k); until(r, () => f.a.action.kind !== 'intro', {}, 4); const souls = r.sim.state.progress.souls; f.a.hp = 0; return { r, f, e: run(r, 1 / 60), souls }; };
  test.each(KINDS)('%s: reward, souls, open gates', k => {
    const { r, e, souls } = win(k), st = r.sim.state, reward = BOSSES[k].reward;
    expect(of(e, 'bossDead')).toEqual([{ type: 'bossDead', kind: k, name: BOSSES[k].name }]);
    expect(st.progress.souls - souls).toBe(BOSSES[k].souls);
    expect(st.progress.bossesDead).toContain(k);
    if (reward.weapon) expect(st.progress.weapons[reward.weapon]).toBe(0);
    if (reward.charm) expect(st.progress.charms).toContain(reward.charm);
    expect(st.boss).toBeNull();
    for (const g of GATES) if (g.boss === k) expect(st.closedGates).not.toContain(g.id);
    run(r, 5);
    expect(st.actors.some(a => a.kind === k)).toBe(false);
  });
  test('it does not come back, neither after resting nor after dying', () => {
    const { r } = win('coveiro'), st = r.sim.state;
    st.player.hp = 0; run(r, 1 / 60);
    r.game.command({ type: 'respawn' });
    expect(st.actors.some(a => a.kind === 'coveiro')).toBe(false);
    expect(st.actors.filter(a => a.kind === 'abadessa' || a.kind === 'rei_badalo').length).toBe(2);
  });
  test('after the last one the bell tolls, and the player may stay', () => {
    const { r } = win('rei_badalo'), st = r.sim.state;
    expect(st.mode).toBe('playing');
    expect(st.progress.won).toBe(false);
    const e = until(r, () => st.mode === 'victory', {}, 6);
    expect(st.progress.won).toBe(true);
    expect(of(e, 'victory').length).toBe(1);
    const z = st.player.z;
    run(r, .5, { mz: 1 });
    expect(st.player.z).toBeGreaterThan(z + 1);
    expect(r.game.command({ type: 'leaveBell' })).toBe(true);
    expect(st.mode).toBe('playing');
    expect(of(run(r, 10), 'victory').length).toBe(0);
    st.player.hp = 0; run(r, 1 / 60);
    expect(r.game.command({ type: 'respawn' })).toBe(true);
  });
  test('leaving between the last blow and the ending does not lose it, and it plays only once', () => {
    const { r } = win('rei_badalo');
    run(r, 1);
    const again = rig(r.game.serialize());
    expect(of(run(again, 3), 'victory').length).toBe(1);
    expect(again.sim.state.mode).toBe('victory');
    const unseen = rig(again.game.serialize()); // the game was closed before the ending was
    expect(of(run(unseen, 3), 'victory').length).toBe(1);
    expect(unseen.game.command({ type: 'leaveBell' })).toBe(true);
    const later = rig(unseen.game.serialize());
    expect(of(run(later, 6), 'victory').length).toBe(0);
    expect(later.sim.state).toMatchObject({ mode: 'playing', progress: { won: true } });
  });
  test('no stray button cuts the ending short; going back to a bell closes it too', () => {
    const { r } = win('rei_badalo'), st = r.sim.state;
    until(r, () => st.mode === 'victory', {}, 6);
    run(r, 8, (_, i) => ({ interact: i % 7 === 0, light: i % 11 === 0, dodge: i % 90 === 0, lock: i % 50 === 0 }));
    expect(st.mode).toBe('victory');
    expect(r.game.command({ type: 'respawn' })).toBe(true);
    expect(st.mode).toBe('playing');
  });
});

describe('losing, and the echo', () => {
  test('the boss starts over, and the mark waits inside where the player fell', () => {
    const { r, f } = enter('coveiro'), st = r.sim.state;
    until(r, () => f.a.action.kind !== 'intro', {}, 4);
    f.a.hp = 200; st.player.x = 6; st.player.z = -104; st.progress.souls = 900;
    run(r, 9, (_, i) => { undying(r); return { light: i % 180 === 0 || i % 180 === 30 }; });
    const at = { x: st.player.x, z: st.player.z };
    st.player.hp = 0; run(r, 1 / 60);
    expect(dist(st.echoMark!, at)).toBeLessThan(.2);
    expect(st.echoMark!.souls).toBe(900);
    expect(st.boss).toBeNull();
    r.game.command({ type: 'respawn' });
    const again = bossOf(r, 'coveiro');
    expect(again.a).toMatchObject({ hp: again.a.maxHp, phase: 1, aggro: false, x: BOSS_SPAWNS.coveiro.x, z: BOSS_SPAWNS.coveiro.z });
    expect(st.closedGates).toContain('nevoa1');
    // Back through the fog: the mark can be woken in the middle of the fight.
    st.player.x = 0; st.player.z = -88.9;
    run(r, 1 / 60); tap(r, { interact: true });
    until(r, () => st.boss !== null, {}, 4);
    st.player.x = at.x; st.player.z = at.z + 1;
    run(r, 1 / 60);
    expect(st.prompt?.kind).toBe('echo');
    const e: GameEvent[] = tap(r, { interact: true });
    expect(of(e, 'echoSummoned').length).toBe(1);
    const echo = st.actors.find(a => a.kind === 'echo')!;
    e.push(...run(r, 22, () => { undying(r); return {}; }));
    const dealt = of(e, 'hit').filter(h => h.sourceId === echo.id && h.targetId === again.a.id).reduce((s, h) => s + h.dmg, 0);
    // Worth having: a tenth of the boss or more, but it does not win the fight by itself.
    expect(dealt).toBeGreaterThan(again.a.maxHp * .08);
    expect(dealt).toBeLessThan(again.a.maxHp * .45);
  });
  test('bells stand outside the arenas, so nobody respawns into a fight', () => {
    for (const b of BELLS) for (const k of KINDS) expect(dist(b, BOSS_SPAWNS[k])).toBeGreaterThan(20);
  });
});
