import { FLOORS, type Floor, floorAt } from '../../shared/world';

/** Ramps are drawn as stairs. Treads sit on the ramp's own height at their middle, so the simulated body floats at most half a riser. */
export const RISER = 0.168;
export const isRamp = (f: Floor): boolean => f.y0 !== f.y1;
export const stepsOf = (f: Floor): number => Math.max(1, Math.round(Math.abs(f.y1 - f.y0) / RISER));
export const treadY = (f: Floor, i: number): number => f.y0 + ((f.y1 - f.y0) * (i + 0.5)) / stepsOf(f);

let last: Floor = FLOORS[0];
/** Height of the visible floor. Outside the walkable area it keeps the given height. */
export function visibleY(x: number, z: number, fallback: number): number {
  let f: Floor | null = last;
  if (!(x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) || isRamp(f)) f = floorAt(x, z);
  if (!f) return fallback;
  last = f;
  if (f.y0 === f.y1) return f.y0;
  const n = stepsOf(f), i = Math.min(n - 1, Math.floor(((f.z1 - z) / (f.z1 - f.z0)) * n));
  return treadY(f, i);
}
