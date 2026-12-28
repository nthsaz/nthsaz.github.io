import { type Box3, Color, DirectionalLight, InstancedBufferAttribute, Mesh, PointLight, type Scene, Vector3 } from 'three';
import type { GameState } from '../../shared/types';
import { type AreaId, floorAt } from '../../shared/world';
import type { Kits } from '../actors/kits';
import type { Quality } from '../api';
import { toGeometry } from '../core/bake';
import type { Glow } from '../core/glsl';
import { type Globals, type UberMaterial, createUber } from '../core/materials';
import { damp, smooth } from '../core/math';
import { CAST, PROBE } from '../core/mirror';
import { Builder, setDetail } from '../core/sculpt';
import { RAY, rayMesh, rayShape } from '../fx/rays';
import { type Chunk, type Copy, LAMPS, type Lamp, chunks, dropPieces } from './layout';
import { Growth } from './growth';
import { Live } from './live';
import { Air } from './mood';
import { Shafts } from './shafts';
import { setPlain } from './stone';
import { CloudSea, WATER_Y, Water } from './water';

interface Slab { c: Chunk; mesh: Mesh | null; lo: Mesh | null; cast: Mesh | null; box: Box3 | null }
/** detail of near and of distant geometry */
const DETAIL: Record<Quality, [number, number]> = { alta: [0.8, 0.29], media: [0.68, 0.28], baixa: [0.41, 0.21] };
/** metres from a piece of ground at which its plain copy takes over: open ground, then the cathedral, then landmarks */
const SWAP: Record<Quality, [number, number, number]> = { alta: [13, 20, 40], media: [10, 16, 32], baixa: [4, 7, 15] };
/** how far open ground, the cathedral and landmarks are drawn, and rooms seen from outside */
const REACH: Record<Quality, [number, number, number, number]> = { alta: [64, 92, 400, 92], media: [56, 78, 400, 58], baixa: [43, 66, 400, 36] };
/** Lamps with a real light, the nearest ones. Every scene of a quality has this many: their number is part of each program. */
export const LIGHTS: Record<Quality, number> = { alta: 6, media: 4, baixa: 2 };
export const MOON = new Vector3(-0.36, 0.56, -0.75).normalize();
/** Above the clouds the moon hangs low behind the great bell: where it is seen, and where its light comes from. */
const LOW_DISC = new Vector3(-0.075, 0.118, -1).normalize(), LOW_LIGHT = new Vector3(-0.3, 0.42, -0.86).normalize();

/** Flames and candle halos, drawn as one batch of upright billboards. */
class Fires {
  readonly mesh: Mesh; private readonly on: InstancedBufferAttribute; private readonly lamps: Lamp[];
  constructor(mat: Glow) {
    this.lamps = LAMPS; const g = rayShape(), n = this.lamps.length * 2, at = new Float32Array(n * 4), hue = new Float32Array(n * 4);
    this.lamps.forEach((l, i) => {
      const fire = l.kind === 'fire'; at.set([l.x, l.y + (fire ? -0.5 : l.kind === 'shrine' ? 0.42 : 0), l.z - (l.kind === 'shrine' ? 0.5 : 0), fire ? 1.35 : 0], i * 8); hue.set([1, 0.5, 0.16, 1], i * 8);
      at.set([l.x, l.y - (fire ? 0.3 : 0), l.z, fire ? 4.6 : l.kind === 'shrine' ? 4.4 : 2.6], i * 8 + 4); const c = new Color(l.color); hue.set([c.r, c.g, c.b, fire ? 0.2 : l.kind === 'shrine' ? 0.2 : 0.14], i * 8 + 4);
    });
    g.setAttribute('at', new InstancedBufferAttribute(at, 4)); g.setAttribute('arg', new InstancedBufferAttribute(at.map((_, i) => (i % 8 === 3 ? RAY.FLAME : i % 8 === 7 ? RAY.HALO : 0)), 4)); g.setAttribute('hue', this.on = new InstancedBufferAttribute(hue, 4)); g.instanceCount = n; this.mesh = rayMesh(g, mat, 64);
  }
  private seen = '';
  update(lit: string[]): void {
    const key = lit.join(); if (key === this.seen) return; this.seen = key; const a = this.on.array as Float32Array;
    this.lamps.forEach((l, i) => { const on = l.kind !== 'shrine' || lit.includes(l.id!); a[i * 8 + 3] = on ? (l.kind === 'fire' ? 1 : 0) : 0; a[i * 8 + 7] = on ? (l.kind === 'candle' ? 0.14 : 0.2) : 0; }); this.on.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); }
}

export class World {
  readonly air = new Air(); readonly live: Live; readonly water: Water; readonly clouds: CloudSea; private readonly fires: Fires; private readonly growth: Growth; private readonly shafts: Shafts;
  readonly sun = new DirectionalLight(0xffffff, 3); private readonly points: { light: PointLight; lamp: Lamp | null; k: number }[] = [];
  private readonly mats = {} as Record<AreaId, UberMaterial>; private slabs: Slab[]; private area: AreaId = 'adro'; private readonly span: number; private readonly texel: number; private tick = 0;
  constructor(private readonly scene: Scene, private readonly G: Globals, kits: Kits, private readonly q: Quality, rays: Glow) {
    const age: Record<AreaId, [number, number, number]> = { adro: [0.34, 0.5, 0x46552f], necropole: [0.72, 0.42, 0x434f38], catedral: [0.3, 0.2, 0x4a5240], campanario: [0.22, 0.24, 0x5a5a3a] };
    for (const a of Object.keys(age) as AreaId[]) { const m = this.mats[a] = createUber(G, 'world', q); m.u.uAge.value.set(age[a][0], age[a][1], 0, 0); m.u.uMoss.value.set(age[a][2]); }
    this.slabs = chunks().map(c => ({ c, mesh: null, lo: null, cast: null, box: null }));
    this.live = new Live(G, kits, q, scene); this.water = new Water(G, q === 'baixa' ? 0 : 1); this.clouds = new CloudSea(G, q === 'baixa' ? 2 : q === 'media' ? 3 : 4, q === 'baixa' ? 26 : q === 'media' ? 60 : 96); this.fires = new Fires(rays); this.growth = new Growth(scene, G, q); this.shafts = new Shafts(rays, MOON, q === 'baixa'); scene.add(this.shafts.mesh); scene.add(this.water.mesh, this.clouds.mesh, this.fires.mesh);
    const size = q === 'alta' ? 2048 : q === 'media' ? 1536 : 1024; this.span = q === 'alta' ? 23 : q === 'media' ? 20 : 15; this.texel = (this.span * 2) / size;
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(size, size); const c = s.shadow.camera; c.left = c.bottom = -this.span; c.right = c.top = this.span; c.near = 1; c.far = 54 + this.span * 1.5 + 5; s.shadow.bias = -0.0004; s.shadow.normalBias = this.texel * 1.6; s.shadow.radius = 1.5; c.layers.enable(CAST); s.layers.enable(CAST); s.layers.enable(PROBE); this.fires.mesh.layers.enable(CAST); scene.add(s, s.target);
    for (let i = 0; i < LIGHTS[q]; i++) { const l = new PointLight(0xffffff, 0, 12, 1.8); l.layers.enable(CAST); l.layers.enable(PROBE); scene.add(l); this.points.push({ light: l, lamp: null, k: 0 }); }
    G.uMoonDir.value.copy(MOON);
  }

  private build(s: Slab): void {
    const [hi, lo] = DETAIL[this.q], make = (detail: number, as: Copy): Mesh | null => {
      const b = new Builder(); setDetail(detail, as === 'near' ? 0 : as === 'mid' ? 0.13 : 0.32); setPlain(as !== 'near', as === 'cast'); s.c.build(b, as); setDetail(1); setPlain(false); if (b.empty) return null;
      const m = new Mesh(toGeometry(b.bake()), this.mats[s.c.area]); m.castShadow = as === 'cast'; m.receiveShadow = as !== 'far'; m.matrixAutoUpdate = false; m.visible = as === 'near' || as === 'cast'; if (as === 'cast') m.layers.set(CAST); this.scene.add(m); return m;
    };
    s.mesh = s.c.dim ? make(lo * 1.4, 'far') : make(hi, 'near'); if (s.mesh) s.mesh.visible = true; if (!s.c.dim && (s.c.far || s.c.mid)) s.lo = make(lo, s.c.far ? 'far' : 'mid'); if (s.c.r < 60 && !(s.c.area === 'campanario' && s.c.z < -380)) s.cast = make(lo, 'cast'); if (s.cast) { s.cast.geometry.computeBoundingBox(); s.box = s.cast.geometry.boundingBox; }
  }
  private order(x: number, z: number): void { const d = (c: Chunk): number => Math.hypot(c.x - x, c.z - z) - c.r - (c.far ? 40 : 0); this.slabs.sort((a, b) => d(a.c) - d(b.c)); }
  /** Builds what surrounds a point before it is first seen. */
  prepare(x: number, z: number, reach: number): void { for (const f of this.missing(x, z, reach)) f(); }
  /** The same, piece by piece, nearest first. */
  missing(x: number, z: number, reach: number): (() => void)[] { this.order(x, z); return this.slabs.filter(s => !s.mesh && Math.hypot(s.c.x - x, s.c.z - z) - s.c.r < reach).map(s => () => { if (!s.mesh) this.build(s); }); }
  /** One of each thing the world is drawn with. */
  samples(): { near?: Mesh; cast?: Mesh; grass?: Mesh; bell: Mesh; mist: Mesh; fire: Mesh } { const s = this.slabs.find(q => q.mesh && q.cast); return { near: s?.mesh ?? undefined, cast: s?.cast ?? undefined, grass: this.growth.sample, ...this.live.samples(), fire: this.fires.mesh }; }
  get pending(): number { let n = 0; for (const s of this.slabs) if (!s.mesh) n++; return n; }
  /** One waiting piece of the world. */
  work(x: number, z: number): boolean { this.order(x, z); const s = this.slabs.find(q => !q.mesh); if (!s) { dropPieces(); return false; } this.build(s); return true; }

  update(st: GameState, time: number, dt: number, fx: number, fy: number, fz: number, cx: number, cz: number): void {
    const G = this.G, f = floorAt(fx, fz); if (f) this.area = f.area;
    this.air.update(this.area, dt); this.air.apply(G); G.uTime.value = time;
    const gust = Math.sin(time * 0.31) * 0.5 + Math.sin(time * 0.83 + 1) * 0.3; G.uWind.value.set(0.55 + gust * 0.35, 0.25 + gust * 0.2, 0.6 + gust * 0.4, time);
    const climb = smooth(-248, -286, fz); DIR.copy(MOON).lerp(LOW_LIGHT, climb).normalize(); G.uMoonDir.value.copy(MOON).lerp(LOW_DISC, climb).normalize();
    // moonlight follows, snapped to whole shadow texels so edges do not crawl
    const s = this.sun, t = this.texel, r = R.crossVectors(UP, DIR).normalize(), u = V.crossVectors(DIR, r); const px = fx * r.x + fy * r.y + fz * r.z, py = fx * u.x + fy * u.y + fz * u.z, dx = Math.round(px / t) * t - px, dy = Math.round(py / t) * t - py;
    s.target.position.set(fx + r.x * dx + u.x * dy, fy + r.y * dx + u.y * dy, fz + r.z * dx + u.z * dy); s.position.copy(s.target.position).addScaledVector(DIR, 54); s.color.copy(this.air.now.moon); s.intensity = this.air.now.power;
    // lamps: the nearest few get a real light, faded by distance so swaps are not seen
    if ((this.tick++ & 7) === 0) {
      const lit = st.progress.bells, best = LAMPS.filter(l => l.kind !== 'shrine' || lit.includes(l.id!)).map(l => ({ l, d: Math.hypot(l.x - fx, l.z - fz) })).filter(q => q.d < 34).sort((a, b) => a.d - b.d).slice(0, this.points.length).map(q => q.l);
      for (const p of this.points) if (p.lamp && !best.includes(p.lamp)) p.lamp = null; for (const l of best) if (!this.points.some(p => p.lamp === l)) { const p = this.points.find(q => !q.lamp && q.k < 0.02); if (p) { p.lamp = l; p.light.position.set(l.x, l.y, l.z); p.light.color.set(l.color); p.light.distance = l.range; } }
    }
    for (const p of this.points) { p.k = damp(p.k, p.lamp ? 1 : 0, 3, dt); if (!p.lamp && p.k < 0.02) p.k = 0; const l = p.lamp, id = l ? l.x * 0.7 + l.z : 0; p.light.intensity = p.k * (l ? l.power * (0.88 + 0.08 * Math.sin(time * 8.7 + id) + 0.05 * Math.sin(time * 13.1 + id * 2)) : p.light.intensity * 0.9); }
    this.fires.update(st.progress.bells);
    const far = this.q === 'baixa' ? 48 : 82; for (const q of this.slabs) if (q.mesh) {
      const c = q.c, k = c.mid ? 0 : c.hx ? 1 : 2, d = c.hx ? Math.hypot(Math.max(0, Math.abs(c.x - cx) - c.hx), Math.max(0, Math.abs(c.z - cz) - c.hz!)) : Math.hypot(c.x - cx, c.z - cz) - c.r, shut = c.room && (cz < c.room[0] - 14 || cz > c.room[1] + 14);
      if (c.shell) { q.mesh.visible = cz > -143 && d >= REACH[this.q][3]; continue; }
      q.mesh.visible = q.lo ? d < SWAP[this.q][k] && !shut : d < far; if (q.lo) q.lo.visible = !q.mesh.visible && (shut ? Math.abs(c.z - cz) - c.hz! < REACH[this.q][3] : d < REACH[this.q][k]);
    }
    this.clouds.mesh.visible = cz < -120; this.water.mesh.visible = cz > -330; this.growth.update(cx, cz); this.shafts.update(cz); G.uFoot.value.set(fx, fy, fz, 0);
    this.live.update(st, time, dt, fx, fz, cz);
  }
  /** Which stand-ins are drawn next: those not lost in the mist for a reflection, or only those that reach the lit square around the wanderer. */
  casts(all: boolean): void {
    const t = this.sun.target.position, w = this.span; for (const q of this.slabs) if (q.cast && q.box) {
      const a = q.box.min, b = q.box.max; if (all) { q.cast.visible = (q.mesh!.visible || (!!q.lo && q.lo.visible)) && Math.max(a.x - t.x, t.x - b.x, a.z - t.z, t.z - b.z) < 46; continue; } const x = (a.x + b.x) / 2 - t.x, y = (a.y + b.y) / 2 - t.y, z = (a.z + b.z) / 2 - t.z, hx = (b.x - a.x) / 2, hy = (b.y - a.y) / 2, hz = (b.z - a.z) / 2;
      q.cast.visible = Math.abs(x * R.x + y * R.y + z * R.z) - hx * Math.abs(R.x) - hy * Math.abs(R.y) - hz * Math.abs(R.z) < w && Math.abs(x * V.x + y * V.y + z * V.z) - hx * Math.abs(V.x) - hy * Math.abs(V.y) - hz * Math.abs(V.z) < w;
    }
  }
  /** Height of the still surface around the viewer, if there is one worth a reflection. */
  mirrorY(z: number): number | null { return z < -20 && z > -130 ? WATER_Y : z < -142 && z > -254 ? 4 : null; }
  cut(): void { this.air.cut(); this.live.cut(); for (const p of this.points) { p.lamp = null; p.k = 0; } this.tick = 0; }
  /** For tests and tuning. */
  sizes(): { area: string; x: number; z: number; tris: number; lo: number; cast: number }[] { return this.slabs.map(s => ({ area: s.c.area, x: Math.round(s.c.x), z: Math.round(s.c.z), tris: s.mesh ? s.mesh.geometry.index!.count / 3 : -1, lo: s.lo ? s.lo.geometry.index!.count / 3 : 0, cast: s.cast ? s.cast.geometry.index!.count / 3 : 0 })); }
  dispose(): void {
    for (const s of this.slabs) for (const m of [s.mesh, s.lo, s.cast]) if (m) { m.removeFromParent(); m.geometry.dispose(); } for (const m of Object.values(this.mats)) m.dispose();
    this.live.dispose(); this.water.mesh.removeFromParent(); this.water.dispose(); this.clouds.mesh.removeFromParent(); this.clouds.dispose(); this.fires.mesh.removeFromParent(); this.fires.dispose(); this.growth.dispose(); this.shafts.dispose(); this.sun.shadow.dispose(); this.sun.removeFromParent(); this.sun.target.removeFromParent(); for (const p of this.points) p.light.removeFromParent(); dropPieces();
  }
}
const UP = new Vector3(0, 1, 0), V = new Vector3(), R = new Vector3(), DIR = new Vector3();
