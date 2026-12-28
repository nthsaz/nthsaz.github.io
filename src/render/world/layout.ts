import { type AreaId, BELLS, FLOORS, type Floor, GATES, LEVERS, PICKUPS, PROPS, type Prop, SPAWNS } from '../../shared/world';
import { TAU, fbm3, hash, lerp, smooth } from '../core/math';
import { type Baked, Builder, L, Part, type V3, box, getDetail, prism, surf, mixHex } from '../core/sculpt';
import { isRamp, stepsOf, treadY } from './ground';
import { farChunks } from './far';
import * as S from './stone';

/** Where everything stands. The world is cut into chunks that are baked one by one, nearest first. */
export interface Chunk { area: AreaId; x: number; z: number; r: number; y: number; /** seen from far away through the fog, where a plainer copy stands in */ far: boolean; /** always out of reach: one plain copy serves */ dim?: boolean; /** walls the great front hides from the distance */ inner?: boolean; /** walked ground without bevels and rubble takes over a few metres away */ mid?: boolean; /** half size of walked ground */ hx?: number; hz?: number; /** z of the walls that shut this room off: from outside it only its plain copy is ever drawn */ room?: [number, number]; /** stands in for the rooms behind the front while they are not drawn */ shell?: boolean; build(b: Builder, as: Copy): void }
/** near: everything. mid: the same without bevels and rubble. far: a plain stand-in. cast: only what throws a shadow, never drawn */
export type Copy = 'near' | 'mid' | 'far' | 'cast';
/** Vertical plane segment the camera may not cross below `top`. axis 'x' = plane at constant x. */
export interface Wall { axis: 'x' | 'z'; at: number; a: number; b: number; top: number; base: number; gate?: string }
export interface Post { x: number; z: number; r: number; top: number }
export interface Lamp { x: number; y: number; z: number; color: number; power: number; range: number; kind: 'fire' | 'candle' | 'shrine'; id?: string }

const mat = (x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx): number[] => { const c = Math.cos(yaw), s = Math.sin(yaw); return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]; };

// ---- shared pieces, baked on first use
const cache = new Map<string, Baked>();
const piece = (name: string, make: () => Baked): Baked => { const key = `${name}@${getDetail()}${S.variant()}`; let b = cache.get(key); if (!b) cache.set(key, b = make()); return b; };
export const dropPieces = (): void => cache.clear();

interface Edge { floor: Floor; side: 'N' | 'S' | 'W' | 'E'; a: number; b: number }
/** Stretches of a floor's outline that no neighbour continues. */
export function openEdges(f: Floor): Edge[] {
  const others = FLOORS.filter(q => q !== f), out: Edge[] = [];
  const cut = (lo: number, hi: number, holes: [number, number][]): [number, number][] => { let left: [number, number][] = [[lo, hi]]; for (const [a, b] of holes) left = left.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : [[p, Math.max(p, a)], [Math.min(q, b), q]])); return left.filter(([p, q]) => q - p > 0.01); };
  for (const [a, b] of cut(f.x0, f.x1, others.filter(q => q.z0 < f.z0 && q.z1 >= f.z0).map(q => [q.x0, q.x1]))) out.push({ floor: f, side: 'N', a, b });
  for (const [a, b] of cut(f.x0, f.x1, others.filter(q => q.z1 > f.z1 && q.z0 <= f.z1).map(q => [q.x0, q.x1]))) out.push({ floor: f, side: 'S', a, b });
  for (const [a, b] of cut(f.z0, f.z1, others.filter(q => q.x0 < f.x0 && q.x1 >= f.x0).map(q => [q.z0, q.z1]))) out.push({ floor: f, side: 'W', a, b });
  for (const [a, b] of cut(f.z0, f.z1, others.filter(q => q.x1 > f.x1 && q.x0 <= f.x1).map(q => [q.z0, q.z1]))) out.push({ floor: f, side: 'E', a, b });
  return out;
}
export const EDGES: Edge[] = FLOORS.flatMap(openEdges);
const YAW = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };

type Style = 'yard' | 'bone' | 'pass' | 'bay' | 'rail' | 'slope' | 'none';
const styleOf = (e: Edge): Style => {
  const f = e.floor.id;
  if (isRamp(e.floor)) return 'slope';
  if (f === 'adro') return 'yard';
  if (f === 'portao2') return 'pass';
  if (f === 'nave' && (e.side === 'N' || e.side === 'S')) return 'none'; // rose wall and west front
  if (f === 'arena2' && e.side === 'N') return 'none'; // sanctuary windows
  return e.floor.area === 'necropole' ? 'bone' : e.floor.area === 'catedral' ? 'bay' : 'rail';
};
const HEIGHT: Record<Style, number> = { yard: 1.1, bone: 3.1, pass: 4.6, bay: 12, rail: 1.2, slope: 1.3, none: 14 };

export const WALLS: Wall[] = EDGES.map(e => ({ axis: e.side === 'N' || e.side === 'S' ? 'z' : 'x', at: e.side === 'N' ? e.floor.z0 : e.side === 'S' ? e.floor.z1 : e.side === 'W' ? e.floor.x0 : e.floor.x1, a: e.a, b: e.b, base: Math.min(e.floor.y0, e.floor.y1), top: Math.max(e.floor.y0, e.floor.y1) + (e.floor.id === 'arena1' ? 4 : HEIGHT[styleOf(e)]) }));
for (const g of GATES) if (g.kind !== 'fog') { const f = FLOORS.find(q => q.z0 === g.z || q.z1 === g.z)!; WALLS.push({ axis: 'z', at: g.z, a: g.x0, b: g.x1, base: f.y0, top: Math.max(f.y0, f.y1) + 7, gate: g.id }); }
const POST_H: Partial<Record<Prop['kind'], [number, number]>> = { mausoleum: [1.02, 3.6], pillar: [0.92, 14], brokenPillar: [0.9, 2.6], statue: [0.75, 3.2], bellStand: [0.6, 2.8] };
const yOf = (x: number, z: number): number => { const f = FLOORS.find(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1); return f ? f.y0 + ((f.y1 - f.y0) * (f.z1 - z)) / (f.z1 - f.z0) : 0; };
export const POSTS: Post[] = PROPS.filter(p => POST_H[p.kind]).map(p => { const [k, h] = POST_H[p.kind]!; return { x: p.x, z: p.z, r: p.r * k, top: yOf(p.x, p.z) + h * p.s }; });

export const LAMPS: Lamp[] = [
  ...PROPS.filter(p => p.kind === 'brazier').map((p): Lamp => ({ x: p.x, y: yOf(p.x, p.z) + 1.7, z: p.z, color: 0xff9440, power: 26, range: 13, kind: 'fire' })),
  ...BELLS.map((b): Lamp => ({ x: b.x, y: yOf(b.x, b.z) + 1.7, z: b.z + 0.5, color: 0xffb45e, power: 30, range: 13, kind: 'shrine', id: b.id })),
  ...PROPS.filter(p => p.kind === 'mausoleum').map((p): Lamp => ({ x: p.x + Math.sin(p.yaw) * 2.9, y: yOf(p.x, p.z) + 0.9, z: p.z + Math.cos(p.yaw) * 2.9, color: 0xffa850, power: 6, range: 7, kind: 'candle' })),
  ...LEVERS.map((l): Lamp => ({ x: l.x + 0.5, y: yOf(l.x, l.z) + 0.62, z: l.z + 0.5, color: 0xffa850, power: 5, range: 8, kind: 'candle' })),
];

// ---- floors

const EDGE_AO: Record<Style, [number, number]> = { yard: [0.62, 1], bone: [0.42, 1.8], pass: [0.4, 1.8], bay: [0.5, 2], rail: [0.66, 0.8], slope: [0.6, 0.9], none: [0.45, 2] };
function occlusion(x: number, z: number): number {
  let k = 1;
  for (const e of EDGES) {
    const along = e.side === 'N' || e.side === 'S' ? x : z, d0 = e.side === 'N' ? z - e.floor.z0 : e.side === 'S' ? e.floor.z1 - z : e.side === 'W' ? x - e.floor.x0 : e.floor.x1 - x; if (d0 < -0.01 || d0 > 2.2) continue;
    const off = Math.max(0, e.a - along, along - e.b), d = Math.hypot(d0, off), [lo, w] = EDGE_AO[styleOf(e)]; if (d < w) k *= lerp(lo, 1, smooth(0, w, d));
  }
  for (const p of PROPS) { const d = Math.hypot(p.x - x, p.z - z) - p.r * (p.kind === 'deadTree' ? 0.6 : 0.85); if (d < 0.9) k *= lerp(0.42, 1, smooth(-0.15, 0.9, d)); }
  for (const b of BELLS) { const d = Math.hypot(b.x - x, b.z - z) - 0.7; if (d < 0.8) k *= lerp(0.5, 1, smooth(-0.1, 0.8, d)); }
  return k;
}
/** Colour, layer, roughness and depth of each floor. */
const PAVE: Record<string, [number, number, number]> = { adro: [0x6a6552, L.GRASS, 0.95], necropole: [0x7c7c74, L.FLAGS, 0.6], catedral: [0x8f8b92, L.TILES, 0.42], campanario: [0x85828e, L.FLAGS, 0.62] };
/** Worn track through the churchyard: distance from the line of slabs. */
export const pathDist = (x: number, z: number): number => Math.min(Math.abs(x + Math.sin(z * 0.21) * 0.9) - 1.15, Math.abs(Math.hypot(x, z) - 1.9) - 1.0);

function flatFloor(b: Builder, f: Floor, z0: number, z1: number, step = getDetail() < 0.5 ? 1.5 : 1): void {
  const [c, l, r] = PAVE[f.area], nx = Math.max(1, Math.round((f.x1 - f.x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), g = new Part(), yard = f.area === 'adro';
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(f.x0, f.x1, i / nx), z = lerp(z0, z1, j / nz), dip = yard ? -0.035 - fbm3(x * 0.3, 1, z * 0.3, 2) * 0.04 : 0; g.vert(x, f.y0 + dip, z, x, -z); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; g.quad(a, a + nx + 1, a + nx + 2, a + 1); }
  b.add(g, surf(c, l, r), { crease: 80 });
  tintAO(b, f.y0);
}
/** Vertex occlusion for the floor part that was added last. */
function tintAO(b: Builder, _y: number): void { b.occludeLast((x, _yy, z) => occlusion(x, z)); }

function stairs(b: Builder, f: Floor): void {
  const n = stepsOf(f), t = S.TONES[f.area], d = (f.z1 - f.z0) / n, up = f.y1 > f.y0, s = surf(t.stone, L.ROCK, f.area === 'necropole' ? 0.6 : 0.74);
  const nose = surf(mixHex(t.trim, 0xd8d4c8, 0.35), L.ROCK, 0.7), joint = surf(0x08080c, L.PLAIN, 0.95), fine = getDetail() >= 0.45;
  for (let i = 0; i < n; i++) {
    const z = f.z1 - d * (i + 0.5), y = treadY(f, i), h = 0.5;
    // a worn, paler edge keeps every step readable from above. The joints of its three slabs are dark inlays, not gaps: moonlight on the wall of a gap
    // would show as a bright tick on the shaded riser
    b.add(box(f.x1 - f.x0 - 0.02, 0.05, 0.075, 0.012).move((f.x0 + f.x1) / 2, y - 0.0215, z + (up ? 1 : -1) * (d / 2 - 0.028)), nose);
    b.add(box(f.x1 - f.x0 - 0.012, h, d + 0.03, 0.028).move((f.x0 + f.x1) / 2, y - h / 2, z), s);
    if (fine) for (const at of [0.3 + hash(i, 3, 1) * 0.08, 0.62 + hash(i, 3, 2) * 0.1]) b.add(box(0.011, h, d + 0.033, 0).move(lerp(f.x0, f.x1, at), y - h / 2 + 0.0015, z), joint);
  }
  b.occludeLast((x, y, z) => occlusion(x, z) * lerp(0.55, 1, smooth(-0.17, 0, y - treadY(f, Math.min(n - 1, Math.max(0, Math.floor((f.z1 - z) / d)))))), n * (fine ? 4 : 2));
}

/** Irregular slabs sunk in the churchyard turf: each one is the cell around its site, clipped against its neighbours so the joints run true, with worn corners. */
function slabs(b: Builder, z0: number, z1: number): void {
  const cell = 0.98, site = (i: number, j: number): [number, number] => [(i + (j & 1 ? 0.5 : 0) + (hash(i, j, 1) - 0.5) * 0.62) * cell, (j + (hash(i, j, 2) - 0.5) * 0.62) * cell];
  for (let j = Math.floor(z0 / cell) - 1; j * cell < z1 + 1; j++) for (let i = -9; i <= 9; i++) {
    const [x, z] = site(i, j); if (z < z0 || z >= z1) continue;
    const d = pathDist(x, z); if (d > hash(i, j, 3) * 0.3 - 0.04 || Math.abs(x) > 17 || Math.abs(z) > 17.6 || Math.hypot(x, z) < 0.75 || hash(i, j, 11) < 0.05) continue;
    let o: [number, number][] = []; for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + hash(i, j, 5) * 6, r = cell * (0.6 + hash(i * 7 + k, j, 6) * 0.14); o.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      if (!di && !dj) continue; const [qx, qz] = site(i + di, j + dj), nx = qx - x, nz = qz - z, l = Math.hypot(nx, nz) || 1, lim = l / 2 - 0.026 - hash(i + di + i, j + dj + j, 12) * 0.022, out: [number, number][] = [];
      // the outline is drawn in x, -z because the slab is turned face up below
      for (let k = 0; k < o.length; k++) { const p = o[k], q = o[(k + 1) % o.length], a = (p[0] * nx - p[1] * nz) / l - lim, c = (q[0] * nx - q[1] * nz) / l - lim; if (a <= 0) out.push(p); if (a < 0 !== c < 0) { const t = a / (a - c); out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } }
      o = out; if (o.length < 3) break;
    }
    if (o.length < 3) continue; const worn: [number, number][] = [];
    for (let k = 0; k < o.length; k++) { const p = o[(k + o.length - 1) % o.length], q = o[k], r = o[(k + 1) % o.length], lp = Math.hypot(p[0] - q[0], p[1] - q[1]), lr = Math.hypot(r[0] - q[0], r[1] - q[1]), cut = 0.05 + hash(i * 5 + k, j, 13) * 0.05; if (lp < 0.07) continue; const a = Math.min(0.45, cut / lp), c = Math.min(0.45, cut / Math.max(lr, 0.01)); worn.push([lerp(q[0], p[0], a), lerp(q[1], p[1], a)], [lerp(q[0], r[0], c), lerp(q[1], r[1], c)]); }
    if (worn.length < 5) continue; const t = 0.8 + hash(i, j, 14) * 0.34, ch = (h: number, w: number): number => Math.min(255, Math.round(h * t * w));
    b.add(prism(worn, 0.14, 0.02).rx(-Math.PI / 2).rz((hash(i, j, 8) - 0.5) * 0.03).move(x, -0.078 + hash(i, j, 9) * 0.02, z), surf((ch(0x74, 1) << 16) | (ch(0x79, 1) << 8) | ch(0x73, 0.98 + hash(i, j, 15) * 0.08), L.ROCK, 0.76)); b.occludeLast((px, _py, pz) => occlusion(px, pz));
  }
}

// ---- walls along the edges

function wallRun(b: Builder, e: Edge, z0: number, z1: number): void {
  const st = styleOf(e); if (st === 'none') return;
  const f = e.floor, t = S.TONES[f.area], len = e.b - e.a, alongX = e.side === 'N' || e.side === 'S', at = e.side === 'N' ? f.z0 : e.side === 'S' ? f.z1 : e.side === 'W' ? f.x0 : f.x1, yaw = YAW[e.side];
  const base = st === 'bay' ? 7 : 4, n = Math.max(1, Math.round(len / (st === 'bay' ? 7.4 : 4.1))), w = len / n, k = w / base;
  for (let i = 0; i < n; i++) {
    const c = e.a + w * (i + 0.5), x = alongX ? c : at, z = alongX ? at : c; if (z < z0 || z >= z1) continue;
    const q = hash(Math.round(x * 3), Math.round(z * 3), 17), tint = 0.92 + q * 0.16; let m: Baked, y = f.y0, sy = 1;
    if (st === 'yard') m = piece(`yard${q < 0.62 ? 0 : q < 0.85 ? 1 : 2}`, () => S.yardWall(q < 0.62 ? 0 : q < 0.85 ? 1 : 2, 4, t));
    else if (st === 'bone') { const tall = f.id === 'arena1', v = tall ? (q < 0.5 ? 0 : 1) : q < 0.36 ? 0 : q < 0.62 ? 1 : q < 0.84 ? 2 : 3; m = piece(`bone${v}${tall}`, () => S.boneWall(v, 4, t, tall ? 3.9 : 3)); }
    else if (st === 'pass') m = piece('pass', () => S.boneWall(1, 4, t, 4.6));
    else if (st === 'bay') { const v = Math.floor(hash(Math.round(x), Math.round(z), 5) * 3); m = piece(`bay${v}`, () => S.naveBay(v, 7, t)); }
    else if (st === 'rail') { const v = q < 0.66 ? 0 : q < 0.86 ? 1 : 2; m = piece(`rail${v}`, () => S.balustrade(v, 4, t)); }
    else { // sloped parapet: local +x runs north on the west side and south on the east side
      const north = e.side === 'W', slope = (f.y1 - f.y0) / (f.z1 - f.z0), rise = slope * w * (north ? 1 : -1); y = f.y0 + slope * (f.z1 - (north ? c + w / 2 : c - w / 2)); m = piece(`slope${f.id}${e.side}`, () => S.parapet(w, rise, t)); b.stamp(m, mat(x, y, z, yaw), tint); continue;
    }
    b.stamp(m, mat(x, y, z, yaw, k, sy, 1), tint);
  }
  // a closing pier where the run ends
  if (st === 'yard' || st === 'rail' || st === 'bone') { const ex = alongX ? (e.side === 'N' ? e.b : e.a) : at, ez = alongX ? at : e.side === 'W' ? e.a : e.b; if (ez >= z0 && ez <= z1) { const h = st === 'bone' ? (f.id === 'arena1' ? 4.2 : 3.3) : 1.35; const m = piece(`pier${f.area}${h}`, () => { const p = new Builder(); p.add(box(0.7, h, 0.7, 0.045).move(0, h / 2, 0), surf(t.stone, L.BLOCKS, 0.82)); p.add(box(0.86, 0.15, 0.86, 0.04).move(0, h + 0.06, 0), surf(t.trim, L.ROCK, 0.74)); p.add(box(0.6, 0.34, 0.6, 0.02, 0.12).move(0, h + 0.3, 0), surf(t.trim, L.ROCK, 0.74)); return S.finish(p, 24); }); const o = 0.27, sx = e.side === 'W' ? -o : e.side === 'E' ? o : 0, sz = e.side === 'N' ? -o : e.side === 'S' ? o : 0; b.stamp(m, mat(ex + sx, f.y0, ez + sz)); } }
}

function prop(b: Builder, p: Prop): void {
  const y = yOf(p.x, p.z), t = S.TONES[FLOORS.find(r => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1)!.area], q = hash(Math.round(p.x * 5), Math.round(p.z * 5), 3), v = Math.floor(q * 4), a = t === S.TONES.adro ? 'a' : t === S.TONES.necropole ? 'n' : t === S.TONES.catedral ? 'c' : 'k', tint = 0.9 + hash(Math.round(p.x * 5), 9, 4) * 0.2;
  let m: Baked, s = p.s, yaw = p.yaw;
  switch (p.kind) {
    case 'grave': m = piece(`grave${v}${a}`, () => S.grave(v, t)); break;
    case 'mausoleum': m = piece('mausoleum', () => S.mausoleum(t)); s *= 1.0; break;
    case 'deadTree': m = piece(`tree${v}`, () => S.deadTree(v * 7 + 3)); s *= 1.05 + q * 0.25; yaw = q * TAU; break;
    case 'pillar': m = piece('pillar', () => S.pillar(t, 13.5)); break;
    case 'brokenPillar': { const h = [2.5, 1.6, 3.6, 2.0][v]; m = piece(`broken${v}${a}`, () => S.pillar(t, 13.5, h)); s = 1; yaw = q * TAU; break; }
    case 'statue': m = piece(`statue${v % 2}${a}`, () => S.statue(v % 2, t)); yaw = Math.atan2(-p.x, 6 * Math.sign(1)) * 0.9; if (Math.abs(p.x) > 6) yaw = p.x > 0 ? -Math.PI / 2 : Math.PI / 2; break;
    case 'bellStand': m = piece('bellStand', () => S.bellStand()); yaw = -Math.PI / 2; break;
    case 'pew': m = piece('pew', () => S.pew()); yaw = (q - 0.5) * 0.5; break;
    default: m = piece('brazier', () => S.brazier());
  }
  b.stamp(m, mat(p.x, y, p.z, yaw, s), tint);
}

// ---- masses and landmarks

const mass = (b: Builder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number, taper = 1): void => { b.add(box(x1 - x0, y1 - y0, z1 - z0, 0.12, taper).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), surf(c, L.BLOCKS, 0.86), { uv: 0.6 }); };
const extras: Chunk[] = [];
const landmark = (area: AreaId, x: number, y: number, z: number, r: number, far: boolean, build: (b: Builder) => void): void => { extras.push({ area, x, y, z, r, far, build }); };
const gate = (area: AreaId, id: string, y: number, z: number, make: () => Baked): void => landmark(area, 0, y + 4, z, 9, false, b => { b.stamp(piece(id, make), mat(0, y, z)); });

landmark('adro', 0, 3, 27, 13, false, b => { b.stamp(piece('chapel', () => S.chapel(S.TONES.adro)), mat(0, -0.1, 26.6, Math.PI)); });
gate('adro', 'gate0', 0, -18.75, () => S.gateArch(S.TONES.adro, { ruin: 5 }));
gate('necropole', 'gateN', -2, -78.75, () => S.gateArch(S.TONES.necropole));
gate('necropole', 'gateN', -2, -89.2, () => S.gateArch(S.TONES.necropole));
gate('necropole', 'gateN', -2, -124.8, () => S.gateArch(S.TONES.necropole));
landmark('catedral', 0, 16, -142.5, 30, true, b => { b.stamp(piece('facade', () => S.facade(S.TONES.catedral)), mat(0, 4, -143.05)); for (const q of [-1, 1]) mass(b, q < 0 ? -15.4 : 4.15, q < 0 ? -4.15 : 15.4, -7, 4.02, -144.1, -136.6, S.TONES.catedral.dark); });
landmark('catedral', 0, 16, -200.8, 26, true, b => { b.stamp(piece('rose', () => S.roseWall(S.TONES.catedral)), mat(0, 4, -200.78)); });
gate('catedral', 'gateC', 4, -211.2, () => S.gateArch(S.TONES.catedral, { crest: 2.6 }));
landmark('catedral', 0, 15, -250.8, 27, true, b => { b.stamp(piece('lancets', () => S.lancetWall(S.TONES.catedral)), mat(0, 4, -250.78)); });
gate('campanario', 'gateK', 12, -273.2, () => S.gateArch(S.TONES.campanario, { ruin: 9 }));
gate('campanario', 'gateK2', 12, -317.2, () => S.gateArch(S.TONES.campanario));
gate('campanario', 'gateK2', 14, -330.8, () => S.gateArch(S.TONES.campanario));
// cathedral body as seen from outside
landmark('catedral', 0, 0, -197, 62, true, b => {
  const c = S.TONES.catedral.dark; mass(b, -19.6, -14.05, -8, 3.94, -200, -144.2, c); mass(b, 14.05, 19.6, -8, 3.94, -200, -144.2, c); mass(b, -43.6, -38.05, -8, 3.94, -189, -159, c); mass(b, 38.05, 43.6, -8, 3.94, -189, -159, c);
  for (const q of [-1, 1]) { for (const [z0, z1] of [[-189, -184.05], [-163.95, -159]]) mass(b, q < 0 ? -43 : 14, q < 0 ? -14 : 43, -8, 3.94, z0, z1, c); mass(b, q < 0 ? -24.4 : 19.05, q < 0 ? -19.05 : 24.4, -8, 3.94, -251.4, -207, c); mass(b, q < 0 ? -24.4 : 4.3, q < 0 ? -4.3 : 24.4, -8, 3.94, -211.95, -206.6, c); }
  // buttresses with pinnacles stepping along the flanks
  for (const q of [-1, 1]) for (let z = -148; z > -250; z -= 8.2) { if ((z < -158 && z > -190) || (z < -198 && z > -210)) continue; const x = q * (z > -200 ? 21 : 25.8); mass(b, x - 1.3, x + 1.3, -8, 12.5, z - 0.8, z + 0.8, S.TONES.catedral.stone, 0.72); b.add(box(1.4, 4.2, 1.4, 0.05, 0.05).move(x, 14.4, z), surf(S.TONES.catedral.trim, L.ROCK, 0.8)); }
});
extras.push({ area: 'catedral', x: 0, y: 8, z: -174, r: 44, hx: 39, hz: 10, far: true, dim: true, shell: true, build: (b, as) => { if (as === 'cast') return; for (const q of [-1, 1]) b.stamp(piece('transept', () => S.transeptShell(S.TONES.catedral)), mat(q * 26, 4, -164.4, 0, q, 1, 1)); } });
// stairs to the belfry ride on a bridge of masonry
landmark('campanario', 0, 0, -262, 22, true, b => { const c = S.TONES.campanario.dark; for (let i = 0; i < 4; i++) { const z1 = -251.6 - i * 5.6; mass(b, -4.75, 4.75, -8, 3.9 + i * 1.86, z1 - 5.7, z1, c); } for (const q of [-1, 1]) for (const z of [-256, -267]) mass(b, q * 5.6 - 1, q * 5.6 + 1, -8, 6 + (z < -260 ? 3 : 0), z - 1.1, z + 1.1, S.TONES.campanario.stone, 0.7); });
landmark('campanario', 0, 3, -296, 34, true, b => {
  const t = S.TONES.campanario; mass(b, -16.9, 16.9, -9, 11.9, -318.8, -273.6, t.dark, 0.97); mass(b, 16.5, 34.9, 4, 11.9, -306.8, -289.2, t.dark, 1.0); mass(b, 18, 32, -9, 4.2, -304, -292, t.dark, 1.12);
  for (const q of [-1, 1]) for (let z = -278; z > -318; z -= 8) { if (q > 0 && z < -286 && z > -309) continue; mass(b, q * 17.6 - 1.1, q * 17.6 + 1.1, -9, 10.4, z - 1.2, z + 1.2, t.stone, 0.66); }
  mass(b, -4.75, 4.75, -9, 12, -330, -318, t.dark);
});
landmark('campanario', 0, 0, -351, 42, true, b => {
  const t = S.TONES.campanario; mass(b, -27, 27, -10, 13.55, -378, -324.2, t.dark, 0.96); mass(b, -28, 28, 12.3, 13.3, -379, -323, t.trim, 1);
  for (const q of [-1, 1]) for (let i = -2; i <= 2; i++) { mass(b, q * 27.4 - 1.3, q * 27.4 + 1.3, -10, 11.6, -351 + i * 10 - 1.5, -351 + i * 10 + 1.5, t.stone, 0.7); mass(b, i * 10 - 1.5, i * 10 + 1.5, -10, 11.6, -379.2, -376.8, t.stone, 0.7); }
});
/** The silent bell hangs in its own arch past the north edge of the last terrace, where every fight looks. */
export const BELFRY = { x: 0, z: -387, y: 14, lip: 3.3 };
for (const [i, qx, qz] of [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]]) landmark('campanario', qx * 24.4, 28, -351 + qz * 24.4, 26, true, b => { b.stamp(piece('belfryPier', () => S.belfryPier(S.TONES.campanario, 21, 23.2, 17)), mat(qx * 24.4, 13.4, -351 + qz * 24.4, [0, -Math.PI / 2, Math.PI, Math.PI / 2][i])); });
landmark('campanario', BELFRY.x, 24, BELFRY.z, 36, true, b => { b.stamp(piece('bellArch', () => S.bellArch(S.TONES.campanario)), mat(BELFRY.x, BELFRY.y, BELFRY.z)); });
landmark('campanario', BELFRY.x, 25, BELFRY.z, 12, true, b => { b.stamp(piece('greatBell', () => S.greatBell()), mat(BELFRY.x, BELFRY.y + BELFRY.lip, BELFRY.z, -0.12, 8 / 7)); });
// ornament of the three arenas
for (const [area, v, y, z] of [['necropole', 0, -2, -107], ['catedral', 1, 4, -231], ['campanario', 2, 14, -351]] as [AreaId, number, number, number][]) landmark(area, 0, y, z, 15, false, b => { b.stamp(piece(`inlay${v}`, () => S.inlay(v, S.TONES[area])), mat(0, y + 0.004, z)); });
// banners along the nave and the choir
landmark('catedral', 0, 10, -172, 34, false, b => { let i = 0; for (const z of [-150.5, -157.2]) for (const q of [-1, 1]) b.stamp(piece(`banner${i % 2}`, () => S.banner(4.4, i % 2 ? 0x5a2023 : 0x2a3b55, i)), mat(q * 13.2, 12.6, z + (i++ % 3) * 0.3, q > 0 ? -Math.PI / 2 : Math.PI / 2)); for (const q of [-1, 1]) for (const z of [-188.5, -196]) b.stamp(piece(`banner${i % 2}`, () => S.banner(4.4, i % 2 ? 0x5a2023 : 0x2a3b55, i)), mat(q * 13.2, 12.4, z, (i++, q > 0 ? -Math.PI / 2 : Math.PI / 2))); });

/** Loose dressing hugging the walls: rubble, wax, roots of the place. Never in the walked lanes. */
function dressing(b: Builder, f: Floor, z0: number, z1: number): void {
  if (isRamp(f)) return;
  const t = S.TONES[f.area], keep: { x: number; z: number }[] = [...BELLS, ...SPAWNS, ...PICKUPS, ...LEVERS];
  for (const e of EDGES) if (e.floor === f) for (let s = e.a + 1.2; s < e.b - 1; s += 2.6) {
    const h = (k: number): number => hash(Math.round(s * 7), Math.round((e.side.charCodeAt(0) + f.x0) * 3 + f.z0), k); if (h(1) < 0.45) continue;
    const alongX = e.side === 'N' || e.side === 'S', at = e.side === 'N' ? f.z0 : e.side === 'S' ? f.z1 : e.side === 'W' ? f.x0 : f.x1, inw = e.side === 'N' || e.side === 'W' ? 1 : -1, off = 0.18 + h(2) * 0.2, x = alongX ? s : at + inw * off, z = alongX ? at + inw * off : s;
    if (z < z0 || z >= z1 || keep.some(k => Math.hypot(k.x - x, k.z - z) < 1.6)) continue;
    const v = Math.floor(h(3) * 3); b.stamp(piece(`rubble${v}${f.area}`, () => S.rubble(v + 2, t, 5, 0.34)), mat(x, f.y0, z, h(4) * TAU, 0.6 + h(5) * 0.4), 0.95);
  }
}

/** Everything static, cut along z. */
export function chunks(): Chunk[] {
  const out: Chunk[] = [], SIZE = 22;
  for (const f of FLOORS) {
    const n = Math.max(1, Math.round((f.z1 - f.z0) / SIZE));
    for (let i = 0; i < n; i++) {
      const z1 = f.z1 - ((f.z1 - f.z0) * i) / n, z0 = f.z1 - ((f.z1 - f.z0) * (i + 1)) / n, w = (f.x1 - f.x0) / 2, inside = (z: number): boolean => z >= z0 && z < z1 + (i === 0 ? 0.001 : 0);
      out.push({ area: f.area, x: (f.x0 + f.x1) / 2, y: Math.max(f.y0, f.y1) + (f.area === 'catedral' ? 6 : 1), z: (z0 + z1) / 2, r: Math.hypot(w + 4, (z1 - z0) / 2 + 2, f.area === 'catedral' ? 11 : 3), far: f.area === 'catedral' && !isRamp(f), mid: f.area !== 'catedral' || isRamp(f), hx: w, hz: (z1 - z0) / 2, room: f.area !== 'catedral' || isRamp(f) ? undefined : f.z0 < -200 ? [-250.8, -200.8] : [-200.8, -143], inner: true, build(b, as) {
        for (const e of EDGES) if (e.floor === f) wallRun(b, e, z0 - (i === n - 1 ? 0.01 : 0), z1 + (i === 0 ? 0.01 : 0));
        for (const p of PROPS) if (p.x >= f.x0 && p.x <= f.x1 && inside(p.z)) prop(b, p);
        b.ground = true; if (as === 'far') { flatFloor(b, f, z0, z1, 3.6); return; }
        for (const s of BELLS) if (s.x >= f.x0 && s.x <= f.x1 && inside(s.z)) b.stamp(piece(`shrine${f.area}`, () => S.shrine(S.TONES[f.area])), mat(s.x, f.y0, s.z));
        for (const l of LEVERS) if (l.x >= f.x0 && l.x <= f.x1 && inside(l.z)) b.stamp(piece('lever', () => S.leverBase(S.TONES[f.area])), mat(l.x, f.y0, l.z, Math.PI / 2));
        if (as === 'cast') return;
        if (as === 'near') dressing(b, f, z0, z1);
        if (isRamp(f)) stairs(b, f); else { flatFloor(b, f, z0, z1, as === 'mid' ? 2.2 : undefined); if (f.id === 'adro') slabs(b, z0, z1); } b.ground = false;
      } });
    }
  }
  return [...out, ...extras, ...farChunks(piece)];
}
export type { V3 };
