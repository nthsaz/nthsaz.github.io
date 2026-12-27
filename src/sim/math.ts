export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Signed equivalent of an angle, in [-PI, PI). */
export const wrap = (a: number): number => {
  const r = (a + Math.PI) % TAU;
  return (r < 0 ? r + TAU : r) - Math.PI;
};
/** Yaw that faces along (dx, dz). Yaw 0 is -z, see shared/types. */
export const yawOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz);
export const fwdX = (yaw: number): number => -Math.sin(yaw);
export const fwdZ = (yaw: number): number => -Math.cos(yaw);
/** Rotates towards `to` by at most `max`. The result is never wrapped, so yaw - pyaw stays a small step. */
export const turnTo = (yaw: number, to: number, max: number): number => yaw + clamp(wrap(to - yaw), -max, max);
export const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
/** Length of a vector. Math.hypot does the same several times slower, and this runs hundreds of times a tick. */
export const norm = (x: number, z: number): number => Math.sqrt(x * x + z * z);
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => norm(a.x - b.x, a.z - b.z);
/** Unsigned angle between where `a` faces and where `b` stands. */
export const bearing = (a: { x: number; z: number; yaw: number }, b: { x: number; z: number }): number =>
  Math.abs(wrap(yawOf(b.x - a.x, b.z - a.z) - a.yaw));
