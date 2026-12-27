import { AmbientLight, DirectionalLight, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PerspectiveCamera, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Actor, ArmorId, ShieldId, WeaponId } from '../shared/types';
import type { Kits } from './actors/kits';
import { ActorView, type ViewCtx } from './actors/view';
import type { Quality } from './api';
import { type Globals, type UberMaterial, createUber } from './core/materials';
import { fullTriangle } from './core/sky';

type Item = { weapon?: WeaponId; shield?: ShieldId; armor?: ArmorId };
const actor = (armor: ArmorId): Actor => ({ id: 987, kind: 'player', x: 0, y: 0, z: 0, yaw: Math.PI, px: 0, py: 0, pz: 0, pyaw: Math.PI, speed: 0, moveDir: 0, radius: 0.38, height: 1.8, hp: 1, maxHp: 1, poise: 1, maxPoise: 1, action: { kind: 'idle', t: 0, dur: 1, move: null, charge: 0 }, hitT: 99, weapon: null, shield: null, twoHand: false, armor, phase: 1, aggro: false });

/** Item portraits for the inventory. Drawn off screen with the game's own context and copied into a 2D canvas, so the main picture is never touched. */
export class Previews {
  private readonly scene = new Scene(); private readonly cam = new PerspectiveCamera(26, 1, 0.1, 40); private readonly mat: UberMaterial; private rt: WebGLRenderTarget | null = null; private out: WebGLRenderTarget | null = null; private px = new Uint8Array(0); private img: ImageData | null = null;
  private readonly quad: Mesh; private readonly comp: ShaderMaterial; private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1); private mesh: Mesh | null = null; private view: ActorView | null = null; private key = ''; private last = 0; private readonly ctx: ViewCtx;
  constructor(private readonly gl: WebGLRenderer, private readonly G: Globals, private readonly kits: Kits, private readonly q: Quality) {
    this.mat = createUber(G, 'item', q); this.mat.u.uRim.value.set(0.55, 0.72, 0.85, 2.6);
    const key = new DirectionalLight(0xffe9cf, 3.4), back = new DirectionalLight(0x8fc4e8, 3.2), low = new DirectionalLight(0xffb070, 0.9); key.position.set(-2, 3, 4); back.position.set(3, 2.4, -4); low.position.set(2, -2, 3); this.scene.add(key, back, low, new AmbientLight(0x8fa0b0, 0.4));
    this.comp = new ShaderMaterial({ uniforms: { t: { value: null }, toneMappingExposure: { value: 1.15 } }, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: /* glsl */`uniform sampler2D t; varying vec2 vUv;
#include <tonemapping_pars_fragment>
void main() { vec4 c = texture2D( t, vec2( vUv.x, 1.0 - vUv.y ) ); vec3 k = c.a > 0.001 ? c.rgb / c.a : vec3( 0.0 ); k = pow( max( vec3( 1e-6 ), ACESFilmicToneMapping( min( vec3( 64.0 ), max( vec3( 0.0 ), k ) ) ) ), vec3( 1.0 / 2.2 ) ); gl_FragColor = vec4( k, c.a ); }` });
    this.quad = new Mesh(fullTriangle(), this.comp); this.quad.frustumCulled = false; this.ctx = { scene: this.scene, kits, G, q, time: 0, dt: 0, alpha: 1, air: { x: 0.25, z: 0.1, t: 0 }, level: 0 };
  }
  private show(it: Item): void {
    const key = it.weapon ?? it.shield ?? it.armor ?? ''; if (key === this.key) return; this.key = key; this.mesh?.removeFromParent(); this.mesh = null; this.view?.dispose(); this.view = null; const c = this.cam;
    if (it.weapon) { const a = this.kits.arm(it.weapon), g = a.geo, s = g.boundingSphere!; this.mesh = new Mesh(g, this.mat); this.mesh.position.copy(s.center).negate(); c.position.set(0, 0, s.radius / Math.tan(13 * Math.PI / 180) * 1.02); c.lookAt(0, 0, 0); }
    else if (it.shield) { const g = this.kits.shield(it.shield).geo, s = g.boundingSphere!; this.mesh = new Mesh(g, this.mat); this.mesh.position.copy(s.center).negate(); c.position.set(0, 0, s.radius / Math.tan(13 * Math.PI / 180) * 1.1); c.lookAt(0, 0, 0); }
    else if (it.armor) { this.view = new ActorView(987, 'player', actor(it.armor), this.ctx); c.position.set(0, 1.25, 4.55); c.lookAt(0, 0.95, 0); }
    if (this.mesh) { this.mesh.matrixAutoUpdate = true; this.scene.add(this.mesh); }
  }
  draw(canvas: HTMLCanvasElement, it: Item, time: number): void {
    const w = canvas.width, h = canvas.height, c2 = canvas.getContext('2d'); if (!c2 || !w || !h) return; const { gl, G } = this;
    if (!this.rt || !this.out || this.rt.width !== w || this.rt.height !== h) { this.rt?.dispose(); this.out?.dispose(); this.rt = new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, samples: this.q === 'baixa' ? 2 : 4, minFilter: LinearFilter, magFilter: LinearFilter }); this.out = new WebGLRenderTarget(w, h, { type: UnsignedByteType, format: RGBAFormat, depthBuffer: false }); this.px = new Uint8Array(w * h * 4); this.img = new ImageData(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    this.show(it); const dt = Math.min(0.1, Math.max(0.001, time - this.last)); this.last = time;
    const fog = G.uFog.value.x, amb = G.uAmb.value, moon = MOON.copy(G.uMoonDir.value); G.uFog.value.x = 0; G.uAmb.value = 1.5; G.uMoonDir.value.set(-0.4, 0.5, 0.75).normalize();
    if (this.mesh) { const s = this.mesh.geometry.boundingSphere!, a = it.shield ? Math.PI + Math.sin(time * 0.7) * 0.85 : time * 0.7, r = it.shield ? 0 : -0.62; this.mesh.rotation.set(0, a, r, 'ZYX'); this.mesh.position.copy(s.center).multiplyScalar(-1).applyEuler(this.mesh.rotation); }
    if (this.view) { const a = actor(it.armor!); a.yaw = a.pyaw = Math.PI + Math.sin(time * 0.45) * 0.9; this.ctx.time = time; this.ctx.dt = dt; this.ctx.air.t = time; this.view.update(a, false, null); }
    const old = gl.getRenderTarget(), alpha = gl.getClearAlpha(), auto = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; gl.setRenderTarget(this.rt); gl.setClearAlpha(0); gl.clear(); gl.render(this.scene, this.cam);
    this.comp.uniforms.t.value = this.rt.texture; gl.setRenderTarget(this.out); gl.render(this.quad, this.flat); gl.readRenderTargetPixels(this.out, 0, 0, w, h, this.px); gl.setRenderTarget(old); gl.setClearAlpha(alpha); gl.shadowMap.autoUpdate = auto;
    G.uFog.value.x = fog; G.uAmb.value = amb; G.uMoonDir.value.copy(moon); this.img!.data.set(this.px); c2.putImageData(this.img!, 0, 0);
  }
  dispose(): void { this.view?.dispose(); this.rt?.dispose(); this.out?.dispose(); this.mat.dispose(); this.comp.dispose(); this.quad.geometry.dispose(); }
}
const MOON = new Vector3();
