/** Helpers for tests: set up a small scene, run it, look at what happened. Nothing in the game imports this. */
import { EMPTY_INPUT } from '../../shared/types';
import type { BossKind, EnemyKind, Game, GameEvent, InputFrame } from '../../shared/types';
import { SPAWNS } from '../../shared/world';
import { startFoeSwing } from '../brain';
import { createSim } from '../engine';
import { moveHero } from '../flow';
import { addFoe } from '../foes';
import { asGame } from '../index';
import type { Foe, Sim } from '../sim';

export type Keys = Partial<InputFrame>;
export interface Rig { sim: Sim; game: Game }
export const rig = (save?: string, seed = 1): Rig => { const sim = createSim(save, seed); return { sim, game: asGame(sim) }; };
export const keys = (k: Keys = {}): InputFrame => ({ ...EMPTY_INPUT, ...k });

/** Runs for a while with fixed or computed input and returns what the game reported. */
export function run(r: Rig, seconds: number, input: Keys | ((t: number, i: number) => Keys) = {}): GameEvent[] {
  const out = r.game.drainEvents();
  for (let i = 0, n = Math.round(seconds * 60); i < n; i++) {
    r.game.step(keys(typeof input === 'function' ? input(i / 60, i) : input));
    out.push(...r.game.drainEvents());
  }
  return out;
}
/** One tick with something pressed, then `seconds` more with `after`. */
export const tap = (r: Rig, press: Keys, seconds = 0, after: Keys = {}): GameEvent[] => [...run(r, 1 / 60, press), ...run(r, seconds, after)];
/** Runs until the condition holds. Fails loudly when it never does. */
export function until(r: Rig, done: () => boolean, input: Keys | ((t: number, i: number) => Keys) = {}, limit = 30): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; !done(); i++) {
    if (i > limit * 60) throw new Error(`condition not reached in ${limit} s`);
    out.push(...run(r, 1 / 60, typeof input === 'function' ? input(i / 60, i) : input));
  }
  return out;
}
/** A world with nobody in it but the player. */
export function alone(x = 0, z = 9, yaw = 0, save?: string, seed = 1): Rig {
  const r = rig(save, seed);
  SPAWNS.forEach((_, i) => r.sim.slain.add(i));
  r.sim.foes.length = 0; r.sim.state.actors.length = 0;
  moveHero(r.sim, x, z, yaw);
  return r;
}
/** Adds a foe already facing the player and, unless told otherwise, not doing anything. */
export function foe(r: Rig, kind: EnemyKind | BossKind, x: number, z: number, o: { yaw?: number; awake?: boolean } = {}): Foe {
  const f = addFoe(r.sim, kind, x, z, o.yaw ?? Math.PI);
  if (o.awake) { f.mode = 'fight'; f.a.aggro = true; f.cd = 0; }
  // A held foe neither thinks nor moves, which makes a patient target.
  else f.held = Infinity;
  return f;
}
type EventOf<T, E = GameEvent> = E extends { type: infer U } ? (T extends U ? E & { type: T } : never) : never;
export const of = <T extends GameEvent['type']>(events: GameEvent[], type: T): EventOf<T>[] => events.filter(e => e.type === type) as unknown as EventOf<T>[];
/** Makes a foe perform one particular move right now. */
export function order(r: Rig, f: Foe, id: string): void {
  const m = [...f.def.moves, ...(f.def.phase2 ?? [])].find(o => o.id === id);
  if (!m) throw new Error(`${f.a.kind} has no move ${id}`);
  f.held = 0; f.mode = 'fight'; f.a.aggro = true;
  startFoeSwing(r.sim, f, m);
  f.next = null;
}
