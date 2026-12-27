import { describe, expect, test } from 'vitest';
import { ENEMIES } from '../src/shared/content';
import { HEAL } from '../src/sim/tuning';
import { summon } from '../src/sim/echo';
import { alone, foe, of, order, run, tap } from '../src/sim/testkit/kit';
import type { Rig } from '../src/sim/testkit/kit';

const kill = (r: Rig) => { r.sim.state.player.hp = 0; return run(r, 1 / 60); };

describe('flask', () => {
  test('heals after a moment, costs a flask, and can be walked with slowly', () => {
    const r = alone(0, 12, 0), st = r.sim.state;
    st.player.hp = 60;
    run(r, .3, { mx: 1 });
    const x = st.player.x, e = tap(r, { heal: true, mx: 1 }, HEAL.at - .1, { mx: 1 });
    expect(st.player.hp).toBe(60);
    expect(st.player.x - x).toBeGreaterThan(.4);
    expect(st.player.x - x).toBeLessThan(1.6);
    e.push(...run(r, .3));
    expect(of(e, 'heal').length).toBe(1);
    expect(st.player.hp).toBe(60 + Math.round(HEAL.flat + st.player.maxHp * HEAL.share));
    expect(st.progress.flasks).toBe(2);
  });
  test('a hit before the sip interrupts it and the flask is kept', () => {
    const r = alone(0, 9, 0), st = r.sim.state;
    order(r, foe(r, 'penitente', 0, 7.2), 'p1');
    run(r, .2);
    st.player.hp = 100;
    tap(r, { heal: true }, 1);
    expect(st.progress.flasks).toBe(3);
    expect(st.player.hp).toBe(100 - ENEMIES.penitente.moves[0].dmg);
  });
  test('an empty flask only complains, a full bar is never exceeded, the candle charm heals more', () => {
    const r = alone(), st = r.sim.state;
    st.progress.flasks = 0;
    expect(of(tap(r, { heal: true }, .2), 'uiDenied').length).toBe(1);
    st.progress.flasks = 2; st.player.hp = st.player.maxHp - 5;
    tap(r, { heal: true }, 1.4);
    expect(st.player.hp).toBe(st.player.maxHp);
    st.player.hp = 1; st.progress.equip.charms[0] = 'vela';
    tap(r, { heal: true }, 1.4);
    expect(st.player.hp).toBe(1 + Math.round((HEAL.flat + st.player.maxHp * HEAL.share) * 1.3));
  });
});

describe('death', () => {
  test('takes the souls, leaves the mark where it happened and waits for the respawn command', () => {
    const r = alone(5, 5, 1), st = r.sim.state;
    st.progress.souls = 740; st.progress.lastBell = 'tumulos';
    const e = kill(r);
    expect(of(e, 'playerDied').length).toBe(1);
    expect(of(e, 'death')[0].kind).toBe('player');
    expect(st.mode).toBe('dead');
    expect(st.player.action.kind).toBe('dead');
    expect(st.progress).toMatchObject({ souls: 0, deaths: 1 });
    expect(st.echoMark).toMatchObject({ x: 5, z: 5, souls: 740, weapon: 'espada' });
    run(r, 20, { mz: -1, light: true });
    expect(st.mode).toBe('dead');
    expect(st.player.z).toBe(5);
    expect(r.game.command({ type: 'equipShield', id: null })).toBe(false);
    st.progress.flasks = 0;
    expect(r.game.command({ type: 'respawn' })).toBe(true);
    expect(st.mode).toBe('playing');
    expect(st.player.hp).toBe(st.player.maxHp);
    expect(st.progress.flasks).toBe(st.progress.maxFlasks);
    expect(Math.hypot(st.player.x + 17, st.player.z + 72)).toBeLessThan(2.5);
    expect(of(r.game.drainEvents(), 'respawned').length).toBe(1);
    expect(r.game.command({ type: 'respawn' })).toBe(false);
  });
  test('ordinary foes are back after it, and a second death replaces the first mark for good', () => {
    const r = alone(5, 5, 1), st = r.sim.state;
    st.progress.souls = 500;
    kill(r); r.game.command({ type: 'respawn' });
    expect(st.actors.length).toBe(25);
    st.progress.souls = 30;
    st.player.x = -6; st.player.z = 8;
    kill(r);
    expect(st.echoMark).toMatchObject({ x: -6, z: 8, souls: 30 });
    r.game.command({ type: 'respawn' });
    st.player.x = -6; st.player.z = 8;
    run(r, 1 / 60);
    expect(st.prompt?.kind).toBe('echo');
    expect(of(tap(r, { interact: true }), 'souls').map(s => s.amount)).toEqual([30]);
    expect(st.progress.souls).toBe(30);
    expect(st.echoMark).toBeNull();
  });
  test('dying with an echo at your side takes it along', () => {
    const r = alone(), st = r.sim.state;
    kill(r); r.game.command({ type: 'respawn' }); summon(r.sim);
    expect(st.actors.some(a => a.kind === 'echo')).toBe(true);
    kill(r);
    expect(st.actors.some(a => a.kind === 'echo')).toBe(false);
    expect(st.echoMark).not.toBeNull();
  });
  test('foes lose interest in the dead and go home', () => {
    const r = alone(0, -40, 0), f = foe(r, 'penitente', 0, -46, { awake: true });
    run(r, 2);
    r.sim.state.player.hp = 1;
    run(r, 8);
    expect(r.sim.state.mode).toBe('dead');
    run(r, 12);
    expect(f.mode).toBe('idle');
    expect(Math.hypot(f.a.x, f.a.z + 46)).toBeLessThan(1);
  });
});
