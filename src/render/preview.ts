import { AmbientLight, DirectionalLight, HalfFloatType, LinearFilter, type Mesh, PerspectiveCamera, PointLight, RGBAFormat, Scene, SRGBColorSpace, UnsignedByteType, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Actor, ArmorId, ShieldId, WeaponId } from '../shared/types';
import type { Kits } from './actors/kits';
import { ActorView, type ViewCtx } from './actors/view';
import type { Quality } from './api';
import { type Globals, type UberMaterial, createUber } from './core/materials';
import type { Post } from './core/post';
import { Rigid } from './core/rigid';
import { LIGHTS } from './world/world';

type Item = { weapon?: WeaponId; shield?: ShieldId; armor?: ArmorId };
const actor = (armor: ArmorId): Actor => ({ id: 987, kind: 'player', x: 0, y: 0, z: 0, yaw: Math.PI, px: 0, py: 0, pz: 0, pyaw: Math.PI, speed: 0, moveDir: 0, radius: 0.38, height: 1.8, hp: 1, maxHp: 1, poise: 1, maxPoise: 1, action: { kind: 'idle', t: 0, dur: 1, move: null, charge: 0 }, hitT: 99, weapon: null, shield: null, twoHand: false, armor, phase: 1, aggro: false });

/** A target three treats like the screen: the last pass writes finished colours into it, with the very same programs. */
function screenLike(w: number, h: number, depth: boolean): WebGLRenderTarget {
  const t = new WebGLRenderTarget(w, h, { type: UnsignedByteType, format: RGBAFormat, depthBuffer: depth, samples: depth ? 4 : 0, colorSpace: SRGBColorSpace }); t.texture.internalFormat = 'RGBA8'; (t as WebGLRenderTarget & { isXRRenderTarget?: boolean }).isXRRenderTarget = true; return t;
}

/**
 * Item portraits for the inventory. Drawn off screen with the game's own context and copied into a 2D canvas, so the main picture is never
 * touched. The lights are laid out like the game's, one sun and as many lamps, because another number of them would mean another program.
 */
export class Previews {
  private readonly scene = new Scene(); private readonly cam = new PerspectiveCamera(26, 1, 0.1, 40); private readonly mat: UberMaterial; private rt: WebGLRenderTarget | null = null; private out: WebGLRenderTarget | null = null; private px = new Uint8Array(0); private img: ImageData | null = null;
  private mesh: Mesh | null = null; private view: ActorView | null = null; private key = ''; private last = 0; private readonly ctx: ViewCtx;
  constructor(private readonly gl: WebGLRenderer, private readonly G: Globals, private readonly kits: Kits, private readonly q: Quality, private readonly post: Post | null) {
    this.mat = createUber(G, 'body', q); this.mat.u.uRim.value.set(0.55, 0.72, 0.85, 2.6);
    const key = new DirectionalLight(0xffe9cf, 3.4); key.position.set(-2, 3, 4); key.castShadow = true; this.scene.add(key, new AmbientLight(0x8fa0b0, 0.4));
    // lamps that never fade shine like further suns; the ones not needed stay dark
    for (let i = 0; i < LIGHTS[q]; i++) { const [c, k, x, y, z] = ([[0x8fc4e8, 3.2, 3, 2.4, -4], [0xffb070, 0.9, 2, -2, 3]] as const)[i] ?? [0, 0, 0, 1, 0], l = new PointLight(c, k, 0, 0); l.position.set(x * 20, y * 20, z * 20); this.scene.add(l); }
    this.ctx = { scene: this.scene, kits, G, q, time: 0, dt: 0, alpha: 1, air: { x: 0.25, z: 0.1, t: 0 }, level: 0 };
  }
  private show(it: Item): void {
    const key = it.weapon ?? it.shield ?? it.armor ?? '', c = this.cam; if (key === this.key) return; this.key = key; this.mesh?.removeFromParent(); this.mesh = null; this.view?.dispose(); this.view = null;
    const geo = it.weapon ? this.kits.arm(it.weapon).geo : it.shield ? this.kits.shield(it.shield).geo : null;
    if (geo) { // small things are seen from further away through a longer lens: whatever is close to the lens thins out
      const r = geo.boundingSphere!.radius * (it.shield ? 1.1 : 1.02), d = Math.max(r / Math.tan(13 * Math.PI / 180), r + 1.6); c.fov = 2 * Math.atan(r / d) * 180 / Math.PI; c.position.set(0, 0, d); c.lookAt(0, 0, 0); this.mesh = new Rigid(geo, this.mat); this.scene.add(this.mesh);
    } else if (it.armor) { this.view = new ActorView(987, 'player', actor(it.armor), this.ctx); c.fov = 26; c.position.set(0, 1.25, 4.55); c.lookAt(0, 0.95, 0); this.scene.traverse(o => { o.receiveShadow = false; }); }
    c.updateProjectionMatrix();
  }
  draw(canvas: HTMLCanvasElement, it: Item, time: number): void {
    // painted point by point, so it stays with the processor: some machines show nothing of a 2D canvas kept by the graphics card
    const w = canvas.width, h = canvas.height, c2 = canvas.getContext('2d', { willReadFrequently: true }); if (!c2 || !w || !h) return; const { gl, G } = this;
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose(); this.out?.dispose(); this.out = this.post ? screenLike(w, h, false) : null; this.rt = this.post ? new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, samples: this.q === 'alta' ? 4 : 2, minFilter: LinearFilter, magFilter: LinearFilter }) : screenLike(w, h, true);
      this.px = new Uint8Array(w * h * 4); this.img = new ImageData(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    }
    this.show(it); const dt = Math.min(0.1, Math.max(0.001, time - this.last)); this.last = time;
    const fog = G.uFog.value.x, amb = G.uAmb.value, moon = MOON.copy(G.uMoonDir.value); G.uFog.value.x = 0; G.uAmb.value = 1.5; G.uMoonDir.value.set(-0.4, 0.5, 0.75).normalize();
    if (this.mesh) { const s = this.mesh.geometry.boundingSphere!, a = it.shield ? Math.PI + Math.sin(time * 0.7) * 0.85 : time * 0.7, r = it.shield ? 0 : -0.62; this.mesh.rotation.set(0, a, r, 'ZYX'); this.mesh.position.copy(s.center).multiplyScalar(-1).applyEuler(this.mesh.rotation); }
    if (this.view) { const a = actor(it.armor!); a.yaw = a.pyaw = Math.PI + Math.sin(time * 0.45) * 0.9; this.ctx.time = time; this.ctx.dt = dt; this.ctx.air.t = time; this.view.update(a, false); }
    const old = gl.getRenderTarget(), alpha = gl.getClearAlpha(), auto = gl.shadowMap.autoUpdate, exp = gl.toneMappingExposure; gl.shadowMap.autoUpdate = false; gl.toneMappingExposure = 1.15; gl.setRenderTarget(this.rt); gl.setClearAlpha(0); gl.clear(); gl.render(this.scene, this.cam);
    if (this.post) this.post.portrait(this.rt, this.out!, 1.15);
    gl.readRenderTargetPixels(this.out ?? this.rt, 0, 0, w, h, this.px); gl.setRenderTarget(old); gl.setClearAlpha(alpha); gl.shadowMap.autoUpdate = auto; gl.toneMappingExposure = exp; G.uFog.value.x = fog; G.uAmb.value = amb; G.uMoonDir.value.copy(moon);
    // rows come bottom first, and the colour of a half-covered pixel already carries its share
    const d = this.img!.data, p = this.px, row = w * 4; for (let y = 0; y < h; y++) d.set(p.subarray(y * row, y * row + row), (h - 1 - y) * row); if (!this.post) for (let i = 3; i < d.length; i += 4) { const a = d[i]; if (a > 0 && a < 255) { const k = 255 / a; d[i - 3] *= k; d[i - 2] *= k; d[i - 1] *= k; } }
    c2.putImageData(this.img!, 0, 0);
  }
  dispose(): void { this.view?.dispose(); this.rt?.dispose(); this.out?.dispose(); this.mat.dispose(); }
}
const MOON = new Vector3();
