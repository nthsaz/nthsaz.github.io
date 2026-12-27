import { FLOORS, GATES, floorAt } from '../shared/world';
import { pathFree } from './collision';
import type { Segment } from './collision';
import { clamp, norm } from './math';

/** Opening between two neighbouring floors. */
interface Portal { to: number; alongX: boolean; at: number; lo: number; hi: number; dir: number; gate: string | null }

const PORTALS: Portal[][] = FLOORS.map((f, i) => FLOORS.flatMap((q, to): Portal[] => {
  if (to === i) return [];
  const lx = Math.max(f.x0, q.x0), hx = Math.min(f.x1, q.x1), lz = Math.max(f.z0, q.z0), hz = Math.min(f.z1, q.z1);
  const gate = (z: number) => GATES.find(g => g.z === z)?.id ?? null;
  if (hx - lx > .5 && q.z1 === f.z0) return [{ to, alongX: true, at: f.z0, lo: lx, hi: hx, dir: -1, gate: gate(f.z0) }];
  if (hx - lx > .5 && q.z0 === f.z1) return [{ to, alongX: true, at: f.z1, lo: lx, hi: hx, dir: 1, gate: gate(f.z1) }];
  if (hz - lz > .5 && q.x1 === f.x0) return [{ to, alongX: false, at: f.x0, lo: lz, hi: hz, dir: -1, gate: null }];
  if (hz - lz > .5 && q.x0 === f.x1) return [{ to, alongX: false, at: f.x1, lo: lz, hi: hz, dir: 1, gate: null }];
  return [];
}));
/** HOPS[from][to] = first opening on the shortest way there. */
const HOPS: (Portal | null)[][] = FLOORS.map((_, from) => {
  const first: (Portal | null)[] = FLOORS.map(() => null), seen = new Set([from]), queue = [from];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) for (const p of PORTALS[at]) {
    if (seen.has(p.to)) continue;
    seen.add(p.to); queue.push(p.to); first[p.to] = at === from ? p : first[at];
  }
  return first;
});

/** Where to head next to get from one point to another. null when a closed gate is in the way. */
export function waypoint(x: number, z: number, tx: number, tz: number, r: number, closed: string[]): { x: number; z: number } | null {
  const from = floorAt(x, z), to = floorAt(tx, tz);
  if (!from || !to) return null;
  if (from === to) return { x: tx, z: tz };
  const p = HOPS[FLOORS.indexOf(from)][FLOORS.indexOf(to)];
  if (!p || (p.gate && closed.includes(p.gate))) return null;
  const pad = Math.min(r + .25, (p.hi - p.lo) / 2 - .05), beyond = p.at + p.dir * .7;
  // Cross the opening where the straight line to the goal meets it, or as close to that as fits.
  if (p.alongX) return { x: clamp(tz === z ? tx : x + (tx - x) * clamp((p.at - z) / (tz - z), 0, 1), p.lo + pad, p.hi - pad), z: beyond };
  return { x: beyond, z: clamp(tx === x ? tz : z + (tz - z) * clamp((p.at - x) / (tx - x), 0, 1), p.lo + pad, p.hi - pad) };
}

const DETOURS = [0, .35, -.35, .7, -.7, 1.1, -1.1, 1.5, -1.5, 2, -2];
/** Unit direction towards the goal that goes round props. `mem.detour` keeps it from dithering. */
export function steer(b: { x: number; z: number }, r: number, tx: number, tz: number, mem: { detour: 1 | -1 }, closed: string[], barriers: Segment[]): { x: number; z: number } | null {
  const w = waypoint(b.x, b.z, tx, tz, r, closed);
  if (!w) return null;
  const dx = w.x - b.x, dz = w.z - b.z, d = norm(dx, dz);
  if (d < 1e-4) return null;
  const look = Math.min(d, 1.5 + r), ux = dx / d, uz = dz / d;
  for (const turn of DETOURS) {
    const a = turn * mem.detour, c = Math.cos(a), s = Math.sin(a), vx = ux * c - uz * s, vz = ux * s + uz * c;
    if (!pathFree(b.x, b.z, b.x + vx * look, b.z + vz * look, r, barriers)) continue;
    if (turn < 0) mem.detour = mem.detour === 1 ? -1 : 1;
    return { x: vx, z: vz };
  }
  return { x: ux, z: uz };
}
