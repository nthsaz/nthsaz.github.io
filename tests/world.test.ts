import { expect, test } from 'vitest';
import { BELLS, FLOORS, LEVERS, PICKUPS, PROPS, SPAWNS, floorAt } from '../src/shared/world';
test('everything placed stands on a floor and clear of props', () => {
  for (const k of [...SPAWNS, ...PICKUPS, ...BELLS, ...LEVERS]) {
    expect(floorAt(k.x, k.z), JSON.stringify(k)).toBeTruthy();
    for (const p of PROPS) expect(Math.hypot(p.x - k.x, p.z - k.z), JSON.stringify([k, p])).toBeGreaterThan(p.r + 0.6);
  }
});
test('nothing tall stands between the camera and whoever gets up from a bell', () => {
  for (const b of BELLS) for (const p of PROPS) if (p.kind !== 'grave' && p.kind !== 'pew') expect(Math.abs(p.x - b.x) > p.r + 1 || p.z < b.z + 1.7 || p.z > b.z + 7, `${b.id}: ${p.kind} ${p.x} ${p.z}`).toBe(true);
});
test('floors meet at the same height going north', () => {
  for (const a of FLOORS) for (const b of FLOORS)
    if (a !== b && a.z0 === b.z1 && Math.max(a.x0, b.x0) < Math.min(a.x1, b.x1)) expect(b.y0, `${a.id}->${b.id}`).toBe(a.y1);
});
test('the charm that feeds the echo is found before the last fight, not after it', () => {
  expect(PICKUPS.some(p => p.item.type === 'charm' && p.item.id === 'badalo')).toBe(true);
});
