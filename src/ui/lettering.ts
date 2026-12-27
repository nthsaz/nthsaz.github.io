import { h, markup } from './dom';

/** The game's own capitals, like letters cast around the lip of a bell. Each one is a bare skeleton; a broad pen held
 *  at a fixed angle gives thick and thin, and every stroke swells towards its ends. Nothing comes from a font file.
 *  Skeleton language, on a 100-high cap: L x y x y (line), C x y then groups of 3 points (curves), lower case when the
 *  stroke grows out of a stem and must not swell there, E cx cy rx ry from to (arc, degrees, y down),
 *  O cx cy rx ry (closed ring). First number: advance width. */
const G: Record<string, string> = {
  A: '78|L 3 106 41 -6|L 36 -6 75 106|L 17 67 61 67',
  B: '62|L 13 0 13 100|c 10 5 38 4 50 9 50 25 50 41 38 47.5 14 47.5|c 14 47.5 42 47.5 57 55 57 72 57 89 42 95 10 95',
  C: '84|E 48 50 41 49 -44 -316',
  D: '88|L 13 0 13 100|c 10 5 62 4 81 20 81 50 81 80 62 96 10 95',
  E: '58|L 13 0 13 100|l 10 5 51 5|l 12 49 45 49|l 10 95 53 95',
  F: '54|L 13 0 13 100|l 10 5 51 5|l 12 50 45 50',
  G: '90|E 48 50 41 49 -44 -322|L 79 56 79 92|L 62 57 86 57',
  H: '88|L 13 0 13 100|L 75 0 75 100|L 12 49 76 49',
  I: '26|L 13 0 13 100',
  J: '38|C 25 0 25 30 25 60 25 82 25 100 14 112 -2 113',
  K: '72|L 13 0 13 100|L 65 -6 14 57|L 30 38 72 106',
  L: '54|L 13 0 13 100|l 10 95 51 95',
  M: '104|L 11 106 20 -6|L 16 -6 55 106|L 50 106 87 -6|L 83 -6 93 106',
  N: '90|L 13 106 13 -6|L 9 -6 78 106|L 77 -6 77 106',
  O: '98|O 49 50 43 49',
  P: '60|L 13 0 13 100|c 10 5 40 4 54 10 54 29 54 48 40 55 14 54',
  Q: '98|O 49 50 43 49|C 52 90 64 104 78 113 98 114',
  R: '69|L 13 0 13 100|c 10 5 40 4 53 10 53 28 53 45 40 52 14 51.5|l 29 47 70 106',
  S: '57|C 47 15 43 5 36 1 28 1 15 1 7 9 7 22 7 38 19 43 29 48 40 53.5 51 60 51 76 51 90 41 99 27 99 15 99 8 93 4 82',
  T: '68|L 34 0 34 100|L 2 5 66 5',
  U: '84|C 13 0 13 22 13 42 13 62 13 88 25 99 42.5 99 60 99 72 88 72 62 72 42 72 22 72 0',
  V: '78|L 2 -6 42 106|L 37 106 76 -6', W: '112|L 2 -6 34 106|L 30 106 58 -4|L 54 -4 85 106|L 81 106 111 -6',
  X: '74|L 3 -6 71 106|L 70 -6 3 106', Y: '70|L 1 -6 37 56|L 69 -6 35 56|L 35 50 35 100', Z: '70|L 6 5 65 5|L 65 1 5 99|L 5 95 67 95',
  ',': '22|C 12 92 15 102 12 112 5 118', '.': '22|L 11 91 11 100', '-': '40|L 6 56 34 56', '!': '26|L 13 0 13 72|L 13 92 13 100',
};
/** Accents sit over (or under) the middle of the letter: skeletons centred on x = 0. */
const MARKS: Record<string, string> = {
  '\u0301': 'L -5 -13 12 -30', '\u0300': 'L 5 -13 -12 -30', '\u0302': 'L -17 -13 1 -30|L -1 -30 17 -13',
  '\u0303': 'C -19 -14 -14 -27 -6 -26 0 -21 6 -16 14 -16 19 -28', '\u0327': 'C 1 101 -1 108 -2 109 0 109 16 110 14 126 -6 125',
};
const PEN = 15.5, ANGLE = 28 * Math.PI / 180, THIN = 5.2, FLARE = .42, REACH = 24, SPACE = 40;

type Pt = [number, number];
/** Points along one skeleton stroke. */
function trace(d: string): { pts: Pt[]; closed: boolean; joined: boolean } {
  const [head, ...rest] = d.split(' '), op = head.toUpperCase(), n = rest.map(Number), pts: Pt[] = [];
  if (op === 'L') for (let i = 0; i <= 14; i++) pts.push([n[0] + (n[2] - n[0]) * i / 14, n[1] + (n[3] - n[1]) * i / 14]);
  if (op === 'E' || op === 'O') {
    const a0 = op === 'O' ? 0 : n[4], a1 = op === 'O' ? 360 : n[5], k = 64;
    for (let i = 0; i < (op === 'O' ? k : k + 1); i++) { const a = (a0 + (a1 - a0) * i / k) * Math.PI / 180; pts.push([n[0] + n[2] * Math.cos(a), n[1] + n[3] * Math.sin(a)]); }
  }
  if (op === 'C') {
    pts.push([n[0], n[1]]);
    for (let s = 0; s + 7 < n.length; s += 6) for (let i = 1; i <= 16; i++) {
      const t = i / 16, u = 1 - t, b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      pts.push([0, 1].map(c => b[0] * n[s + c] + b[1] * n[s + 2 + c] + b[2] * n[s + 4 + c] + b[3] * n[s + 6 + c]) as Pt);
    }
  }
  return { pts, closed: op === 'O', joined: head !== op };
}
const area = (p: Pt[]) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0);
/** Keeps the part of a polygon above or below a horizontal line, so slanted strokes end flat on the line. */
function clip(p: Pt[], y: number, below: boolean): Pt[] {
  const inside = (q: Pt) => below ? q[1] >= y : q[1] <= y, out: Pt[] = [];
  p.forEach((b, i) => {
    const a = p[(i + p.length - 1) % p.length], ia = inside(a), ib = inside(b);
    if (ia !== ib) { const t = (y - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, y]); }
    if (ib) out.push(b);
  });
  return out;
}
function draw(p: Pt[], dx: number): string {
  return p.length < 3 ? '' : 'M' + p.map(([x, y]) => `${+(x + dx).toFixed(1)} ${+y.toFixed(1)}`).join('L') + 'Z';
}
/** Outline of one stroke under the pen. */
function ink(d: string, dx: number, weight: number, flat: boolean): string {
  const { pts, closed, joined } = trace(d), n = pts.length, len = [0];
  for (let i = 1; i < n; i++) len[i] = len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const total = len[n - 1], left: Pt[] = [], right: Pt[] = [];
  pts.forEach(([x, y], i) => {
    const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), edge = closed ? 1e9 : Math.min(joined ? 1e9 : len[i], total - len[i]);
    const w = (THIN + (PEN - THIN) * Math.abs(Math.sin(t - ANGLE))) * weight * (1 + FLARE * Math.max(0, 1 - edge / REACH) ** 2) / 2;
    left.push([x - Math.sin(t) * w, y - Math.cos(t) * w]); right.push([x + Math.sin(t) * w, y + Math.cos(t) * w]);
  });
  if (closed) {
    const [out, inn] = Math.abs(area(left)) > Math.abs(area(right)) ? [left, right] : [right, left];
    return draw(area(out) > 0 ? out : out.reverse(), dx) + draw(area(inn) < 0 ? inn : inn.reverse(), dx);
  }
  let poly = [...left, ...right.reverse()];
  if (area(poly) < 0) poly.reverse();
  if (flat) poly = clip(clip(poly, 0, true), 100, false);
  return draw(poly, dx);
}

const cache = new Map<string, { d: string; w: number }>();
/** Path data for a line of capitals. `track` is extra space between letters, `weight` scales the pen. */
export function letterPath(text: string, track = 12, weight = 1): { d: string; w: number } {
  const key = `${track}|${weight}|${text}`, hit = cache.get(key);
  if (hit) return hit;
  let x = 0, d = '';
  for (const ch of text.toUpperCase().normalize('NFC')) {
    const [base, ...marks] = ch.normalize('NFD'), g = G[base];
    if (!g) { x += SPACE; continue; }
    const [adv, ...strokes] = g.split('|'), flat = !/[CGJOQSU,]/.test(base);
    for (const s of strokes) d += ink(s, x, weight, flat);
    for (const m of marks) if (MARKS[m]) for (const s of MARKS[m].split('|')) d += ink(s, x + +adv / 2 + (base === 'I' ? 0 : 1), weight * .8, false);
    x += +adv + track;
  }
  const out = { d, w: Math.max(1, x - track) };
  cache.set(key, out);
  return out;
}

/** A line of capitals as one image with a proper text alternative. Height is 1.4em: 100 units of cap plus room for accents. */
export function lettering(text: string, cls = '', track = 12, weight = 1): HTMLElement {
  const { d, w } = letterPath(text, track, weight);
  return h('span', `letters ${cls}`, { role: 'img', 'aria-label': text },
    markup(`<svg viewBox="-2 -34 ${(w + 4).toFixed(0)} 162" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`));
}
