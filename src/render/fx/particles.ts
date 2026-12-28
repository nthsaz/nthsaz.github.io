import { BufferAttribute, CustomBlending, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3 } from 'three';
import { Glow } from '../core/glsl';
import { GLSL_COMMON, type Globals } from '../core/materials';

/** Look of a particle. SOUL also bends towards the player, STAR is a thin streak with a short one across it. DUST is smoke born on the floor: it rests there and thins out towards it. */
export const P = { GLOW: 0, SPARK: 1, SMOKE: 2, DUST: 2.25, ASH: 3, RING: 4, STAR: 5, SOUL: 6, DROP: 7 } as const;
const STRIDE = 20;

/** Fire-and-forget billboards. Motion is solved in the vertex shader from the birth state, so a live particle costs nothing on the CPU. */
export class Particles {
  readonly mesh: Mesh; private readonly buf: InstancedInterleavedBuffer; private readonly a: Float32Array; private next = 0; private lo = 0; private n = 0; private readonly mat: ShaderMaterial; time = 0;
  readonly home = new Vector3();
  constructor(G: Globals, readonly max: number) {
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(max * STRIDE); for (let i = 0; i < max; i++) { this.a[i * STRIDE + 3] = -999; this.a[i * STRIDE + 7] = 0.01; }
    this.buf = new InstancedInterleavedBuffer(this.a, STRIDE); ['a0', 'a1', 'a2', 'a3', 'a4'].forEach((k, i) => g.setAttribute(k, new InterleavedBufferAttribute(this.buf, 4, i * 4))); g.instanceCount = max;
    this.mat = new Glow({
      name: 'fagulhas', uniforms: { ...G, uNow: { value: 0 }, uHome: { value: this.home } }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`attribute vec4 a0, a1, a2, a3, a4; uniform float uNow; uniform vec3 uHome; uniform vec4 uWind;
varying vec2 vP; varying vec4 vC; varying vec4 vI; varying vec3 vWp;
void main() {
  float age = uNow - a0.w, k = age / max( a1.w, 0.001 ); if ( k < 0.0 || k >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  float dr = a3.w; float s = dr > 0.001 ? ( 1.0 - exp( - dr * age ) ) / dr : age;
  vec3 p = a0.xyz + a1.xyz * s + vec3( 0.0, 0.5 * a3.z * age * age, 0.0 ), v = a1.xyz * exp( - dr * age ) + vec3( 0.0, a3.z * age, 0.0 );
  if ( a4.x > 1.5 && a4.x < 3.5 ) { p.xz += uWind.xy * age * 0.35; p += vec3( sin( age * 2.1 + a4.w * 40.0 ), 0.0, cos( age * 1.7 + a4.w * 31.0 ) ) * 0.1 * min( age, 1.0 ); }
  if ( a4.x > 5.5 && a4.x < 6.5 ) { float h = clamp( ( k - 0.12 ) / 0.88, 0.0, 1.0 ); h = h * h * ( 3.0 - 2.0 * h ); h = h * h * ( 3.0 - 2.0 * h ); vec3 to = mix( p, uHome, h ); v = ( uHome - p ) * 2.0 * h + v * ( 1.0 - h ); p = to + vec3( sin( k * 9.0 + a4.w * 50.0 ), sin( k * 7.0 + a4.w * 80.0 ), cos( k * 8.0 + a4.w * 60.0 ) ) * 0.28 * ( 1.0 - h ); }
  float grow = a4.x > 3.5 && a4.x < 5.5 ? 1.0 - ( 1.0 - k ) * ( 1.0 - k ) * ( 1.0 - k ) : sqrt( max( k, 0.0 ) ); float size = mix( a3.x, a3.y, grow );
  bool low = a4.x > 2.1 && a4.x < 2.4; if ( low ) p.y = max( p.y, a0.y + size * 0.5 );
  vec4 mv = viewMatrix * vec4( p, 1.0 ); vec2 q = position.xy; vP = q; float ro = a4.y + a4.z * age;
  if ( a4.x > 0.5 && a4.x < 1.5 || a4.x > 6.5 ) { vec2 d = ( viewMatrix * vec4( v, 0.0 ) ).xy; float l = length( d ); d = l > 0.001 ? d / l : vec2( 0.0, 1.0 ); float st = size * ( 1.0 + min( l * 0.55, a4.x > 6.5 ? 1.5 : 9.0 ) ); mv.xy += d * q.y * st + vec2( d.y, - d.x ) * q.x * size; }
  else mv.xy += vec2( q.x * cos( ro ) - q.y * sin( ro ), q.x * sin( ro ) + q.y * cos( ro ) ) * size;
  vC = a2; vI = vec4( a4.x, k, a4.w, low ? ( p.y - a0.y ) / size + ( q.x * sin( ro ) + q.y * cos( ro ) ) * viewMatrix[1][1] : 9.0 ); vWp = p; gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec4 vC; varying vec4 vI; varying vec3 vWp;
void main() {
  float r = length( vP ), k = vI.y, a = 0.0; int t = int( vI.x + 0.5 ); vec3 c = vC.rgb;
  float fade = share( 1.0 - k ); vec4 n = noiseTex( t == 3 ? vP * 0.12 + vI.z * 9.0 : vP * 0.22 + vI.z * 7.0 );
  if ( t == 0 || t == 6 ) { a = sq( max( 0.0, 1.0 - r ) ) + ramp( 0.34, 0.12, r ) * 0.8; a *= ramp( 0.0, 0.08, k ) * ramp( 1.0, 0.55, k ); }
  else if ( t == 1 ) { a = max( 0.0, 1.0 - abs( vP.x ) ) * max( 0.0, 1.0 - abs( vP.y ) ); a = a * a * 2.2 * fade; c *= 1.0 + fade; }
  else if ( t == 2 ) { a = ramp( 1.0, 0.25, r + ( n.r - 0.5 ) * 0.9 + ( n.g - 0.5 ) * 0.5 ) * ramp( 1.0, 0.65, r ) * ramp( 0.0, 0.55, vI.w ) * ramp( 0.0, 0.12, k ) * fade * fade; c *= ( 0.7 + n.b * 0.6 ) * ( uHor * 2.6 + uMoonGlow * 0.55 ); }
  else if ( t == 3 ) { a = step( r + ( n.r - 0.5 ) * 1.3, 0.62 ) * ramp( 0.0, 0.06, k ) * ramp( 1.0, 0.6, k ); }
  else if ( t == 4 ) { float w = mix( 0.11, 0.03, k ); a = r < 0.92 ? exp( - sq( ( 0.92 - r ) / w ) * 3.0 ) : ramp( 1.0, 0.92, r ); a *= fade * fade * ramp( 0.32 + k * 0.3, 0.62 + k * 0.2, n.r * 0.65 + n.g * 0.35 ) * 1.5; } // breaks up as it widens
  else if ( t == 5 ) { vec2 q = abs( vP ); float s = max( 0.0, 1.0 - q.y * ( 11.0 + 26.0 * q.x ) ) * sq( 1.0 - q.x ) * 1.5 + max( 0.0, 1.0 - q.x * ( 14.0 + 40.0 * q.y ) ) * sq( max( 0.0, 1.0 - q.y * 2.3 ) ); a = ( s * ( 0.5 + s ) + exp( - r * r * 60.0 ) * 0.9 ) * fade * sqrt( fade ); }
  else { a = ramp( 1.0, 0.3, r ) * fade; }
  if ( a < 0.004 ) discard;
  float f = 1.0 - fogAmount( vWp, cameraPosition );
  gl_FragColor = overlay( vec4( sane( c * a * f ), share( a * vC.a ) ) );
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 70; this.mesh.matrixAutoUpdate = false;
  }
  /** `solid` 0 adds light, 1 covers what is behind. */
  emit(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, r: number, g: number, b: number, solid = 0, grav = 0, drag = 0, wait = 0, turn = -1): void {
    const o = this.next * STRIDE, a = this.a; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = this.time + wait; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life; a[o + 8] = r; a[o + 9] = g; a[o + 10] = b; a[o + 11] = solid; a[o + 12] = s0; a[o + 13] = s1; a[o + 14] = grav; a[o + 15] = drag; a[o + 16] = kind; a[o + 17] = turn < 0 ? Math.random() * 6.283 : turn; a[o + 18] = kind === P.STAR ? 0 : (Math.random() - 0.5) * 2; a[o + 19] = Math.random();
    this.next = (this.next + 1) % this.max; this.n++;
  }
  update(dt: number): void {
    this.time += dt; if (this.time > 600) { for (let i = 0; i < this.max; i++) this.a[i * STRIDE + 3] -= 600; this.time -= 600; this.n = this.max; }
    this.mat.uniforms.uNow.value = this.time;
    if (this.n) {
      this.buf.clearUpdateRanges(); const n = Math.min(this.n, this.max);
      if (n < this.max) { const end = this.lo + n; if (end <= this.max) this.buf.addUpdateRange(this.lo * STRIDE, n * STRIDE); else { this.buf.addUpdateRange(this.lo * STRIDE, (this.max - this.lo) * STRIDE); this.buf.addUpdateRange(0, (end - this.max) * STRIDE); } }
      this.buf.needsUpdate = true; this.lo = this.next; this.n = 0;
    }
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
