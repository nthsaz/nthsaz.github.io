import { BufferAttribute, Color, CustomBlending, DirectionalLight, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, PointLight, type Scene, ShaderMaterial, Vector3, ZeroFactor } from 'three';
import type { GameState } from '../../shared/types';
import { type AreaId, floorAt } from '../../shared/world';
import type { Kits } from '../actors/kits';
import type { Quality } from '../api';
import { toGeometry } from '../core/bake';
import { GLSL_SAFE } from '../core/glsl';
import { GLSL_COMMON, type Globals, type UberMaterial, createUber, setUberQuality } from '../core/materials';
import { clamp, damp, hash, smooth } from '../core/math';
import { CAST } from '../core/mirror';
import { Builder, setDetail } from '../core/sculpt';
import { type Chunk, type Copy, LAMPS, type Lamp, chunks, dropPieces } from './layout';
import { Growth } from './growth';
import { Live } from './live';
import { Air } from './mood';
import { Shafts } from './shafts';
import { setPlain } from './stone';
import { CloudSea, WATER_Y, Water } from './water';

interface Slab { c: Chunk; mesh: Mesh | null; lo: Mesh | null; cast: Mesh | null }
/** detail of near and of distant geometry */
const DETAIL: Record<Quality, [number, number]> = { alta: [0.86, 0.34], media: [0.7, 0.3], baixa: [0.44, 0.24] };
const LIGHTS: Record<Quality, number> = { alta: 6, media: 4, baixa: 2 };
export const MOON = new Vector3(-0.36, 0.56, -0.75).normalize();
/** Above the clouds the moon hangs low behind the great bell: where it is seen, and where its light comes from. */
const LOW_DISC = new Vector3(-0.075, 0.118, -1).normalize(), LOW_LIGHT = new Vector3(-0.3, 0.42, -0.86).normalize();

/** Flames and candle halos, drawn as one batch of upright billboards. */
class Fires {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial; private readonly on: InstancedBufferAttribute; private readonly lamps: Lamp[];
  constructor(G: Globals) {
    this.lamps = LAMPS; const g = new InstancedBufferGeometry(), n = this.lamps.length * 2, at = new Float32Array(n * 4), hue = new Float32Array(n * 4);
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.lamps.forEach((l, i) => {
      const fire = l.kind === 'fire'; at.set([l.x, l.y + (fire ? 0.12 : l.kind === 'shrine' ? 0.42 : 0), l.z - (l.kind === 'shrine' ? 0.5 : 0), fire ? 1.35 : 0], i * 8); hue.set([1, 0.5, 0.16, 1], i * 8);
      at.set([l.x, l.y - (fire ? 0.1 : 0), l.z, -(fire ? 4.6 : l.kind === 'shrine' ? 4.4 : 2.6)], i * 8 + 4); const c = new Color(l.color); hue.set([c.r, c.g, c.b, fire ? 0.2 : l.kind === 'shrine' ? 0.2 : 0.14], i * 8 + 4);
    });
    g.setAttribute('at', new InstancedBufferAttribute(at, 4)); g.setAttribute('hue', this.on = new InstancedBufferAttribute(hue, 4)); g.instanceCount = n;
    this.mat = new ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      vertexShader: /* glsl */`${GLSL_SAFE}
attribute vec4 at, hue; varying vec2 vP; varying vec4 vH; varying vec3 vWp; varying float vK;
void main() { vP = position.xy * 2.0; vH = hue; vK = at.w; float s = abs( at.w ); vec3 r = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), u = at.w > 0.0 ? vec3( 0.0, 1.0, 0.0 ) : vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vec3 p = at.xyz + r * position.x * s * ( at.w > 0.0 ? 0.72 : 1.0 ) + u * ( position.y + ( at.w > 0.0 ? 0.42 : 0.0 ) ) * s; if ( at.w < 0.0 ) p += unit( cameraPosition - at.xyz ) * 0.5; vWp = at.xyz; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); if ( s < 0.01 || hue.a < 0.01 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec4 vH; varying vec3 vWp; varying float vK;
void main() { float id = dot( vWp, vec3( 0.37, 0.0, 0.71 ) ), fk = 0.86 + 0.14 * sin( uTime * 9.0 + id * 5.0 ) * sin( uTime * 5.3 + id );
  float y = share( vP.y * 0.5 + 0.5 ), x = vP.x; vec2 q = vec2( x * 0.28 + id, y * 0.34 - uTime * 0.62 ); vec4 n = noiseTex( q ), m = noiseTex( q * 2.1 + 0.3 ); vec3 c;
  if ( vK < 0.0 ) { float r = length( vP ); c = vH.rgb * vH.a * fk * power( max( 0.0, 1.0 - r ), 2.4 ); }
  else { // a few tongues of flame, eaten from the sides by rising noise
    x += ( n.r - 0.5 ) * 0.9 * y; float w = mix( 0.62, 0.04, power( y, 0.8 ) ) * ramp( - 0.02, 0.16, y );
    float f = 1.0 - abs( x ) / max( w, 0.001 ); f += ( n.g - 0.5 ) * 1.5 * y + ( m.r - 0.5 ) * 0.7; f *= ramp( 1.0, 0.72, y );
    float a = ramp( 0.05, 0.5, f ); c = mix( vec3( 1.0, 0.2, 0.03 ), vec3( 1.0, 0.72, 0.3 ), ramp( 0.2, 0.95, f ) ) * a * ( 1.4 + ramp( 0.4, 1.0, f ) * 2.6 ) * vH.a; }
  gl_FragColor = vec4( sane( c * ( 1.0 - fogAmount( vWp, cameraPosition ) ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 64; this.mesh.matrixAutoUpdate = false;
  }
  private seen = '';
  update(lit: string[]): void {
    const key = lit.join(); if (key === this.seen) return; this.seen = key; const a = this.on.array as Float32Array;
    this.lamps.forEach((l, i) => { const on = l.kind !== 'shrine' || lit.includes(l.id!); a[i * 8 + 3] = on ? (l.kind === 'fire' ? 1 : 0) : 0; a[i * 8 + 7] = on ? (l.kind === 'candle' ? 0.14 : 0.2) : 0; }); this.on.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

export class World {
  readonly air = new Air(); readonly live: Live; readonly water: Water; private readonly clouds: CloudSea; private readonly fires: Fires; private readonly growth: Growth; private readonly shafts: Shafts;
  readonly sun = new DirectionalLight(0xffffff, 3); private readonly points: { light: PointLight; lamp: Lamp | null; k: number }[] = [];
  private readonly mats = {} as Record<AreaId, UberMaterial>; private slabs: Slab[]; private area: AreaId = 'adro'; private readonly span: number; private readonly texel: number; private tick = 0;
  constructor(private readonly scene: Scene, private readonly G: Globals, kits: Kits, private readonly q: Quality) {
    const age: Record<AreaId, [number, number, number]> = { adro: [0.34, 0.5, 0x46552f], necropole: [0.72, 0.42, 0x434f38], catedral: [0.3, 0.2, 0x4a5240], campanario: [0.22, 0.24, 0x5a5a3a] };
    for (const a of Object.keys(age) as AreaId[]) { const m = this.mats[a] = createUber(G, 'world', q); m.u.uAge.value.set(age[a][0], age[a][1], 0, 0); m.u.uMoss.value.set(age[a][2]); }
    this.slabs = chunks().map(c => ({ c, mesh: null, lo: null, cast: null }));
    this.live = new Live(G, kits, q, scene); this.water = new Water(G, q === 'baixa' ? 0 : 1); this.clouds = new CloudSea(G, q === 'baixa' ? 2 : q === 'media' ? 3 : 4, q === 'baixa' ? 26 : q === 'media' ? 60 : 96); this.fires = new Fires(G); this.growth = new Growth(scene, G, q); this.shafts = new Shafts(G, MOON, q === 'baixa'); scene.add(this.shafts.mesh); scene.add(this.water.mesh, this.clouds.mesh, this.fires.mesh);
    const size = q === 'alta' ? 2048 : q === 'media' ? 1536 : 1024; this.span = q === 'alta' ? 23 : q === 'media' ? 20 : 15; this.texel = (this.span * 2) / size;
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(size, size); const c = s.shadow.camera; c.left = c.bottom = -this.span; c.right = c.top = this.span; c.near = 1; c.far = 54 + this.span * 1.5 + 5; s.shadow.bias = -0.0004; s.shadow.normalBias = this.texel * 1.6; s.shadow.radius = 1.5; c.layers.enable(CAST); s.layers.enable(CAST); this.fires.mesh.layers.enable(CAST); scene.add(s, s.target);
    for (let i = 0; i < LIGHTS[q]; i++) { const l = new PointLight(0xffffff, 0, 12, 1.8); l.layers.enable(CAST); scene.add(l); this.points.push({ light: l, lamp: null, k: 0 }); }
    G.uMoonDir.value.copy(MOON);
  }

  private build(s: Slab): void {
    const [hi, lo] = DETAIL[this.q], make = (detail: number, as: Copy): Mesh | null => {
      const b = new Builder(); setDetail(detail, as === 'near' ? 0 : 0.32); setPlain(as !== 'near', as === 'cast'); s.c.build(b, as); setDetail(1); setPlain(false); if (b.empty) return null;
      const m = new Mesh(toGeometry(b.bake()), this.mats[s.c.area]); m.castShadow = as === 'cast'; m.receiveShadow = as !== 'far'; m.matrixAutoUpdate = false; m.visible = as !== 'far'; if (as === 'cast') m.layers.set(CAST); this.scene.add(m); return m;
    };
    s.mesh = s.c.dim ? make(lo * 1.4, 'far') : make(hi, 'near'); if (s.mesh) s.mesh.visible = true; if (s.c.far && !s.c.dim) s.lo = make(lo, 'far'); if (s.c.r < 60 && !(s.c.area === 'campanario' && s.c.z < -380)) s.cast = make(lo, 'cast');
  }
  private order(x: number, z: number): void { const d = (c: Chunk): number => Math.hypot(c.x - x, c.z - z) - c.r - (c.far ? 40 : 0); this.slabs.sort((a, b) => d(a.c) - d(b.c)); }
  /** Builds what surrounds a point before it is first seen. */
  prepare(x: number, z: number, reach: number): void { this.order(x, z); for (const s of this.slabs) if (!s.mesh && Math.hypot(s.c.x - x, s.c.z - z) - s.c.r < reach) this.build(s); }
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
    const far = this.q === 'baixa' ? 48 : 82, swap = this.q === 'alta' ? 46 : this.q === 'media' ? 38 : 18; for (const q of this.slabs) if (q.mesh) { const d = Math.hypot(q.c.x - cx, q.c.z - cz) - q.c.r; q.mesh.visible = d < (q.lo ? swap : far); if (q.lo) q.lo.visible = d >= swap && (!q.c.inner || d < (this.q === 'baixa' ? 78 : 96)); }
    this.clouds.mesh.visible = cz < -120; this.water.mesh.visible = cz > -330; this.growth.update(cz); this.shafts.update(cz); G.uFoot.value.set(fx, fy, fz, 0);
    this.live.update(st, time, dt, fx, fz, cz); void clamp; void hash;
  }
  /** Height of the still surface around the viewer, if there is one worth a reflection. */
  mirrorY(z: number): number | null { return z < -20 && z > -130 ? WATER_Y : z < -142 && z > -254 ? 4 : null; }
  cut(): void { this.air.cut(); this.live.cut(); for (const p of this.points) { p.lamp = null; p.k = 0; } this.tick = 0; }
  setQuality(q: Quality): void { for (const m of Object.values(this.mats)) setUberQuality(m, 'world', q); }
  /** For tests and tuning. */
  sizes(): { area: string; x: number; z: number; tris: number; lo: number; cast: number }[] { return this.slabs.map(s => ({ area: s.c.area, x: Math.round(s.c.x), z: Math.round(s.c.z), tris: s.mesh ? s.mesh.geometry.index!.count / 3 : -1, lo: s.lo ? s.lo.geometry.index!.count / 3 : 0, cast: s.cast ? s.cast.geometry.index!.count / 3 : 0 })); }
  dispose(): void {
    for (const s of this.slabs) for (const m of [s.mesh, s.lo, s.cast]) if (m) { m.removeFromParent(); m.geometry.dispose(); } for (const m of Object.values(this.mats)) m.dispose();
    this.live.dispose(); this.water.mesh.removeFromParent(); this.water.dispose(); this.clouds.mesh.removeFromParent(); this.clouds.dispose(); this.fires.mesh.removeFromParent(); this.fires.dispose(); this.growth.dispose(); this.shafts.dispose(); this.sun.shadow.dispose(); this.sun.removeFromParent(); this.sun.target.removeFromParent(); for (const p of this.points) p.light.removeFromParent(); dropPieces();
  }
}
const UP = new Vector3(0, 1, 0), V = new Vector3(), R = new Vector3(), DIR = new Vector3();
