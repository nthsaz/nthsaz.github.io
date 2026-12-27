import type { HazardKind } from '../../shared/types';
import type { AreaId } from '../../shared/world';
import type { Synth } from './synth';

/** w: weight 0 (dagger, cloth) .. 1 (slab, bronze giant). */
export interface Shape { w: number; area?: AreaId }
export type Sound = (s: Synth, out: AudioNode, t: number, o: Shape) => number;
const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** Ringing plate: a shield, a helm, a bronze hide. */
const PLATE = [[1, .5, .26], [2.32, .42, .2], [3.61, .3, .15], [5.19, .24, .1], [7.27, .16, .06], [9.4, .1, .04]] as const;
const FERRUM = [[1, .6, .5], [2.756, .5, .34], [5.404, .3, .2], [8.933, .16, .1]] as const;
/** The title bell, and the note everything else leans on: D. */
export const TOLL = 146.83;

const hit: Sound = (s, out, t, { w }) => {
  const k = rnd(.93, 1.07);
  s.hiss(out, t, { type: 'highpass', f: 2400 * k, q: .6, a: .001, d: .022, g: .4 });
  s.hiss(out, t, { type: 'lowpass', f: 1500 * k, to: 240, q: .9, a: .002, d: .1 + w * .07, g: .75 });
  s.hiss(out, t, { f: (1250 - w * 350) * k, q: .9, a: .001, d: .055 + w * .03, g: .6 });
  return s.tone(out, t, { f: (175 - w * 50) * k, to: 46, a: .002, d: .13 + w * .12, g: .6 + w * .35 });
};

export const SFX = {
  swing: (s, out, t, { w }) => {
    const d = .15 + w * .2, k = rnd(.92, 1.08);
    s.hiss(out, t, { f: (900 - w * 520) * k, mid: (2600 - w * 1700) * k, to: (700 - w * 430) * k, q: 1.1, a: d * .4, d: d * .8, g: .74 + w * .3 });
    return w > .45 ? s.hiss(out, t, { type: 'lowpass', f: 160, mid: 420, to: 90, q: .8, a: d * .45, d, g: .8 * w, brown: true }) : t + d * 1.2;
  },
  hit,
  hitArmor: (s, out, t, { w }) => { s.metal(out, t, (610 - w * 330) * rnd(.95, 1.05), .3, PLATE); return hit(s, out, t, { w }); },
  crit: (s, out, t, { w }) => {
    s.hiss(out, t, { type: 'highpass', f: 1800, q: .7, a: .001, d: .05, g: .55 });
    s.tone(out, t, { f: 120, to: 32, a: .002, d: .42, g: .6 });
    hit(s, out, t, { w: Math.max(w, .6) });
    return s.metal(out, t + .012, 392, .22, FERRUM);
  },
  hurt: (s, out, t, { w }) => {
    s.hiss(out, t, { type: 'lowpass', f: 900, to: 160, q: 1.2, a: .002, d: .16, g: .8 });
    s.hiss(out, t, { f: 1150, to: 620, q: .8, a: .002, d: .1 + w * .05, g: .85 });
    s.tone(out, t, { f: 110, to: 38, a: .003, d: .24 + w * .16, g: .9 });
    return s.tone(out, t + .02, { f: 466, to: 392, type: 'triangle', a: .02, d: .2, g: .12 }); // breath knocked out
  },
  blocked: (s, out, t, { w }) => {
    s.hiss(out, t, { f: 1700, q: .8, a: .001, d: .04, g: .5 });
    s.tone(out, t, { f: 150, to: 62, a: .002, d: .14, g: .55 });
    return s.metal(out, t, (380 - w * 190) * rnd(.96, 1.04), .42, PLATE);
  },
  parried: (s, out, t) => { // the one clean, ringing strike in the fight
    s.hiss(out, t, { type: 'highpass', f: 4200, q: .7, a: .001, d: .05, g: .45 });
    s.tone(out, t, { f: 220, to: 70, a: .002, d: .12, g: .5 });
    s.metal(out, t, 1174.7, .2, FERRUM);
    return s.bell(out, t + .01, 587.3, .24, 1.7);
  },
  guardBreak: (s, out, t) => {
    s.hiss(out, t, { type: 'lowpass', f: 2600, to: 120, q: .8, a: .002, d: .42, g: .8 });
    s.metal(out, t, 174, .45, PLATE); s.metal(out, t + .07, 139, .35, PLATE);
    return s.tone(out, t, { f: 98, to: 30, a: .003, d: .55, g: .85 });
  },
  dodge: (s, out, t) => {
    s.hiss(out, t, { f: 420, mid: 1250, to: 300, q: .7, a: .06, d: .2, g: .5 });
    s.hiss(out, t + .2, { type: 'lowpass', f: 900, to: 160, a: .004, d: .09, g: .4 });
    return s.tone(out, t + .2, { f: 92, to: 52, a: .003, d: .08, g: .35 });
  },
  step: (s, out, t, { w, area = 'adro' }) => {
    const k = rnd(.88, 1.12), g = 1.4 + w * 1.1;
    if (area === 'necropole') { // standing water
      s.hiss(out, t, { f: 760 * k, mid: 2300 * k, to: 1100, q: .8, a: .012, d: .13, g: .13 * g });
      for (let i = 0; i < 2; i++) { const f = rnd(700, 1500); s.tone(out, t + rnd(.03, .12), { f, to: f * 1.5, a: .003, d: .04, g: .035 * g }); }
      return s.tone(out, t, { f: 105 * k, to: 60, d: .07, g: .16 * g });
    }
    if (area === 'adro') { // wet earth and gravel
      s.hiss(out, t, { type: 'lowpass', f: 620 * k, to: 200, a: .004, d: .075, g: .24 * g });
      for (let i = 0; i < 3; i++) s.hiss(out, t + rnd(0, .06), { f: rnd(1300, 3200), q: 2, a: .001, d: .02, g: .13 * g });
      return s.tone(out, t, { f: 88 * k, to: 55, d: .06, g: .2 * g });
    }
    s.hiss(out, t, { f: (area === 'campanario' ? 1500 : 2300) * k, q: 1.6, a: .001, d: .024, g: .24 * g }); // flagstones
    s.hiss(out, t + .035, { f: 900 * k, q: .8, a: .01, d: .05, g: .05 * g });
    return s.tone(out, t, { f: 132 * k, to: 82, d: .05, g: .22 * g });
  },
  heal: (s, out, t) => {
    for (let i = 0; i < 3; i++) s.tone(out, t + i * .085, { f: 300 + i * 40, to: 470 + i * 60, a: .008, d: .055, g: .16 });
    [293.66, 440, 587.33, 739.99].forEach((f, i) => s.tone(out, t + .22 + i * .05, { f, a: .2, hold: .1, d: .75, g: .13 - i * .02 }));
    return s.hiss(out, t + .2, { f: 3800, mid: 6200, to: 5000, q: 2.5, a: .3, d: .7, g: .035 });
  },
  noFlask: (s, out, t) => { s.tone(out, t, { f: 1250, to: 1180, a: .001, d: .06, g: .2 }); return s.tone(out, t + .09, { f: 940, to: 880, a: .001, d: .09, g: .2 }); },
  winded: (s, out, t) => { s.hiss(out, t, { f: 620, mid: 1100, to: 420, q: 1.4, a: .07, d: .2, g: .5 }); return s.tone(out, t, { f: 98, to: 82, type: 'triangle', a: .01, d: .14, g: .25 }); },
  pickup: (s, out, t) => {
    for (const [i, f] of [440, 659.26].entries()) { s.tone(out, t + i * .11, { f, a: .003, d: .6, g: .2 }); s.tone(out, t + i * .11, { f: f * 3.01, a: .002, d: .16, g: .06 }); }
    return s.tone(out, t + .22, { f: 880, a: .004, d: .9, g: .12 });
  },
  souls: (s, out, t) => { s.tone(out, t, { f: 415, to: 830, a: .09, d: .4, g: .11 }); return s.hiss(out, t, { f: 700, mid: 1900, to: 1300, q: 3.5, a: .14, d: .42, g: .3 }); },
  levelUp: (s, out, t) => {
    [293.66, 440, 587.33, 698.46].forEach((f, i) => s.bell(out, t + i * .13, f, .11, 2.2));
    s.tone(out, t, { f: 73.4, a: .5, hold: .4, d: 1.4, g: .16 });
    return t + 2.8;
  },
  forged: (s, out, t) => {
    let end = t;
    for (const [i, g] of [.28, .32, .42].entries()) { const u = t + i * .27; s.hiss(out, u, { type: 'highpass', f: 3000, a: .001, d: .03, g: g * .9 }); end = s.metal(out, u, 523 * (1 + i * .004), g, i === 2 ? FERRUM.map(([r, l, d]) => [r, l, d * 2.2] as const) : FERRUM); }
    return end;
  },
  lever: (s, out, t) => {
    for (let i = 0; i < 5; i++) s.metal(out, t + i * .1 + rnd(0, .02), rnd(700, 900), .1, PLATE);
    s.hiss(out, t + .5, { type: 'lowpass', f: 700, to: 90, a: .01, d: .8, g: .6, brown: true });
    s.metal(out, t + .55, 98, .5, PLATE);
    return s.tone(out, t + .55, { f: 74, to: 35, a: .004, d: .6, g: .7 });
  },
  lockOn: (s, out, t) => { s.tone(out, t, { f: 1174, a: .002, d: .05, g: .18 }); return s.tone(out, t + .045, { f: 1568, a: .002, d: .07, g: .15 }); },
  roar: (s, out, t) => {
    for (const k of [1, 1.013, .5]) s.tone(out, t, { f: 78 * k, to: 49 * k, type: 'sawtooth', a: .16, hold: .35, d: 1, g: .11 });
    s.hiss(out, t, { type: 'lowpass', f: 300, mid: 900, to: 140, q: 1.4, a: .2, hold: .3, d: 1.1, g: .5, brown: true });
    return s.bell(out, t, 73.4, .5, 4.5, .8);
  },
  phase: (s, out, t) => {
    s.hiss(out, t, { f: 300, to: 4200, q: .8, a: .85, d: .12, g: .28 });
    s.tone(out, t + .85, { f: 55, to: 26, a: .004, d: 1.3, g: .45 });
    return s.bell(out, t + .85, 110, .34, 5, 1);
  },
  toll: (s, out, t) => s.bell(out, t, TOLL, .4, 9),
  tollSoft: (s, out, t) => s.bell(out, t, TOLL, .24, 7),
  death: (s, out, t) => {
    s.tone(out, t, { f: 92, to: 28, a: .005, d: 1.6, g: .5 });
    s.hiss(out, t, { type: 'lowpass', f: 700, to: 60, a: .01, d: 1.4, g: .5, brown: true }); s.hiss(out, t, { f: 900, to: 240, q: .8, a: .003, d: .35, g: .5 });
    s.bell(out, t + .36, TOLL * 2, .1, 3, 1);
    return s.bell(out, t + .35, TOLL / 2, .34, 7, .9); // the bell that can't finish the note
  },
  fall: (s, out, t, { w }) => {
    s.hiss(out, t, { f: 900, mid: 520, to: 240, q: 2.4, a: .05, d: .5, g: .16 });
    s.hiss(out, t + .24, { type: 'lowpass', f: 420 - w * 200, to: 70, a: .004, d: .22 + w * .3, g: .55 + w * .3, brown: true });
    s.hiss(out, t + .24, { f: 1000 - w * 300, to: 420, q: .8, a: .003, d: .12 + w * .1, g: .45 });
    return s.tone(out, t + .24, { f: 84 - w * 26, to: 34, a: .004, d: .2 + w * .3, g: .4 + w * .4 });
  },
  echo: (s, out, t) => {
    s.hiss(out, t, { f: 500, to: 5200, q: 4, a: 1, d: .15, g: .13 });
    [587.33, 880, 1174.66].forEach((f, i) => s.tone(out, t + .1 * i, { f: f * .5, to: f, a: .75, d: .5, g: .06 }));
    return s.bell(out, t + .95, TOLL * 4, .2, 3.5);
  },
  echoGone: (s, out, t) => { s.tone(out, t, { f: 880, to: 440, a: .05, d: .9, g: .13 }); return s.hiss(out, t, { f: 4200, to: 500, q: 3, a: .05, d: .9, g: .2 }); },
  rise: (s, out, t) => { s.hiss(out, t, { f: 260, mid: 900, to: 500, q: 1.6, a: .5, d: .8, g: .3 }); s.bell(out, t + .3, TOLL * 2, .06, 3); return s.bell(out, t + .3, TOLL, .13, 4); },
  // ---- menus ----
  move: (s, out, t) => { s.hiss(out, t, { f: 2600, q: 3, a: .001, d: .018, g: .24 }); return s.tone(out, t, { f: 1046, a: .001, d: .045, g: .13 }); },
  ok: (s, out, t) => { s.hiss(out, t, { f: 1900, q: 2, a: .001, d: .02, g: .2 }); s.tone(out, t, { f: 1760, a: .001, d: .09, g: .09 }); return s.tone(out, t, { f: 587.33, a: .002, d: .16, g: .2 }); },
  back: (s, out, t) => { s.hiss(out, t, { f: 1300, q: 2, a: .001, d: .02, g: .2 }); return s.tone(out, t, { f: 440, to: 392, a: .002, d: .12, g: .24 }); },
  denied: (s, out, t) => { for (const [i, f] of [329.6, 293.7].entries()) { s.tone(out, t + i * .1, { f: f / 2, type: 'triangle', a: .003, d: .07 + i * .05, g: .16 }); s.tone(out, t + i * .1, { f, type: 'triangle', a: .003, d: .07 + i * .05, g: .2 }); } return t + .23; },
} satisfies Record<string, Sound>;
export type SfxName = keyof typeof SFX;

export const HAZARD_SFX: Record<HazardKind, Sound> = {
  shockwave: (s, out, t) => {
    s.tone(out, t, { f: 78, to: 24, a: .004, d: .75, g: .75 });
    s.hiss(out, t, { type: 'lowpass', f: 1100, to: 70, q: .9, a: .006, d: .7, g: .8, brown: true }); s.hiss(out, t, { f: 800, to: 300, q: .7, a: .004, d: .3, g: .7 });
    let end = t; for (let i = 0; i < 7; i++) end = s.hiss(out, t + .12 + i * rnd(.04, .09), { f: rnd(900, 2600), q: 4, a: .001, d: .03, g: .28 }); // falling grit
    return end + .5;
  },
  pillar: (s, out, t) => {
    s.hiss(out, t, { f: 420, mid: 2600, to: 900, q: .9, a: .05, d: .5, g: .5 });
    s.tone(out, t, { f: 58, to: 116, a: .02, d: .4, g: .5 });
    return s.metal(out, t, 440 * rnd(.97, 1.03), .16, [[.5, .5, .8], [1, .5, .7], [1.19, .5, .55], [2, .5, .3], [3, .2, .16]]);
  },
  bolt: (s, out, t) => { s.tone(out, t, { f: 988, to: 247, type: 'triangle', a: .01, d: .38, g: .26 }); return s.hiss(out, t, { f: 3400, to: 700, q: 2, a: .015, d: .36, g: .48 }); },
  arrow: (s, out, t) => { s.tone(out, t, { f: 196, to: 98, type: 'triangle', a: .001, d: .08, g: .45 }); return s.hiss(out, t + .01, { f: 3600, to: 2100, q: 5, a: .02, d: .26, g: .62 }); },
  gravehand: (s, out, t) => {
    s.hiss(out, t, { type: 'lowpass', f: 240, mid: 500, to: 80, q: 1.2, a: .05, d: .5, g: .9, brown: true });
    for (let i = 0; i < 4; i++) s.hiss(out, t + rnd(0, .25), { f: rnd(600, 1500), q: 1, a: .002, d: .06, g: .55 });
    return s.tone(out, t, { f: 66, to: 104, type: 'sawtooth', a: .08, d: .45, g: .16 });
  },
};

/** Things that happen now and then in each place. */
export const STRAY: Record<AreaId, { every: [number, number]; make: Sound }> = {
  adro: { every: [7, 16], make: (s, out, t) => { // a dead tree gives a little
    const f = rnd(70, 105); let u = t; for (let i = 0; i < 9; i++) { u += rnd(.03, .09); s.hiss(out, u, { f: f * rnd(6, 9), q: 9, a: .004, d: .05, g: .16 }); } return u + .3; } },
  necropole: { every: [1.2, 5], make: (s, out, t) => { const n = Math.random() < .3 ? 3 : 1, f = rnd(620, 1500); let e = t; for (let i = 0; i < n; i++) e = s.tone(out, t + i * rnd(.12, .3), { f: f * rnd(.85, 1.1), to: f * 1.9, a: .002, d: .055, g: .09 }); return e; } },
  catedral: { every: [6, 14], make: (s, out, t) => { // grit from the vault, or a voice that isn't one
    if (Math.random() < .5) { let e = t; for (let i = 0; i < 6; i++) e = s.hiss(out, t + i * rnd(.05, .2), { f: rnd(1500, 4200), q: 6, a: .001, d: .02, g: .09 }); return e; }
    const f = [220, 246.9, 293.7][Math.floor(Math.random() * 3)]; s.tone(out, t, { f, a: 1.4, d: 2.2, g: .022 }); return s.tone(out, t, { f: f * 1.004, a: 1.6, d: 2.4, g: .022 }); } },
  campanario: { every: [5, 12], make: (s, out, t) => { // the rope, and what is left of the bell answering the wind
    if (Math.random() < .5) return s.bell(out, t, TOLL * 2, .018, 5, 1);
    let u = t; const f = rnd(140, 190); for (let i = 0; i < 12; i++) { u += rnd(.02, .06); s.hiss(out, u, { f: f * rnd(4, 5), q: 12, a: .004, d: .04, g: .15 }); } return u + .3; } },
};
