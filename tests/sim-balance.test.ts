import { describe, expect, test } from 'vitest';
import type { BossKind, EchoMark, EnemyKind, WeaponId } from '../src/shared/types';
import { FLOORS } from '../src/shared/world';
import { Bot, COMPETENT, NEWCOMER } from '../src/sim/testkit/bot';
import { SENSIBLE, duel, saveFor } from '../src/sim/testkit/duel';
import type { Result } from '../src/sim/testkit/duel';
import { alone, foe, keys } from '../src/sim/testkit/kit';
import type { Keys, Rig } from '../src/sim/testkit/kit';
import { adopt, pending } from '../src/sim/testkit/recommended';

const KINDS: BossKind[] = ['coveiro', 'abadessa', 'rei_badalo'];
const left = pending();
adopt();
const many = (n: number, f: (seed: number) => Result) => Array.from({ length: n }, (_, i) => f(i + 1));
const wins = (rs: Result[]) => rs.filter(r => r.won).length;
const median = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
/** Walks at the boss swinging and never dodges; drinks when hurt if told to. */
const masher = (heals: boolean) => (r: Rig): Keys => {
  const st = r.game.state, p = st.player, b = st.actors.find(a => a.id === st.boss?.id);
  if (!b) return {};
  const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 1;
  if (heals && p.hp < p.maxHp * .4 && st.progress.flasks > 0) return { heal: st.tick % 5 === 0, mx: -dx / d, mz: -dz / d };
  return { mx: dx / d, mz: dz / d, light: d - b.radius < 3 && st.tick % 6 === 0 };
};

/** Never fights: sprints round the arena whenever there is breath for it. */
const runner = (k: BossKind) => {
  const f = FLOORS.find(a => a.arena === k)!, cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
  return (r: Rig): Keys => {
    const st = r.game.state, x = st.player.x - cx, z = st.player.z - cz, d = Math.hypot(x, z) || 1, out = Math.max(-1, Math.min(1, (11 - d) / 2));
    return { mx: x / d * out - z / d, mz: z / d * out + x / d, sprint: st.stamina > 20 };
  };
};

describe(`bosses with the numbers of testkit/recommended.ts (${left.length} still to be copied into shared/content)`, { timeout: 60_000 }, () => {
  test.each(KINDS)('%s: whoever dodges and punishes wins, in one to three minutes', k => {
    const rs = many(16, s => duel(k, SENSIBLE[k], s)), t = rs.filter(r => r.won).map(r => r.seconds);
    expect(wins(rs)).toBeGreaterThanOrEqual(13);
    expect(median(t)).toBeGreaterThan(55);
    expect(Math.max(...t)).toBeLessThan(180);
    // It is a fight: it costs health, and most of the time a flask.
    expect(median(rs.map(r => r.hitsTaken))).toBeGreaterThanOrEqual(2);
  });
  test('they get harder: a newcomer needs more tries at each one', () => {
    const [a, b, c] = KINDS.map(k => wins(many(24, s => duel(k, SENSIBLE[k], s, { skill: NEWCOMER }))));
    expect(a).toBeLessThan(24);
    expect(c).toBeGreaterThan(2);
    expect(a).toBeGreaterThan(c);
    expect(b).toBeGreaterThan(c - 2);
  });
  test.each(KINDS)('%s: standing still is death, and so is hiding behind the shield', k => {
    for (const [play, limit] of [[() => ({}), 40], [() => ({ block: true }), 60]] as [() => Keys, number][]) for (const r of many(5, s => duel(k, SENSIBLE[k], s, { play }))) {
      expect(r.won).toBe(false);
      expect(r.hpLeft).toBe(0);
      expect(r.seconds).toBeLessThan(limit);
    }
  });
  test.each(KINDS)('%s: running round and round only puts it off', k => {
    for (const r of many(5, s => duel(k, SENSIBLE[k], s, { play: runner(k), limit: 180 }))) expect(r).toMatchObject({ won: false, hpLeft: 0 });
  });
  test.each(KINDS)('%s: swinging away without ever dodging does not work', k => {
    expect(wins(many(12, s => duel(k, SENSIBLE[k], s, { play: masher(false) })))).toBe(0);
    expect(wins(many(20, s => duel(k, SENSIBLE[k], s, { play: masher(true) })))).toBeLessThanOrEqual(4);
  });
  test.each(['espada', 'lamina', 'lanca', 'espadao', 'martelo', 'foice'] as WeaponId[])('%s can win', weapon => {
    const rs = many(6, s => duel('abadessa', { ...SENSIBLE.abadessa, weapon }, s));
    expect(wins(rs)).toBeGreaterThanOrEqual(4);
    expect(median(rs.map(r => r.seconds))).toBeLessThan(150);
  });
  test('the echo of a lost fight makes the next one shorter and safer, without winning it alone', () => {
    const marks: EchoMark[] = [];
    for (let s = 1; marks.length < 16; s++) duel('abadessa', SENSIBLE.abadessa, s, { skill: NEWCOMER, onEnd: r => { const m = r.game.state.echoMark; if (m) marks.push(structuredClone(m)); } });
    const again = (keep: boolean) => marks.map((m, i) => duel('abadessa', SENSIBLE.abadessa, 900 + i, { save: saveFor('abadessa', SENSIBLE.abadessa, { mark: keep ? m : null }) }));
    const without = again(false), helped = again(true), sum = (f: (r: Result) => number, rs: Result[]) => rs.reduce((a, r) => a + f(r), 0);
    const share = sum(r => r.echoDealt, helped) / sum(r => r.echoDealt + r.dealt, helped);
    expect(share).toBeGreaterThan(.08);
    expect(share).toBeLessThan(.3);
    expect(sum(r => r.seconds, helped)).toBeLessThan(sum(r => r.seconds, without) * .97);
  });
});

describe('ordinary foes with the same numbers', { timeout: 60_000 }, () => {
  /** A fresh character against a group that is already awake. Share of health lost, 1 or more when it died. */
  const brawl = (kinds: EnemyKind[], seed: number, play: 'bot' | 'mash' | 'still') => {
    const r = alone(4, 12, 0, undefined, seed), st = r.sim.state, p = st.player, bot = new Bot(r.game, COMPETENT, seed * 17);
    kinds.forEach((k, i) => foe(r, k, 4 + (i - (kinds.length - 1) / 2) * 2.2, k === 'arqueiro' ? 0 : 4, { awake: true }));
    let lost = 0;
    for (let i = 0; i < 60 * 120 && st.mode === 'playing'; i++) {
      const up = st.actors.filter(a => a.action.kind !== 'dead');
      if (!up.length) break;
      const f = bot.threat(40) ?? up[0], dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz) || 1;
      r.game.step(play === 'bot' ? bot.fight(f) : keys(play === 'still' ? {} : { mx: dx / d, mz: dz / d, light: d - f.radius < 2.8 && i % 6 === 0 }));
      for (const e of r.game.drainEvents()) if (e.type === 'hit' && e.targetId === p.id) lost += e.dmg / p.maxHp;
    }
    return lost;
  };
  const mean = (f: (seed: number) => number, n = 12) => Array.from({ length: n }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0) / n;
  test('one at a time they are no trouble for somebody who pays attention', () => {
    for (const k of ['penitente', 'lanceiro', 'arqueiro', 'guardiao'] as const) expect(mean(s => brawl([k], s, 'bot'), 6), k).toBeLessThan(.3);
  });
  test('five together cost a third of the health when fought well and far more when not', () => {
    const five: EnemyKind[] = ['penitente', 'penitente', 'penitente', 'lanceiro', 'arqueiro'], good = mean(s => brawl(five, s, 'bot')), bad = mean(s => brawl(five, s, 'mash'));
    expect(good).toBeGreaterThan(.1);
    expect(good).toBeLessThan(.6);
    expect(bad).toBeGreaterThan(good);
    expect(mean(s => brawl(five, s, 'still'), 4)).toBeGreaterThanOrEqual(1);
  });
});
