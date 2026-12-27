import { AdditiveBlending, BufferAttribute, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, type Scene, Vector4 } from 'three';
import type { GameState, ItemRef, Pickup } from '../../shared/types';
import { BELLS, GATES, type Gate, LEVERS, groundY } from '../../shared/world';
import type { Kits } from '../actors/kits';
import { toGeometry } from '../core/bake';
import { GLSL_SAFE } from '../core/glsl';
import { GLSL_COMMON, type Globals, type UberMaterial, createUber } from '../core/materials';
import { damp, easeInOut, hash, sat } from '../core/math';
import type { Quality } from '../api';
import { CAST } from '../core/mirror';
import { setDetail } from '../core/sculpt';
import * as S from './stone';

/** Things in the world that move or change: bells, gates, the lever, pickups and the echo's mark. */
const OUT = `#include <tonemapping_fragment>
  #include <colorspace_fragment>`;

interface GateView { g: Gate; k: number; parts: Mesh[]; y: number; /** 1 opaque, near 0 when it would stand between the viewer and the player */ see: number }
interface PickView { id: string; root: Group; prop: Mesh | null; x: number; y: number; z: number }

export class Live {
  readonly root = new Group();
  private readonly cold: UberMaterial; private readonly lit: UberMaterial; private readonly item: UberMaterial; private readonly ghost: UberMaterial;
  private readonly fog: ShaderMaterial; private readonly beam: ShaderMaterial; private readonly ring: ShaderMaterial;
  private readonly bells: { id: string; bell: Mesh; fire: Mesh; swing: number; v: number; on: number }[] = [];
  private readonly gates: GateView[] = []; private lever!: Mesh; private leverK = -1; private readonly picks = new Map<string, PickView>();
  private readonly echo = new Group(); private echoBell!: Mesh; private echoK = 0; private readonly beamGeo: PlaneGeometry; private readonly flat: PlaneGeometry;
  private first = true;

  constructor(private readonly G: Globals, private readonly kits: Kits, q: Quality, scene: Scene) {
    this.cold = createUber(G, 'item', q); this.lit = createUber(G, 'item', q); this.item = createUber(G, 'item', q); this.ghost = createUber(G, 'ghost', q);
    this.cold.u.uRim.value.set(0.12, 0.18, 0.2, 3); this.lit.u.uRim.value.set(0.9, 0.55, 0.22, 2.4); this.lit.u.uSheen.value.set(1, 0.62, 0.25, 0.5); this.item.u.uRim.value.set(0.9, 0.8, 0.55, 2); this.item.u.uSheen.value.set(1, 0.8, 0.5, 0.35); this.ghost.u.uRim.value.set(0.3, 1.25, 1.05, 2);
    this.fog = new ShaderMaterial({
      uniforms: { ...G, uK: { value: 1 } }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: `varying vec2 vP; varying vec3 vWp; void main() { vP = position.xy; vec4 w = modelMatrix * vec4( position, 1.0 ); vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec3 vWp;
void main() {
  // vP.x -4..4, vP.y 0..7.7; the fade amount comes through the model matrix scale of z being constant, so it is read from world noise
  float open = OPEN; float c = 0.08, top = 3.7 + sqrt( max( 0.0, sq( 4.0 + c ) - sq( abs( vP.x ) + c ) ) );
  float in1 = min( 4.05 - abs( vP.x ), top - vP.y ); float t = uTime;
  // a standing bank of mist: low contrast, slow folds that rise and turn over, thin lighter wisps, thicker and paler towards the ground
  vec2 q = vP * vec2( 0.105, 0.062 ); vec4 w = noiseTex( q * 0.6 + vec2( t * 0.003, - t * 0.006 ) ); vec2 warp = ( w.rg - 0.5 ) * 0.3;
  float a = noiseTex( q + warp + vec2( - t * 0.004, - t * 0.011 ) ).g, b = noiseTex( q * vec2( 2.3, 1.3 ) - warp * 1.4 + vec2( t * 0.006, - t * 0.019 ) ).r, h = noiseTex( q * vec2( 5.6, 2.7 ) + warp * 2.0 + vec2( - t * 0.009, - t * 0.03 ) ).b;
  float d = a * 0.62 + b * 0.38, body = share( 0.5 + ( a - 0.5 ) * 0.75 + ( b - 0.5 ) * 0.6 + ( h - 0.5 ) * 0.4 ), low = ramp( 6.6, 0.0, vP.y ), wisp = ramp( 0.12, 0.0, abs( b - a * 0.8 - 0.1 ) ) * ( 0.4 + h );
  float edge = ramp( 0.0, 1.3, in1 + ( b - 0.5 ) * 1.1 );
  vec3 deep = mix( uGnd, uZen, 0.5 ) * 0.62, pale = mix( uHor, uLow, 0.25 ) * 0.36;
  vec3 col = mix( deep, pale, share( 0.16 + body * 0.42 + low * 0.3 ) ) + pale * wisp * ( 0.1 + low * 0.12 );
  float al = edge * ( 0.84 + 0.14 * body );
  float gone = open * 1.25 - d * 0.55 - vP.y * 0.03; al *= ( 1.0 - ramp( 0.0, 0.3, gone ) ) * SEE;
  col = applyFog( col, vWp, cameraPosition );
  gl_FragColor = vec4( sane( col ), share( al ) );
  ${OUT}
}`,
    });
    this.beam = new ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `${GLSL_SAFE}
attribute vec4 hue; varying vec2 vUv; varying vec4 vH; varying vec3 vWp; void main() { vUv = uv; vH = hue; vec4 o = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); vec3 r = unit( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) ); vec3 p = o.xyz + r * position.x + vec3( 0.0, position.y, 0.0 ); vWp = p; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vUv; varying vec4 vH; varying vec3 vWp;
void main() { float x = abs( vUv.x - 0.5 ) * 2.0, y = share( vUv.y ); float core = exp( - x * x * 26.0 ) + exp( - x * x * 5.0 ) * 0.35;
  float up = power( 1.0 - y, 1.8 ) * ramp( 0.0, 0.03, y ), n = noiseTex( vec2( vUv.x * 0.35, y * 0.5 - uTime * 0.09 ) ).g;
  float k = core * up * ( 0.55 + n * 0.9 ) * vH.a * ( 1.0 - fogAmount( vWp, cameraPosition ) );
  gl_FragColor = vec4( sane( vH.rgb * k ), 1.0 );
  ${OUT}
}`,
    });
    this.ring = new ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `attribute vec4 hue; varying vec2 vUv; varying vec4 vH; void main() { vUv = uv * 2.0 - 1.0; vH = hue; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vUv; varying vec4 vH;
void main() { float r = length( vUv ), a = turn( vUv.y, vUv.x ), t = uTime;
  float ring = exp( - sq( ( r - 0.62 ) * 26.0 ) ) * ( 0.6 + 0.4 * step( 0.0, sin( a * 6.0 + t * 0.8 ) ) ) + exp( - sq( ( r - 0.8 ) * 40.0 ) ) * step( 0.35, sin( a * 16.0 - t * 0.5 ) ) * 0.7;
  float wave = fract( t * 0.4 ); ring += exp( - sq( ( r - wave ) * 18.0 ) ) * ( 1.0 - wave ) * 0.7;
  float k = ( ring + exp( - r * r * 7.0 ) * 0.4 ) * vH.a * ramp( 1.0, 0.85, r );
  gl_FragColor = vec4( sane( vH.rgb * k ), 1.0 );
  ${OUT}
}`,
    });
    this.beamGeo = new PlaneGeometry(1, 1).translate(0, 0.5, 0); this.flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    setDetail(q === 'alta' ? 0.86 : q === 'media' ? 0.7 : 0.4); this.build(); setDetail(1); scene.add(this.root);
  }

  private hued(base: PlaneGeometry, r: number, g: number, b: number, a: number, sx = 1, sy = 1): PlaneGeometry { const q = base.clone().scale(sx, sy, base === this.flat ? sx : 1); q.setAttribute('hue', new BufferAttribute(new Float32Array(16).map((_, i) => [r, g, b, a][i % 4]), 4)); return q; }
  private mesh(geo: ReturnType<typeof toGeometry>, mat: UberMaterial): Mesh { const m = new Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.layers.enable(CAST); return m; }

  private build(): void {
    const bell = toGeometry(S.shrineBell()), fire = toGeometry(S.shrineFlames());
    for (const b of BELLS) {
      const y = groundY(b.x, b.z), m = this.mesh(bell, this.cold), f = this.mesh(fire, this.lit); m.position.set(b.x, y + 2.44, b.z); f.position.set(b.x, y, b.z); f.castShadow = false; this.root.add(m, f);
      this.bells.push({ id: b.id, bell: m, fire: f, swing: 0, v: 0, on: 0 });
    }
    const leaf = toGeometry(S.doorLeaf()), iron = toGeometry(S.portcullis());
    for (const g of GATES) {
      const y = groundY(0, g.z + 0.01), v: GateView = { g, k: 0, parts: [], y, see: 1 };
      if (g.kind === 'fog') { for (const o of [-0.22, 0.12]) { const mat = this.fog.clone(); mat.uniforms = { ...this.G, uK: { value: 0 }, uSee: { value: 1 } }; mat.fragmentShader = this.fog.fragmentShader.replace('float open = OPEN;', 'float open = uK;').replace('* SEE;', '* uSee;').replace('varying vec2 vP;', 'uniform float uK, uSee; varying vec2 vP;'); const m = new Mesh(new PlaneGeometry(8.1, 7.7, 1, 1).translate(0, 3.85, 0), mat); m.position.set(0, y, g.z + o); m.renderOrder = 62; if (o > 0) m.scale.x = -1; this.root.add(m); v.parts.push(m); } }
      else if (g.kind === 'bossDoor') for (const q of [-1, 1]) { const m = this.mesh(leaf, this.cold); m.position.set(q * 4, y, g.z + 0.02); this.root.add(m); v.parts.push(m); }
      else { const m = this.mesh(iron, this.cold); m.position.set(0, y, g.z - 0.42); this.root.add(m); v.parts.push(m); }
      this.gates.push(v);
    }
    const l = LEVERS[0]; this.lever = this.mesh(toGeometry(S.leverArm()), this.cold); this.lever.position.set(l.x, groundY(l.x, l.z) + 1.02, l.z); this.lever.rotation.order = 'YXZ'; this.root.add(this.lever);
    // the mark left by the last death: a ghost of a bell over a slow ring
    this.echoBell = new Mesh(bell, this.ghost); this.echoBell.renderOrder = 61; this.echoBell.position.y = 1.62; this.echoBell.scale.setScalar(1.5); const er = new Mesh(this.hued(this.flat, 0.25, 1, 0.82, 1.1, 3.4), this.ring); er.position.y = 0.05; er.renderOrder = 58; const eb = new Mesh(this.hued(this.beamGeo, 0.2, 0.95, 0.8, 0.8, 1.5, 4.6), this.beam); eb.renderOrder = 63; eb.frustumCulled = false; this.echo.add(this.echoBell, er, eb); this.echo.visible = false; this.root.add(this.echo);
  }

  private pick(p: Pickup): PickView {
    const g = new Group(), it: ItemRef = p.item, h = hash(Math.round(p.x * 9), Math.round(p.z * 9)); g.position.set(p.x, p.y, p.z);
    let prop: Mesh | null = null; const hue: [number, number, number] = it.type === 'flask' ? [1, 0.55, 0.25] : it.type === 'bronze' ? [1, 0.72, 0.32] : [1, 0.93, 0.72];
    if (it.type === 'weapon') { const a = this.kits.arm(it.id); prop = this.mesh(a.geo, this.item); prop.rotation.set(0.13, h * 6, Math.PI + 0.1, 'YXZ'); prop.position.y = a.tip * 0.86; }
    else if (it.type === 'shield') { prop = this.mesh(this.kits.shield(it.id).geo, this.item); prop.rotation.set(-0.35, h * 6, 0, 'YXZ'); prop.position.y = it.id === 'broquel' ? 0.42 : 0.78; }
    else if (it.type === 'flask') { prop = this.mesh(this.kits.arm('frasco').geo, this.item); prop.position.y = 0.75; prop.scale.setScalar(1.5); }
    else if (it.type === 'bronze') { prop = this.mesh(this.bells[0].bell.geometry as ReturnType<typeof toGeometry>, this.lit); prop.position.y = 0.95; prop.scale.setScalar(0.62); }
    else { prop = this.mesh(this.bells[0].bell.geometry as ReturnType<typeof toGeometry>, this.item); prop.position.y = 1.0; prop.scale.setScalar(it.type === 'charm' ? 0.42 : 0.7); }
    g.add(prop); const r = new Mesh(this.hued(this.flat, ...hue, 0.8, 1.9), this.ring), b = new Mesh(this.hued(this.beamGeo, ...hue, 0.75, 0.9, 3.4), this.beam); r.position.y = 0.05; r.renderOrder = 58; b.renderOrder = 63; b.frustumCulled = false; g.add(r, b); this.root.add(g);
    return { id: p.id, root: g, prop, x: p.x, y: p.y, z: p.z };
  }

  /** Rings a bell: used when lit and when resting. */
  ring_(id: string, k = 1): void { for (const b of this.bells) if (b.id === id) b.v += 3.4 * k; }

  update(s: GameState, time: number, dt: number, fx: number, fz: number, cz = fz): void {
    const p = s.progress;
    for (const b of this.bells) {
      const on = p.bells.includes(b.id) ? 1 : 0; b.on = this.first ? on : damp(b.on, on, 5, dt); b.bell.material = on ? this.lit : this.cold; b.fire.visible = on > 0;
      b.v += (-b.swing * 24 - b.v * 0.75) * dt; b.swing += b.v * dt; b.bell.rotation.set(0, 0, b.swing * 0.5 + (on ? Math.sin(time * 1.1) * 0.018 : 0)); if (on) b.fire.scale.setScalar(1); void sat;
    }
    this.lit.u.uGlow.value = 0.9 + Math.sin(time * 9.3) * 0.07 + Math.sin(time * 15.7) * 0.05;
    for (const v of this.gates) {
      const open = s.closedGates.includes(v.g.id) ? 0 : 1; const rate = v.g.kind === 'fog' ? 0.85 : v.g.kind === 'bossDoor' ? 0.42 : 0.4;
      v.k = this.first ? open : v.k < open ? Math.min(open, v.k + dt * rate) : Math.max(open, v.k - dt * 1.6); const e = easeInOut(v.k), near = Math.abs(v.g.z - fz) < (v.g.kind === 'fog' ? 90 : 58);
      if (v.g.kind === 'fog') { const between = (cz - v.g.z + 0.4) * (fz - v.g.z) < 0 || Math.abs(cz - v.g.z) < 0.8; v.see = this.first ? 1 : damp(v.see, between ? 0.05 : 1, 7, dt); for (const m of v.parts) { const u = (m.material as ShaderMaterial).uniforms; m.visible = near && v.k < 1; u.uK.value = v.k; u.uSee.value = v.see; } }
      else if (v.g.kind === 'bossDoor') v.parts.forEach((m, i) => { m.visible = near; m.rotation.y = i ? Math.PI + e * 2.92 : -e * 2.92; m.position.z = v.g.z + 0.02 + (i ? 0.0 : 0) + e * 0.16; });
      else for (const m of v.parts) { m.visible = near; m.position.y = v.y + e * 6.3; m.scale.y = 1 - e * 0.46; }
    }
    const lv = p.levers.includes(LEVERS[0].id) ? 1 : -1; this.leverK = this.first ? lv : damp(this.leverK, lv, 6, dt); this.lever.rotation.set(this.leverK * 0.75, Math.PI / 2, 0);
    for (const q of s.pickups) if (!this.picks.has(q.id)) this.picks.set(q.id, this.pick(q));
    for (const [id, v] of this.picks) {
      if (!s.pickups.some(q => q.id === id)) { this.drop(v); this.picks.delete(id); continue; }
      v.root.visible = Math.hypot(v.x - fx, v.z - fz) < 60; if (v.prop && v.root.visible && v.prop.rotation.z < 1) { v.prop.rotation.y = time * 0.7 + v.x; }
    }
    const m = s.echoMark; this.echoK = damp(this.echoK, m ? 1 : 0, 5, dt); this.echo.visible = this.echoK > 0.02;
    if (m) this.echo.position.set(m.x, m.y, m.z); if (this.echo.visible) { this.echo.scale.setScalar(Math.max(0.01, this.echoK)); this.echoBell.rotation.set(Math.sin(time * 0.9) * 0.08, time * 0.35, Math.sin(time * 1.3) * 0.16); this.echoBell.position.y = 1.62 + Math.sin(time * 1.2) * 0.05; }
    this.first = false;
  }
  private drop(v: PickView): void { v.root.removeFromParent(); for (const c of v.root.children) if (c !== v.prop) (c as Mesh).geometry.dispose(); }
  /** Everything jumps to its state on the next update. */
  cut(): void { this.first = true; }
  dispose(): void {
    this.root.removeFromParent(); const done = new Set<unknown>(); this.root.traverse(o => { const m = o as Mesh; if (m.isMesh && !done.has(m.geometry)) { done.add(m.geometry); m.geometry.dispose(); } if (m.isMesh && (m.material as ShaderMaterial).isShaderMaterial) (m.material as ShaderMaterial).dispose(); });
    for (const m of [this.cold, this.lit, this.item, this.ghost, this.fog, this.beam, this.ring]) m.dispose(); this.beamGeo.dispose(); this.flat.dispose();
  }
}
export { Vector4 };
