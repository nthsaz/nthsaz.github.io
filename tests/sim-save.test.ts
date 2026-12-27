import { describe, expect, test } from 'vitest';
import type { Command, Game } from '../src/shared/types';
import { PICKUPS, floorAt } from '../src/shared/world';
import { startFight } from '../src/sim/bosses';
import { moveHero } from '../src/sim/flow';
import { createGame } from '../src/sim/index';
import { Rng } from '../src/sim/rng';
import { SENSIBLE, saveFor } from '../src/sim/testkit/duel';
import { keys, rig, run, tap, until } from '../src/sim/testkit/kit';
import type { Rig } from '../src/sim/testkit/kit';

/** Random but repeatable button mashing. */
function mash(g: Game, rng: Rng, ticks: number, each?: () => void): void {
  let mx = 0, mz = 0, sprint = false, block = false, heavyHeld = false;
  for (let i = 0; i < ticks; i++) {
    if (rng.chance(.04)) { const a = rng.range(0, 7), l = rng.chance(.2) ? 0 : rng.range(0, 1.2); mx = Math.cos(a) * l; mz = Math.sin(a) * l; }
    if (rng.chance(.02)) sprint = !sprint;
    if (rng.chance(.02)) block = rng.chance(.3);
    if (rng.chance(.05)) heavyHeld = !heavyHeld;
    const hit = (p: number) => rng.chance(p);
    g.step(keys({ mx, mz, sprint, block, heavyHeld, light: hit(.08), heavy: hit(.03), dodge: hit(.03), parry: hit(.02), heal: hit(.005), interact: hit(.05), lock: hit(.02), lockNext: hit(.01) ? 1 : hit(.01) ? -1 : 0, swapWeapon: hit(.01), twoHand: hit(.005), camYaw: rng.range(-4, 4) }));
    if (rng.chance(.02)) command(g, rng);
    each?.();
  }
}
function command(g: Game, rng: Rng): void {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng.next() * xs.length)], slot = pick([0, 1] as const), weapon = pick(['espada', 'lamina', 'lanca', 'martelo', null] as const);
  const all: Command[] = [
    { type: 'respawn' }, { type: 'leaveBell' }, { type: 'levelUp', stat: pick(['vigor', 'folego', 'forca', 'destreza'] as const) }, { type: 'upgradeWeapon', id: weapon ?? 'foice' }, { type: 'equipWeapon', slot, id: weapon },
    { type: 'equipShield', id: pick(['broquel', 'escudo_torre', null] as const) }, { type: 'equipArmor', id: pick(['trapos', 'peregrino', 'cavaleiro'] as const) }, { type: 'equipCharm', slot, id: pick(['raiz', 'dente', null] as const) }, { type: 'travel', bell: pick(['adro', 'tumulos', 'nave']) },
  ];
  g.command(pick(all));
}
const picture = (g: Game) => JSON.stringify({ ...g.state, events: g.drainEvents() });

describe('saving', () => {
  test('a save restores progress, place, mark and who has fallen', () => {
    const before = createGame(undefined, 3), p = before.state.progress;
    Object.assign(p, { souls: 77, bronze: 3, taken: ['p_lamina'], levers: ['alavanca'], bells: ['adro', 'nave'], lastBell: 'nave', deaths: 2 });
    p.weapons.lamina = 2; p.equip.right[1] = 'lamina';
    const r = rig(before.serialize()), st = r.sim.state;
    expect(st.progress).toEqual(p);
    expect(st.closedGates).not.toContain('grade');
    run(r, 4, (_, i) => ({ mx: .5, light: i % 40 === 0 }));
    st.player.hp = 0; run(r, 1 / 60); r.game.command({ type: 'respawn' });
    st.actors[2].hp = 0; st.player.hp = 123;
    run(r, .5, { mz: 1 });
    const b = createGame(r.game.serialize()), s = b.state;
    expect(s.progress).toEqual(st.progress);
    expect(s.echoMark).toEqual(st.echoMark);
    expect(s.echoMark!.frames.length).toBeGreaterThan(30);
    expect(s.player.hp).toBe(123);
    expect(s.player.x).toBeCloseTo(st.player.x, 6);
    expect(s.player.z).toBeCloseTo(st.player.z, 6);
    expect(s.actors.length).toBe(st.actors.filter(a => a.action.kind !== 'dead').length);
    expect(s.closedGates).toEqual(st.closedGates);
    expect(s.pickups.length).toBe(PICKUPS.length - 1);
    expect(b.serialize()).toBe(r.game.serialize());
  });
  test('saved while dead it wakes at the bell; saved inside a fight, before the fog', () => {
    const r = rig(undefined, 3);
    r.sim.state.progress.souls = 50; r.sim.state.player.hp = 0; run(r, 1 / 60);
    const s = createGame(r.game.serialize()).state;
    expect(s.mode).toBe('playing');
    expect(s.player.hp).toBe(s.player.maxHp);
    expect(s.echoMark!.souls).toBe(50);
    const q = rig(saveFor('coveiro', SENSIBLE.coveiro));
    run(q, 1 / 60); tap(q, { interact: true }); until(q, () => q.sim.state.boss !== null, {}, 4);
    const back = createGame(q.game.serialize()).state;
    expect(back.boss).toBeNull();
    expect(back.player.z).toBeGreaterThan(-90);
    expect(floorAt(back.player.x, back.player.z)!.id).toBe('portao1');
  });
  test('saved resting, it goes on beside the bell', () => {
    const r = rig();
    r.sim.state.player.z = 1.7; run(r, 1 / 60);
    tap(r, { interact: true }, .1); tap(r, { interact: true }, .1);
    expect(r.sim.state.mode).toBe('resting');
    expect(createGame(r.game.serialize()).state.mode).toBe('playing');
  });
});

describe('bad saves start a clean game', () => {
  const clean = JSON.stringify(createGame().state.progress), good = JSON.parse(saveFor('abadessa', SENSIBLE.abadessa));
  const isClean = (text: unknown) => { const g = createGame(text as string); for (let i = 0; i < 5; i++) g.step(keys({ mx: 1 })); return JSON.stringify({ ...g.state.progress, playtime: 0 }) === clean; };
  test('the good one is good', () => { expect(isClean(JSON.stringify(good))).toBe(false); });
  test.each([
    ['nothing', ''], ['not JSON', 'olá'], ['null', 'null'], ['a number', '42'], ['a list', '[]'], ['an empty object', '{}'], ['cut short', JSON.stringify(good).slice(0, 400)], ['not even text', 12],
  ])('%s', (_, text) => { expect(isClean(text)).toBe(true); });
  const change = (path: string, v: unknown) => { const o = structuredClone(good), ks = path.split('.'); let at = o; for (const k of ks.slice(0, -1)) at = at[k]; at[ks.at(-1)!] = v; return JSON.stringify(o); };
  test.each<[string, unknown]>([
    ['v', 0], ['v', 2], ['progress', null], ['progress.level', 99], ['progress.level', '5'], ['progress.stats.vigor', 1e9], ['progress.stats.forca', null], ['progress.souls', -1], ['progress.souls', null], ['progress.bronze', 1.5],
    ['progress.weapons', { excalibur: 1 }], ['progress.weapons', { espada: 9 }], ['progress.weapons', {}], ['progress.equip.right', ['foice', null]], ['progress.equip.right', [null, null]], ['progress.equip.right', ['espada', 'espada']], ['progress.equip.rightIdx', 1],
    ['progress.equip.armor', 'nada'], ['progress.equip.shield', 'escudo_torre'], ['progress.equip.charms', ['dente', 'dente']], ['progress.equip.charms', ['badalo', null]], ['progress.lastBell', '__proto__'], ['progress.bells', ['adro', 'adro']], ['progress.bossesDead', 'coveiro'], ['progress.taken', ['p_nada']],
    ['progress.flasks', 99], ['progress.playtime', 'muito'], ['progress.won', 1], ['pos', null], ['pos.x', 500], ['pos.z', null], ['hp', 0], ['hp', 'x'], ['rng', null], ['slain', [99]], ['slain', {}], ['mark', {}], ['mark', { x: 0, y: 0, z: 0, souls: 5, frames: [{ dx: 1 }], weapon: 'espada' }], ['mark', { x: 900, y: 0, z: 0, souls: 5, frames: [], weapon: 'espada' }],
  ])('%s = %j', (path, v) => { expect(isClean(change(path, v))).toBe(true); });
  test('random damage never throws, and what loads can be played', () => {
    const rng = new Rng(77), text = JSON.stringify({ ...good, mark: { x: 0, y: 0, z: 0, souls: 5, frames: [{ dx: .1, dz: 0, yaw: 0, attack: 'e1', dodge: false }], weapon: 'espada' } });
    for (let i = 0; i < 600; i++) {
      const a = Math.floor(rng.next() * text.length), n = Math.floor(rng.range(0, 6)), junk = Array.from({ length: Math.floor(rng.range(0, 4)) }, () => '0123456789-.,:"{}[]enulltrfas'[Math.floor(rng.next() * 29)]).join('');
      const g = createGame(text.slice(0, a) + junk + text.slice(a + n));
      for (let k = 0; k < 3; k++) g.step(keys({ mz: -1, light: true }));
      const p = g.state.player;
      expect([p.x, p.y, p.z, p.hp, g.state.stamina].every(Number.isFinite)).toBe(true);
    }
  });
});

describe('determinism', () => {
  const play = (seed: number, input: number, ticks = 3600) => { const g = createGame(undefined, seed), rng = new Rng(input); g.state.player.z = -26; mash(g, rng, ticks); return picture(g); };
  test('same seed and same input, same world', () => {
    expect(play(5, 9)).toBe(play(5, 9));
    expect(play(5, 9)).not.toBe(play(6, 9));
    expect(play(5, 9)).not.toBe(play(5, 10));
  });
  test('nothing in the rules asks the clock or the dice of the machine', () => {
    const now = Date.now, dice = Math.random;
    Date.now = () => { throw new Error('clock'); }; Math.random = () => { throw new Error('dice'); };
    try { expect(play(2, 3, 600)).toBeTruthy(); } finally { Date.now = now; Math.random = dice; }
  });
});

describe('fuzz', () => {
  /** Everything that has to hold after any tick. */
  function sane(g: Game, run: string): void {
    const s = g.state, p = s.progress, fail = (what: string, v: unknown) => { throw new Error(`${run}, tick ${s.tick}: ${what} ${JSON.stringify(v)}`); };
    for (const a of [s.player, ...s.actors]) {
      const n = [a.x, a.y, a.z, a.yaw, a.px, a.py, a.pz, a.pyaw, a.speed, a.moveDir, a.hp, a.poise, a.hitT, a.action.t, a.action.dur, a.action.charge];
      if (!n.every(Number.isFinite)) fail('not a number', a);
      if (!floorAt(a.x, a.z)) fail('off the floor', a);
      // Nothing may pop on screen: a position is reached by moving there, a direction by turning.
      if (Math.hypot(a.x - a.px, a.z - a.pz) > .6) fail('jumped', a);
      if (Math.abs(a.yaw - a.pyaw) > .5) fail('snapped round', a);
      if (a.hp < 0 || a.hp > a.maxHp || a.poise > a.maxPoise || a.action.dur <= 0 || a.action.charge < 0 || a.action.charge > 1) fail('out of range', a);
    }
    for (const h of s.hazards) if (![h.x, h.y, h.z, h.yaw, h.t, h.vx, h.vz].every(Number.isFinite) || h.life <= 0 || h.t > h.life + .1) fail('hazard', h);
    if (s.stamina < 0 || s.stamina > s.maxStamina) fail('stamina', s.stamina);
    if (p.souls < 0 || !Number.isInteger(p.souls) || p.flasks < 0 || p.flasks > p.maxFlasks || !s.player.weapon) fail('progress', p);
    // What was equipped in the middle of an action is in hand as soon as it ends.
    if (['idle', 'sprint', 'block'].includes(s.player.action.kind) && s.mode !== 'dead' && p.equip.right[p.equip.rightIdx] !== s.player.weapon) fail('empty promise', [p.equip, s.player.weapon]);
    if (s.lockId !== null && !s.actors.some(a => a.id === s.lockId)) fail('locked on nobody', s.lockId);
    if (s.boss && !s.actors.some(a => a.id === s.boss!.id)) fail('fighting nobody', s.boss);
  }
  const kinds = ['coveiro', 'abadessa', 'rei_badalo'] as const, modes = new Set<string>(), actions = new Set<string>(), hazards = new Set<string>();
  const play = (r: Rig, run: string, seed: number, ticks: number) => {
    const s = r.sim.state;
    mash(r.game, new Rng(seed), ticks, () => {
      sane(r.game, run);
      modes.add(s.mode); s.hazards.forEach(h => hazards.add(h.kind)); [s.player, ...s.actors].forEach(a => actions.add(a.action.kind));
    });
    // Whatever state it ended in can be saved and taken up again.
    const again = createGame(r.game.serialize());
    expect(again.state.progress).toEqual(s.mode === 'dead' ? { ...s.progress, flasks: s.progress.maxFlasks } : s.progress);
  };
  const places: [number, number][] = [[0, 1.6], [-17, -70.4], [0, 9], [0, -30], [0, -40], [30, -54], [0, -88], [0, -150], [-30, -174], [30, -174], [0, -205], [0, -285], [25, -297], [0, -327]];
  test.each(places)('mashing around %i, %i', (x, z) => {
    for (const strong of [false, true]) {
      const r = rig(strong ? saveFor('rei_badalo', SENSIBLE.rei_badalo) : undefined, 100 + z);
      r.sim.state.progress.bells = ['adro', 'tumulos', 'nave'];
      moveHero(r.sim, x, z, 0);
      play(r, `${strong ? 'strong' : 'weak'} at ${x},${z}`, z * 7 + (strong ? 1 : 0), 2400);
    }
  });
  test.each(kinds)('mashing at %s, from the start, near the change of phase and past its death', k => {
    for (let n = 0; n < 4; n++) {
      const r = rig(saveFor(k, SENSIBLE[k]), n + 1), f = r.sim.foes.find(o => o.boss === k)!;
      moveHero(r.sim, n - 2, f.a.z + 7, 0); startFight(r.sim, k);
      f.a.hp = f.a.maxHp * [1, .55, .3, .01][n];
      play(r, `${k} ${n}`, n * 13 + 7, 3000);
    }
  });
  test('and it did go through everything', () => {
    expect([...modes].sort()).toEqual(['dead', 'playing', 'resting', 'victory']);
    for (const k of ['idle', 'move', 'sprint', 'dodge', 'attack', 'block', 'parry', 'heal', 'stagger', 'broken', 'dead', 'rest', 'intro']) expect(actions).toContain(k);
    expect([...hazards].sort()).toEqual(['arrow', 'bolt', 'gravehand', 'pillar', 'shockwave']);
  });
});
