import type { AreaId } from '../../shared/world';
import { TAU, hash, lerp } from '../core/math';
import { type Baked, type Builder, L, box, rock, surf } from '../core/sculpt';
import type { Chunk } from './layout';
import * as S from './stone';

/** Scenery nobody can reach: the drowned city around the hill, broken ground outside the walls, lone spires above the clouds. */
const mat = (x: number, y: number, z: number, yaw: number, s: number, sy = s): number[] => { const c = Math.cos(yaw), n = Math.sin(yaw); return [c * s, 0, -n * s, 0, 0, sy, 0, 0, n * s, 0, c * s, 0, x, y, z, 1]; };

/** Kept free: the walked spine with its masses, and the view north from the churchyard towards the belfry. */
const blocked = (x: number, z: number): boolean => Math.abs(x) < 52 + (z < -140 && z > -260 ? 10 : 0) && z < 34 && z > -392;

function city(b: Builder, seed: number, x0: number, x1: number, z0: number, z1: number, n: number, piece: (v: number) => Baked): void {
  for (let i = 0, made = 0; made < n && i < n * 6; i++) {
    const x = lerp(x0, x1, hash(seed, i, 1)), z = lerp(z0, z1, hash(seed, i, 2)); if (blocked(x, z)) continue; made++;
    const q = hash(seed, i, 3), v = q < 0.42 ? 0 : q < 0.72 ? 1 : q < 0.84 ? 2 : q < 0.95 ? 3 : 4, sink = v < 2 ? lerp(1.5, 7, hash(seed, i, 4)) : lerp(1, 8, hash(seed, i, 4)), s = lerp(0.85, 1.35, hash(seed, i, 5));
    b.stamp(piece(v), mat(x, -2 - sink, z, hash(seed, i, 6) * TAU, s), 0.75 + hash(seed, i, 7) * 0.3);
  }
}

export function farChunks(piece: (key: string, make: () => Baked) => Baked): Chunk[] {
  const house = (v: number): Baked => piece(`far${v}`, () => S.farBuilding(v)), out: Chunk[] = [];
  const add = (area: AreaId, x: number, z: number, r: number, build: (b: Builder) => void, dim = true): void => { out.push({ area, x, y: 8, z, r, far: true, dim, build }); };
  add('necropole', -120, 20, 120, b => city(b, 3, -230, -46, -110, 150, 26, house));
  add('necropole', 120, 20, 120, b => city(b, 5, 46, 230, -110, 150, 26, house));
  add('necropole', 0, 120, 120, b => city(b, 7, -120, 120, 48, 210, 20, house));
  add('necropole', -130, -190, 120, b => city(b, 9, -230, -64, -290, -110, 18, house));
  add('necropole', 130, -190, 120, b => city(b, 11, 64, 230, -290, -110, 18, house));
  // hill under the churchyard: battered ground falling into the water
  add('adro', 0, 0, 34, b => {
    const earth = surf(0x565447, L.DIRT, 0.95), st = surf(0x7d807a, L.ROCK, 0.85);
    b.add(box(41, 4.6, 41, 0.6, 1.0).move(0, -2.62, 0), surf(0x6b706d, L.BLOCKS, 0.86), { uv: 0.7 });
    b.add(box(26, 3, 18, 0.5).move(0, -1.62, 28), earth);
    for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU, q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), d = 21.5 / q + hash(i, 1, 1) * 2.2, k = 1.1 + hash(i, 2, 1) * 1.9; if (Math.abs(Math.cos(a) * d) < 7 && Math.sin(a) < 0) continue; b.add(rock(k * 1.25, k * 0.85, k, 200 + i, 1).move(Math.cos(a) * d, -2.6 + hash(i, 3, 1) * 0.7, Math.sin(a) * d), i % 3 ? st : earth); }
  });
  // graves and stumps leaning in the flood outside the necropolis walls
  for (const q of [-1, 1]) for (const near of [true, false]) add('necropole', q * 38, near ? -56 : -104, 34, b => {
    const t = S.TONES.necropole, here = (z: number): boolean => (z > -80) === near;
    for (let i = 0; i < 46; i++) { const z = lerp(-34, -128, hash(i, 1, 31)); if ((i % 2 ? 1 : -1) !== q || !here(z)) continue; const x = q * (lerp(3, 26, hash(i, 2, 31)) + (z < -84 ? 18 : z > -64 && z < -44 && q > 0 ? 41 : 23)), k = 1.2 + hash(i, 3, 31) * 2.4, v = Math.floor(hash(i, 4, 31) * 3); b.stamp(piece(`grave${v}n`, () => S.grave(v, t)), mat(x, -2.4, z, (hash(i, 5, 31) - 0.5) * 1.4, k), 0.85); }
    for (let i = 0; i < 9; i++) { const z = -40 - i * 9.5; if ((i % 2 ? 1 : -1) !== q || !here(z)) continue; b.stamp(piece(`tree${i % 4}`, () => S.deadTree((i % 4) * 7 + 3)), mat(q * (27 + hash(i, 1, 41) * 16), -2.3, z, i * 2.1, 1.5 + hash(i, 2, 41) * 0.8), 0.8); }
  });
  // spires that still pierce the clouds
  const needle = (v: number): Baked => piece(`spire${v}`, () => S.spire(v));
  add('campanario', 0, -350, 150, b => { for (let i = 0; i < 17; i++) { const a = lerp(-0.35, Math.PI + 0.35, i / 16) + (hash(i, 1, 51) - 0.5) * 0.14, near = i % 3 === 0, d = near ? 62 + hash(i, 2, 51) * 24 : 110 + hash(i, 2, 51) * 110; if (Math.abs(a - Math.PI / 2) < 0.24 && d < 150) continue; const v = Math.floor(hash(i, 3, 51) * 2.6), k = near ? 0.75 + hash(i, 6, 51) * 0.25 : 1 + hash(i, 6, 51) * 0.7; b.stamp(needle(v), mat(Math.cos(a) * d, (near ? -20 : -14) - hash(i, 4, 51) * 9, -345 - Math.sin(a) * d, hash(i, 5, 51) * TAU, k), 0.95); } });
  return out;
}
