import { ACESFilmicToneMapping, BasicShadowMap, Frustum, type InstancedBufferGeometry, Matrix4, Mesh, type Object3D, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { ArmorId, GameEvent, GameState, ShieldId, WeaponId } from '../shared/types';
import { PLAYER_START } from '../shared/world';
import { Crowd } from './actors/crowd';
import { Kits } from './actors/kits';
import type { CameraRig, CreateRenderer, Quality, Renderer } from './api';
import { FollowCamera } from './camera';
import { comparesDepths } from './core/depths';
import { type Globals, createGlobals } from './core/materials';
import { clamp, damp } from './core/math';
import { Post } from './core/post';
import { type Sky, createSky, fullTriangle } from './core/sky';
import { createDetailTexture } from './core/textures';
import { Mirror, PROBE, PROBE_SHADOW } from './core/mirror';
import { type Step, fence, resting, walk } from './core/warm';
import { Fx } from './fx';
import { rayMaterial } from './fx/rays';
import type { Glow } from './core/glsl';
import { Previews } from './preview';
import { World } from './world/world';

/** Largest drawing size per quality, as a multiple of CSS pixels, and a cap on total pixels. */
const SCALE: Record<Quality, [number, number]> = { alta: [2, 3.4e6], media: [1.5, 2.1e6], baixa: [1.25, 0.95e6] };

/** Everything whose size or shape depends on the quality level. */
interface Set3 { q: Quality; scene: Scene; G: Globals; kits: Kits; world: World; crowd: Crowd; fx: Fx; rays: Glow; sky: Sky; post: Post | null; mirror: Mirror | null; prev: Previews | null }

class Stage implements Renderer {
  private readonly gl: WebGLRenderer; private s: Set3; private readonly follow = new FollowCamera(); private w = 1; private h = 1; private time = 0; private title = false; private titleOf: GameState | null = null; private titleSt: GameState | null = null;
  private readonly speck = fullTriangle(); private readonly frustum = new Frustum(); private readonly vp = new Matrix4(); private readonly was = new Vector3(1e9, 0, 0); private calls = 0; private tris = 0; private grey = 0; private white = 0; private hurt = 0; private smear = 0; private frame = 0; private gone = false; private scale = 1;
  private readonly cam = { shake: (k: number): void => this.follow.shake(k), punch: (k: number): void => { this.follow.punch(k); if (!this.follow.calm && k >= 0.5) this.smear = Math.max(this.smear, k); }, flash: (k: number): void => { this.white = Math.max(this.white, this.follow.calm ? k * 0.4 : k); } };

  constructor(canvas: HTMLCanvasElement, q: Quality) {
    this.gl = new WebGLRenderer({ canvas, antialias: q === 'baixa', alpha: false, stencil: false, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = comparesDepths(this.gl.getContext() as WebGL2RenderingContext) ? PCFShadowMap : BasicShadowMap; this.gl.info.autoReset = false; this.gl.toneMapping = ACESFilmicToneMapping; this.gl.setClearColor(0x0c161d, 1);
    this.s = this.make(q); this.resize(canvas.clientWidth || 960, canvas.clientHeight || 540);
  }
  private make(q: Quality): Set3 {
    const scene = new Scene(), max = this.gl.capabilities.getMaxAnisotropy(), G = createGlobals(createDetailTexture(q === 'alta' ? 512 : 256, Math.min(max, q === 'alta' ? 8 : q === 'media' ? 4 : 2))), kits = new Kits(q), rays = rayMaterial(G), world = new World(scene, G, kits, q, rays);
    scene.matrixWorldAutoUpdate = true; const sky = createSky(G, G.uMoonDir); scene.add(sky.mesh);
    return { q, scene, G, kits, world, crowd: new Crowd(scene, kits, G, q), rays, fx: new Fx(scene, G, kits, q, world, rays), sky, post: q === 'baixa' ? null : new Post(this.gl, q), mirror: q === 'baixa' ? null : new Mirror(G, q === 'alta' ? 0.5 : 0.36), prev: null };
  }
  private drop(s: Set3): void { s.crowd.dispose(); s.fx.dispose(); s.world.dispose(); s.rays.dispose(); s.kits.dispose(); s.sky.dispose(); s.post?.dispose(); s.mirror?.dispose(); s.prev?.dispose(); s.G.uDet.value?.dispose(); this.gl.renderLists.dispose(); }

  /** The wanderer before the first bell, dressed as in the save, wherever the save really is. */
  private stage(st: GameState): GameState {
    if (this.titleOf === st && this.titleSt) return this.titleSt; const p = st.player, x = PLAYER_START.x, z = 5.2; this.titleOf = st;
    return this.titleSt = { ...st, area: 'adro', mode: 'playing', lockId: null, actors: [], hazards: [], echoMark: null, boss: null, player: { ...p, x, y: 0, z, px: x, py: 0, pz: z, yaw: 0, pyaw: 0, speed: 0, hitT: 99, action: { kind: 'idle', t: 0, dur: 1, move: null, charge: 0 } } };
  }

  render(state: GameState, rig: CameraRig, alpha: number, dt: number): void {
    if (this.gone) return;
    const { gl, s, follow } = this, st = this.title ? this.stage(state) : state, p = st.player, k = clamp(alpha, 0, 1); this.time += dt; this.frame++; dt = Math.min(dt, 0.1);
    const px = p.px + (p.x - p.px) * k, pz = p.pz + (p.z - p.pz) * k;
    if (Math.hypot(px - this.was.x, pz - this.was.z) > 9) { s.world.prepare(px, pz, s.q === 'baixa' ? 26 : 46); s.world.cut(); s.fx.cut(); follow.cut(); }
    this.was.set(px, 0, pz); this.spot.x = px; this.spot.z = pz;
    s.crowd.update(st, this.time, dt, k, this.frustum, follow.cam.position.x, follow.cam.position.z);
    const me = s.crowd.player; if (!me) return;
    const foe = st.lockId !== null ? s.crowd.views.get(st.lockId) ?? null : null;
    if (this.title) follow.title(this.time, me.pos.x, me.pos.z); else follow.update(st, rig, me, foe && foe.gone === 0 ? foe : null, dt);
    me.thin(follow.veil);
    const c = follow.cam, a = s.world.air; s.world.update(st, this.time, dt, me.pos.x, me.pos.y, me.pos.z, c.position.x, c.position.z);
    s.fx.update(st, s.crowd, this.time, dt, k, c.position.x, c.position.z); s.sky.params.copy(a.now.sky); s.sky.bank.copy(a.now.bank); s.G.uFocus.value.set(follow.focus.x, follow.focus.y, follow.focus.z, 0.75); s.G.uSlab.value.copy(follow.slab); s.G.uSlabOn.value.copy(follow.slabOn);
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    // the image itself reacts: colour drains with life, a blow whitens and smears for an instant
    const hp = p.hp / Math.max(1, p.maxHp), dead = p.action.kind === 'dead'; this.grey = damp(this.grey, dead ? 0.75 : hp < 0.3 ? 0.32 * (1 - hp / 0.3) : 0, dead ? 1.4 : 3, dt); this.white = Math.max(0, this.white - dt * 0.7); this.smear = Math.max(0, this.smear - dt * 9); this.hurt = damp(this.hurt, hp < 0.3 && !dead ? 0.35 : 0, 3, dt);
    gl.info.reset();
    if (s.mirror) { const y = s.world.mirrorY(me.pos.z); if (y === null || c.position.y < y + 0.2) s.mirror.off(); else { s.world.casts(true); s.mirror.render(gl, s.scene, c, y); } }
    s.world.casts(false);
    if (s.post) { const o = s.post, m = a.now; o.fx.set(this.smear * 0.32, this.grey, this.white, 1 + this.hurt); o.lift.set(m.lift.r, m.lift.g, m.lift.b); o.tint.set(m.tint.r, m.tint.g, m.tint.b); o.bloom.strength = m.bloom; gl.setRenderTarget(o.target); gl.clear(); gl.render(s.scene, c); o.render(m.exposure, this.time); }
    else { gl.toneMappingExposure = a.now.exposure * (1 + this.white * 3); gl.setRenderTarget(null); gl.render(s.scene, c); }
    this.calls = gl.info.render.calls; this.tris = gl.info.render.triangles;
    // whatever is still unbuilt is made a piece at a time, away from fights
    if (this.frame > 2 && !st.boss) { if (this.frame & 1 ? !s.kits.work() : true) s.world.work(me.pos.x, me.pos.z); }
  }
  /** Where the wanderer was last seen, and which attempt at getting ready is the valid one. */
  private readonly spot = { x: PLAYER_START.x, z: 5.2 }; private turn = 0;
  prepare(tell?: (done: number, total: number) => void): Promise<void> {
    const turn = ++this.turn, s = this.s, cx = this.gl.getContext() as WebGL2RenderingContext, on = (): boolean => turn === this.turn && !this.gone && s === this.s && !cx.isContextLost();
    return on() ? walk(this.steps(s), on, resting(on), () => fence(cx), tell) : Promise.resolve();
  }
  /** Everything that would hold up a picture the first time: one program per step, then the ground around the wanderer and whoever is needed soon. */
  private steps(s: Set3): Step[] {
    const { gl } = this, { scene, world, kits, post, mirror } = s, main = post?.target ?? null, out: Step[] = [], reach = s.q === 'baixa' ? 26 : 46, { x, z } = this.spot;
    const near = world.missing(x, z, reach), f = s.fx.samples(), get = world.samples.bind(world), build = (k: number, go: () => void): void => { out.push({ k, go }); };
    const see = (k: number, what: () => (Mesh | undefined)[], to: WebGLRenderTarget | null = main, cast = false): void => {
      const list = (): Mesh[] => what().filter((m): m is Mesh => !!m), ready = (): boolean => list().every(m => { const p = (gl.properties.get(m.material) as { currentProgram?: { isReady(): boolean } }).currentProgram; return !p || p.isReady(); });
      out.push({ k, go: () => { if (cast) return; gl.setRenderTarget(to); for (const m of list()) gl.compile(m, PROBING, scene); gl.setRenderTarget(null); }, ready, end: () => this.glimpse(s, list(), to, cast) });
    };
    if (near.length) build(3, near.shift()!); // the first piece also lends its walls to the steps that follow
    see(1, () => [get().cast], main, true); see(2, () => [get().bell], main, true);
    see(10, () => [get().near]); see(8, () => [get().bell]); see(4, () => [get().grass]); see(3, () => [s.sky.mesh]); see(4, () => [world.water.mesh]); see(4, () => [get().fire, f.ribbon]); see(3, () => [f.mark]); see(4, () => [f.spark]);
    for (const p of post?.samples() ?? []) out.push({ k: 1, go: () => { gl.setRenderTarget(p.to); gl.compile(new Mesh(this.speck, p.mat), PROBING); gl.setRenderTarget(null); }, ready: () => { const q = (gl.properties.get(p.mat) as { currentProgram?: { isReady(): boolean } }).currentProgram; return !q || q.isReady(); }, end: () => { p.go(); gl.setRenderTarget(null); } });
    see(3, () => [get().mist]); see(3, () => [world.clouds.mesh]);
    if (mirror) { see(3, () => [get().cast], mirror.target); see(3, () => [get().bell], mirror.target); see(1, () => [get().fire], mirror.target); }
    for (const b of near) build(1, b);
    kits.want(['trapos'], ['espada'], ['broquel']); for (let n = kits.pending; n > 0; n--) build(1, () => { kits.work(); });
    return out;
  }
  /** Draws a few things alone, into a corner of the picture they belong to. */
  private glimpse(s: Set3, what: Mesh[], to: WebGLRenderTarget | null, cast: boolean): void {
    const { gl } = this, sc = s.world.sun.shadow.camera, mask = sc.layers.mask, back: (() => void)[] = [], shown = (o: Object3D | null): void => { for (; o; o = o.parent) if (!o.visible) { const q = o; q.visible = true; back.push(() => { q.visible = false; }); } };
    for (const m of what) { const g = m.geometry as InstancedBufferGeometry, l = m.layers.mask, cull = m.frustumCulled; shown(m); m.layers.enable(cast ? PROBE_SHADOW : PROBE); m.frustumCulled = false; back.push(() => { m.layers.mask = l; m.frustumCulled = cull; }); if (g.isInstancedBufferGeometry && g.instanceCount === 0) { g.instanceCount = 1; back.push(() => { g.instanceCount = 0; }); } }
    if (to) { to.scissor.set(0, 0, 4, 4); to.scissorTest = true; back.push(() => { to.scissorTest = false; to.scissor.set(0, 0, to.width, to.height); }); } else { gl.setScissor(0, 0, 4, 4); gl.setScissorTest(true); back.push(() => { gl.setScissorTest(false); }); }
    if (cast) sc.layers.set(PROBE_SHADOW); gl.shadowMap.autoUpdate = cast; gl.setRenderTarget(to);
    try { gl.render(s.scene, PROBING); } finally { gl.setRenderTarget(null); sc.layers.mask = mask; gl.shadowMap.autoUpdate = true; for (const f of back.reverse()) f(); }
  }
  onEvents(events: GameEvent[], state: GameState): void { if (!this.gone && !this.title) this.s.fx.onEvents(events, state, this.s.crowd, this.cam); }

  resize(w: number, h: number): void { this.w = Math.max(1, w); this.h = Math.max(1, h); this.fit(); this.follow.resize(this.w / this.h); }
  /** Applies the drawing size: device pixels, limited by the quality and by the scale the interface asks for on slow devices. */
  private fit(): void {
    const [max, cap] = SCALE[this.s.q], dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, r = Math.max(0.35, Math.min(dpr, max, Math.sqrt(cap / (this.w * this.h))) * this.scale), el = this.gl.domElement;
    this.gl.setPixelRatio(r); this.gl.setSize(this.w, this.h, false); this.s.post?.setSize(el.width, el.height); this.s.mirror?.setSize(el.width, el.height);
  }
  setScale(k: number): void { k = clamp(k, 0.5, 1); if (Math.abs(k - this.scale) > 0.001) { this.scale = k; this.fit(); } }
  setQuality(q: Quality): void { if (q === this.s.q) return; const known = this.s.kits.built; this.drop(this.s); this.s = this.make(q); this.s.kits.want(...known); this.was.x = 1e9; this.resize(this.w, this.h); }
  setReducedMotion(on: boolean): void { this.follow.calm = on; }
  setTitleMode(on: boolean): void { if (on !== this.title) { this.title = on; this.titleOf = this.titleSt = null; this.was.x = 1e9; } }
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const e = this.follow.cam.matrixWorldInverse.elements, d = -(e[2] * x + e[6] * y + e[10] * z + e[14]); if (d < 0.05) return null;
    P3.set(x, y, z).project(this.follow.cam); return { x: (P3.x + 1) * 0.5 * this.w, y: (1 - P3.y) * 0.5 * this.h };
  }
  drawItemPreview(canvas: HTMLCanvasElement, item: { weapon?: WeaponId; shield?: ShieldId; armor?: ArmorId }, time: number): void { if (!this.gone) (this.s.prev ??= new Previews(this.gl, this.s.G, this.s.kits, this.s.q, this.s.post)).draw(canvas, item, time); }
  stats(): { calls: number; triangles: number } { return { calls: this.calls, triangles: this.tris }; }
  dispose(): void { if (this.gone) return; this.gone = true; this.drop(this.s); this.speck.dispose(); this.gl.dispose(); }
}
const P3 = new Vector3(), PROBING = new PerspectiveCamera(50, 1, 0.1, 100); PROBING.layers.set(PROBE);
export const createRenderer: CreateRenderer = (canvas, quality) => new Stage(canvas, quality);
