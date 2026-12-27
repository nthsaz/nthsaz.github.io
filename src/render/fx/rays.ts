import { BufferAttribute, type BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { GLSL_FOG, GLSL_SAFE, Glow } from '../core/glsl';
import { GLSL_COMMON, type Globals } from '../core/materials';

/**
 * What is made of light instead of matter. One shader draws all of it, because a phone pays for every shader it has to prepare.
 *
 *            position      at                          arg (w: the kind)                      hue: colour and strength
 * SEED       card          centre, radius              x: its own noise                       a bolt in flight
 * TAIL       card          head, half its width        xyz: from the end to the head          the light it drags behind
 * FLAME      card          foot, size
 * HALO       card          centre, width                                                      glow around a lamp
 * BEAM       card          foot, width                 x: height                              over a pickup
 * SHAFT      card          upper end, width            xyz: from there to the floor           moonlight through a window
 * RIBBON     the point     across, freshness, along                                           behind a cutting edge
 * PILLAR     turn, height  foot, radius                x: height, y: squeeze, z: own noise    column of fire
 * WAVE       turn, height  centre, radius              x: height                              wall of dust and light
 */
export const RAY = { SEED: 0, TAIL: 1, FLAME: 2, HALO: 3, BEAM: 4, SHAFT: 5, RIBBON: 6, PILLAR: 7, WAVE: 8 } as const;

const VERT = /* glsl */`${GLSL_SAFE}${GLSL_FOG}
uniform float uTime; uniform vec4 uFocus; attribute vec4 at, hue, arg; varying vec4 vH, vQ; varying vec3 vWp; varying vec2 vP, vK;
void main() {
  int k = int( arg.w + 0.5 ); float t = uTime, id = dot( at.xz, vec2( 0.37, 0.71 ) ), see = hue.a; vec2 q = position.xy, h = q * 0.5 + 0.5; vec3 p = at.xyz, to = cameraPosition - p;
  vec3 R = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ), U = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] ); vP = q; vQ = vec4( 0.0 );
  if ( k == 0 ) { p += ( R * q.x + U * q.y ) * at.w; vQ.xy = q * 0.24 + vec2( arg.x, - t * 0.55 ); }
  else if ( k == 1 ) p += arg.xyz * ( h.y - 1.0 ) - unit( cross( to, arg.xyz ) ) * q.x * at.w;
  else if ( k == 2 ) { p += ( R * q.x * 0.36 + vec3( 0.0, q.y * 0.5 + 0.42, 0.0 ) ) * at.w; vQ.xy = vec2( q.x * 0.28 + id, h.y * 0.34 - t * 0.62 ); vQ.zw = vQ.xy * 2.1 + 0.3; }
  else if ( k == 3 ) { p += ( R * q.x + U * q.y ) * at.w * 0.5 + unit( to ) * 0.5; see *= 0.86 + 0.14 * sin( t * 9.0 + id * 5.0 ) * sin( t * 5.3 + id ); }
  else if ( k == 4 ) { p += unit( vec3( R.x, 0.0, R.z ) ) * q.x * at.w * 0.5 + vec3( 0.0, h.y * arg.x, 0.0 ); vQ.xy = vec2( q.x * 0.175 + id, h.y * 0.5 - t * 0.09 ); }
  else if ( k == 5 ) { vec3 side = cross( unit( arg.xyz ), unit( to - arg.xyz * 0.5 ) ); float l = length( side ), s = fract( id ); p += arg.xyz * h.y + side * ( q.x * at.w * 0.62 / max( l, 0.001 ) ); see *= ramp( 0.05, 0.35, l );
    vQ = vec4( q.x * 0.16 + s * 5.0, s + t * 0.0016, p.x * 0.11 + t * 0.006, p.y * 0.11 - t * 0.004 ); }
  else if ( k == 6 ) { p = position; vP = at.xy; vQ.xy = vec2( at.z * 0.9, at.x * 0.35 ); }
  else {
    float a = position.x * 6.28318, y = position.y; vec2 n = vec2( cos( a ), sin( a ) ); p.y += y * arg.x;
    if ( k == 7 ) { p.xz += n * at.w * ( 0.72 + 0.28 * sq( 1.0 - y ) ) * arg.y; vP = vec2( abs( dot( unit( cameraPosition.xz - p.xz ), n ) ), y * 2.0 - 1.0 ); vQ.xy = vec2( position.x + arg.z, y * 0.62 - t * 0.95 ); vQ.zw = vQ.xy * vec2( 2.0, 1.7 ) + 0.4; see *= mix( 0.22, 1.0, aside( p, cameraPosition, uFocus, 1.5 ) ); }
    else { p.xz += n * ( at.w - y * y * 0.35 ); vP.y = y * 2.0 - 1.0; vQ = vec4( position.x * 7.0, y * 0.5 - t * 0.7, position.x * 17.0 + 0.3, y * 0.8 - t * 1.1 ); }
  }
  vH = hue; vWp = p; vK = vec2( arg.w, see * ( 1.0 - fogAmount( p, cameraPosition ) ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); if ( hue.a < 0.005 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const FRAG = /* glsl */`${GLSL_COMMON}
varying vec4 vH, vQ; varying vec3 vWp; varying vec2 vP, vK;
void main() {
  // s: how much light, a: how much of what lies behind is covered
  int k = int( vK.x + 0.5 ); float x = vP.x, y = vP.y * 0.5 + 0.5, w = 1.0 - abs( x ), s = 0.0, a = 0.0, r = length( vP ), halo = power( max( 0.0, 1.0 - r ), 2.4 ); vec3 c = vH.rgb; vec4 n = vec4( 0.5 ), m = n;
  vec4 gx = dFdx( vQ ), gy = dFdy( vQ ); if ( k != 1 && k != 3 ) { n = noiseGrad( vQ.xy, gx.xy, gy.xy ); m = noiseGrad( vQ.zw, gx.zw, gy.zw ); }
  if ( k == 0 ) { float core = ramp( 0.24, 0.1, r ), sh = ramp( 0.46 + n.g * 0.4, 0.2, r ); c = mix( c, vec3( 1.0, 0.72, 0.34 ), core * 0.7 ); s = core * 0.9 + sh * 0.85 + halo * 0.6; a = max( core, max( sh * 0.85, halo * 0.8 ) ); }
  else if ( k == 1 ) { a = w * w * y * y; s = a * ( 0.9 + w * w * 1.1 ); a *= 0.8; }
  else if ( k == 3 ) s = halo;
  else if ( k == 4 ) s = ( exp( - x * x * 26.0 ) + exp( - x * x * 5.0 ) * 0.35 ) * power( 1.0 - y, 1.8 ) * ramp( 0.0, 0.03, y ) * ( 0.55 + n.g * 0.9 );
  else if ( k == 5 ) { vec3 v = vWp - cameraPosition; float g = max( dot( unit( v ), uMoonDir ), 0.0 ); c *= uMoonGlow; s = power( 1.0 - x * x, 1.6 ) * ramp( 0.3, 0.72, n.r * 0.6 + n.g * 0.4 ) * ( 0.62 + m.b * 0.76 ) * ramp( 0.0, 0.1, y ) * ( 1.0 - y * 0.78 ) * ramp( 1.0, 0.8, y ) * ( 0.09 + 0.2 * g * g * g ) * ramp( 2.0, 7.0, length( v ) ); }
  else if ( k == 6 ) s = ramp( 1.0, 0.92, x ) * ( exp( x * 9.0 - 9.0 ) * 1.35 + x * x * x * 0.4 ) * ( 0.55 + n.r * 0.8 ) * vP.y * vP.y;
  else { // fire. Tongues of flame are eaten from the sides by rising noise, columns and waves from above
    float f = n.g * 0.67 + m.r * 0.43 + 0.13 - y * ( k == 7 ? 0.6 : 0.85 );
    if ( k == 2 ) f = 0.17 + 0.85 * ( 1.0 - abs( x + ( n.r - 0.5 ) * 0.9 * y ) / max( mix( 0.62, 0.04, power( y, 0.8 ) ) * ramp( - 0.02, 0.16, y ), 0.001 ) + ( n.g - 0.5 ) * 1.5 * y + ( m.r - 0.5 ) * 0.7 ) * ramp( 1.0, 0.72, y );
    float o = ramp( 0.22, 0.6, f ), hot = ramp( 0.42, 0.92, f ); c = mix( vec3( 1.0, 0.19, 0.03 ), vec3( 1.0, 0.72, 0.3 ), k == 7 ? hot * 0.75 : hot );
    if ( k == 2 ) s = o * ( 1.4 + hot * 2.6 );
    else if ( k == 7 ) { float deep = x * x, sh = ramp( 0.06, 0.78, deep + ( n.r - 0.5 ) * 0.9 * ( 1.0 - deep ) ) * ( 0.7 + 0.45 * hot ); s = o * ( 0.4 + hot * 0.9 ) * sh; a = min( 0.5, o * sh * 0.6 ); } // the eye looks through most fire in the middle and through none at the outline
    else { s = o * ( 0.5 + ip3( 1.0 - y ) * 2.2 ); a = o * 0.55; }
  }
  gl_FragColor = overlay( vec4( sane( c * ( s * vK.y ) ), share( a * vK.y ) ) );
}`;

/** All of them share one state as well: colour is added, alpha covers. */
export const rayMaterial = (G: Globals): Glow => new Glow({ name: 'luz', uniforms: { ...G }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor });

/** A card, or a tube of `turns` by `rows` for whatever stands around a point. */
export function rayShape(turns = 0, rows = 0): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry(), p: number[] = [], idx: number[] = [];
  if (!turns) { p.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0); idx.push(0, 1, 2, 0, 2, 3); }
  else { for (let j = 0; j <= rows; j++) for (let i = 0; i <= turns; i++) p.push(i / turns, j / rows, 0); for (let j = 0; j < rows; j++) for (let i = 0; i < turns; i++) { const a = j * (turns + 1) + i; idx.push(a, a + 1, a + turns + 2, a, a + turns + 2, a + turns + 1); } }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(idx); return g;
}
export function rayMesh(g: BufferGeometry, m: Glow, order: number): Mesh { const o = new Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.matrixAutoUpdate = false; return o; }

/** A pool of them, written anew every frame. */
export class Rays {
  readonly mesh: Mesh; private readonly geo: InstancedBufferGeometry; private readonly all: InstancedBufferAttribute[]; private n = 0;
  constructor(m: Glow, private readonly max: number, order: number, turns = 0, rows = 0) {
    this.geo = rayShape(turns, rows); this.all = ['at', 'hue', 'arg'].map(k => { const a = new InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(DynamicDrawUsage); this.geo.setAttribute(k, a); return a; }); this.mesh = rayMesh(this.geo, m, order); this.mesh.visible = false; this.geo.instanceCount = 0;
  }
  begin(): void { this.n = 0; }
  put(kind: number, x: number, y: number, z: number, size: number, r: number, g: number, b: number, k: number, ax = 0, ay = 0, az = 0): void { if (this.n >= this.max) return; const i = this.n++, [at, hue, arg] = this.all; at.setXYZW(i, x, y, z, size); hue.setXYZW(i, r, g, b, k); arg.setXYZW(i, ax, ay, az, kind); }
  end(): void { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) for (const a of this.all) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); }
}
