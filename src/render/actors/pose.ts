import type { AttackMove } from '../../shared/types';
import { clamp, easeInOut, lerp, sat } from '../core/math';

/** Pose channels. Angles in degrees, lengths in body units (1 = a 1.8 m person), everything relative to the actor's facing.
 *  Azimuth 0 = ahead, positive = left, never wrapped, so an arm always travels round the front of the body. */
export const C = {
  /** weapon hand around the middle of the shoulders: azimuth, reach, height; then its elbow swivel */
  HA: 0, HR: 1, HY: 2, HE: 3,
  /** weapon: azimuth and elevation of the tip, roll of the edge (0 leads left, 180 right, -90 down) */
  BA: 4, BE: 5, BR: 6,
  /** free or shield hand, and which way the shield faces */
  LA: 7, LR: 8, LY: 9, LE: 10, SA: 11, SE: 12,
  /** 1 = left hand grips the shaft, and how far along (1 = its usual place) */
  TWO: 13, SLIDE: 14,
  /** torso twist (+ left), forward lean, side bend (+ right) */
  TW: 15, LN: 16, RL: 17,
  /** hips: right, down is negative, back is positive */
  PX: 18, PY: 19, PZ: 20,
  /** feet: right x/z, left x/z, and how much they are nailed to the ground */
  RX: 21, RZ: 22, LX: 23, LZ: 24, LOCK: 25,
  /** where the head looks */
  HD: 26, HP: 27,
  /** whole body: spin, lift, tumble (+ forwards) about PV, side roll */
  SPIN: 28, LIFT: 29, TUM: 30, PV: 31, SIDE: 32,
  /** upper-body share of the gait, spectral arms / extra flourish */
  GAIT: 33, EX: 34, N: 35,
} as const;
export type Pose = Float32Array;
export type Key = Partial<Record<Exclude<keyof typeof C, 'N'>, number>>;
const NAMES = Object.keys(C).filter(k => k !== 'N') as Exclude<keyof typeof C, 'N'>[];
export const newPose = (): Pose => new Float32Array(C.N);

/** How a body and its weapon like to be held. Attack poses are offsets and replacements on top of this. */
export interface Style {
  guard: Pose; ready: Pose;
  /** 0 = flicks from the wrist, 1 = the weapon swings the body */
  mass: number;
  /** both hands on the weapon in combat */
  two: boolean; shield: 0 | 1 | 2;
  /** weapon family changes a few keys */
  fam: 'sword' | 'pole' | 'crook' | 'maul' | 'bow' | 'none';
  /** shaft length in body units, to keep tips out of the floor */
  len: number;
  /** how far down a tall one points to strike somebody of ordinary height, degrees */
  aim: number;
}
export function key(base: Pose, k: Key): Pose { const p = base.slice(); for (const n of NAMES) if (k[n] !== undefined) p[C[n]] = k[n]!; return p; }
export const REST_KEY: Key = {
  HA: -48, HR: 0.36, HY: -0.5, HE: 0, BA: -40, BE: -38, BR: 0, LA: 58, LR: 0.3, LY: -0.52, LE: 0, SA: 40, SE: 0, TWO: 0, SLIDE: 1, TW: 0, LN: 3, RL: 0,
  PX: 0, PY: -0.012, PZ: 0, RX: 0.12, RZ: 0.05, LX: -0.12, LZ: -0.05, LOCK: 1, HD: 0, HP: 0, SPIN: 0, LIFT: 0, TUM: 0, PV: 0.5, SIDE: 0, GAIT: 1, EX: 0,
};
export const BASE = key(newPose(), REST_KEY);

const mixInto = (o: Pose, a: Pose, b: Pose, t: number): void => { for (let i = 0; i < C.N; i++) o[i] = a[i] + (b[i] - a[i]) * t; };

/** A move is a list of [time, pose, ease-in shape] over its three phases; time runs 0..1 windup, 1..2 active, 2..3 recovery. */
export type Ease = 'io' | 'in' | 'out' | 'lin' | 'soft';
export interface Track { t: number[]; k: Pose[]; e: Ease[] }
const EASE: Record<Ease, (t: number) => number> = { io: easeInOut, in: t => t * t * t, out: t => 1 - (1 - t) ** 3, lin: t => t, soft: t => t * t * (3 - 2 * t) };
export function sample(tr: Track, t: number, out: Pose): void {
  const n = tr.t.length;
  if (t <= tr.t[0]) { out.set(tr.k[0]); return; }
  for (let i = 1; i < n; i++) if (t <= tr.t[i]) { mixInto(out, tr.k[i - 1], tr.k[i], EASE[tr.e[i]]((t - tr.t[i - 1]) / (tr.t[i] - tr.t[i - 1]))); return; }
  out.set(tr.k[n - 1]);
}

/** Phase time 0..3 from seconds. */
export function phaseOf(m: AttackMove, t: number): number {
  if (t < m.windup) return m.windup > 0 ? t / m.windup : 1;
  if (t < m.windup + m.active) return 1 + (t - m.windup) / m.active;
  return 2 + sat((t - m.windup - m.active) / m.recovery);
}

/** Where in its track each blow meets its target. */
export const CONTACT: Partial<Record<AttackMove['anim'], number>> = { slashR: 1.42, slashL: 1.42, sweep: 1.42, overhead: 1.62, slam: 1.92, leap: 1.9, thrust: 1.5, riposte: 1.45, spin: 1.15, cast: 1.1 };
/** Which moment of the track is shown at phase `p`. Blows land from the first instant of the active phase, and that is where the game holds its breath,
 *  so the weapon falls during the last of the windup and is on its target right then. One that may still be held back stays up until it is let go. */
export function shown(m: AttackMove, p: number, mass: number, held: boolean): number {
  const c = CONTACT[m.anim], top = 0.87; if (!c || p >= 2) return p;
  if (p >= 1) return c + (2 - c) * (1 - Math.pow(2 - p, 1.5)); if (held) return p;
  const a = 1 - clamp((0.06 + 0.1 * mass) / m.windup, 0.12, 0.45); if (p < a) return (p / a) * top;
  const up = (1 - top) * m.windup, s = ((p - a) / (1 - a)) * (up + (c - 1) * m.active); return s < up ? top + s / m.windup : 1 + (s - up) / m.active;
}

const D = 180 / Math.PI;
/** Direction of a horizontal cut by move: +1 right to left. Combos alternate even when both halves share an animation. */
const CUT: Record<string, 1 | -1> = { f2: -1, f3: 1, lh: -1, fr: 1, gr: 1, s3: 1, l4: 1 };

/** Builds the keyed track for one attack in one style. Cached by the caller. */
export function attackTrack(m: AttackMove, s: Style): Track {
  const G = s.ready, w = s.mass, two = s.two ? 1 : 0, half = Math.min(m.arc * D * 0.5, 100), pole = s.fam === 'pole', crook = s.fam === 'crook', aim = s.aim;
  const K = (k: Key, from: Pose = G): Pose => key(from, { TWO: two, GAIT: 0, HE: 0, LE: 0, ...k });
  const L = (o: number, h: number): number => lerp(o, h, w);
  const seq = (...r: [number, Pose, Ease][]): Track => ({ t: r.map(q => q[0]), k: r.map(q => q[1]), e: r.map(q => q[2]) });
  const reach = two ? 0.5 : 0.6, sh = s.shield ? { LA: 38, LR: 0.36, LY: -0.24, SA: 30, SE: 0 } : { LA: 75, LR: 0.4, LY: -0.3 };
  /** settle back into the guard */
  const home = (t: number): [number, Pose, Ease] => [t, G, 'soft'];
  switch (m.anim) {
    case 'slashR': case 'slashL': case 'sweep': {
      const d = m.anim === 'slashL' ? -1 : m.anim === 'sweep' ? CUT[m.id] ?? 1 : 1, wide = m.anim === 'sweep' ? 1 : 0, slant = crook ? 38 : 0, roll = d > 0 ? -slant : 180 + slant; // a crook is held aslant, or nobody would see its curl
      // a cut falls from the shoulder it started on; sweeps stay level and low
      const hi = wide ? L(8, 2) : L(34, 30), lo = wide ? -7 : -12, back = crook ? 122 : wide ? 172 : 158, up = crook ? 40 : hi, held = crook ? (d > 0 ? -66 : 246) : roll, down = aim * (wide ? 0.55 : 1.25), reachS = crook ? 0.5 : reach;
      const x = (a: number) => d * a;
      return seq(
        [0, G, 'lin'],
        [L(0.62, 0.56), K({ HA: x(d > 0 ? -(two ? 62 : 104) : -(two ? 50 : 78)), HR: two ? 0.3 : d > 0 ? 0.44 : 0.36, HY: wide ? -0.24 : L(0.04, 0.1), BA: x(-back), BE: up, BR: held, TW: x(-L(36, 58)), LN: L(2, -3), RL: x(-4), PX: x(-0.03), PY: -L(0.05, 0.12), PZ: L(0.04, 0.09), RX: d > 0 ? 0.16 : 0.13, RZ: d > 0 ? 0.2 : -0.12, LX: -0.14, LZ: d > 0 ? -0.12 : 0.17, HD: 0, ...sh }), 'io'],
        [0.86, K({ HA: x(d > 0 ? -(two ? 66 : 110) : -(two ? 54 : 84)), HR: two ? 0.29 : d > 0 ? 0.43 : 0.35, HY: wide ? -0.25 : L(0.05, 0.13), BA: x(-back - L(4, 10)), BE: up + 3, BR: held, TW: x(-L(40, 66)), LN: L(2, -5), RL: x(-5), PX: x(-0.03), PY: -L(0.055, 0.14), PZ: L(0.045, 0.11), RX: d > 0 ? 0.16 : 0.13, RZ: d > 0 ? 0.2 : -0.12, LX: -0.14, LZ: d > 0 ? -0.12 : 0.17, ...sh }), 'soft'],
        [1, K({ HA: x(d > 0 ? -(two ? 52 : 86) : -(two ? 40 : 62)), HR: two ? 0.36 : 0.45, HY: wide ? -0.24 : 0.04, BA: x(-half - L(26, 34)), BE: hi * 0.8 - down * 0.3, BR: roll, TW: x(-L(26, 40)), LN: L(7, 9), RL: 0, PX: 0, PY: -L(0.09, 0.16), PZ: -0.07, RX: d > 0 ? 0.15 : 0.12, RZ: d > 0 ? 0.2 : -0.38, LX: -0.13, LZ: d > 0 ? -0.4 : 0.22, ...sh }), 'in'],
        [1.42, K({ HA: x(-4), HR: reachS + (wide ? 0.02 : 0), HY: wide ? -0.24 : -0.12, BA: x(-half * 0.16 - L(4, 12)), BE: lerp(hi, lo, 0.62) - down, BR: roll, TW: x(L(8, 4)), LN: L(16, 21), RL: x(3), PY: -L(0.125, 0.19), PZ: -L(0.16, 0.19), RX: d > 0 ? 0.15 : 0.12, RZ: d > 0 ? 0.22 : -0.4, LX: -0.13, LZ: d > 0 ? -0.42 : 0.24, ...sh, LA: 95, LR: 0.42, LY: -0.34 }), 'lin'],
        [2, K({ HA: x(two ? 46 : 58), HR: reachS - 0.06, HY: wide ? -0.24 : -0.27, BA: x(half + L(22, 14)), BE: lo - down * 0.9, BR: roll, TW: x(L(30, 40)), LN: L(15, 20), RL: x(5), PY: -L(0.12, 0.185), PZ: -L(0.16, 0.18), RX: d > 0 ? 0.15 : 0.12, RZ: d > 0 ? 0.22 : -0.4, LX: -0.13, LZ: d > 0 ? -0.42 : 0.24, ...sh, LA: 112, LR: 0.42, LY: -0.4 }), 'lin'],
        [L(2.16, 2.24), K({ HA: x(two ? 62 : 82), HR: reachS - 0.12, HY: wide ? -0.24 : -0.32, BA: x(half + L(66, 72)), BE: lo - L(3, 10) - down * 0.5, BR: roll, TW: x(L(40, 58)), LN: L(9, 15), RL: x(6), PX: x(0.02), PY: -L(0.1, 0.185), PZ: -L(0.13, 0.14), RX: d > 0 ? 0.15 : 0.12, RZ: d > 0 ? 0.21 : -0.39, LX: -0.13, LZ: d > 0 ? -0.41 : 0.23, ...sh, LA: 118, LR: 0.4, LY: -0.42 }), 'out'],
        [L(2.42, 2.56), K({ HA: x(two ? 58 : 76), HR: reachS - 0.13, HY: wide ? -0.26 : -0.36, BA: x(half + L(60, 66)), BE: lo - L(6, 14) - down * 0.3, BR: roll, TW: x(L(33, 48)), LN: L(8, 13), RL: x(4), PY: -L(0.08, 0.15), PZ: -0.09, RX: d > 0 ? 0.15 : 0.12, RZ: d > 0 ? 0.18 : -0.33, LX: -0.13, LZ: d > 0 ? -0.35 : 0.19, ...sh }), 'soft'],
        home(3));
    }
    case 'overhead': case 'slam': case 'leap': {
      const slam = m.anim === 'slam', leap = m.anim === 'leap', deep = slam || leap ? 1 : 0, gx = crook ? 0 : pole ? 4 : 0;
      const up = K({ HA: -14, HR: 0.16, HY: L(0.36, 0.33), HE: 20, BA: gx, BE: L(142, 152), BR: -90, TW: -L(16, 9), LN: -L(9, 15), PY: L(0.0, 0.02), PZ: L(0.05, 0.09), RX: 0.15, RZ: 0.2, LX: -0.13, LZ: -0.13, HP: 6, ...(two ? {} : { LA: 22, LR: 0.44, LY: s.shield ? -0.2 : 0.02, SA: 10 }) });
      const raise = K({ HA: -60, HR: 0.36, HY: -0.3, BA: -30, BE: 62, BR: -90, TW: -24, LN: 9, PY: -L(0.09, 0.16), PZ: 0.03, RX: 0.15, RZ: 0.16, LX: -0.13, LZ: -0.1 });
      const hold = key(up, { BE: L(148, 160), LN: -L(12, 20), PY: L(0.012, 0.035), HY: L(0.37, 0.35), PZ: L(0.06, 0.11) });
      const front = { RX: 0.14, RZ: 0.25, LX: -0.13, LZ: -0.42 };
      const crouch = K({ HA: -72, HR: 0.36, HY: -0.24, BA: -120, BE: 10, BR: -90, TW: -30, LN: 24, PY: -0.26, PZ: 0.02, RX: 0.16, RZ: 0.18, LX: -0.14, LZ: -0.16, HP: -14 });
      const s1 = K({ HA: -10, HR: 0.3, HY: 0.38, HE: 14, BA: 0, BE: 98, BR: -90, TW: -4, LN: 3, PY: -0.04, PZ: -0.08, ...front, ...(two ? {} : { LA: 40, LR: 0.42, LY: -0.16, SA: 20 }) });
      const s2 = K({ HA: -6, HR: 0.56, HY: 0.04, BA: 0, BE: 30 - aim * 1.3, BR: -90, TW: 5, LN: 21 + deep * 6, PY: -0.12 - deep * 0.05, PZ: -0.17, ...front, ...(two ? {} : { LA: 70, LR: 0.4, LY: -0.28 }) });
      const tip = -lerp(20, 30, sat(deep * 0.5 + w * 0.5));
      const s3 = K({ HA: -5, HR: 0.5, HY: -0.34 - deep * 0.06, BA: 0, BE: tip, BR: -90, TW: 10, LN: 31 + deep * 9, PY: -0.17 - deep * 0.11, PZ: -0.18, ...front, HP: 16, ...(two ? {} : { LA: 92, LR: 0.4, LY: -0.36 }) });
      const s4 = key(s3, { BE: tip + L(4, 7), HY: -0.33 - deep * 0.05, LN: 28 + deep * 9 }), s5 = key(s3, { BE: tip - 2, HY: -0.37 - deep * 0.06, LN: 29 + deep * 8 });
      if (leap) return seq([0, G, 'lin'], [0.42, crouch, 'io'], [0.5, crouch, 'lin'], [0.72, key(up, { LIFT: L(0.85, 0.62), LOCK: 0, RX: 0.13, RZ: 0.2, LX: -0.13, LZ: -0.16, PY: 0 }), 'out'], [0.88, key(hold, { LIFT: L(0.72, 0.55), LOCK: 0, RX: 0.13, RZ: 0.24, LX: -0.13, LZ: -0.2 }), 'soft'], [1, key(s1, { LIFT: 0.2, LOCK: 0.4 }), 'in'], [1.45, s2, 'lin'], [2, s3, 'lin'], [2.1, s4, 'out'], [2.45, s5, 'soft'], home(3));
      return seq([0, G, 'lin'], [0.24, raise, 'soft'], [L(0.62, 0.6), up, 'io'], [0.88, hold, 'soft'], [1, s1, 'in'], [1.45, s2, 'lin'], [2, s3, 'lin'], [L(2.09, 2.12), s4, 'out'], [L(2.36, 2.55), s5, 'soft'], home(3));
    }
    case 'thrust': case 'riposte': {
      const rip = m.anim === 'riposte', slide = pole || crook;
      const pull = K({ HA: slide ? -92 : -88, HR: 0.33, HY: slide ? -0.3 : -0.2, HE: -16, BA: slide ? 6 : 8, BE: slide ? 6 : 5, BR: rip ? -90 : 0, SLIDE: 1, TW: -L(38, 46), LN: L(2, 0), PY: -L(0.07, 0.1), PZ: L(0.08, 0.1), RX: 0.15, RZ: 0.22, LX: -0.13, LZ: -0.14, ...(two ? {} : s.shield ? sh : { LA: 16, LR: 0.5, LY: -0.12 }) });
      const cock = key(pull, { HA: slide ? -100 : -96, HR: 0.36, TW: -L(44, 54), PZ: 0.1, PY: -L(0.085, 0.12) });
      const ex = K({ HA: -9, HR: two && !slide ? 0.54 : 0.63, HY: -0.07 - aim * 0.004, BA: 1, BE: -aim, BR: rip ? -90 : 0, SLIDE: slide ? 0.36 : 1, TW: 34, LN: 22, PY: -0.17, PZ: -0.24, RX: 0.13, RZ: -0.5, LX: -0.13, LZ: 0.28, ...(two ? {} : { LA: 104, LR: 0.44, LY: -0.26, SA: 70 }) });
      const mid = K({ HA: -34, HR: 0.46, HY: -0.13, BA: 3, BE: 2 - aim * 0.8, BR: rip ? -90 : 0, SLIDE: slide ? 0.7 : 1, TW: 0, LN: 13, PY: -0.12, PZ: -0.1, RX: 0.14, RZ: -0.4, LX: -0.13, LZ: 0.2, ...(two ? {} : { LA: 60, LR: 0.42, LY: -0.24 }) });
      if (rip) return seq([0, G, 'lin'], [0.6, pull, 'io'], [0.86, cock, 'soft'], [1, mid, 'in'], [1.5, ex, 'out'], [2, key(ex, { HR: 0.55, LN: 26 }), 'soft'], [2.4, key(ex, { HR: 0.5, BR: -35, LN: 23, PZ: -0.21 }), 'soft'], [2.62, key(pull, { BE: 14, HR: 0.36, LN: -4, PZ: 0.05 }), 'in'], home(3));
      return seq([0, G, 'lin'], [0.6, pull, 'io'], [0.88, cock, 'soft'], [1, mid, 'in'], [1.55, ex, 'out'], [2, key(ex, { HR: ex[C.HR] + 0.01, LN: 23 }), 'soft'], [2.22, key(ex, { LN: 21 }), 'soft'], [2.55, key(mid, { TW: -8 }), 'io'], home(3));
    }
    case 'spin': {
      const d = CUT[m.id] ?? 1, r = d > 0 ? (crook ? -38 : 0) : crook ? 218 : 180, coil = K({ HA: -d * 78, HR: two ? 0.32 : 0.42, HY: -0.12, BA: -d * (crook ? 124 : 160), BE: crook ? 34 : 8, BR: crook ? (d > 0 ? -66 : 246) : r, TW: -d * L(44, 60), LN: 6, PY: -0.13, PZ: 0.03, RX: 0.17, RZ: 0.12, LX: -0.17, LZ: -0.1, ...sh });
      const out = (sp: number, k: Key = {}): Pose => K({ HA: -d * 26, HR: two ? 0.46 : 0.58, HY: -0.16, BA: -d * 44, BE: -3 - aim * 0.8, BR: r, TW: -d * 8, LN: 12, PY: -0.12, RX: 0.15, RZ: 0.06, LX: -0.15, LZ: -0.06, SPIN: sp, ...(two ? {} : { LA: d * 92, LR: 0.52, LY: -0.1, SA: 90 }), ...k });
      return seq([0, G, 'lin'], [0.62, coil, 'io'], [0.88, key(coil, { TW: -d * L(50, 68), SPIN: -d * 14 }), 'soft'], [1, out(d * 10, { BA: -d * 80 }), 'in'], [1.5, out(d * 178), 'lin'], [2, out(d * 345), 'lin'], [2.22, out(d * 372, { HA: d * 20, BA: d * 38, TW: d * 22, LN: 10 }), 'out'], [2.5, out(d * 360, { HA: d * 24, HR: 0.4, HY: -0.3, BA: d * 34, BE: -12, TW: d * 18, LN: 8 }), 'soft'], [3, key(G, { SPIN: d * 360 }), 'soft']);
    }
    case 'charge': {
      const aim = K({ HA: -74, HR: 0.32, HY: -0.3, BA: 4, BE: 3, BR: 0, SLIDE: 1, TW: -30, LN: 6, PY: -0.15, PZ: 0.1, RX: 0.16, RZ: 0.24, LX: -0.14, LZ: -0.16, HP: -4, GAIT: 0.2, ...(two ? {} : sh) });
      const run = K({ HA: -52, HR: 0.42, HY: -0.24, BA: 2, BE: -1 - s.aim * 0.7, BR: 0, SLIDE: pole ? 0.75 : 1, TW: -14, LN: 27, PY: -0.12, PZ: -0.08, HP: -18, GAIT: 0.5, RX: 0.12, RZ: 0.1, LX: -0.12, LZ: -0.1, ...(two ? {} : sh) });
      const end = key(run, { HA: -14, HR: 0.56, HY: -0.12, SLIDE: pole ? 0.45 : 1, TW: 24, LN: 24, PY: -0.15, PZ: -0.2, RX: 0.13, RZ: -0.44, LX: -0.13, LZ: 0.27 });
      return seq([0, G, 'lin'], [0.55, aim, 'io'], [0.78, key(aim, { PY: -0.19, LN: 13, PZ: 0.12 }), 'soft'], [1, run, 'io'], [1.75, run, 'lin'], [2, end, 'out'], [2.3, key(end, { LN: 12, PZ: 0.03 }), 'out'], [2.6, key(aim, { LN: 4, PZ: 0.05 }), 'soft'], home(3));
    }
    case 'cast': {
      const wide = m.arc > 5;
      if (wide) { // both arms open, the whole body lifts, then everything is brought down
        const a = K({ TWO: 0, HA: -70, HR: 0.52, HY: 0.12, BA: -62, BE: 58, BR: 0, LA: 70, LR: 0.52, LY: 0.12, TW: 0, LN: 14, PY: -0.1, HP: 14 }), b = K({ TWO: 0, HA: -52, HR: 0.42, HY: 0.42, BA: -34, BE: 82, BR: 0, LA: 52, LR: 0.42, LY: 0.42, LN: -15, PY: 0.03, HP: 24, EX: 1 });
        return seq([0, G, 'lin'], [0.35, a, 'io'], [0.75, b, 'io'], [0.94, key(b, { LN: -19, HY: 0.44, LY: 0.44 }), 'soft'], [1.2, K({ TWO: 0, HA: -40, HR: 0.5, HY: -0.02, BA: -24, BE: 40, LA: 40, LR: 0.54, LY: -0.02, LN: 24, PY: -0.15, HP: -6, EX: 1 }), 'in'], [2, K({ TWO: 0, HA: -44, HR: 0.48, HY: -0.1, BA: -28, BE: 34, LA: 44, LR: 0.52, LY: -0.1, LN: 21, PY: -0.13, EX: 1 }), 'soft'], [2.35, K({ TWO: 0, HA: -46, HR: 0.44, HY: -0.2, BA: -30, BE: 30, LA: 46, LR: 0.42, LY: -0.24, LN: 12, PY: -0.07, EX: 0.4 }), 'soft'], home(3));
      }
      const gather = K({ TWO: 0, HA: -72, HR: 0.42, HY: -0.24, BA: -80, BE: 76, BR: 0, LA: 96, LR: 0.42, LY: 0.2, LE: 20, TW: 34, LN: -7, PY: -0.05, PZ: 0.07, HP: 4, EX: 0.7 });
      return seq([0, G, 'lin'], [0.45, gather, 'io'], [0.88, key(gather, { TW: 42, LA: 110, LY: 0.26, LN: -10, EX: 1 }), 'soft'], [1.1, K({ TWO: 0, HA: -84, HR: 0.42, HY: -0.3, BA: -96, BE: 66, BR: 0, LA: 4, LR: 0.64, LY: 0.06, TW: -26, LN: 15, PY: -0.09, PZ: -0.09, LX: -0.13, LZ: -0.28, RX: 0.15, RZ: 0.18, EX: 1 }), 'in'], [2, K({ TWO: 0, HA: -84, HR: 0.42, HY: -0.3, BA: -96, BE: 64, BR: 0, LA: 0, LR: 0.63, LY: 0.03, TW: -28, LN: 16, PY: -0.09, PZ: -0.09, LX: -0.13, LZ: -0.28, RX: 0.15, RZ: 0.18, EX: 0.8 }), 'soft'], [2.4, K({ TWO: 0, HA: -78, HR: 0.42, HY: -0.32, BA: -86, BE: 62, LA: 20, LR: 0.5, LY: -0.14, TW: -14, LN: 8, PY: -0.05, EX: 0.2 }), 'soft'], home(3));
    }
    case 'shoot': {
      // left arm carries the bow; the right one visits the quiver, then the string
      const bow = { LA: 6, LR: 0.63, LY: 0.03, SA: 0, SE: 3, TW: -62, LN: 2, RX: 0.17, RZ: 0.18, LX: -0.13, LZ: -0.2, HD: 0, PY: -0.04 };
      return seq([0, G, 'lin'], [0.2, K({ ...bow, TWO: 0, LR: 0.45, LY: -0.18, TW: -30, HA: -118, HR: 0.3, HY: -0.5, BA: -10, BE: 60 }), 'io'], [0.4, K({ ...bow, TWO: 0, LR: 0.56, LY: -0.02, TW: -44, HA: -6, HR: 0.48, HY: 0.02, BA: 0, BE: 3 }), 'io'], [0.78, K({ ...bow, TWO: 0, HA: -62, HR: 0.17, HY: 0.07, HE: 40, BA: 0, BE: 3 }), 'io'], [1, K({ ...bow, TWO: 0, TW: -65, HA: -68, HR: 0.18, HY: 0.075, HE: 42, BA: 0, BE: 3 }), 'soft'], [1.35, K({ ...bow, TWO: 0, TW: -66, HA: -112, HR: 0.4, HY: 0.1, HE: 30, BA: -30, BE: 20, LY: 0.05, LN: -2 }), 'out'], [2.3, K({ ...bow, TWO: 0, TW: -60, HA: -108, HR: 0.4, HY: -0.02, BA: -30, BE: 0 }), 'soft'], home(3));
    }
  }
}

/** Non-attack poses, sampled by progress 0..1 (or seconds for loops). */
export interface Moves { block: Pose; stagger: Track; parried: Track; broken: Track; heal: Track; parry: Track; dead: Track; deadBack: Track; rest: Pose; roll: Track; hop: Track; sprint: Pose; intro: Track }
export function bodyMoves(s: Style, G: Pose): Moves {
  const K = (k: Key, from: Pose = G): Pose => key(from, { GAIT: 0, ...k });
  const seq = (...r: [number, Pose, Ease][]): Track => ({ t: r.map(q => q[0]), k: r.map(q => q[1]), e: r.map(q => q[2]) });
  const low = s.len > 1.1 ? { BA: -62, BE: 24 } : { BA: -70, BE: -14 };
  const block = s.shield === 2 ? K({ TWO: 0, HA: -76, HR: 0.36, HY: -0.36, ...low, LA: 8, LR: 0.37, LY: -0.4, LE: -14, SA: 0, SE: 2, TW: -8, LN: 10, PY: -0.12, RX: 0.15, RZ: 0.18, LX: -0.13, LZ: -0.12, GAIT: 0.15 })
    : s.shield === 1 ? K({ TWO: 0, HA: -78, HR: 0.36, HY: -0.32, ...low, LA: 6, LR: 0.45, LY: -0.12, LE: -10, SA: 0, SE: 4, TW: -20, LN: 8, PY: -0.09, RX: 0.15, RZ: 0.18, LX: -0.13, LZ: -0.12, GAIT: 0.15 })
      : K({ TWO: s.fam === 'bow' || s.fam === 'none' ? 0 : 1, HA: -42, HR: 0.4, HY: -0.06, BA: 62, BE: s.len > 1.3 ? 48 : 26, BR: 0, TW: -10, LN: 4, PY: -0.09, PZ: 0.03, RX: 0.16, RZ: 0.18, LX: -0.13, LZ: -0.1, LA: 30, LR: 0.42, LY: 0.02, SA: 20, GAIT: 0.15 });
  const recoil = K({ TWO: 0, HA: -84, HR: 0.42, HY: -0.32, BA: -96, BE: -22, LA: 76, LR: 0.44, LY: -0.24, SA: 70, TW: 16, LN: -20, RL: 6, PY: -0.06, PZ: 0.12, RX: 0.14, RZ: 0.26, LX: -0.15, LZ: 0.02, HD: 14, HP: 14 });
  const flung = K({ TWO: 0, HA: -108, HR: 0.52, HY: 0.16, BA: -140, BE: 42, LA: 84, LR: 0.46, LY: -0.1, SA: 80, TW: -34, LN: -17, RL: -5, PY: -0.03, PZ: 0.14, RX: 0.15, RZ: 0.3, LX: -0.15, LZ: 0.0, HP: 16, HD: -8 });
  const kneel = K({ TWO: 0, HA: -52, HR: 0.32, HY: -0.52, BA: -48, BE: -30, LA: 42, LR: 0.3, LY: -0.55, SA: 60, TW: 6, LN: 34, PY: -0.41, PZ: 0.02, RX: 0.12, RZ: 0.36, LX: -0.13, LZ: -0.13, HP: -34 });
  const flask = K({ TWO: 0, HA: -62, HR: 0.32, HY: -0.5, BA: -62, BE: -34, LA: 34, LR: 0.24, LY: -0.42, SA: 85, TW: 6, LN: 4, GAIT: 0.4 });
  const drink = K({ TWO: 0, HA: -64, HR: 0.33, HY: -0.5, BA: -66, BE: -32, LA: 8, LR: 0.19, LY: 0.15, LE: 26, SA: 90, TW: -4, LN: -8, HP: 24, GAIT: 0.4 });
  const tuck = K({ TWO: 0, HA: -44, HR: 0.36, HY: -0.36, BA: -80, BE: -4, LA: 34, LR: 0.32, LY: -0.34, SA: 40, LN: 72, PY: -0.42, PZ: 0.1, LOCK: 0, RX: 0.1, RZ: -0.02, LX: -0.1, LZ: -0.1, HP: -42, PV: 0.42 });
  const flat = { LOCK: 0, GAIT: 0, TWO: 0, HP: 0 };
  const prone = K({ ...flat, HA: -58, HR: 0.52, HY: 0.1, BA: -70, BE: 0, LA: 46, LR: 0.5, LY: 0.12, LN: 0, PY: 0, RX: 0.13, RZ: 0.02, LX: -0.12, LZ: 0.05, TUM: 87, PV: 0.0, LIFT: 0.13, HD: 40 });
  const supine = K({ ...flat, HA: -88, HR: 0.52, HY: -0.02, BA: -100, BE: 0, LA: 82, LR: 0.5, LY: -0.06, LN: 0, PY: 0, RX: 0.15, RZ: 0.0, LX: -0.14, LZ: -0.03, TUM: -87, PV: 0.0, LIFT: 0.14, HD: -25 });
  return {
    block,
    stagger: seq([0, G, 'lin'], [0.22, recoil, 'out'], [0.5, key(recoil, { LN: -13, PZ: 0.09, TW: 8 }), 'soft'], [1, G, 'io']),
    parried: seq([0, G, 'lin'], [0.1, flung, 'out'], [0.3, key(flung, { BA: -152, HA: -114, LN: -21 }), 'soft'], [0.42, kneel, 'io'], [0.86, key(kneel, { LN: 30 }), 'soft'], [1, G, 'io']),
    broken: seq([0, G, 'lin'], [0.12, recoil, 'out'], [0.3, kneel, 'io'], [0.8, key(kneel, { LN: 29, HP: -26 }), 'soft'], [1, G, 'io']),
    heal: seq([0, G, 'lin'], [0.2, flask, 'io'], [0.42, drink, 'io'], [0.68, key(drink, { LN: -12, HP: 31, LY: 0.17 }), 'soft'], [0.84, flask, 'io'], [1, G, 'io']),
    parry: seq([0, G, 'lin'], [0.09, K({ TWO: 0, HA: -84, HR: 0.36, HY: -0.34, ...low, LA: 58, LR: 0.36, LY: -0.18, SA: 42, SE: 0, TW: 24, LN: 4, PY: -0.07 }), 'soft'], [0.3, K({ TWO: 0, HA: -88, HR: 0.38, HY: -0.34, ...low, LA: -6, LR: 0.56, LY: 0.0, SA: -24, SE: 10, TW: -34, LN: 10, PY: -0.09, LX: -0.13, LZ: -0.24, RX: 0.15, RZ: 0.18 }), 'out'], [0.5, K({ TWO: 0, HA: -88, HR: 0.38, HY: -0.34, ...low, LA: -16, LR: 0.52, LY: 0.06, SA: -44, SE: 14, TW: -40, LN: 7, PY: -0.08, LX: -0.13, LZ: -0.24, RX: 0.15, RZ: 0.18 }), 'soft'], [1, G, 'io']),
    dead: seq([0, G, 'lin'], [0.13, recoil, 'out'], [0.38, kneel, 'io'], [0.5, key(kneel, { LN: 44, PY: -0.43 }), 'soft'], [0.8, prone, 'in'], [0.86, key(prone, { LIFT: 0.15, TUM: 84 }), 'out'], [1, prone, 'soft']),
    deadBack: seq([0, G, 'lin'], [0.18, key(flung, { LN: -28 }), 'out'], [0.34, key(kneel, { LN: -18, PY: -0.3, PZ: 0.16, HP: 24 }), 'io'], [0.66, supine, 'in'], [0.74, key(supine, { LIFT: 0.17, TUM: -84 }), 'out'], [1, supine, 'soft']),
    rest: K({ TWO: 0, HA: -20, HR: 0.36, HY: -0.4, BA: 34, BE: -9, LA: 30, LR: 0.33, LY: -0.42, SA: 100, TW: 0, LN: 14, PY: -0.45, PZ: 0.04, RX: 0.14, RZ: 0.34, LX: -0.14, LZ: -0.12, HP: -14 }),
    roll: seq([0, K({ LN: 26, PY: -0.18, PZ: -0.05, LOCK: 0.6, PV: 0.42 }), 'lin'], [0.16, key(tuck, { TUM: 38 }), 'soft'], [0.4, key(tuck, { TUM: 188 }), 'lin'], [0.62, key(tuck, { TUM: 318, PY: -0.36 }), 'lin'], [0.76, K({ TUM: 360, LN: 32, PY: -0.27, LOCK: 0.5, PV: 0.42, RZ: 0.18, LZ: -0.22, LX: -0.13, RX: 0.14 }), 'out'], [1, key(G, { TUM: 360, PV: 0.42 }), 'soft']),
    hop: seq([0, K({ PY: -0.12, LN: 16 }), 'lin'], [0.3, K({ PY: -0.03, LN: 20, LIFT: 0.13, LOCK: 0, RX: 0.13, RZ: -0.1, LX: -0.12, LZ: -0.2, LA: 72, LR: 0.42, LY: -0.3 }), 'out'], [0.62, K({ PY: -0.17, LN: 24, LIFT: 0, LOCK: 0.8, RX: 0.15, RZ: 0.2, LX: -0.14, LZ: -0.16 }), 'soft'], [1, G, 'soft']),
    sprint: K({ TWO: 0, HA: -98, HR: 0.36, HY: -0.46, BA: -150, BE: s.len > 1.3 ? 8 : -6, BR: 0, LN: 22, PY: -0.05, GAIT: 1, SA: 76, ...(s.shield ? { LA: 62, LR: 0.32, LY: -0.4 } : {}), HP: -14 }),
    intro: seq([0, kneel, 'lin'], [0.42, key(kneel, { HP: -20, LN: 28 }), 'soft'], [0.78, key(G, { LN: -8, HP: 10 }), 'io'], [1, G, 'soft']),
  };
}

// ---- guards

const POLE = (k: Key): Key => ({ HA: -42, HR: 0.34, HY: -0.34, BA: 12, BE: 28, TWO: 1, LA: 20, LR: 0.4, LY: -0.2, ...k });
/** Relaxed and combat-ready holds for each weapon family. `long` marks shafts too long to dangle. */
export function makeStyle(fam: Style['fam'], mass: number, two: boolean, shield: 0 | 1 | 2, len: number, post: Key = {}, aim = 0): Style {
  let g: Key, r: Key;
  const off: Key = shield === 2 ? { LA: 34, LR: 0.34, LY: -0.42, SA: 22, SE: 0 } : shield === 1 ? { LA: 44, LR: 0.36, LY: -0.36, SA: 34, SE: 0 } : { LA: 58, LR: 0.31, LY: -0.52 };
  switch (fam) {
    case 'sword':
      if (mass > 0.7) { // slab across the shoulder
        g = { HA: -34, HR: 0.3, HY: -0.24, BA: 168, BE: 38, BR: 180, TWO: two ? 0.0 : 0, LN: 5 };
        r = { HA: -30, HR: 0.36, HY: -0.3, BA: -24, BE: 42, BR: -40, TWO: two ? 1 : 0, LN: 7, PY: -0.05, TW: -12, RZ: 0.15, LZ: -0.13 };
      } else {
        g = { HA: -66, HR: 0.35, HY: -0.5, BA: -152, BE: len > 0.45 ? -20 : -28, BR: -90 }; // trails low behind the hip
        r = { HA: -36, HR: 0.38, HY: -0.34, BA: -6, BE: mass < 0.2 ? 24 : 32, BR: -70, TWO: two ? 1 : 0, LN: 6, PY: -0.045, TW: -14, RZ: 0.15, LZ: -0.13, ...(shield ? { LA: 20, LR: 0.42, LY: -0.24, SA: 12 } : {}) };
        if (mass < 0.2 && !shield) r = { ...r, HA: -64, HR: 0.36, HY: -0.36, BA: -128, BE: -8, BR: 0, TW: -24, TWO: two ? 1 : 0 };
      }
      break;
    case 'maul':
      g = { HA: -40, HR: 0.31, HY: -0.24, BA: 172, BE: 46, BR: 180, LN: 5 };
      r = { HA: -48, HR: 0.36, HY: -0.4, BA: -62, BE: 18, BR: -60, TWO: two ? 1 : 0, LN: 9, PY: -0.06, TW: -14, RZ: 0.15, LZ: -0.13 };
      break;
    case 'pole':
      g = { HA: -52, HR: 0.36, HY: -0.2, BA: -52, BE: 84, BR: 0 };
      r = POLE({ BA: 10, BE: 22, TWO: two ? 1 : 0, LN: 6, PY: -0.055, TW: -26, RZ: 0.17, LZ: -0.14, ...(two ? {} : off) });
      break;
    case 'crook':
      // the crook always turns its flat side to whoever looks from ahead or behind, and uncurls away from the head
      g = { HA: -46, HR: 0.36, HY: -0.2, BA: -84, BE: 82, BR: -90 };
      r = { HA: -46, HR: 0.37, HY: -0.04, BA: -84, BE: 74, BR: -90, TWO: two ? 1 : 0, LN: 7, PY: -0.055, TW: -16, RZ: 0.16, LZ: -0.13 };
      break;
    case 'bow':
      g = { HA: -58, HR: 0.31, HY: -0.52, BA: -10, BE: 0, LA: 40, LR: 0.38, LY: -0.42, SA: 24, SE: -8 };
      r = { HA: -52, HR: 0.32, HY: -0.4, BA: -10, BE: 0, LA: 24, LR: 0.46, LY: -0.26, SA: 10, SE: 0, LN: 7, PY: -0.05, TW: -30, RZ: 0.15, LZ: -0.13 };
      break;
    default: g = { HA: -58, HR: 0.31, HY: -0.52 }; r = {};
  }
  const guard = key(BASE, { ...off, ...g }), ready = key(BASE, { ...off, ...g, ...r });
  for (const n of NAMES) if (post[n] !== undefined) { guard[C[n]] += post[n]!; ready[C[n]] += post[n]!; }
  return { guard, ready, mass, two, shield, fam, len, aim };
}
