import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, Quaternion, type Scene, ShaderMaterial, Vector3 } from 'three';
import type { GameState, Hazard } from '../../shared/types';
import type { Kits } from '../actors/kits';
import type { Quality } from '../api';
import { bakeAO, toGeometry } from '../core/bake';
import { GLSL_COMMON, type Globals, type UberMaterial, createUber } from '../core/materials';
import { GLSL_SAFE } from '../core/glsl';
import { TAU, easeOut, hash, lerp, sat, smooth } from '../core/math';
import { Builder, L, type V3, box, curve, ellipsoid, surf, tube } from '../core/sculpt';
import { WATER_Y } from '../world/water';
import { D, type Decals } from './decals';
import { P, type Particles } from './particles';

/** Hue of whatever hurts, and of whatever is on the player's side. */
export const HOT: V3 = [1, 0.3, 0.07], KIND: V3 = [0.2, 1, 0.82];
export const surfaceY = (y: number): number => (y < WATER_Y + 0.02 ? WATER_Y + 0.02 : y + 0.03);

/** A dead hand reaching out of the ground, palm towards -z. */
function hand(): BufferGeometry {
  const b = new Builder(), bone = surf(0xb8ab8c, L.BARK, 0.8), dirt = surf(0x2b2722, L.ROCK, 0.95), grime = surf(0x8f8266, L.BARK, 0.85);
  b.add(tube(curve([[-0.1, -0.9, 0.12], [-0.07, 0, 0.1], [-0.09, 0.75, 0.02]], 7), q => lerp(0.13, 0.085, q) + (q < 0.1 ? 0.04 : 0), 8), bone); b.add(tube(curve([[0.13, -0.9, 0.1], [0.1, 0, 0.1], [0.1, 0.75, 0.0]], 7), q => lerp(0.1, 0.07, q), 7), bone);
  b.add(ellipsoid(0.24, 0.13, 0.13, 10, 7).move(0, 0.8, 0), grime);
  for (let i = 0; i < 5; i++) { // fingers curl over whatever stands inside
    const thumb = i === 4, x = thumb ? -0.24 : -0.21 + i * 0.14, sp = thumb ? -0.62 : (i - 1.5) * 0.2, l = thumb ? 0.62 : [0.92, 1.05, 1.0, 0.82][i], y0 = thumb ? 0.86 : 1.24;
    if (!thumb) b.add(tube([[x * 0.55, 0.84, 0], [x, y0, 0.02]], 0.055, 6), bone);
    const p: V3[] = [[thumb ? -0.16 : x, thumb ? 0.86 : y0, 0.02], [x + sp * 0.34 * l, y0 + 0.36 * l, -0.06], [x + sp * 0.62 * l, y0 + 0.6 * l, -0.3 * l], [x + sp * 0.68 * l, y0 + 0.5 * l, -0.66 * l]];
    for (let k = 0; k < 3; k++) { b.add(tube([p[k], [(p[k][0] + p[k + 1][0]) / 2, (p[k][1] + p[k + 1][1]) / 2, (p[k][2] + p[k + 1][2]) / 2], p[k + 1]], q => (0.056 - k * 0.011) * (1 + Math.abs(q - 0.5) * 0.7) * (k === 2 ? 1.25 - q * 1.05 : 1), 6), bone); b.add(ellipsoid(0.064 - k * 0.01, 0.064 - k * 0.01, 0.064 - k * 0.01, 7, 5).move(...p[k]), bone); }
  }
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + hash(i, 5, 3) * 0.4, k = 0.1 + hash(i, 3, 3) * 0.17, d = 0.34 + hash(i, 4, 3) * 0.24; b.add(box(k * 1.7, k * 0.7, k * 1.3, 0.02).rx(0.5 + hash(i, 6, 3) * 0.7).ry(-a).move(Math.cos(a) * d, 0.0, Math.sin(a) * d), dirt); }
  return toGeometry(bakeAO(b.bake(), { cells: 40, strength: 0.9 }));
}

const MAXC = 14;
/** Everything dangerous that is not a body: drawn from the state each frame. */
export class HazardView {
  private readonly hands: InstancedMesh; private readonly arrows: InstancedMesh; private readonly mat: UberMaterial; private readonly cols: Mesh; private readonly colAt: InstancedBufferAttribute; private readonly colArg: InstancedBufferAttribute; private readonly waves: Mesh; private readonly waveAt: InstancedBufferAttribute; private readonly waveArg: InstancedBufferAttribute; private readonly mats: ShaderMaterial[] = []; private readonly orbs: Mesh; private readonly orbAt: InstancedBufferAttribute; private readonly orbHue: InstancedBufferAttribute; private acc = 0;
  constructor(scene: Scene, G: Globals, kits: Kits, q: Quality, private readonly px: Particles, private readonly dc: Decals, private readonly top: Decals) {
    this.mat = createUber(G, 'item', q); this.mat.u.uRim.value.set(0.8, 0.3, 0.1, 3);
    this.hands = new InstancedMesh(hand(), this.mat, MAXC); this.arrows = new InstancedMesh(kits.arm('flecha').geo, this.mat, 12); for (const m of [this.hands, this.arrows]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.visible = false; scene.add(m); }
    const inst = (g: BufferGeometry, n: number, k: string): InstancedBufferAttribute => { const a = new InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(DynamicDrawUsage); g.setAttribute(k, a); return a; };
    const end = `#include <tonemapping_fragment>
  #include <colorspace_fragment>`;
    // columns: an open tube whose light climbs and frays
    const cg = new InstancedBufferGeometry(), cp: number[] = [], ci: number[] = [], S = 20; for (let j = 0; j <= 6; j++) for (let i = 0; i <= S; i++) cp.push(i / S, j / 6, 0); for (let j = 0; j < 6; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i; ci.push(a, a + 1, a + S + 2, a, a + S + 2, a + S + 1); }
    cg.setAttribute('position', new BufferAttribute(new Float32Array(cp), 3)); cg.setIndex(ci); this.colAt = inst(cg, MAXC, 'at'); this.colArg = inst(cg, MAXC, 'arg'); cg.instanceCount = 0;
    const cm = new ShaderMaterial({ uniforms: { ...G }, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`${GLSL_SAFE}
attribute vec4 at, arg; varying vec2 vUv; varying vec4 vA; varying vec3 vWp; varying float vF; void main() { float a = position.x * 6.28318; vec3 n = vec3( cos( a ), 0.0, sin( a ) ); float w = at.w * ( 0.72 + 0.28 * ( 1.0 - position.y ) * ( 1.0 - position.y ) ) * arg.z; vec3 p = at.xyz + n * w + vec3( 0.0, position.y * arg.y, 0.0 ); vUv = position.xy; vA = arg; vWp = p; vF = abs( dot( unit( cameraPosition.xz - p.xz ), n.xz ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vUv; varying vec4 vA; varying vec3 vWp; varying float vF; uniform vec4 uFocus;
void main() { float y = vUv.y; vec2 q = vec2( vUv.x * 1.5 + vA.w, y * 0.9 - uTime * 1.15 ); vec4 n = noiseTex( q ), m = noiseTex( q * vec2( 2.0, 1.7 ) + 0.4 );
  float f = n.g * 0.65 + m.r * 0.45 - y * 0.62 + 0.1, a = ramp( 0.24, 0.62, f ) * ramp( 0.0, 0.03, y + 0.02 ), hot = ramp( 0.5, 0.9, f + ( 1.0 - y ) * 0.2 );
  float sh = 0.4 + 0.6 * power( share( 1.0 - vF ), 1.2 ) + 0.3 * vF * hot, k = vA.x * ( 1.0 - fogAmount( vWp, cameraPosition ) ); vec3 c = mix( vec3( 1.0, 0.17, 0.02 ), vec3( 1.0, 0.5, 0.13 ), hot ) * a * ( 0.42 + hot * 0.62 ) * sh; k *= mix( 0.22, 1.0, aside( vWp, cameraPosition, uFocus, 1.5 ) );
  gl_FragColor = vec4( sane( c * k ), min( 0.62, share( a * sh * k * 0.6 ) ) );
  ${end}
}` });
    this.cols = new Mesh(cg, cm);
    // wave: a low curling wall of dust and light
    const wg = new InstancedBufferGeometry(), wp: number[] = [], wi: number[] = [], W = 96; for (let j = 0; j <= 3; j++) for (let i = 0; i <= W; i++) wp.push(i / W, j / 3, 0); for (let j = 0; j < 3; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i; wi.push(a, a + 1, a + W + 2, a, a + W + 2, a + W + 1); }
    wg.setAttribute('position', new BufferAttribute(new Float32Array(wp), 3)); wg.setIndex(wi); this.waveAt = inst(wg, 6, 'at'); this.waveArg = inst(wg, 6, 'arg'); wg.instanceCount = 0;
    const wm = new ShaderMaterial({ uniforms: { ...G }, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`attribute vec4 at, arg; varying vec2 vUv; varying vec4 vA; varying vec3 vWp; void main() { float a = position.x * 6.28318, y = position.y; vec3 n = vec3( cos( a ), 0.0, sin( a ) ); float r = at.w - ( 1.0 - y ) * 0.0 - y * y * 0.35; vec3 p = at.xyz + n * r + vec3( 0.0, y * arg.y, 0.0 ); vUv = position.xy; vA = arg; vWp = p; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vUv; varying vec4 vA; varying vec3 vWp;
void main() { float y = vUv.y; vec4 n = noiseTex( vec2( vUv.x * 7.0, y * 0.5 - uTime * 0.7 ) ), m = noiseTex( vec2( vUv.x * 17.0 + 0.3, y * 0.8 - uTime * 1.1 ) );
  float f = n.g * 0.7 + m.r * 0.4 - y * 0.85 + 0.16, a = ramp( 0.2, 0.6, f ); vec3 c = mix( vec3( 1.0, 0.24, 0.05 ), vec3( 1.0, 0.8, 0.5 ), ramp( 0.45, 0.9, f ) ) * a * ( 0.5 + power( 1.0 - y, 3.0 ) * 2.2 );
  float k = vA.x * ( 1.0 - fogAmount( vWp, cameraPosition ) ); gl_FragColor = vec4( sane( c * k ), share( a * 0.55 * k ) );
  ${end}
}` });
    this.waves = new Mesh(wg, wm);
    // bolts: a burning seed with a halo
    const og = new InstancedBufferGeometry(); og.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); og.setIndex([0, 1, 2, 0, 2, 3]); this.orbAt = inst(og, 16, 'at'); this.orbHue = inst(og, 16, 'hue'); og.instanceCount = 0;
    const om = new ShaderMaterial({ uniforms: { ...G }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`attribute vec4 at, hue; varying vec2 vP; varying vec4 vH; varying vec3 vWp; void main() { vP = position.xy; vH = hue; vWp = at.xyz; vec4 m = viewMatrix * vec4( at.xyz, 1.0 ); m.xy += position.xy * at.w; gl_Position = projectionMatrix * m; }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec4 vH; varying vec3 vWp;
void main() { float r = length( vP ), an = turn( vP.y, vP.x ); float n = noiseTex( vec2( an * 0.318, r * 0.5 - uTime * 0.6 ) ).g; float core = ramp( 0.3, 0.2, r ), sh = ramp( 0.42 + n * 0.3, 0.2, r ), halo = power( max( 0.0, 1.0 - r ), 2.4 );
  vec3 c = mix( vH.rgb, vec3( 1.0, 0.95, 0.85 ), core * 0.85 ) * ( core * 3.2 + sh * 1.3 + halo * 0.8 ); float k = 1.0 - fogAmount( vWp, cameraPosition ); gl_FragColor = vec4( sane( c * k * vH.a ), share( core * 0.7 * k * vH.a ) );
  ${end}
}` });
    this.orbs = new Mesh(og, om); this.mats.push(cm, wm, om);
    [this.cols, this.waves, this.orbs].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 67 + i; m.visible = false; m.matrixAutoUpdate = false; scene.add(m); });
  }

  update(st: GameState, alpha: number, dt: number): void {
    let nh = 0, na = 0, nc = 0, nw = 0, no = 0; this.acc += dt; const puff = this.acc > 0.018; if (puff) this.acc = 0; const lag = (1 - alpha) / 60;
    for (const h of st.hazards) {
      const c = h.hostile ? HOT : KIND, y = surfaceY(h.y), warm = h.delay > 0 && h.t < 0, t = h.t - lag, prog = h.delay > 0 ? sat(1 + t / h.delay) : 1, R = h.radius;
      if (h.kind === 'shockwave') {
        if (warm) this.top.put(D.WARN, h.x, y, h.z, R, ...c, prog); else { const q = sat(t / h.life); this.top.put(D.FRONT, h.x, y, h.z, R * 1.08, ...c, q / 1.08, 1 - q * 0.45); if (nw < 6) { this.waveAt.setXYZW(nw, h.x, y - 0.03, h.z, Math.max(0.2, R * q)); this.waveArg.setXYZW(nw++, (1 - smooth(0.75, 1, q)) * 1.1, 0.75 * (1 - q * 0.35), 0, 0); }
          if (puff) for (let i = 0; i < 4; i++) { const a = Math.random() * TAU, r = R * q; this.px.emit(P.SMOKE, h.x + Math.cos(a) * r, y + 0.15, h.z + Math.sin(a) * r, Math.cos(a) * 2.4, 0.9, Math.sin(a) * 2.4, 0.7, 0.25, 0.95, 0.16, 0.13, 0.11, 0.4, -0.6, 2); } }
      } else if (h.kind === 'pillar') {
        if (warm) { this.top.put(D.WARN, h.x, y, h.z, R, ...c, prog); if (puff && Math.random() < 0.28 + prog * 0.4) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R; this.px.emit(P.SPARK, h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r, 0, 1.2 + prog * 3, 0, 0.6, 0.025, 0.01, 1, 0.45, 0.12, 0, 0, 1); } }
        else if (nc < MAXC) { const q = sat(t / h.life), rise = easeOut(q / 0.22, 3), out = 1 - smooth(0.55, 1, q); this.colAt.setXYZW(nc, h.x, y - 0.05, h.z, R * 0.95); this.colArg.setXYZW(nc++, 1.25 * out * smooth(0, 0.08, q), 6.8 * rise + 0.2, lerp(1.12, 0.86, q), (h.id % 17) * 0.13); this.dc.put(D.CRACK, h.x, y, h.z, R * 1.25, ...c, q * 0.6, 1.2); }
      } else if (h.kind === 'gravehand') {
        if (warm) { this.top.put(D.WARN, h.x, y, h.z, R, ...c, prog); if (puff && Math.random() < 0.5) { const a = Math.random() * TAU, r = Math.random() * R * 0.6; this.px.emit(P.SMOKE, h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r, 0, 0.8, 0, 0.6, 0.12, 0.4, 0.1, 0.08, 0.06, 0.6, 0, 1); } }
        else if (nh < MAXC) { const q = sat(t / h.life), up = easeOut(q / 0.2, 4) * (1 - smooth(0.62, 1, q)), k = R * 1.08; Q.setFromAxisAngle(UP, h.yaw + (h.id % 7) * 0.9); const grab = 1 - smooth(0.16, 0.34, q) * 0.16; M.compose(V.set(h.x, y - (1 - up) * 2.6 * k * 0.62, h.z), Q, W.set(k * grab, k * (0.94 + up * 0.1), k * grab)); this.hands.setMatrixAt(nh++, M); this.dc.put(D.CRACK, h.x, y, h.z, R * 1.15, ...c, q * 0.7, 1); }
      } else {
        const x = h.x - h.vx * lag * (warm ? 0 : 1), z = h.z - h.vz * lag * (warm ? 0 : 1);
        if (h.kind === 'bolt') {
          if (no < 16) { const s = warm ? 0.5 + prog * 0.75 : 1.25; this.orbAt.setXYZW(no, x, h.y + (warm ? Math.sin(st.tick * 0.12 + h.id) * 0.06 : 0), z, s); this.orbHue.setXYZW(no++, c[0], c[1] + 0.16, c[2] + 0.05, 1); }
          if (!warm && puff) { this.px.emit(P.GLOW, x + (Math.random() - 0.5) * 0.2, h.y + (Math.random() - 0.5) * 0.2, z + (Math.random() - 0.5) * 0.2, h.vx * 0.08, 0.3, h.vz * 0.08, 0.42, 0.3, 0.05, c[0] * 0.9, c[1] * 1.3, c[2], 0); if (Math.random() < 0.5) this.px.emit(P.ASH, x, h.y, z, (Math.random() - 0.5) * 1.4, 0.4, (Math.random() - 0.5) * 1.4, 0.8, 0.05, 0.02, 0.05, 0.04, 0.04, 1, -1, 1); }
        } else if (na < 12) { V.set(h.vx, 0, h.vz).normalize(); Q.setFromUnitVectors(UP, V); M.compose(V.set(x, h.y, z), Q, W.set(1.25, 1.1, 1.25)); this.arrows.setMatrixAt(na++, M); if (puff && !warm) this.px.emit(P.SPARK, x, h.y, z, h.vx * 0.3, 0, h.vz * 0.3, 0.16, 0.035, 0.01, 0.9, 0.5, 0.25, 0, 0, 0); }
      }
    }
    const done = (m: InstancedMesh, n: number): void => { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }; done(this.hands, nh); done(this.arrows, na);
    const inst = (m: Mesh, n: number, ...a: InstancedBufferAttribute[]): void => { (m.geometry as InstancedBufferGeometry).instanceCount = n; m.visible = n > 0; if (n) for (const x of a) x.needsUpdate = true; }; inst(this.cols, nc, this.colAt, this.colArg); inst(this.waves, nw, this.waveAt, this.waveArg); inst(this.orbs, no, this.orbAt, this.orbHue);
  }
  dispose(): void { this.hands.removeFromParent(); this.hands.geometry.dispose(); this.hands.dispose(); this.arrows.removeFromParent(); this.arrows.dispose(); this.mat.dispose(); for (const m of [this.cols, this.waves, this.orbs]) { m.removeFromParent(); m.geometry.dispose(); } for (const m of this.mats) m.dispose(); }
}
const M = new Matrix4(), Q = new Quaternion(), V = new Vector3(), W = new Vector3(), UP = new Vector3(0, 1, 0);
export type { Hazard };
