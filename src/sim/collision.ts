import { BELLS, FLOORS, GATES, PROPS, floorAt } from '../shared/world';
import type { PropKind } from '../shared/world';
import { norm } from './math';

/** Axis-aligned, x0 <= x1 and z0 <= z1. */
export interface Segment { x0: number; z0: number; x1: number; z1: number }
interface Disc { x: number; z: number; r: number; tall: boolean }

const LOW: PropKind[] = ['grave', 'pew', 'brazier'];
/** Solid round things. Bells stand on the ground too, so nobody walks through them. */
export const BELL_RADIUS = .6;
export const DISCS: Disc[] = [
  ...PROPS.map(p => ({ x: p.x, z: p.z, r: p.r, tall: !LOW.includes(p.kind) })),
  ...BELLS.map(b => ({ x: b.x, z: b.z, r: BELL_RADIUS, tall: true })),
];

/** The outline of the floors: every edge minus the parts shared with a neighbour. */
export const WALLS: Segment[] = FLOORS.flatMap(f => {
  const cut = (lo: number, hi: number, holes: [number, number][]): [number, number][] => {
    let left: [number, number][] = [[lo, hi]];
    for (const [a, b] of holes) left = left.flatMap(([p, q]): [number, number][] => b <= p || a >= q ? [[p, q]] : [[p, Math.max(p, a)], [Math.min(q, b), q]]);
    return left.filter(([p, q]) => q - p > 1e-6);
  };
  const others = FLOORS.filter(q => q !== f);
  const xs = (z: number, dir: number) => cut(f.x0, f.x1, others.filter(q => dir < 0 ? q.z0 < z && q.z1 >= z : q.z1 > z && q.z0 <= z).map(q => [q.x0, q.x1]));
  const zs = (x: number, dir: number) => cut(f.z0, f.z1, others.filter(q => dir < 0 ? q.x0 < x && q.x1 >= x : q.x1 > x && q.x0 <= x).map(q => [q.z0, q.z1]));
  return [
    ...xs(f.z0, -1).map(([a, b]) => ({ x0: a, x1: b, z0: f.z0, z1: f.z0 })), ...xs(f.z1, 1).map(([a, b]) => ({ x0: a, x1: b, z0: f.z1, z1: f.z1 })),
    ...zs(f.x0, -1).map(([a, b]) => ({ x0: f.x0, x1: f.x0, z0: a, z1: b })), ...zs(f.x1, 1).map(([a, b]) => ({ x0: f.x1, x1: f.x1, z0: a, z1: b })),
  ];
});
export const barriersFor = (closed: string[]): Segment[] => GATES.filter(g => closed.includes(g.id)).map(g => ({ x0: g.x0, x1: g.x1, z0: g.z, z1: g.z }));

const clampTo = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const walls: Segment[] = [], discs: Disc[] = [];
/** Gathers what a circle could touch within `reach`, so the solver only looks at a handful. */
function gather(x: number, z: number, reach: number, barriers: Segment[]): void {
  walls.length = discs.length = 0;
  for (const list of [WALLS, barriers]) for (const w of list) if (x > w.x0 - reach && x < w.x1 + reach && z > w.z0 - reach && z < w.z1 + reach) walls.push(w);
  for (const d of DISCS) if (Math.abs(d.x - x) < reach + d.r && Math.abs(d.z - z) < reach + d.r) discs.push(d);
}
/** Deepest overlap of the circle with the gathered obstacles. */
function depth(x: number, z: number, r: number): number {
  let worst = 0;
  for (const w of walls) worst = Math.max(worst, r - norm(x - clampTo(x, w.x0, w.x1), z - clampTo(z, w.z0, w.z1)));
  for (const d of discs) worst = Math.max(worst, r + d.r - norm(x - d.x, z - d.z));
  return worst;
}
const SUBSTEP = .16;
/** Moves a circle, sliding along whatever it meets. It never ends inside something or off the floors. */
export function slide(b: { x: number; z: number }, r: number, dx: number, dz: number, barriers: Segment[]): void {
  const len = norm(dx, dz);
  if (!(len > 1e-7) || !Number.isFinite(len)) return;
  const n = Math.ceil(len / SUBSTEP), sx = dx / n, sz = dz / n;
  gather(b.x, b.z, len + r + .2, barriers);
  for (let i = 0; i < n; i++) {
    let x = b.x + sx, z = b.z + sz;
    for (let k = 0; k < 5; k++) {
      let pushed = false;
      const push = (cx: number, cz: number, min: number) => {
        const ox = x - cx, oz = z - cz, d = norm(ox, oz);
        if (d >= min || d < 1e-9) return;
        x = cx + ox / d * (min + 1e-5); z = cz + oz / d * (min + 1e-5); pushed = true;
      };
      for (const w of walls) push(clampTo(x, w.x0, w.x1), clampTo(z, w.z0, w.z1), r);
      for (const d of discs) push(d.x, d.z, r + d.r);
      if (!pushed) break;
    }
    if (!floorAt(x, z) || depth(x, z, r) > Math.max(.01, depth(b.x, b.z, r))) return;
    b.x = x; b.z = z;
  }
}

function crosses(s: Segment, x0: number, z0: number, x1: number, z1: number): boolean {
  if (s.z0 === s.z1) {
    if ((z0 - s.z0) * (z1 - s.z0) >= 0) return false;
    const x = x0 + (x1 - x0) * (s.z0 - z0) / (z1 - z0);
    return x >= s.x0 && x <= s.x1;
  }
  if ((x0 - s.x0) * (x1 - s.x0) >= 0) return false;
  const z = z0 + (z1 - z0) * (s.x0 - x0) / (x1 - x0);
  return z >= s.z0 && z <= s.z1;
}
/** Distance from a point to the segment (x0,z0)-(x1,z1). */
function toPath(px: number, pz: number, x0: number, z0: number, x1: number, z1: number): number {
  const dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz;
  const t = l < 1e-9 ? 0 : clampTo(((px - x0) * dx + (pz - z0) * dz) / l, 0, 1);
  return norm(px - x0 - dx * t, pz - z0 - dz * t);
}
/** A wall or a closed gate stands between two points. */
export function walled(x0: number, z0: number, x1: number, z1: number, barriers: Segment[]): boolean {
  for (const w of WALLS) if (crosses(w, x0, z0, x1, z1)) return true;
  for (const w of barriers) if (crosses(w, x0, z0, x1, z1)) return true;
  return false;
}
/** Nothing tall between two points. */
export function sees(x0: number, z0: number, x1: number, z1: number, barriers: Segment[]): boolean {
  if (walled(x0, z0, x1, z1, barriers)) return false;
  for (const d of DISCS) if (d.tall && d.r > .7 && toPath(d.x, d.z, x0, z0, x1, z1) < d.r * .8) return false;
  return true;
}
/** Stone stands squarely between two points. A blade may come round the edge of a pillar, not through its heart. */
export function throughStone(x0: number, z0: number, x1: number, z1: number): boolean {
  for (const d of DISCS) if (d.tall && d.r > .7 && toPath(d.x, d.z, x0, z0, x1, z1) < d.r * .6) return true;
  return false;
}
/** A projectile at (x, z) has run into scenery. */
export function hitsScenery(x0: number, z0: number, x1: number, z1: number, barriers: Segment[]): boolean {
  if (!floorAt(x1, z1)) return true;
  for (const w of barriers) if (crosses(w, x0, z0, x1, z1)) return true;
  for (const d of DISCS) if (d.tall && norm(d.x - x1, d.z - z1) < d.r) return true;
  return false;
}
/** A circle can travel straight from one point to the other. */
export function pathFree(x0: number, z0: number, x1: number, z1: number, r: number, barriers: Segment[]): boolean {
  for (const d of DISCS) {
    const min = r + d.r;
    if (Math.abs(d.x - x0) > min + 4 || Math.abs(d.z - z0) > min + 4) continue;
    if (toPath(d.x, d.z, x0, z0, x1, z1) < min - .02 && norm(d.x - x1, d.z - z1) < norm(d.x - x0, d.z - z0) + min * .5) return false;
  }
  for (const list of [WALLS, barriers]) for (const w of list) {
    if (crosses(w, x0, z0, x1, z1)) return false;
    if (norm(x1 - clampTo(x1, w.x0, w.x1), z1 - clampTo(z1, w.z0, w.z1)) < r - .02) return false;
  }
  return true;
}
