import { describe, expect, test } from 'vitest';
import { WEAPONS, weaponDamage } from '../src/shared/content';
import { moveFor } from '../src/sim/echo';
import { dist } from '../src/sim/math';
import { ECHO } from '../src/sim/tuning';
import { alone, foe, of, run, tap, until } from '../src/sim/testkit/kit';
import type { Keys, Rig } from '../src/sim/testkit/kit';

/** Dies after living as told, and wakes the echo again, alone at the same place. */
function fall(r: Rig, life: (t: number, i: number) => Keys, seconds: number): void {
  run(r, seconds, life);
  r.sim.state.player.hp = 0;
  run(r, 1 / 60);
  r.game.command({ type: 'respawn' });
  for (const f of r.sim.foes) r.sim.slain.add(f.spawn);
  r.sim.foes.length = 0; r.sim.state.actors.length = 0;
}
function wakeEcho(r: Rig) {
  const m = r.sim.state.echoMark!, a = r.sim.state.player;
  a.x = m.x; a.z = m.z + 1.2;
  run(r, 1 / 60);
  const e = tap(r, { interact: true });
  return { echo: r.sim.state.actors.find(o => o.kind === 'echo')!, e };
}
const fighter = (_: number, i: number): Keys => ({ light: i % 30 === 0, dodge: i % 200 === 199, mx: Math.sin(i / 40) });

describe('the recording', () => {
  test('ten frames a second, the last twenty seconds, with moves and dodges', () => {
    const r = alone(5, 9, 0);
    run(r, 30, fighter);
    expect(r.sim.tape.frames.length).toBe(ECHO.frames);
    const f = r.sim.tape.frames;
    expect(f.filter(x => x.attack).length).toBeGreaterThan(10);
    expect(f.filter(x => x.dodge).length).toBeGreaterThan(1);
    expect(new Set(f.map(x => x.attack).filter(Boolean))).toEqual(new Set(['e1', 'e2', 'e3']));
  });
  test('its steps add up to the way really walked', () => {
    const r = alone(-8, 9, 0);
    run(r, 3, { mx: 1 });
    const f = r.sim.tape.frames, x = f.reduce((s, q) => s + q.dx, 0);
    expect(f.length).toBe(30);
    expect(x).toBeCloseTo(r.sim.state.player.x + 8, 1);
  });
  test('a move of another weapon becomes its counterpart', () => {
    expect(moveFor('espadao', 'e2').id).toBe('g2');
    expect(moveFor('martelo', 'e3').id).toBe('m1');
    expect(moveFor('lanca', 'gh').id).toBe('sh');
    expect(moveFor('foice', 'er').id).toBe('fr');
    expect(moveFor('espada', 'whatever').id).toBe('e1');
  });
});

describe('the mark', () => {
  test('gives the souls back and raises an echo with the weapon it fell with', () => {
    const r = alone(5, 9, 0);
    r.sim.state.progress.souls = 321;
    fall(r, fighter, 6);
    const { echo, e } = wakeEcho(r);
    expect(of(e, 'echoSummoned').length).toBe(1);
    expect(of(e, 'souls')[0].amount).toBe(321);
    expect(r.sim.state.progress.souls).toBe(321);
    expect(echo).toMatchObject({ kind: 'echo', weapon: 'espada', hp: ECHO.life });
    expect(echo.action.kind).toBe('intro');
    expect(r.sim.state.echoMark).toBeNull();
  });
  test('the prompt for it wins over anything else nearby', () => {
    const r = alone(11, 11.8, 0);
    fall(r, () => ({}), 1);
    r.sim.state.player.x = 11; r.sim.state.player.z = 11.8;
    run(r, 1 / 60);
    expect(r.sim.state.prompt?.kind).toBe('echo');
  });
});

describe('the echo in a fight', () => {
  const battle = (life: (t: number, i: number) => Keys, o: { charm?: boolean; away?: number; seconds?: number } = {}) => {
    const r = alone(5, 5, 0);
    fall(r, life, 12);
    if (o.charm) r.sim.state.progress.equip.charms[0] = 'badalo';
    const { echo } = wakeEcho(r), f = foe(r, 'guardiao', 5, r.sim.state.player.z - (o.away ?? 7));
    f.a.hp = f.a.maxHp = 1e6; f.a.poise = f.a.maxPoise = 1e6; f.a.aggro = true; f.mode = 'fight';
    const moves: string[] = [], seen = new Set<unknown>();
    let last = 0;
    const e = run(r, o.seconds ?? 21, t => {
      if (echo.action.kind === 'attack' && !seen.has(echo.action)) { seen.add(echo.action); moves.push(echo.action.move!.id); }
      if (echo.action.kind !== 'dead') last = t;
      return {};
    });
    const hits = of(e, 'hit').filter(h => h.sourceId === echo.id);
    return { r, echo, f, moves, hits, last, dealt: f.a.maxHp - f.a.hp };
  };
  test('repeats the recorded moves in their order, against a foe that was never there', () => {
    const { moves, hits } = battle((_, i) => ({ light: i % 40 === 0 && i % 360 < 100, heavy: i % 360 === 200 }));
    // e1 e2 e3 and a heavy, over and over: that is how this player fought.
    const text = moves.join(' ');
    expect(text).toContain('e1 e2 e3');
    expect(moves.filter(m => m === 'eh').length).toBeGreaterThanOrEqual(2);
    expect(hits.length).toBeGreaterThanOrEqual(moves.length * .7);
  });
  test('its blows are weaker than the player\'s own', () => {
    const { hits } = battle(fighter), own = weaponDamage('espada', 0, { vigor: 8, folego: 8, forca: 8, destreza: 8 });
    expect(hits[0].dmg).toBeLessThan(own * .6);
    expect(hits[0].dmg).toBeGreaterThan(own * .3);
  });
  test('goes and finds the foe, however far the fight has moved', () => {
    const { hits } = battle(fighter, { away: 16 });
    expect(hits.length).toBeGreaterThan(5);
  });
  test('without a single recorded attack it still fights', () => {
    const { hits, moves } = battle(t => ({ mx: Math.sin(t) }));
    expect(hits.length).toBeGreaterThan(5);
    expect(new Set(moves)).toEqual(new Set(['e1', 'e2', 'e3']));
    const still = battle(() => ({}));
    expect(still.hits.length).toBeGreaterThan(5);
  });
  test('lasts about twenty seconds; the bone clapper doubles that and adds half the damage', () => {
    const a = battle(fighter, { seconds: 30 }), b = battle(fighter, { seconds: 50, charm: true });
    expect(a.last).toBeGreaterThan(19);
    expect(a.last).toBeLessThan(22);
    expect(b.last / a.last).toBeCloseTo(2, 1);
    expect(b.hits[0].dmg / a.hits[0].dmg).toBeCloseTo(1.5, 1);
    expect(a.r.sim.state.actors.some(o => o.kind === 'echo')).toBe(false);
  });
  test('foes cannot hurt it, but some of their attention goes to it', () => {
    const r = alone(5, 5, 0);
    fall(r, fighter, 12);
    const { echo } = wakeEcho(r), boss = foe(r, 'coveiro', 5, r.sim.state.player.z - 5, { awake: true });
    boss.a.hp = boss.a.maxHp = 1e6;
    let onEcho = 0, swings = 0, last: unknown = null;
    const e = run(r, 19, () => {
      if (boss.a.action.kind === 'attack' && boss.a.action !== last) { last = boss.a.action; swings++; if (boss.onEcho) onEcho++; }
      r.sim.state.player.hp = r.sim.state.player.maxHp;
      return {};
    });
    expect(of(e, 'hit').some(h => h.targetId === echo.id)).toBe(false);
    expect(onEcho).toBeGreaterThan(0);
    expect(onEcho).toBeLessThan(swings);
  });
  test('follows the player when there is nobody to fight', () => {
    const r = alone(5, 9, 0);
    fall(r, fighter, 5);
    const { echo } = wakeEcho(r);
    run(r, 4, { mx: -1 });
    expect(dist(echo, r.sim.state.player)).toBeLessThan(4);
    until(r, () => echo.action.kind === 'dead', {}, 20);
  });
});

test('recorded weapons use their upgrade', () => {
  const r = alone(5, 5, 0);
  fall(r, fighter, 6);
  r.sim.state.progress.weapons.espada = 5;
  wakeEcho(r);
  expect(r.sim.echo!.power).toBeCloseTo(weaponDamage('espada', 5, r.sim.state.progress.stats) * ECHO.damage, 5);
  expect(WEAPONS.espada.light.length).toBe(3);
});
