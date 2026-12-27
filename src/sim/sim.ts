import type { FoeDef } from '../shared/content';
import type { Actor, AttackMove, BossKind, EchoFrame, GameEvent, GameState, WeaponId } from '../shared/types';
import type { Gate } from '../shared/world';
import type { Segment } from './collision';
import type { Rng } from './rng';

/** One execution of a move. */
export interface Swing {
  move: AttackMove; heavy: boolean;
  dmg: number; poise: number;
  /** metres this swing carries its owner */
  lunge: number;
  /** ids this swing is done with: hit, blocked, or dodged through */
  landed: Set<number>;
  /** the active phase has begun */
  live: boolean;
  /** foes only: direction and lunge are locked in */
  committed: boolean;
}
export type Press = 'light' | 'heavy' | 'dodge' | 'parry' | 'heal';
export interface Hero {
  a: Actor; swing: Swing | null;
  /** last combat press still waiting for its chance */
  buf: { kind: Press; t: number } | null;
  /** seconds left on presses that only need a free moment */
  use: number; swap: number; grip: number;
  combo: number; comboT: number;
  /** invulnerable seconds left */
  inv: number;
  regenT: number; tired: boolean; poiseT: number;
  roll: { yaw: number; dist: number; hop: boolean };
  vx: number; vz: number;
  /** knockback velocity */
  kx: number; kz: number;
  stride: number; sinceSprint: number;
  crit: Foe | null;
  /** something else was equipped during an action; the body changes as soon as it is free */
  late: boolean;
  /** walking through a fog gate */
  fog: Gate | null;
}
export interface Foe {
  a: Actor; def: FoeDef; swing: Swing | null;
  boss: BossKind | null;
  /** index in SPAWNS, -1 for bosses */
  spawn: number;
  home: { x: number; z: number; yaw: number };
  mode: 'asleep' | 'idle' | 'notice' | 'fight' | 'return';
  modeT: number;
  /** seconds until it wants to attack again */
  cd: number;
  /** hits taken since its last swing began; greed makes it answer sooner */
  provoked: number;
  /** move id -> sim time when it may be used again */
  ready: Record<string, number>;
  last: string; next: string | null;
  side: 1 | -1; sideT: number;
  /** which way it last went round an obstacle */
  detour: 1 | -1;
  /** seconds its target has kept a pillar between them */
  hiding: number;
  onEcho: boolean;
  poiseT: number; flinchT: number; critT: number;
  /** frozen while the player performs a critical on it */
  held: number;
  vx: number; vz: number;
  /** knockback velocity */
  kx: number; kz: number;
}
export interface Echo {
  a: Actor; swing: Swing | null; weapon: WeaponId;
  frames: EchoFrame[]; i: number; frameT: number;
  left: number; power: number;
  /** recorded move waiting for a foe in reach */
  queued: string | null; queuedT: number;
  restT: number; combo: number;
  roll: { yaw: number };
  detour: 1 | -1;
}
/** What the player did in the last seconds. */
export interface Tape { frames: EchoFrame[]; t: number; x: number; z: number; attack: string | null; dodge: boolean }
export interface HazardInfo { source: number; landed: Set<number>; poise: number; speed: number; homing: number }

export interface Sim {
  readonly state: GameState;
  rng: Rng;
  events: GameEvent[];
  nextId: number;
  hero: Hero; foes: Foe[]; echo: Echo | null; tape: Tape;
  hazards: Map<number, HazardInfo>;
  /** indexes in SPAWNS killed since the last rest */
  slain: Set<number>;
  /** closed gates as walls */
  barriers: Segment[];
  /** radius in which the player was heard this tick */
  noise: number;
  /** seconds until another ordinary foe may start a swing */
  groupCd: number;
  /** seconds until the victory screen, 0 when not pending */
  endT: number;
  announced: string;
}
const MAX_EVENTS = 600;
export function emit(sim: Sim, e: GameEvent): void {
  if (sim.events.length >= MAX_EVENTS) sim.events.shift();
  sim.events.push(e);
}
export const now = (sim: Sim): number => sim.state.tick / 60;
export const inPlay = (sim: Sim): boolean => sim.state.mode === 'playing' || sim.state.mode === 'victory';
