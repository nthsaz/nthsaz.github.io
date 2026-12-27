import { describe, expect, it } from 'vitest';
import { Kits } from '../src/render/actors/kits';
import type { ShieldId } from '../src/shared/types';
import type { ArmId } from '../src/render/items/weapons';

const BODIES = ['trapos', 'peregrino', 'sineiro', 'cavaleiro', 'penitente', 'lanceiro', 'arqueiro', 'guardiao', 'coveiro1', 'coveiro2', 'abadessa1', 'abadessa2', 'rei_badalo1', 'rei_badalo2'];
const ARMS: ArmId[] = ['espada', 'espadao', 'lamina', 'lanca', 'martelo', 'foice', 'castical', 'partasana', 'arco', 'flecha', 'maco', 'pa', 'foice_ines', 'badalo_rei', 'frasco'];
const SHIELDS: ShieldId[] = ['broquel', 'escudo_torre'];

describe('procedural models', () => {
  const kits = new Kits('alta');

  it.each(BODIES)('%s: clean geometry, bones that fit a byte, cloth bound to its own segment', key => {
    const k = kits.kit(key), p = k.geo.attributes.position, si = k.geo.attributes.skinIndex, sw = k.geo.attributes.skinWeight;
    expect(k.bones).toBeLessThanOrEqual(256);
    expect(k.tris).toBeGreaterThan(5000); expect(k.tris).toBeLessThan(45000);
    let bad = 0, low = Infinity, high = -Infinity;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i); if (!Number.isFinite(p.getX(i) + y + p.getZ(i))) bad++;
      low = Math.min(low, y); high = Math.max(high, y);
      const w = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i); if (Math.abs(w - 1) > 0.02) bad++;
      for (let q = 0; q < 4; q++) if (sw.getComponent(i, q) > 0 && si.getComponent(i, q) >= k.bones) bad++;
    }
    expect(bad).toBe(0);
    // only the abbess drags a train: her hem is longer than the floor allows and the cloth lays it down
    expect(low).toBeGreaterThan(key.startsWith('abadessa') ? -0.35 : -0.06); expect(high).toBeGreaterThan(1.6);
    for (const c of k.cloths) {
      let sum = 0, n = 0;
      for (let i = 0; i < p.count; i++) {
        let w = 0, b = -1; for (let q = 0; q < 4; q++) if (sw.getComponent(i, q) > w) { w = sw.getComponent(i, q); b = si.getComponent(i, q); }
        if (b < c.bone || b >= c.bone + c.cols * c.rows) continue;
        const col = Math.floor((b - c.bone) / c.rows), r = (b - c.bone) % c.rows, a = c.rest[col * (c.rows + 1) + r], d = c.rest[col * (c.rows + 1) + r + 1];
        sum += Math.hypot(p.getX(i) - (a[0] + d[0]) / 2, p.getY(i) - (a[1] + d[1]) / 2, p.getZ(i) - (a[2] + d[2]) / 2); n++;
      }
      expect(n, `${key}.${c.name} drives something`).toBeGreaterThan(20);
      expect(sum / n, `${key}.${c.name} stays near its bones`).toBeLessThan(0.45);
    }
  }, 30000);

  it('weapons point up from the grip with a usable trail', () => {
    for (const id of ARMS) {
      const a = kits.arm(id), p = a.geo.attributes.position; let bad = 0, hi = -Infinity;
      for (let i = 0; i < p.count; i++) { if (!Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))) bad++; hi = Math.max(hi, p.getY(i)); }
      expect(bad, id).toBe(0); expect(hi, id).toBeGreaterThan(0.05);
      if (id !== 'arco' && id !== 'flecha' && id !== 'frasco') expect(a.trail[2], id).toBeGreaterThan(0.5);
    }
    for (const id of SHIELDS) expect(kits.shield(id).geo.attributes.position.count).toBeGreaterThan(300);
  }, 30000);
});
