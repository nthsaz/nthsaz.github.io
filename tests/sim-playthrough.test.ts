import { describe, expect, test } from 'vitest';
import { BELLS, BOSS_SPAWNS, PICKUPS } from '../src/shared/world';
import type { GameEvent } from '../src/shared/types';
import { createGame } from '../src/sim/index';
import { NEWCOMER } from '../src/sim/testkit/bot';
import { Explorer, SHORT, THOROUGH } from '../src/sim/testkit/explorer';
import { keys } from '../src/sim/testkit/kit';

// From here on nothing but the public interface: step, command, drainEvents, serialize.
describe('the whole game, from the first bell to the last toll', { timeout: 60_000 }, () => {
  test('a thorough player finds everything, grows on what the fights pay and finishes', () => {
    const g = createGame(undefined, 1), e = new Explorer(g, THOROUGH, { seed: 7 }), seen = new Map<string, number>(), areas: string[] = [];
    e.play(120, ev => ev.forEach((x: GameEvent) => { seen.set(x.type, (seen.get(x.type) ?? 0) + 1); if (x.type === 'areaEnter') areas.push(x.name); }));
    const { progress: p } = g.state;
    expect(p.won).toBe(true);
    expect(p.bossesDead).toEqual(['coveiro', 'abadessa', 'rei_badalo']);
    expect(p.levers).toEqual(['alavanca']);
    expect(p.bells.slice().sort()).toEqual(BELLS.map(b => b.id).sort());
    expect(p.taken.slice().sort()).toEqual(PICKUPS.map(i => i.id).sort());
    expect(p.maxFlasks).toBe(6);
    expect(Object.keys(p.weapons).length).toBe(6);
    expect(p.charms.slice().sort()).toEqual(['badalo', 'dente', 'raiz', 'vela']);
    expect(p.level).toBeGreaterThan(8);
    expect(p.weapons.espada).toBeGreaterThanOrEqual(2);
    expect([...new Set(areas)]).toEqual(['Adro do Silêncio', 'Necrópole Alagada', 'Catedral Aberta', 'O Campanário']);
    expect(seen.get('bossStart')).toBeGreaterThanOrEqual(3);
    expect(seen.get('bossPhase')).toBeGreaterThanOrEqual(3);
    // The ending comes, and the world is still there after it.
    for (let i = 0; i < 400 && g.state.mode !== 'victory'; i++) g.step(keys());
    expect(g.state.mode).toBe('victory');
    expect(g.command({ type: 'leaveBell' })).toBe(true);
    const z = g.state.player.z;
    for (let i = 0; i < 120; i++) g.step(keys({ mz: 1 }));
    expect(g.state.player.z).toBeGreaterThan(z + 3);
    const later = createGame(g.serialize());
    expect(later.state.progress).toEqual(p);
    expect(later.state.actors.some(a => a.kind in BOSS_SPAWNS)).toBe(false);
  });
  test.each([2, 3])('straight through the main path, seed %i', seed => {
    const g = createGame(undefined, seed), e = new Explorer(g, SHORT, { seed: seed * 5 });
    e.play(150);
    expect(g.state.progress).toMatchObject({ won: true, levers: ['alavanca'] });
  });
  test('a newcomer falls on the way, comes back for the echo and still gets there', () => {
    let deaths = 0, echoes = 0;
    for (const seed of [1, 2, 3]) {
      const g = createGame(undefined, seed), e = new Explorer(g, THOROUGH, { seed: seed * 7, skill: NEWCOMER });
      e.play(180, ev => { echoes += ev.filter(x => x.type === 'echoSummoned').length; });
      expect(g.state.progress.won, e.diary.map(d => `${d.at} ${d.what}`).join('; ')).toBe(true);
      deaths += g.state.progress.deaths;
    }
    expect(echoes).toBeLessThanOrEqual(deaths);
    if (deaths > 2) expect(echoes).toBeGreaterThan(0);
  });
  test('saving and loading at any moment does not get in the way', () => {
    let g = createGame(undefined, 4), e = new Explorer(g, THOROUGH, { seed: 28 });
    for (let part = 0; part < 200 && !g.state.progress.won; part++) {
      // Leaving in the middle of a boss fight starts that fight over, so these are played to their end.
      do e.play(.3); while (g.state.boss);
      if (g.state.progress.won) break;
      const text = g.serialize(), { souls, level } = g.state.progress;
      g = createGame(text);
      expect(g.state.progress).toMatchObject({ souls, level });
      e = new Explorer(g, THOROUGH, { seed: 29 + part });
    }
    expect(g.state.progress.won).toBe(true);
  });
});

test('a tick costs far less than a millisecond', () => {
  const g = createGame(undefined, 6), e = new Explorer(g, THOROUGH, { seed: 3 }), start = performance.now();
  e.play(3);
  expect((performance.now() - start) / g.state.tick).toBeLessThan(.4);
});
