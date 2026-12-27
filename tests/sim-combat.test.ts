import { describe, expect, test } from 'vitest';
import { ARMORS, ENEMIES, SHIELDS, WEAPONS, weaponDamage } from '../src/shared/content';
import type { WeaponId } from '../src/shared/types';
import { PROPS } from '../src/shared/world';
import { setAction } from '../src/sim/actor';
import { throughStone, walled } from '../src/sim/collision';
import { dress } from '../src/sim/gear';
import { yawOf } from '../src/sim/math';
import { CRIT, HERO, LOAD, STAMINA } from '../src/sim/tuning';
import { alone, foe, of, order, run, tap, until } from '../src/sim/testkit/kit';
import type { Rig } from '../src/sim/testkit/kit';

const hero = (r: Rig) => r.sim.state.player;
const arm = (r: Rig, id: WeaponId) => { r.sim.state.progress.weapons[id] ??= 0; r.sim.state.progress.equip.right[0] = id; dress(r.sim); };
const base = weaponDamage('espada', 0, { vigor: 8, folego: 8, forca: 8, destreza: 8 });
/** A foe that takes any amount of punishment. */
const dummy = (r: Rig, x: number, z: number, kind: 'guardiao' | 'penitente' = 'guardiao') => { const f = foe(r, kind, x, z); f.a.hp = f.a.maxHp = 1e6; f.a.poise = f.a.maxPoise = 1e6; return f; };

describe('attacks', () => {
  test('light attacks chain through the combo and start over after a pause', () => {
    const r = alone(), seen: string[] = [];
    r.sim.state.stamina = r.sim.state.maxStamina = 1e4;
    run(r, 3.2, (_, i) => {
      const a = hero(r).action;
      if (a.kind === 'attack' && a.t === 0 && a.move) seen.push(a.move.id);
      return { light: i % 6 === 0 };
    });
    expect(seen.slice(0, 5)).toEqual(['e1', 'e2', 'e3', 'e1', 'e2']);
    run(r, 2);
    tap(r, { light: true });
    expect(hero(r).action.move!.id).toBe('e1');
  });
  test('a chained swing cuts the recovery, but never the active phase', () => {
    const r = alone(), m = WEAPONS.espada.light[0];
    let at = 0;
    tap(r, { light: true });
    run(r, 1, (s, i) => { if (!at && hero(r).action.move?.id === 'e2') at = s; return { light: i % 3 === 0 }; });
    expect(at).toBeGreaterThan(m.windup + m.active);
    expect(at).toBeLessThan(m.windup + m.active + m.recovery);
  });
  test('early presses are remembered for about a quarter of a second', () => {
    const late = alone(), early = alone(), dur = LOAD.light.dur;
    const press = (r: Rig, before: number) => { tap(r, { dodge: true, mx: 1 }, dur * .8 - before); tap(r, { light: true }, .35); return hero(r).action.kind; };
    expect(press(late, .18)).toBe('attack');
    expect(press(early, .38)).not.toBe('attack');
  });
  test('a swing hits each foe in its arc exactly once, and nobody behind', () => {
    const r = alone(0, 9, 0), left = dummy(r, -.8, 7.3, 'penitente'), right = dummy(r, .8, 7.3, 'penitente'), back = dummy(r, 0, 11, 'penitente');
    const hits = of([...tap(r, { light: true }), ...run(r, .8)], 'hit');
    expect(hits.map(h => h.targetId).sort()).toEqual([left.a.id, right.a.id].sort());
    expect(hits.every(h => h.dmg === Math.round(base))).toBe(true);
    expect(back.a.hp).toBe(back.a.maxHp);
  });
  test('out of range is out of range', () => {
    const r = alone(0, 9, 0), f = dummy(r, 0, 4);
    expect(of([...tap(r, { light: true }), ...run(r, .8)], 'hit')).toEqual([]);
    expect(f.a.hp).toBe(f.a.maxHp);
  });
  test('unlocked swings bend towards a foe nearly in line', () => {
    const r = alone(0, 9, 0), f = dummy(r, -1.6, 7.2, 'penitente');
    run(r, 1 / 60, { light: true });
    run(r, .5);
    expect(f.a.hp).toBeLessThan(f.a.maxHp);
  });
  test('a light attack out of a sprint is the running attack', () => {
    const r = alone(0, 15, 0);
    run(r, .6, { mz: -1, sprint: true });
    tap(r, { light: true, mz: -1 });
    expect(hero(r).action.move!.id).toBe('er');
    const z = hero(r).z;
    run(r, .5);
    expect(z - hero(r).z).toBeGreaterThan(2);
  });
  test('holding the heavy charges it up to half again the damage; letting go releases it', () => {
    const blow = (held: number) => {
      const r = alone(0, 9, 0), f = dummy(r, 0, 7);
      tap(r, { heavy: true, heavyHeld: held > 0 }, held, { heavyHeld: true });
      const charge = hero(r).action.charge;
      run(r, 1.2);
      return { dmg: f.a.maxHp - f.a.hp, charge };
    };
    const plain = blow(0), half = blow(.42 + .45), full = blow(2);
    expect(plain.dmg).toBeCloseTo(base * 1.75, -1);
    expect(half.charge).toBeCloseTo(.5, 1);
    expect(half.dmg / plain.dmg).toBeCloseTo(1.25, 1);
    expect(full.dmg / plain.dmg).toBeCloseTo(1.5, 1);
  });
  test('a held heavy waits at the end of its windup, so the pose stays raised', () => {
    const r = alone();
    tap(r, { heavy: true, heavyHeld: true }, .8, { heavyHeld: true });
    const { t, dur, move, charge } = hero(r).action;
    expect(t).toBeLessThan(move!.windup);
    expect(t).toBeGreaterThan(move!.windup - .02);
    expect(dur).toBeCloseTo(move!.windup + move!.active + move!.recovery, 6);
    expect(charge).toBeGreaterThan(.2);
  });
  test('two hands hit about 20% harder', () => {
    const one = alone(0, 9, 0), two = alone(0, 9, 0), a = dummy(one, 0, 7), b = dummy(two, 0, 7);
    tap(two, { twoHand: true });
    expect(hero(two).twoHand).toBe(true);
    for (const r of [one, two]) tap(r, { light: true }, .6);
    expect((b.a.maxHp - b.a.hp) / (a.a.maxHp - a.a.hp)).toBeCloseTo(1.2, 1);
  });
  test('every weapon can land every one of its moves', () => {
    for (const id of Object.keys(WEAPONS) as WeaponId[]) for (const heavy of [false, true]) {
      const r = alone(0, 9, 0), f = dummy(r, 0, 6.9);
      arm(r, id);
      tap(r, heavy ? { heavy: true } : { light: true }, 2);
      expect(f.a.hp, `${id} ${heavy}`).toBeLessThan(f.a.maxHp);
    }
  });
});

describe('dodge', () => {
  test('length, distance and safety depend on the load', () => {
    const measure = (armor: 'trapos' | 'cavaleiro', shield: 'broquel' | 'escudo_torre') => {
      const r = alone(-6, 12, 0), p = r.sim.state.progress;
      p.armors.push('cavaleiro'); p.shields.push('escudo_torre'); p.equip.armor = armor; p.equip.shield = shield;
      dress(r.sim);
      const x = hero(r).x;
      tap(r, { dodge: true, mx: 1 });
      const safe = r.sim.hero.inv, dur = hero(r).action.dur;
      until(r, () => hero(r).action.kind !== 'dodge');
      return { safe, dur, dist: hero(r).x - x };
    };
    const light = measure('trapos', 'broquel'), medium = measure('cavaleiro', 'broquel'), heavy = measure('cavaleiro', 'escudo_torre');
    expect(medium.dur).toBeCloseTo(.6, 1);
    expect(medium.safe).toBeCloseTo(.3, 1);
    expect(light.dist).toBeGreaterThan(medium.dist);
    expect(medium.dist).toBeGreaterThan(heavy.dist);
    expect(light.safe).toBeGreaterThan(heavy.safe);
    expect(heavy.dur).toBeGreaterThan(medium.dur);
    expect(medium.dist).toBeCloseTo(LOAD.medium.dist, 0);
  });
  test('well timed it avoids a blow entirely, badly timed it does not', () => {
    const face = (dodgeAt: number) => {
      const r = alone(0, 9, 0), f = foe(r, 'penitente', 0, 7.2);
      order(r, f, 'p2');
      // Straight at the attacker, so that only the timing can help.
      return of(run(r, 1.2, (_, i) => ({ dodge: i === Math.round(dodgeAt * 60), mz: i >= Math.round(dodgeAt * 60) ? -1 : 0 })), 'hit').length;
    };
    expect(face(.65)).toBe(0);
    expect(face(5)).toBe(1);
    expect(face(.05)).toBe(1);
  });
  test('without a direction it hops back and keeps facing forward', () => {
    const r = alone(0, 9, 0);
    tap(r, { dodge: true }, .3);
    expect(hero(r).z).toBeGreaterThan(10);
    expect(Math.abs(hero(r).yaw)).toBeLessThan(.01);
    expect(Math.abs(hero(r).moveDir)).toBeCloseTo(Math.PI, 1);
  });
  test('cancels the end of a recovery, never the windup or the blow itself', () => {
    const m = WEAPONS.espada.light[0], kindAfter = (t: number) => { const r = alone(); tap(r, { light: true }, t); tap(r, { dodge: true, mx: 1 }, 1 / 60); return hero(r).action.kind; };
    expect(kindAfter(m.windup * .5)).toBe('attack');
    expect(kindAfter(m.windup + m.active * .5)).toBe('attack');
    expect(kindAfter(m.windup + m.active + m.recovery * .7)).toBe('dodge');
  });
});

describe('stamina', () => {
  test('actions cost it, it comes back after a pause', () => {
    const r = alone(), st = r.sim.state, full = st.maxStamina;
    tap(r, { light: true });
    expect(st.stamina).toBeCloseTo(full - 16, 0);
    run(r, .45);
    expect(st.stamina).toBeCloseTo(full - 16, 0);
    run(r, 1.5);
    expect(st.stamina).toBe(full);
  });
  test('sprinting drains it; dry means winded: no sprint and no action until some is back', () => {
    const r = alone(-17, 15, 0), st = r.sim.state;
    st.stamina = 5;
    run(r, .7, { mx: 1, sprint: true });
    expect(st.stamina).toBe(0);
    expect(st.player.action.kind).toBe('move');
    expect(of(tap(r, { light: true }, .1), 'noStamina').length).toBe(1);
    expect(st.player.action.kind).not.toBe('attack');
    run(r, STAMINA.tiredDelay + .8);
    tap(r, { light: true });
    expect(st.player.action.kind).toBe('attack');
  });
  test('guarding slows recovery down', () => {
    const gain = (block: boolean) => { const r = alone(); r.sim.state.stamina = 20; run(r, 1, { block }); return r.sim.state.stamina - 20; };
    expect(gain(true)).toBeLessThan(gain(false) * .5);
  });
});

describe('guard and parry', () => {
  test('a frontal guard takes the blow on stamina; from behind it is worthless', () => {
    const front = alone(0, 9, 0), back = alone(0, 9, Math.PI);
    for (const r of [front, back]) order(r, foe(r, 'penitente', 0, 7.2), 'p1');
    const a = run(front, 1, { block: true }), b = run(back, 1, { block: true }), dmg = ENEMIES.penitente.moves[0].dmg;
    expect(of(a, 'blocked').length).toBe(1);
    expect(front.sim.state.player.maxHp - front.sim.state.player.hp).toBe(Math.round(dmg * (1 - SHIELDS.broquel.block)));
    expect(front.sim.state.stamina).toBeLessThan(front.sim.state.maxStamina);
    expect(of(b, 'blocked').length).toBe(0);
    expect(back.sim.state.player.maxHp - back.sim.state.player.hp).toBe(dmg);
  });
  test('without the stamina to hold it, the guard breaks and leaves the player open', () => {
    const r = alone(0, 9, 0);
    order(r, foe(r, 'penitente', 0, 7.2), 'p2');
    r.sim.state.stamina = 6;
    const e = run(r, 1, () => { r.sim.state.stamina = Math.min(6, r.sim.state.stamina); return { block: true }; });
    expect(of(e, 'guardBreak').map(g => g.targetId)).toEqual([hero(r).id]);
    expect(hero(r).action.kind).toBe('broken');
    expect(hero(r).hp).toBeLessThan(hero(r).maxHp);
  });
  test('a weapon in two hands guards worse than a shield', () => {
    const lost = (two: boolean) => { const r = alone(0, 9, 0); if (two) tap(r, { twoHand: true }); order(r, foe(r, 'penitente', 0, 7.2), 'p1'); run(r, 1, { block: true }); return [hero(r).maxHp - hero(r).hp, r.sim.state.maxStamina - r.sim.state.stamina]; };
    const [a, sa] = lost(false), [b, sb] = lost(true);
    expect(b).toBeGreaterThan(a);
    expect(sb).toBeGreaterThan(sa);
  });
  const parryAt = (t: number, move = 'p1', kind: 'penitente' | 'guardiao' = 'penitente') => {
    const r = alone(0, 9, 0), f = foe(r, kind, 0, kind === 'guardiao' ? 6 : 7.2);
    order(r, f, move);
    const e = run(r, f.a.action.move!.windup + .25, (_, i) => ({ parry: i === Math.round(t * 60) }));
    return { r, f, e };
  };
  test('a parry on the beat opens the foe; a light attack then finishes it with a critical', () => {
    const { r, f, e } = parryAt(.42);
    expect(of(e, 'parried').map(p => p.targetId)).toEqual([f.a.id]);
    expect(f.a.action.kind).toBe('parried');
    expect(hero(r).hp).toBe(hero(r).maxHp);
    expect(r.sim.state.prompt?.kind).toBe('riposte');
    f.a.hp = f.a.maxHp = 1e4;
    tap(r, { light: true });
    expect(hero(r).action.move!.anim).toBe('riposte');
    const hit = of(run(r, 1), 'hit');
    expect(hit.length).toBe(1);
    expect(hit[0].crit).toBe(true);
    expect(hit[0].dmg).toBe(Math.round(base * WEAPONS.espada.critical));
  });
  test('too early, too late, or against what cannot be parried it fails', () => {
    expect(of(parryAt(.05).e, 'parried').length).toBe(0);
    expect(of(parryAt(.54).e, 'parried').length).toBe(0);
    expect(of(parryAt(1.05, 'u3', 'guardiao').e, 'parried').length).toBe(0);
  });
  test('no shield in hand, no parry', () => {
    const r = alone();
    tap(r, { twoHand: true });
    expect(of(tap(r, { parry: true }, .1), 'uiDenied').length).toBe(1);
    expect(hero(r).action.kind).not.toBe('parry');
  });
});

describe('poise, criticals and hyper-armour', () => {
  test('enough poise damage breaks a foe, and a light attack becomes a riposte', () => {
    const r = alone(0, 9, 0), f = foe(r, 'coveiro', 0, 6.4, { awake: true });
    f.cd = 1e9; r.sim.state.stamina = r.sim.state.maxStamina = 1e6; f.def = { ...f.def, speed: 0 };
    const e = until(r, () => f.a.action.kind === 'broken', { light: true }, 12);
    expect(of(e, 'guardBreak').some(g => g.targetId === f.a.id)).toBe(true);
    until(r, () => hero(r).action.move?.id === 'riposte', { light: true }, 2);
    expect(of(run(r, .6), 'hit').some(h => h.crit)).toBe(true);
    expect(f.a.action.kind).toBe('stagger');
    expect(f.a.poise).toBe(f.a.maxPoise);
  });
  test('ordinary foes can be stabbed in the back, bosses cannot', () => {
    const r = alone(0, 9, 0), f = foe(r, 'lanceiro', 0, 8, { yaw: 0 });
    f.a.hp = f.a.maxHp = 1e4;
    run(r, 1 / 60);
    expect(r.sim.state.prompt).toEqual({ kind: 'riposte', text: 'Golpe pelas costas' });
    const hits = of([...tap(r, { light: true }), ...run(r, .7)], 'hit');
    expect(hits.length).toBe(1);
    expect(hits[0].crit).toBe(true);
    const b = alone(0, 9, 0);
    foe(b, 'coveiro', 0, 7.2, { yaw: 0 }).mode = 'fight';
    expect(of([...tap(b, { light: true }), ...run(b, .7)], 'hit').every(h => !h.crit)).toBe(true);
  });
  test('the player cannot be hurt during a critical', () => {
    const r = alone(0, 9, 0), f = foe(r, 'lanceiro', 0, 8, { yaw: 0 }), other = foe(r, 'penitente', 1.4, 9.4, { yaw: Math.PI / 2 });
    f.a.hp = f.a.maxHp = 1e4;
    order(r, other, 'p1');
    run(r, .3);
    tap(r, { light: true }, CRIT.windup + CRIT.active);
    expect(hero(r).hp).toBe(hero(r).maxHp);
  });
  test('ordinary foes flinch, a guardian does not', () => {
    const blow = (kind: 'penitente' | 'guardiao') => { const r = alone(0, 9, 0), f = foe(r, kind, 0, 7, { awake: true }); f.cd = 9; f.a.hp = 1e4; tap(r, { light: true }, .28); return f.a.action.kind; };
    expect(blow('penitente')).toBe('stagger');
    expect(blow('guardiao')).not.toBe('stagger');
  });
  test('a hit staggers the player out of a sword swing but not out of a slab of iron coming down', () => {
    const swing = (id: WeaponId) => {
      const r = alone(0, 9, 0), f = foe(r, 'penitente', 0, 7.4);
      arm(r, id);
      order(r, f, 'p1');
      const m = WEAPONS[id].light[0];
      run(r, .55 - m.windup * .5);
      tap(r, { light: true }, m.windup * .5 + .1);
      return { kind: hero(r).action.kind, lost: hero(r).maxHp - hero(r).hp };
    };
    expect(swing('espadao')).toEqual({ kind: 'attack', lost: ENEMIES.penitente.moves[0].dmg });
    expect(swing('espada').kind).toBe('stagger');
  });
  test('armour poise absorbs light hits until it runs out', () => {
    const r = alone(0, 9, 0), p = r.sim.state.progress;
    p.armors.push('cavaleiro'); p.equip.armor = 'cavaleiro'; dress(r.sim); hero(r).poise = hero(r).maxPoise;
    const f = foe(r, 'penitente', 0, 7.2);
    order(r, f, 'p1');
    run(r, .7);
    expect(hero(r).hp).toBe(hero(r).maxHp - Math.round(ENEMIES.penitente.moves[0].dmg * (1 - ARMORS.cavaleiro.defense)));
    expect(hero(r).action.kind).toBe('idle');
    order(r, f, 'p1'); run(r, .7); order(r, f, 'p1'); run(r, .65);
    expect(hero(r).action.kind).toBe('stagger');
  });
  test('two blows never land on the same instant, but the mercy after a stagger is short', () => {
    const between = (gap: number) => {
      const r = alone(0, 9, 0), a = foe(r, 'penitente', -1.6, 8), b = foe(r, 'penitente', 1.6, 8);
      hero(r).hp = hero(r).maxHp = 1e4;
      order(r, a, 'p1');
      const e = run(r, gap);
      order(r, b, 'p1');
      return of([...e, ...run(r, 1.2 - gap)], 'hit').length;
    };
    expect(between(0)).toBe(1);
    expect(between(HERO.mercy + .2)).toBe(2);
  });
});

describe('walls', () => {
  // The corner between the nave and its west transept: two metres apart, stone in between.
  const inside = { x: -13.4, z: -185.2 }, beyond = { x: -15, z: -183.4 }, yaw = yawOf(beyond.x - inside.x, beyond.z - inside.z);
  test('no blade reaches through one, whoever swings it', () => {
    for (const open of [false, true]) {
      const at = open ? { x: inside.x, z: inside.z + 3 } : inside, away = open ? { x: at.x - 1.6, z: at.z + 1.8 } : beyond, r = alone(at.x, at.z, yaw);
      const f = foe(r, 'lanceiro', away.x, away.z, { yaw: yaw + Math.PI });
      expect(of(tap(r, { light: true }, .6), 'hit').length, `the player, open: ${open}`).toBe(open ? 1 : 0);
      order(r, f, 'n2');
      f.kx = f.kz = 0;
      expect(of(run(r, 1), 'hit').length, `the lancer, open: ${open}`).toBe(open ? 1 : 0);
    }
  });
  test('nor through the heart of a pillar, though it comes round the edge', () => {
    const p = PROPS.find(q => q.kind === 'pillar')!, gap = p.r + .4;
    for (const w of Object.keys(WEAPONS) as WeaponId[]) for (const [side, hits] of [[0, false], [p.r * .75, true]] as const) {
      const r = alone(p.x - gap, p.z + side, -Math.PI / 2), g = r.sim.state.progress;
      g.weapons[w] = 0; r.game.command({ type: 'equipWeapon', slot: 0, id: w });
      const f = foe(r, 'penitente', p.x + gap, p.z + side);
      expect(of(tap(r, { light: true, camYaw: -Math.PI / 2 }, 1.2), 'hit').some(e => e.targetId === f.a.id), `${w}, ${side} m off the middle`).toBe(hits && WEAPONS[w].light[0].range > gap * 2 - .5);
    }
  });
  test('a foe with a pillar in the way walks round it, and then strikes', () => {
    const p = PROPS.find(q => q.kind === 'pillar')!, r = alone(p.x, p.z + p.r + .5, 0), f = foe(r, 'lanceiro', p.x, p.z - p.r - .6, { yaw: Math.PI });
    f.held = 0; f.mode = 'fight'; f.a.aggro = true; f.cd = 0;
    expect(throughStone(f.a.x, f.a.z, hero(r).x, hero(r).z)).toBe(true);
    until(r, () => f.a.action.kind === 'attack', {}, 8);
    expect(throughStone(f.a.x, f.a.z, hero(r).x, hero(r).z)).toBe(false);
    expect(of(until(r, () => hero(r).hp < hero(r).maxHp, {}, 8), 'hit').length).toBeGreaterThan(0);
  });
  test('circling a pillar is no refuge: the boss loses patience, already in its first phase', () => {
    const p = PROPS.find(q => q.kind === 'pillar' && q.z < -212)!, r = alone(p.x, p.z + 1.5), f = foe(r, 'abadessa', p.x, p.z - 3, { awake: true });
    // Always exactly on the far side, whatever she does.
    until(r, () => hero(r).hp < hero(r).maxHp, () => { const h = hero(r), d = Math.hypot(f.a.x - p.x, f.a.z - p.z); h.x = h.px = p.x - (f.a.x - p.x) / d * 1.5; h.z = h.pz = p.z - (f.a.z - p.z) / d * 1.5; return {}; }, 12);
    expect([f.last, f.a.phase]).toEqual(['b5', 1]);
  });
  test('nor can a foe behind it be finished off, and it comes round instead of hacking at the stone', () => {
    const r = alone(inside.x, inside.z, yaw), f = foe(r, 'lanceiro', beyond.x, beyond.z, { yaw: yaw + Math.PI });
    setAction(f.a, 'parried', 5);
    run(r, .1);
    expect(r.sim.state.prompt).toBeNull();
    setAction(f.a, 'idle'); f.held = 0; f.mode = 'fight'; f.a.aggro = true; f.cd = 0;
    const between = () => walled(f.a.x, f.a.z, hero(r).x, hero(r).z, r.sim.barriers);
    expect(between()).toBe(true);
    until(r, () => f.a.action.kind === 'attack', {}, 5);
    expect(between()).toBe(false);
  });
});
