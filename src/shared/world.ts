import type { BossKind, EnemyKind, ItemRef } from './types';
export type AreaId = 'adro' | 'necropole' | 'catedral' | 'campanario';
export const AREA_NAMES: Record<AreaId, string> = { adro: 'Adro do Silêncio', necropole: 'Necrópole Alagada', catedral: 'Catedral Aberta', campanario: 'O Campanário' };
/** Walkable rectangles. Actors can never leave their union. y runs y0 (at z1, south edge) -> y1 (at z0, north edge). */
export interface Floor { id: string; area: AreaId; x0: number; z0: number; x1: number; z1: number; y0: number; y1: number; arena?: BossKind }
const f = (id: string, area: AreaId, x0: number, x1: number, z0: number, z1: number, y0: number, y1 = y0, arena?: BossKind): Floor => ({ id, area, x0, z0, x1, z1, y0, y1, arena });
export const FLOORS: Floor[] = [
  f('adro', 'adro', -18, 18, -18, 18, 0),
  f('descida', 'necropole', -4, 4, -34, -18, 0, -2),
  f('tumulos', 'necropole', -22, 22, -78, -34, -2),
  f('ossario', 'necropole', 22, 40, -62, -46, -2),
  f('portao1', 'necropole', -4, 4, -90, -78, -2),
  f('arena1', 'necropole', -17, 17, -124, -90, -2, -2, 'coveiro'),
  f('escada1', 'catedral', -4, 4, -144, -124, -2, 4),
  f('nave', 'catedral', -14, 14, -200, -144, 4),
  f('transeptoO', 'catedral', -38, -14, -184, -164, 4),
  f('transeptoL', 'catedral', 14, 38, -184, -164, 4),
  f('portao2', 'catedral', -4, 4, -212, -200, 4),
  f('arena2', 'catedral', -19, 19, -250, -212, 4, 4, 'abadessa'),
  f('escada2', 'campanario', -4, 4, -274, -250, 4, 12),
  f('terraco', 'campanario', -16, 16, -318, -274, 12),
  f('sacada', 'campanario', 16, 34, -306, -290, 12),
  f('portao3', 'campanario', -4, 4, -330, -318, 12, 14),
  f('arena3', 'campanario', -21, 21, -372, -330, 14, 14, 'rei_badalo'),
];
export const floorAt = (x: number, z: number): Floor | null => FLOORS.find(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) ?? null;
export const groundY = (x: number, z: number): number => { const r = floorAt(x, z); return r ? r.y0 + (r.y1 - r.y0) * (r.z1 - z) / (r.z1 - r.z0) : 0; };
/** Solid props. All collide as circles of radius r in xz. */
export type PropKind = 'grave' | 'mausoleum' | 'deadTree' | 'pillar' | 'brokenPillar' | 'statue' | 'bellStand' | 'pew' | 'brazier';
export interface Prop { kind: PropKind; x: number; z: number; yaw: number; r: number; s: number }
const rng = (seed: number) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export interface Bell { id: string; name: string; x: number; z: number }
export const BELLS: Bell[] = [
  { id: 'adro', name: 'Sino do Adro', x: 0, z: 0 }, { id: 'tumulos', name: 'Sino dos Túmulos', x: -17, z: -72 },
  { id: 'nave', name: 'Sino da Nave', x: 9, z: -149 }, { id: 'terraco', name: 'Sino do Terraço', x: -11, z: -279 },
];
/** Barriers across a corridor (full width, at z). fog: opens by interacting, closes behind until boss dies. lever: opened by the lever. bossDoor: opens once `boss` is dead. */
export interface Gate { id: string; kind: 'fog' | 'lever' | 'bossDoor'; x0: number; x1: number; z: number; boss?: BossKind; lever?: string }
export const GATES: Gate[] = [
  { id: 'nevoa1', kind: 'fog', x0: -4, x1: 4, z: -90, boss: 'coveiro' }, { id: 'saida1', kind: 'bossDoor', x0: -4, x1: 4, z: -124, boss: 'coveiro' },
  { id: 'grade', kind: 'lever', x0: -4, x1: 4, z: -200, lever: 'alavanca' },
  { id: 'nevoa2', kind: 'fog', x0: -4, x1: 4, z: -212, boss: 'abadessa' }, { id: 'saida2', kind: 'bossDoor', x0: -4, x1: 4, z: -250, boss: 'abadessa' },
  { id: 'nevoa3', kind: 'fog', x0: -4, x1: 4, z: -330, boss: 'rei_badalo' },
];
export const LEVERS = [{ id: 'alavanca', x: -35, z: -174 }];
export interface Spawn { kind: EnemyKind; x: number; z: number; yaw: number }
const S = (kind: EnemyKind, x: number, z: number, yaw = Math.PI): Spawn => ({ kind, x, z, yaw });
export const SPAWNS: Spawn[] = [
  S('penitente', 1, -30), S('penitente', -8, -42), S('penitente', 9, -46), S('penitente', -13, -56, 1), S('lanceiro', 3, -60), S('arqueiro', 16, -70), S('penitente', 28, -52, 1.6), S('lanceiro', 34, -57, 1.6), S('penitente', 1, -74),
  S('lanceiro', -5, -156), S('lanceiro', 5, -166), S('arqueiro', 0, -192), S('penitente', -8, -178), S('arqueiro', 32, -170, 1.6), S('guardiao', -26, -174, -1.6), S('lanceiro', 24, -178, 1.6),
  S('guardiao', 2, -290), S('lanceiro', -10, -296), S('arqueiro', -12, -312), S('arqueiro', 12, -312), S('lanceiro', 21, -298, 1.6), S('guardiao', 0, -311),
];
export const BOSS_SPAWNS: Record<BossKind, { x: number; z: number; yaw: number }> = { coveiro: { x: 0, z: -112, yaw: Math.PI }, abadessa: { x: 0, z: -238, yaw: Math.PI }, rei_badalo: { x: 0, z: -358, yaw: Math.PI } };
export const PICKUPS: { id: string; x: number; z: number; item: ItemRef }[] = [
  { id: 'p_lamina', x: 11, z: 11, item: { type: 'weapon', id: 'lamina' } }, { id: 'p_manto', x: -12, z: -10, item: { type: 'armor', id: 'peregrino' } },
  { id: 'p_lanca', x: -18, z: -50, item: { type: 'weapon', id: 'lanca' } }, { id: 'p_espadao', x: 37, z: -49, item: { type: 'weapon', id: 'espadao' } },
  { id: 'p_raiz', x: 19, z: -38, item: { type: 'charm', id: 'raiz' } }, { id: 'p_fr1', x: 36, z: -59, item: { type: 'flask' } }, { id: 'p_br1', x: 18, z: -74, item: { type: 'bronze', n: 2 } },
  { id: 'p_torre', x: 35, z: -180, item: { type: 'shield', id: 'escudo_torre' } }, { id: 'p_arnes', x: 35, z: -167, item: { type: 'armor', id: 'cavaleiro' } },
  { id: 'p_martelo', x: -34, z: -181, item: { type: 'weapon', id: 'martelo' } }, { id: 'p_br2', x: -12.4, z: -196, item: { type: 'bronze', n: 3 } }, { id: 'p_fr2', x: 12.4, z: -196, item: { type: 'flask' } },
  { id: 'p_sineiro', x: 31, z: -293, item: { type: 'armor', id: 'sineiro' } }, { id: 'p_br3', x: 31, z: -303, item: { type: 'bronze', n: 5 } }, { id: 'p_badalo', x: 29.5, z: -298, item: { type: 'charm', id: 'badalo' } }, { id: 'p_fr3', x: 13, z: -278, item: { type: 'flask' } },
];
function buildProps(): Prop[] {
  const out: Prop[] = [], r = rng(7741);
  const keep: { x: number; z: number }[] = [...BELLS, ...SPAWNS, ...PICKUPS, ...LEVERS];
  const add = (kind: PropKind, x: number, z: number, rad: number, s = 1, yaw = 0) => out.push({ kind, x, z, r: rad, s, yaw });
  const scatter = (kind: PropKind, id: string, n: number, rad: number, lane: number) => {
    const a = FLOORS.find(q => q.id === id)!;
    for (let i = 0, tries = 0; i < n && tries < 600; tries++) {
      const x = a.x0 + 1.5 + r() * (a.x1 - a.x0 - 3), z = a.z0 + 1.5 + r() * (a.z1 - a.z0 - 3);
      if (Math.abs(x) < lane || keep.some(k => Math.hypot(k.x - x, k.z - z) < rad + 2) || out.some(p => Math.hypot(p.x - x, p.z - z) < rad + p.r + 1.6)) continue;
      add(kind, x, z, rad, .85 + r() * .35, (r() - .5) * .5); i++;
    }
  };
  for (const [x, z] of [[-13, 13], [13, -13], [-13, 4], [14, 3]]) add('statue', x, z, .9);
  for (const x of [-5, 5]) add('brazier', x, -15, .5);
  scatter('deadTree', 'adro', 4, .5, 6);
  scatter('mausoleum', 'tumulos', 4, 2.4, 6); scatter('deadTree', 'tumulos', 8, .45, 3); scatter('grave', 'tumulos', 38, .55, 2.5); scatter('grave', 'ossario', 8, .55, 0);
  for (const [x, z] of [[-12, -95], [12, -95], [-12, -119], [12, -119]]) add('brazier', x, z, .5);
  for (let z = -152; z >= -196; z -= 11) for (const x of [-9.5, 9.5]) if (z > -164 || z < -184) add(z === -185 ? 'brokenPillar' : 'pillar', x, z - (z === -152 ? 4 : 0), 1);
  for (let z = -156; z >= -162; z -= 3) for (const x of [-4.8, 4.8]) if (!keep.some(k => Math.hypot(k.x - x, k.z - z) < 2.4)) add('pew', x, z, .8);
  for (const s of [-1, 1]) for (const z of [-167.5, -180.5]) add('statue', s * 21, z, .9);
  for (const x of [-13, 13]) for (const z of [-219, -231, -243]) add('pillar', x, z, 1);
  keep.push({ x: -11, z: -275 }); // behind whoever gets up from the bell, where the camera stands
  scatter('brokenPillar', 'terraco', 5, 1, 4); scatter('statue', 'terraco', 3, .9, 4); add('bellStand', 26, -298, 1.6, 1.2);
  for (const [x, z] of [[-16, -336], [16, -336], [-16, -366], [16, -366]]) add('brazier', x, z, .5);
  return out;
}
export const PROPS: Prop[] = buildProps();
export const PLAYER_START = { x: 0, z: 9, yaw: 0 };
