import { describe, expect, test } from 'vitest';
import { ARMORS, levelCost, maxHpFor, upgradeCost, WEAPONS } from '../src/shared/content';
import type { Command, WeaponId } from '../src/shared/types';
import { BELLS, GATES, LEVERS, PICKUPS, SPAWNS } from '../src/shared/world';
import { die, respawn, rest } from '../src/sim/flow';
import { createGame } from '../src/sim/index';
import { wrap } from '../src/sim/math';
import { DT } from '../src/sim/tuning';
import { alone, foe, keys, of, order, rig, run, tap, until } from '../src/sim/testkit/kit';
import type { Rig } from '../src/sim/testkit/kit';

const p = (r: Rig) => r.sim.state.progress;
const at = (r: Rig, x: number, z: number) => { r.sim.state.player.x = x; r.sim.state.player.z = z; run(r, 1 / 60); };
const use = (r: Rig) => tap(r, { interact: true }, .05);
/** Sitting at the first bell, with money. */
const resting = (souls = 0, bronze = 0) => { const r = alone(0, 1.7, 0); p(r).souls = souls; p(r).bronze = bronze; use(r); use(r); return r; };

describe('a new game', () => {
  test('starts with the pilgrim gear at the churchyard', () => {
    const { state: s } = createGame();
    expect(s.progress).toMatchObject({
      level: 1, souls: 0, bronze: 0, flasks: 3, maxFlasks: 3, weapons: { espada: 0 }, shields: ['broquel'], armors: ['trapos'],
      equip: { right: ['espada', null], rightIdx: 0, shield: 'broquel', armor: 'trapos', charms: [null, null] }, bells: [], bossesDead: [], deaths: 0, won: false,
    });
    expect(s).toMatchObject({ mode: 'playing', area: 'adro', boss: null, lockId: null, echoMark: null });
    expect(s.player).toMatchObject({ kind: 'player', x: 0, z: 9, hp: 340, maxHp: 340, weapon: 'espada', shield: 'broquel', armor: 'trapos' });
    expect(s.actors.length).toBe(SPAWNS.length + 3);
    expect(s.pickups.length).toBe(PICKUPS.length);
    expect(s.closedGates.slice().sort()).toEqual(GATES.map(g => g.id).sort());
    expect(new Set([s.player.id, ...s.actors.map(a => a.id)]).size).toBe(s.actors.length + 1);
  });
  test('names each area on entering it', () => {
    const r = rig();
    expect(of(run(r, .1), 'areaEnter').map(e => e.name)).toEqual(['Adro do Silêncio']);
    const q = alone(0, -17.5, 0);
    run(q, .1);
    expect(of(run(q, 1, { mz: -1 }), 'areaEnter').map(e => e.name)).toEqual(['Necrópole Alagada']);
    expect(q.sim.state.area).toBe('necropole');
  });
});

describe('things to use', () => {
  test('pickups: prompt in Portuguese, taken once, first spare weapon goes to the free hand', () => {
    const r = alone();
    at(r, 11, 11.8);
    expect(r.sim.state.prompt).toEqual({ kind: 'pickup', text: 'Pegar Lâmina da Vigília' });
    expect(of(use(r), 'pickup').map(e => e.item)).toEqual([{ type: 'weapon', id: 'lamina' }]);
    expect(p(r).weapons).toEqual({ espada: 0, lamina: 0 });
    expect(p(r).equip.right).toEqual(['espada', 'lamina']);
    expect(p(r).taken).toEqual(['p_lamina']);
    expect(r.sim.state.pickups.some(i => i.id === 'p_lamina')).toBe(false);
    expect(r.sim.state.prompt).toBeNull();
    tap(r, { swapWeapon: true });
    expect(r.sim.state.player.weapon).toBe('lamina');
  });
  test('flasks and bronze add up', () => {
    const r = alone();
    for (const id of ['p_fr1', 'p_br1']) { const i = PICKUPS.find(q => q.id === id)!; at(r, i.x, i.z + .9); use(r); }
    expect(p(r)).toMatchObject({ maxFlasks: 4, flasks: 4, bronze: 2 });
  });
  test('the lever opens the portcullis for good', () => {
    const r = alone();
    at(r, 0, -198.8);
    expect(r.sim.state.prompt).toMatchObject({ kind: 'gate' });
    expect(of(use(r), 'uiDenied').length).toBe(1);
    at(r, LEVERS[0].x + 1.2, LEVERS[0].z);
    expect(r.sim.state.prompt).toEqual({ kind: 'lever', text: 'Puxar a alavanca' });
    expect(of(use(r), 'leverPulled').length).toBe(1);
    expect(r.sim.state.closedGates).not.toContain('grade');
    expect(r.sim.state.prompt).toBeNull();
    at(r, 0, -199);
    run(r, 1, { mz: -1 });
    expect(r.sim.state.player.z).toBeLessThan(-201);
  });
  test('nothing can be used in the middle of a swing, but an early press is kept', () => {
    const r = alone();
    at(r, 11, 11.8);
    tap(r, { light: true }, .1);
    tap(r, { interact: true });
    expect(p(r).taken).toEqual([]);
    run(r, .2);
    tap(r, { interact: true }, .25);
    expect(p(r).taken).toEqual(['p_lamina']);
  });
});

describe('bells', () => {
  test('first light it, then rest: everything refills and the fallen rise', () => {
    const r = rig(), s = r.sim.state;
    at(r, 0, 1.7);
    expect(s.prompt).toEqual({ kind: 'bell', text: 'Tocar o Sino do Adro' });
    expect(of(use(r), 'bellLit').map(e => e.name)).toEqual(['Sino do Adro']);
    expect(p(r).bells).toEqual(['adro']);
    expect(s.prompt).toEqual({ kind: 'bell', text: 'Descansar no Sino do Adro' });
    s.actors[0].hp = 0; run(r, 5);
    expect(s.actors.length).toBe(SPAWNS.length + 2);
    s.player.hp = 5; p(r).flasks = 0; s.stamina = 3;
    expect(of(use(r), 'rest').map(e => e.name)).toEqual(['Sino do Adro']);
    expect(s.mode).toBe('resting');
    expect(s.player).toMatchObject({ speed: 0, action: { kind: 'rest' } });
    expect(s.player.hp).toBe(s.player.maxHp);
    expect(p(r).flasks).toBe(3);
    expect(s.actors.length).toBe(SPAWNS.length + 3);
  });
  test('resting freezes the world until the player gets up', () => {
    const r = resting(), f = foe(r, 'penitente', 0, 4, { awake: true }), x = r.sim.state.player.z;
    run(r, 3, { mz: 1, light: true });
    expect(r.sim.state.player.z).toBe(x);
    expect(f.a.z).toBe(4);
    expect(r.sim.state.player.hp).toBe(r.sim.state.player.maxHp);
    expect(r.game.command({ type: 'leaveBell' })).toBe(true);
    expect(r.game.command({ type: 'leaveBell' })).toBe(false);
    expect(r.sim.state.mode).toBe('playing');
    run(r, 2.5);
    expect(r.sim.state.player.hp).toBeLessThan(r.sim.state.player.maxHp);
  });
  test('sitting down turns to the bell, quickly but not at once', () => {
    const r = alone(0, 1.7, Math.PI), a = r.sim.state.player;
    use(r); use(r);
    expect(r.sim.state.mode).toBe('resting');
    let snap = 0;
    run(r, .8, () => { snap = Math.max(snap, Math.abs(a.yaw - a.pyaw)); return {}; });
    expect(snap).toBeLessThan(.2);
    expect(Math.abs(wrap(a.yaw))).toBeLessThan(.01);
  });
  test('travel only between lit bells, only while resting', () => {
    const r = resting();
    expect(r.game.command({ type: 'travel', bell: 'nave' })).toBe(false);
    expect(r.game.command({ type: 'travel', bell: 'adro' })).toBe(false);
    p(r).bells.push('nave');
    expect(r.game.command({ type: 'travel', bell: 'nave' })).toBe(true);
    const nave = BELLS.find(b => b.id === 'nave')!, a = r.sim.state.player;
    expect(Math.hypot(a.x - nave.x, a.z - nave.z)).toBeLessThan(2.4);
    expect(a.px).toBe(a.x);
    expect(p(r).lastBell).toBe('nave');
    expect(r.sim.state.mode).toBe('playing');
    expect(of(run(r, 1 / 60), 'areaEnter').map(e => e.name)).toEqual(['Catedral Aberta']);
    expect(r.game.command({ type: 'travel', bell: 'adro' })).toBe(false);
  });
  test('levels cost souls and raise the bar at once', () => {
    const r = resting(levelCost(1) + levelCost(2) + 5);
    expect(r.game.command({ type: 'levelUp', stat: 'vigor' })).toBe(true);
    expect(r.game.command({ type: 'levelUp', stat: 'folego' })).toBe(true);
    expect(r.game.command({ type: 'levelUp', stat: 'forca' })).toBe(false);
    expect(p(r)).toMatchObject({ level: 3, souls: 5, stats: { vigor: 9, folego: 9, forca: 8, destreza: 8 } });
    expect(r.sim.state.player).toMatchObject({ hp: maxHpFor(p(r).stats), maxHp: maxHpFor(p(r).stats) });
    expect(r.sim.state.maxStamina).toBe(106);
    r.game.command({ type: 'leaveBell' });
    p(r).souls = 1e6;
    expect(r.game.command({ type: 'levelUp', stat: 'forca' })).toBe(false);
  });
  test('weapons can be upgraded five times, for souls and bronze', () => {
    const r = resting(1e5, 14);
    for (let i = 0; i < 4; i++) expect(r.game.command({ type: 'upgradeWeapon', id: 'espada' })).toBe(true);
    expect(p(r).bronze).toBe(4);
    expect(r.game.command({ type: 'upgradeWeapon', id: 'espada' })).toBe(false);
    p(r).bronze = 5;
    expect(r.game.command({ type: 'upgradeWeapon', id: 'espada' })).toBe(true);
    p(r).bronze = 99;
    expect(r.game.command({ type: 'upgradeWeapon', id: 'espada' })).toBe(false);
    expect(r.game.command({ type: 'upgradeWeapon', id: 'martelo' })).toBe(false);
    expect(p(r).weapons.espada).toBe(5);
    expect(1e5 - p(r).souls).toBe([0, 1, 2, 3, 4].reduce((s, l) => s + upgradeCost(l).souls, 0));
  });
});

describe('equipment', () => {
  const owner = () => { const r = alone(); p(r).weapons = { espada: 0, lamina: 0, lanca: 0 }; p(r).armors.push('cavaleiro'); p(r).shields.push('escudo_torre'); p(r).charms.push('dente', 'raiz'); return r; };
  const cmd = (r: Rig, c: Command) => r.game.command(c);
  test('what is equipped shows on the player', () => {
    const r = owner(), a = r.sim.state.player;
    expect(cmd(r, { type: 'equipArmor', id: 'cavaleiro' })).toBe(true);
    expect(cmd(r, { type: 'equipShield', id: 'escudo_torre' })).toBe(true);
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: 'lanca' })).toBe(true);
    expect(a).toMatchObject({ armor: 'cavaleiro', shield: 'escudo_torre', weapon: 'lanca', maxPoise: 42 });
    expect(cmd(r, { type: 'equipShield', id: null })).toBe(true);
    expect(a.shield).toBeNull();
  });
  test('one thing is never in two places', () => {
    const r = owner(), e = p(r).equip;
    expect(cmd(r, { type: 'equipWeapon', slot: 1, id: 'espada' })).toBe(false);
    expect(cmd(r, { type: 'equipWeapon', slot: 1, id: 'lamina' })).toBe(true);
    // Asking for the weapon of the other hand trades the two.
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: 'lamina' })).toBe(true);
    expect(e.right).toEqual(['lamina', 'espada']);
    expect(cmd(r, { type: 'equipCharm', slot: 0, id: 'dente' })).toBe(true);
    expect(cmd(r, { type: 'equipCharm', slot: 1, id: 'dente' })).toBe(false);
    expect(e.charms).toEqual(['dente', null]);
  });
  test('the hand is never left without a weapon', () => {
    const r = owner();
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: null })).toBe(false);
    cmd(r, { type: 'equipWeapon', slot: 1, id: 'lanca' });
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: null })).toBe(true);
    expect(r.sim.state.player.weapon).toBe('lanca');
    expect(of(tap(r, { swapWeapon: true }), 'uiDenied').length).toBe(1);
    expect(r.sim.state.player.weapon).toBe('lanca');
  });
  test('refuses what is not owned, and nonsense', () => {
    const r = alone();
    for (const c of [
      { type: 'equipWeapon', slot: 0, id: 'foice' }, { type: 'equipWeapon', slot: 2, id: 'espada' }, { type: 'equipWeapon', slot: 0, id: 'constructor' }, { type: 'equipShield', id: 'escudo_torre' },
      { type: 'equipArmor', id: 'sineiro' }, { type: 'equipArmor', id: null }, { type: 'equipCharm', slot: 0, id: 'dente' }, { type: 'dance' }, null,
    ] as unknown as Command[]) expect(cmd(r, c), JSON.stringify(c)).toBe(false);
    expect(p(r)).toMatchObject({ equip: { right: ['espada', null], shield: 'broquel', armor: 'trapos' } });
  });
  test('a change made in the middle of an action is kept, and worn as soon as the body is free', () => {
    const r = owner(), a = r.sim.state.player, free = () => a.action.kind === 'idle', bag = p(r).equip;
    tap(r, { light: true });
    const swing = a.action.move;
    expect(swing).not.toBeNull();
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: 'lamina' })).toBe(true); expect(cmd(r, { type: 'equipArmor', id: 'cavaleiro' })).toBe(true);
    expect(bag).toMatchObject({ right: ['lamina', null], armor: 'cavaleiro' });
    while (!free()) { expect(a).toMatchObject({ weapon: 'espada', armor: 'trapos' }); expect(a.action.move).toBe(swing); run(r, DT); }
    expect(a).toMatchObject({ weapon: 'lamina', armor: 'cavaleiro' });
    tap(r, { dodge: true });
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: 'espada' })).toBe(true); expect(a.weapon).toBe('lamina');
    until(r, free); expect(a.weapon).toBe('espada');
    order(r, foe(r, 'penitente', 0, 7.2), 'p1');
    until(r, () => a.action.kind === 'stagger');
    expect(cmd(r, { type: 'equipWeapon', slot: 0, id: 'lanca' })).toBe(true); expect(a.weapon).toBe('espada');
    until(r, free); expect(a.weapon).toBe('lanca');
  });
  test('a change made just before falling or sitting down is not lost', () => {
    for (const end of ['falling', 'sitting down']) {
      const r = owner(), a = r.sim.state.player;
      tap(r, { light: true }); cmd(r, { type: 'equipWeapon', slot: 0, id: 'lamina' }); cmd(r, { type: 'equipArmor', id: 'cavaleiro' }); expect(a.weapon).toBe('espada');
      if (end === 'falling') { die(r.sim); run(r, 1); respawn(r.sim); } else rest(r.sim, BELLS[0]);
      expect(a, end).toMatchObject({ weapon: 'lamina', armor: 'cavaleiro' }); expect(a.maxPoise, end).toBe(ARMORS.cavaleiro.poise);
    }
  });
  test('the next blow of a chain already comes from the new weapon, from its first move', () => {
    const r = owner(), a = r.sim.state.player;
    tap(r, { light: true }); cmd(r, { type: 'equipWeapon', slot: 0, id: 'lamina' });
    until(r, () => { tap(r, { light: true }); return a.weapon === 'lamina'; });
    expect(a.action.move?.id).toBe(WEAPONS.lamina.light[0].id);
  });
  test('charms do what they say: damage and stamina', () => {
    const dmg = (charm: boolean) => { const r = owner(); if (charm) cmd(r, { type: 'equipCharm', slot: 0, id: 'dente' }); const f = foe(r, 'guardiao', 0, 7); tap(r, { light: true }, .5); return f.a.maxHp - f.a.hp; };
    expect(dmg(true) / dmg(false)).toBeCloseTo(1.12, 1);
    const back = (charm: boolean) => { const r = owner(); if (charm) cmd(r, { type: 'equipCharm', slot: 0, id: 'raiz' }); r.sim.state.stamina = 10; run(r, 1); return r.sim.state.stamina - 10; };
    expect(back(true) / back(false)).toBeCloseTo(1.2, 1);
  });
  test('every weapon in the game can be found', () => {
    const found = new Set<WeaponId>(['espada', 'foice', ...PICKUPS.flatMap(i => (i.item.type === 'weapon' ? [i.item.id] : []))]);
    expect([...found].sort()).toEqual(Object.keys(WEAPONS).sort());
  });
});

test('bad input reaches nothing', () => {
  const r = alone();
  r.game.step(keys({ mx: NaN, mz: Infinity, camYaw: NaN, lock: true }));
  run(r, .5, { mx: 1e9, mz: -1e9 });
  const a = r.sim.state.player;
  expect([a.x, a.z, a.yaw, a.speed].every(Number.isFinite)).toBe(true);
  expect(Math.hypot(a.x, a.z - 9)).toBeLessThan(2.3);
});
