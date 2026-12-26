/** Shared contract. sim/ writes GameState; render/ and ui/ only read it. Metres, seconds, radians.
 *  +x east, +z south, y up. yaw 0 faces -z (north); forward = (-sin yaw, -cos yaw). */
export type WeaponId = 'espada' | 'espadao' | 'lamina' | 'lanca' | 'martelo' | 'foice';
export type ShieldId = 'broquel' | 'escudo_torre';
export type ArmorId = 'trapos' | 'peregrino' | 'cavaleiro' | 'sineiro';
export type CharmId = 'dente' | 'badalo' | 'vela' | 'raiz';
export type EnemyKind = 'penitente' | 'lanceiro' | 'arqueiro' | 'guardiao';
export type BossKind = 'coveiro' | 'abadessa' | 'rei_badalo';
export type ActorKind = 'player' | 'echo' | EnemyKind | BossKind;
export type ItemRef = { type: 'weapon'; id: WeaponId } | { type: 'shield'; id: ShieldId } | { type: 'armor'; id: ArmorId }
  | { type: 'charm'; id: CharmId } | { type: 'bronze'; n: number } | { type: 'flask' };

/** Pose family. The renderer animates from this plus the attack phase. */
export type AttackAnim = 'slashR' | 'slashL' | 'overhead' | 'thrust' | 'spin' | 'slam' | 'sweep' | 'leap' | 'cast' | 'shoot' | 'charge' | 'riposte';
export interface AttackMove {
  id: string; anim: AttackAnim;
  windup: number; active: number; recovery: number;
  /** metres from actor centre, and FULL arc in radians */
  range: number; arc: number;
  /** multiplier on weapon damage (player) or flat damage (enemies) */
  dmg: number; stamina: number; poise: number;
  /** metres travelled forward during windup end + active */
  lunge: number;
  parryable?: boolean;
  /** extra spawned effect at start of the active phase */
  spawn?: { kind: HazardKind; count: number; radius: number; delay: number; dmg: number; pattern: 'ring' | 'target' | 'line' | 'self' | 'bolt' };
}
export type HazardKind = 'shockwave' | 'pillar' | 'bolt' | 'arrow' | 'gravehand';

export type ActionKind = 'idle' | 'move' | 'sprint' | 'dodge' | 'attack' | 'block' | 'parry' | 'heal' | 'stagger' | 'parried' | 'broken' | 'dead' | 'rest' | 'intro';
export interface Actor {
  id: number; kind: ActorKind;
  x: number; y: number; z: number; yaw: number;
  /** previous tick, for interpolation */
  px: number; py: number; pz: number; pyaw: number;
  /** current speed m/s and movement direction relative to facing (radians, 0 = forward), for locomotion blending */
  speed: number; moveDir: number;
  radius: number; height: number;
  hp: number; maxHp: number; poise: number; maxPoise: number;
  action: { kind: ActionKind; t: number; dur: number; move: AttackMove | null; /** 0..1 charge of a held heavy */ charge: number };
  /** seconds since last damaged, for the hit flash */
  hitT: number;
  weapon: WeaponId | null; shield: ShieldId | null; twoHand: boolean; armor: ArmorId | null;
  /** boss phase 1|2; 1 for others */
  phase: number;
  aggro: boolean;
}
export interface Hazard { id: number; kind: HazardKind; x: number; y: number; z: number; yaw: number; radius: number; /** counts from -delay (telegraph) to 0 (goes live) to life */ t: number; delay: number; life: number; dmg: number; vx: number; vz: number; hostile: boolean }
export interface Pickup { id: string; x: number; y: number; z: number; item: ItemRef }
export interface PlayerProgress {
  level: number; stats: Stats; souls: number; bronze: number;
  flasks: number; maxFlasks: number;
  weapons: Partial<Record<WeaponId, number>>; // value = upgrade level 0..5
  shields: ShieldId[]; armors: ArmorId[]; charms: CharmId[];
  equip: { right: [WeaponId | null, WeaponId | null]; rightIdx: 0 | 1; shield: ShieldId | null; armor: ArmorId; charms: [CharmId | null, CharmId | null] };
  bells: string[]; lastBell: string; bossesDead: BossKind[]; taken: string[]; levers: string[];
  deaths: number; playtime: number; won: boolean;
}
export interface Stats { vigor: number; folego: number; forca: number; destreza: number }
/** What the dead player left behind. Touching it returns souls and summons a fighting echo. */
export interface EchoMark { x: number; y: number; z: number; souls: number; frames: EchoFrame[]; weapon: WeaponId }
/** Recorded at 10 Hz, last 20 s; attack = move id started within the frame */
export interface EchoFrame { dx: number; dz: number; yaw: number; attack: string | null; dodge: boolean }
export interface GameState {
  tick: number; mode: 'playing' | 'resting' | 'dead' | 'victory';
  /** seconds in the current mode */
  modeT: number;
  player: Actor; stamina: number; maxStamina: number;
  lockId: number | null;
  actors: Actor[]; // enemies, bosses, live echo; dead ones stay for ~4 s
  hazards: Hazard[]; pickups: Pickup[];
  echoMark: EchoMark | null;
  progress: PlayerProgress;
  area: string;
  boss: { id: number; kind: BossKind; name: string } | null; // active fight
  /** fog gates that currently block movement, by gate id */
  closedGates: string[];
  prompt: { kind: 'bell' | 'pickup' | 'echo' | 'gate' | 'lever' | 'riposte'; text: string } | null;
}
/** One tick of intent, already camera-relative -> world space. Pressed flags are true for exactly one tick. */
export interface InputFrame {
  mx: number; mz: number; // world space, length <= 1
  sprint: boolean; block: boolean; heavyHeld: boolean;
  light: boolean; heavy: boolean; dodge: boolean; parry: boolean; heal: boolean; interact: boolean;
  lock: boolean; lockNext: -1 | 0 | 1; swapWeapon: boolean; twoHand: boolean;
  /** camera yaw, used to pick a lock target */
  camYaw: number;
}
export const EMPTY_INPUT: InputFrame = { mx: 0, mz: 0, sprint: false, block: false, heavyHeld: false, light: false, heavy: false, dodge: false, parry: false, heal: false, interact: false, lock: false, lockNext: 0, swapWeapon: false, twoHand: false, camYaw: 0 };
export type Command =
  | { type: 'levelUp'; stat: keyof Stats } | { type: 'upgradeWeapon'; id: WeaponId }
  | { type: 'equipWeapon'; slot: 0 | 1; id: WeaponId | null } | { type: 'equipShield'; id: ShieldId | null }
  | { type: 'equipArmor'; id: ArmorId } | { type: 'equipCharm'; slot: 0 | 1; id: CharmId | null }
  | { type: 'travel'; bell: string } | { type: 'leaveBell' } | { type: 'respawn' };
export type GameEvent =
  | { type: 'swing'; actorId: number; heavy: boolean; x: number; y: number; z: number }
  | { type: 'hit'; targetId: number; sourceId: number; dmg: number; x: number; y: number; z: number; heavy: boolean; crit: boolean }
  | { type: 'blocked' | 'parried' | 'guardBreak'; targetId: number; x: number; y: number; z: number }
  | { type: 'death'; actorId: number; kind: ActorKind; x: number; y: number; z: number }
  | { type: 'step' | 'dodge' | 'heal' | 'noStamina' | 'uiDenied'; x: number; y: number; z: number }
  | { type: 'hazardLive'; kind: HazardKind; x: number; y: number; z: number; radius: number }
  | { type: 'bossStart' | 'bossPhase' | 'bossDead'; kind: BossKind; name: string }
  | { type: 'pickup'; item: ItemRef } | { type: 'souls'; amount: number }
  | { type: 'bellLit' | 'rest' | 'areaEnter'; name: string }
  | { type: 'echoSummoned' | 'leverPulled' | 'levelUp' | 'weaponUpgraded' | 'playerDied' | 'victory' | 'lockOn' | 'respawned' };
export interface Game {
  readonly state: GameState;
  /** advance exactly 1/60 s */
  step(input: InputFrame): void;
  /** menu actions; returns false when not allowed */
  command(cmd: Command): boolean;
  /** events since last call */
  drainEvents(): GameEvent[];
  serialize(): string;
}
export const TICK = 1 / 60;
