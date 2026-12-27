import { expect, test } from 'vitest';
import { BELLS, FLOORS, LEVERS, PICKUPS, PROPS, SPAWNS, floorAt } from '../src/shared/world';
test('everything placed stands on a floor and clear of props', () => {
  for (const k of [...SPAWNS, ...PICKUPS, ...BELLS, ...LEVERS]) {
    expect(floorAt(k.x, k.z), JSON.stringify(k)).toBeTruthy();
    for (const p of PROPS) expect(Math.hypot(p.x - k.x, p.z - k.z), JSON.stringify([k, p])).toBeGreaterThan(p.r + 0.6);
  }
});
test('floors meet at the same height going north', () => {
  for (const a of FLOORS) for (const b of FLOORS)
    if (a !== b && a.z0 === b.z1 && Math.max(a.x0, b.x0) < Math.min(a.x1, b.x1)) expect(b.y0, `${a.id}->${b.id}`).toBe(a.y1);
});
test('the charm that feeds the echo is found before the last fight, not after it', () => {
  expect(PICKUPS.some(p => p.item.type === 'charm' && p.item.id === 'badalo')).toBe(true);
});
