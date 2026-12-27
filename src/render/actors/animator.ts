import type { Actor, ActorKind, AttackMove } from '../../shared/types';
import { TAU, bump, damp, sat, smooth, wrapPi } from '../core/math';
import { WEAPONS } from '../../shared/content';
import { C, type Key, type Moves, type Pose, type Style, type Track, attackTrack, bodyMoves, key, newPose, phaseOf, sample, shown } from './pose';

type Row = [number, Key, 'io' | 'in' | 'out' | 'lin' | 'soft'];
/** Poses that belong to one creature: how it waits, how it enters, how it roars into its second phase. */
interface Acts { dormant?: Key; intro?: Row[]; roar?: Row[] }
const ARMS_WIDE: Key = { TWO: 0, HA: -74, HR: 0.52, HY: 0.06, BA: -78, BE: 48, BR: 0, LA: 74, LR: 0.52, LY: 0.06, LN: -17, PY: -0.05, PZ: 0.05, HP: 24, EX: 1, GAIT: 0, RX: 0.18, RZ: 0.12, LX: -0.18, LZ: 0.02 };
const CROUCH: Key = { TWO: 0, HA: -26, HR: 0.36, HY: -0.36, BA: -34, BE: -14, BR: -90, LA: 30, LR: 0.34, LY: -0.4, LN: 40, PY: -0.24, PZ: 0.02, HP: -26, GAIT: 0, RX: 0.18, RZ: 0.1, LX: -0.18, LZ: -0.06 };
const ROAR: Row[] = [[0.14, CROUCH, 'out'], [0.36, { ...CROUCH, LN: 47, PY: -0.28 }, 'soft'], [0.5, ARMS_WIDE, 'in'], [0.8, { ...ARMS_WIDE, LN: -20, HP: 28 }, 'soft']];
const ACTS: Partial<Record<ActorKind, Acts>> = {
  guardiao: { dormant: { TWO: 0, HA: -34, HR: 0.4, HY: -0.5, BA: -24, BE: -72, BR: -90, LA: 40, LR: 0.34, LY: -0.56, LN: 22, HP: -18, PY: -0.05, GAIT: 0 } },
  coveiro: {
    // both hands folded over the planted shovel
    dormant: { TWO: 0, HA: -4, HR: 0.46, HY: -0.03, BA: 0, BE: -86, BR: 180, LA: 3, LR: 0.44, LY: 0.03, LN: 26, HP: -24, PY: -0.06, GAIT: 0, RX: 0.16, RZ: 0.06, LX: -0.16, LZ: 0.02 },
    intro: [[0.2, { TWO: 0, HA: -4, HR: 0.44, HY: 0.0, BA: 0, BE: -86, BR: 180, LA: 3, LR: 0.44, LY: 0.04, LN: 18, HP: 4, PY: -0.04, GAIT: 0 }, 'soft'], [0.4, { TWO: 1, HA: -52, HR: 0.36, HY: -0.3, BA: -60, BE: 4, BR: -90, LN: 24, PY: -0.12, TW: -26, GAIT: 0 }, 'io'], [0.58, { ...ARMS_WIDE, BE: 62 }, 'in'], [0.84, { ...ARMS_WIDE, BE: 58, LN: -20 }, 'soft']],
    roar: ROAR,
  },
  abadessa: {
    dormant: { TWO: 0, HA: -46, HR: 0.42, HY: -0.24, BA: -84, BE: 86, BR: -90, LA: 10, LR: 0.24, LY: -0.12, LE: -20, LN: 9, HP: -26, GAIT: 0 },
    intro: [[0.3, { TWO: 0, HA: -46, HR: 0.42, HY: -0.22, BA: -84, BE: 86, BR: -90, LA: 14, LR: 0.26, LY: -0.08, LN: 2, HP: 2, GAIT: 0 }, 'soft'], [0.52, { TWO: 0, HA: -64, HR: 0.46, HY: 0.16, BA: -150, BE: 30, BR: 0, LA: 60, LR: 0.5, LY: 0.06, TW: -30, LN: -8, HP: 12, GAIT: 0, EX: 1 }, 'io'], [0.72, { TWO: 1, HA: -20, HR: 0.44, HY: -0.14, BA: 40, BE: 4, BR: 0, TW: 26, LN: 12, GAIT: 0, EX: 0.6 }, 'in']],
    roar: [[0.16, { ...CROUCH, BE: 30, BR: 0, LN: 46 }, 'out'], [0.38, { ...CROUCH, BE: 34, BR: 0, LN: 50, LA: 12, LR: 0.24, LY: 0.08 }, 'soft'], [0.52, { ...ARMS_WIDE, LIFT: 0.16, LN: -22 }, 'in'], [0.82, { ...ARMS_WIDE, LIFT: 0.2, LN: -24 }, 'soft']],
  },
  rei_badalo: {
    dormant: { TWO: 0, HA: -12, HR: 0.44, HY: -0.12, BA: 0, BE: -84, BR: 0, LA: 8, LR: 0.42, LY: -0.08, LN: 22, HP: -22, PY: -0.36, PZ: 0.02, RX: 0.16, RZ: 0.3, LX: -0.17, LZ: -0.12, GAIT: 0 },
    intro: [[0.18, { TWO: 0, HA: -12, HR: 0.44, HY: -0.1, BA: 0, BE: -84, BR: 0, LA: 8, LR: 0.42, LY: -0.06, LN: 20, HP: 2, PY: -0.35, RX: 0.16, RZ: 0.3, LX: -0.17, LZ: -0.12, GAIT: 0 }, 'soft'], [0.5, { TWO: 0, HA: -40, HR: 0.42, HY: -0.3, BA: -30, BE: -30, BR: -90, LA: 44, LR: 0.42, LY: -0.3, LN: 8, RL: -9, PY: -0.04, GAIT: 0 }, 'io'], [0.64, { ...ARMS_WIDE, RL: 7, BE: 40 }, 'in'], [0.86, { ...ARMS_WIDE, RL: -4, LN: -20, BE: 44 }, 'soft']],
    roar: ROAR,
  },
};
const track = (rows: Row[], from: Pose, base: Pose, to: Pose): Track => ({ t: [0, ...rows.map(r => r[0]), 1], k: [from, ...rows.map(r => key(base, r[1])), to], e: ['lin', ...rows.map(r => r[2]), 'soft'] });

/** Seconds a body needs to hit the ground, by size. */
export const fallTime = (u: number): number => 1.15 + (u - 1) * 0.62;

/** Picks and blends poses from the actor's action. Every change is inertialised: the difference to the old pose decays over a few frames. */
export class Animator {
  readonly out = newPose();
  private readonly tgt = newPose(); private readonly off = newPose(); private readonly idle = newPose();
  private readonly tracks = new Map<string, Track>();
  private moves!: Moves; private dormant!: Pose; private introT!: Track; private roarT!: Track;
  private kind = ''; private move: AttackMove | null = null; private last = 0; private s = 1; private dur = 0.18;
  /** 0 relaxed, 1 weapon up */
  combat = 0;
  /** the moment of the attack that is on show: 0..1 windup, 1..2 the cut, 2..3 recovery */
  phase = 0;
  private fl = 0; private flSide = 1; private rec = 0; private lastHit = 99; private hop = false; private backwards = false; private seed: number;
  fresh = true;

  constructor(private style: Style, private readonly who: ActorKind, private readonly u: number, id: number) { this.seed = id * 1.7; this.setStyle(style); }
  get twoHanded(): boolean { return this.style.two; }
  setStyle(s: Style): void {
    this.style = s; this.tracks.clear(); this.moves = bodyMoves(s, s.ready);
    const a = ACTS[this.who] ?? {};
    this.dormant = a.dormant ? key(s.guard, a.dormant) : s.guard;
    this.introT = a.intro ? track(a.intro, this.dormant, s.ready, s.ready) : this.moves.intro;
    this.roarT = a.roar ? track(a.roar, s.ready, s.ready, s.ready) : this.moves.intro;
  }
  private trackOf(m: AttackMove): Track { let t = this.tracks.get(m.id); if (!t) this.tracks.set(m.id, t = attackTrack(m, this.style)); return t; }
  /** impact on a raised guard */
  recoil(k: number): void { this.rec = Math.min(1.4, this.rec + k); }

  /** `t` is the interpolated action time; `yawing` how fast the actor turns (rad/s). */
  update(a: Actor, t: number, dt: number, time: number, fight: boolean, yawing: number): Pose {
    const A = a.action, o = this.tgt, M = this.moves, boss = this.dormant !== this.style.guard;
    const restart = A.kind === 'attack' && (A.move !== this.move || t < this.last - 0.05);
    const change = A.kind !== this.kind || restart || (t < this.last - 0.05 && !LOOP.has(A.kind));
    if (change && A.kind === 'dodge') this.hop = this.backwards = false;
    if (A.kind === 'dodge' && t < 0.05) this.hop = Math.abs(a.moveDir) > 2.2 && Math.abs(yawing) < 6;
    if (A.kind === 'dead' && change) this.backwards = Math.abs(a.moveDir) < 1.6 && a.speed > 1 ? false : ((a.id * 7919) & 3) === 0;
    this.combat = damp(this.combat, fight ? 1 : 0, fight ? 9 : 1.6, dt);
    const g = this.style.guard, r = this.style.ready, idle = this.idle, c = smooth(0, 1, this.combat);
    const base = boss && !a.aggro && a.action.kind === 'idle' ? this.dormant : null;
    for (let i = 0; i < C.N; i++) idle[i] = base ? base[i] : g[i] + (r[i] - g[i]) * c;
    switch (A.kind) {
      case 'idle': case 'move': o.set(idle); this.alive(o, a, time, 1 - c * 0.6); break;
      case 'sprint': o.set(M.sprint); break;
      case 'block': o.set(M.block); break;
      case 'attack':
        if (A.move) {
          const m = A.move, w = m.windup, held = a.kind === 'player' && !!a.weapon && WEAPONS[a.weapon].heavy.id === m.id, p = phaseOf(m, A.t >= w ? Math.max(t, w) : t), to = held && A.charge > 0 && p < 1 ? 1 - 0.1 * smooth(0, 0.3, A.charge) : shown(m, p, this.style.mass, held);
          // what was held back comes round in real time, even while the game stands still
          this.phase = change ? to : held ? Math.min(to, this.phase + dt * 20) : to; sample(this.trackOf(m), this.phase, o);
          if (A.charge > 0 && p < 1) { const k = A.charge, q = Math.sin(time * 57) * k * k; o[C.LN] -= 4 * k; o[C.TW] -= 5 * k; o[C.PY] -= 0.025 * k; o[C.BE] += q * 1.6; o[C.BA] += Math.sin(time * 43) * k * k * 1.5; o[C.PX] += q * 0.004; } }
        break;
      case 'dodge': sample(this.hop ? M.hop : M.roll, sat(t / A.dur), o); break;
      case 'parry': sample(M.parry, sat(t / A.dur), o); break;
      case 'heal': sample(M.heal, sat(t / A.dur), o); break;
      case 'stagger': sample(M.stagger, sat(t / A.dur), o); break;
      case 'parried': sample(M.parried, sat(t / A.dur), o); break;
      case 'broken': sample(M.broken, sat(t / A.dur), o); o[C.LN] += Math.sin(time * 3.4) * 2; break;
      case 'dead': sample(this.backwards ? M.deadBack : M.dead, sat(t / fallTime(this.u)), o); break;
      case 'rest': o.set(M.rest); break;
      case 'intro': sample(a.phase > 1 ? this.roarT : this.introT, sat(t / A.dur), o); if (boss) this.tremble(o, sat(t / A.dur), time); break;
    }
    if (change) {
      this.dur = this.fresh ? 0.001 : blendTime(A.kind, A.move, this.kind);
      for (let i = 0; i < C.N; i++) this.off[i] = this.out[i] - o[i];
      // whole turns are not a difference
      for (const i of [C.SPIN, C.TUM, C.SIDE]) this.off[i] = (wrapPi((this.off[i] / 360) * TAU) / TAU) * 360;
      this.s = 0; this.kind = A.kind; this.move = A.move; this.fresh = false;
    }
    this.last = t;
    this.s = Math.min(1, this.s + dt / this.dur);
    const x = this.s, k = 1 - x * x * x * (x * (x * 6 - 15) + 10), out = this.out;
    for (let i = 0; i < C.N; i++) out[i] = o[i] + this.off[i] * k;
    this.layers(out, a, dt);
    return out;
  }
  /** Shifting weight, looking about, a hand that settles. */
  private alive(o: Pose, a: Actor, time: number, k: number): void {
    const t = time + this.seed, s = Math.sin(t * 0.53), q = Math.sin(t * 0.31 + 1.7), still = a.speed < 0.2 ? 1 : 0;
    o[C.PX] += s * 0.018 * k * still; o[C.RL] += s * 1.6 * k * still; o[C.HD] += (Math.sin(t * 0.23) + q * 0.6) * 11 * k * (a.aggro ? 0.15 : 1); o[C.HP] += q * 3 * k;
    o[C.BA] += q * 3 * k; o[C.BE] += s * 1.5 * k; o[C.TW] += q * 3 * k * still;
  }
  private tremble(o: Pose, t: number, time: number): void { const k = bump(sat((t - 0.45) / 0.42)); o[C.HD] += Math.sin(time * 41) * 2.4 * k; o[C.LN] += Math.sin(time * 33) * 1.1 * k; o[C.HY] += Math.sin(time * 37) * 0.006 * k; }
  private layers(o: Pose, a: Actor, dt: number): void {
    if (a.hitT < this.lastHit - 0.02 && a.hitT < 0.12) { this.fl = 1; this.flSide = -this.flSide; }
    this.lastHit = a.hitT;
    this.fl = damp(this.fl, 0, 9, dt); this.rec = damp(this.rec, 0, 10, dt);
    const heavy = a.kind === 'guardiao' || a.radius > 0.8 ? 0.45 : 1, f = Math.sin(sat(this.fl) * Math.PI * 0.92) * heavy * (a.action.kind === 'dead' ? 0 : 1);
    if (f > 0.002) { o[C.LN] -= 11 * f; o[C.TW] += 15 * f * this.flSide; o[C.RL] += 6 * f * this.flSide; o[C.HP] += 9 * f; o[C.HD] -= 10 * f * this.flSide; o[C.PZ] += 0.035 * f; }
    const r = this.rec; if (r > 0.002) { o[C.PZ] += 0.07 * r; o[C.LN] -= 7 * r; o[C.LR] -= 0.07 * r; o[C.LY] += 0.02 * r; o[C.PY] -= 0.03 * r; o[C.SE] += 8 * r; }
  }
}
const LOOP = new Set(['idle', 'move', 'sprint', 'block', 'rest']);
function blendTime(to: string, m: AttackMove | null, from: string): number {
  switch (to) {
    case 'attack': return m ? Math.min(0.17, m.windup * 0.72) : 0.15;
    case 'dodge': return 0.07; case 'parry': return 0.05; case 'block': return from === 'attack' ? 0.16 : 0.1; case 'stagger': case 'parried': case 'broken': return 0.07;
    case 'dead': return 0.12; case 'rest': return 0.55; case 'heal': return 0.12; case 'sprint': return 0.24; case 'intro': return 0.2;
    default: return from === 'attack' || from === 'dodge' ? 0.22 : from === 'rest' || from === 'intro' ? 0.4 : 0.2;
  }
}
