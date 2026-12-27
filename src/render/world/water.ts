import { BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector4 } from 'three';
import { FLOORS } from '../../shared/world';
import { GLSL_SAFE, Glow } from '../core/glsl';
import { GLSL_COMMON, type Globals } from '../core/materials';
import { TAU, hash, lerp, smooth } from '../core/math';

export const WATER_Y = -1.93;
const RIPPLES = 10;

/** Shallow flood over the necropolis and the drowned plain around the hill, in one mesh. `deep` is 1 outside the walked floors. */
export class Water {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial; private readonly rip: Vector4[] = []; private next = 0;
  constructor(G: Globals, q: number) {
    const pos: number[] = [], deep: number[] = [], idx: number[] = [];
    const quad = (x0: number, x1: number, z0: number, z1: number, y: number, d: number): void => { const n = pos.length / 3; pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0); for (let i = 0; i < 4; i++) deep.push(d); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (const f of FLOORS) if (f.area === 'necropole' && f.y0 === f.y1) quad(f.x0 - 0.5, f.x1 + 0.5, f.z0 - (f.id === 'arena1' ? 0 : 0.0), f.z1, WATER_Y, 0);
    quad(-420, 420, -300, 260, -2.12, 1);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('deep', new BufferAttribute(new Float32Array(deep), 1)); g.setIndex(idx);
    for (let i = 0; i < RIPPLES; i++) this.rip.push(new Vector4(0, 0, -99, 0));
    this.mat = new Glow({
      name: 'agua', uniforms: { ...G, uRip: { value: this.rip } }, defines: { Q: q, RIPPLES }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */`attribute float deep; varying float vDeep; varying vec3 vWp; void main() { vDeep = deep; vWp = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying float vDeep; varying vec3 vWp; uniform vec4 uRip[ RIPPLES ]; uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorAt;
void main() {
  vec3 toCam = cameraPosition - vWp; float dist = max( length( toCam ), 0.01 ); vec3 V = toCam / dist; float t = uTime;
  vec4 n1 = noiseTex( vWp.xz * 0.16 + vec2( t * 0.013, t * 0.009 ) ), n2 = noiseTex( vWp.xz * 0.43 - vec2( t * 0.021, - t * 0.017 ) );
  float calm = 1.0 / ( 1.0 + dist * 0.045 );
  vec2 s = ( ( n1.rg - 0.5 ) * 0.09 + ( n2.gr - 0.5 ) * 0.11 ) * ( 0.35 + calm * 0.75 );
  float crest = 0.0;
  for ( int i = 0; i < RIPPLES; i ++ ) { vec4 r = uRip[ i ]; float a = t - r.z; if ( a > 2.4 || a < 0.0 ) continue; vec2 d = vWp.xz - r.xy; float l = length( d ), f = l - a * 1.7; float w = sin( f * 15.0 ) * exp( - f * f * 9.0 ) * exp( - a * 1.7 ) * r.w; s += d / max( l, 0.05 ) * w * 0.3; crest += w; }
  // height of the paving: broad swells of the ground plus the relief of the slabs themselves, so the flood fills the joints first
  float slab = texture( uDet, vec3( vec2( vWp.x, - vWp.z ) * 0.3333, 2.0 ) ).b, seen = ramp( 26.0, 6.0, dist );
  float bed = noiseTex( vWp.xz * 0.031 + 0.13 ).g * 0.7 + noiseTex( vWp.xz * 0.11 ).r * 0.3 + ( slab - 0.5 ) * 0.16 * seen;
  // the flood stands ankle deep nearly everywhere; worn slabs rise out of it like stepping stones
  float deep = mix( ramp( 0.6, 0.42, bed ), 1.0, vDeep ), wet = mix( ramp( 0.64, 0.6, bed ), 1.0, vDeep );
  vec3 N = unit( vec3( - s.x, 1.0, - s.y ) );
  float c = max( dot( N, V ), 0.0 ), F = 0.06 + 0.94 * power( share( 1.0 - c ), 3.4 );
  vec3 R = reflect( - V, N ); R.y = abs( R.y );
  // the ruins on the horizon are mirrored as a dark ragged band
  float az = turn( R.x, R.z ), jag = noiseTex( vec2( az * 0.9, 0.7 ) ).r * 0.16 + noiseTex( vec2( az * 3.1, 0.2 ) ).g * 0.07, open = 1.0;
  vec3 above = skyRad( R, 0.06 ), sky = above * mix( 0.42, 1.0, ramp( jag - 0.03, jag + 0.05, R.y ) );
  #if Q > 0
  if ( uMirrorAt.x > 0.5 && vDeep < 0.5 ) {
    vec4 mq = uMirrorMat * vec4( vWp + vec3( s.x, 0.0, s.y ) * 2.6, 1.0 ); vec2 mu = mq.xy / max( mq.w, 1e-4 ); vec4 mc = textureLod( uMirror, mu, 0.0 ) * 0.5 + textureLod( uMirror, mu + vec2( 0.0012, 0.005 ), 0.0 ) * 0.25 + textureLod( uMirror, mu - vec2( 0.0012, 0.005 ), 0.0 ) * 0.25;
    open = 1.0 - share( mc.a ); sky = above * open + sane( mc.rgb ) * 1.15;
  }
  #endif
  float g = max( dot( R, uMoonDir ), 0.0 ); sky += uMoonGlow * ( power( g, 420.0 ) * 13.0 + power( g, 60.0 ) * 0.6 ) * open;
  vec3 body = mix( uGnd * 0.42, uHor * 0.16, 0.35 ) * mix( 1.0, 0.62, deep );
  vec3 col = mix( body, sky, F ) + uMoonGlow * max( crest, 0.0 ) * 0.12;
  // a bright line of surface tension where the water touches stone
  float lip = ramp( 0.632, 0.61, bed ) * ramp( 0.57, 0.6, bed ) * ( 1.0 - vDeep ) * seen;
  col += ( uHor * 0.2 + uMoonGlow * 0.05 ) * lip;
  float al = max( mix( 0.5, 0.86, deep ), F ) * wet; al = mix( al, 0.97, vDeep );
  if ( wet < 0.01 ) discard;
  gl_FragColor = finish( vec4( sane( applyFog( col, vWp, cameraPosition ) ), share( al ) ) );
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 55; this.mesh.matrixAutoUpdate = false;
  }
  ripple(x: number, z: number, t: number, k: number): void { this.rip[this.next].set(x, z, t, k); this.next = (this.next + 1) % RIPPLES; }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

/** Sea of cloud under the belfry: stacked sheets for the floor of it, and swollen heads of cumulus standing around the terraces. One batch, drawn in the order it is filled. */
export class CloudSea {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial;
  constructor(G: Globals, layers: number, heads: number) {
    const at: number[][] = [], gap = (x: number, z: number): number => { let d = 1e9; for (const [x0, x1, z0, z1] of [[-18, 18, -320, -272], [16, 36, -308, -288], [-28, 28, -380, -322], [-22, 22, -392, -380]]) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))); return d; };
    // heads: upright cards sorted once from far to near, because the viewer never leaves the middle
    for (let i = 0; at.length < heads && i < heads * 6; i++) { const a = hash(i, 1, 61) * TAU, d = 44 + Math.pow(hash(i, 2, 61), 1.6) * 190, x = Math.cos(a) * d, z = -335 + Math.sin(a) * d, s = lerp(9, 34, smooth(40, 190, d)) * (0.75 + hash(i, 3, 61) * 0.6), q = gap(x, z); if (z > -262 || q < s * 0.8 + 3) continue; const top = lerp(8.5, 19, smooth(18, 150, q)) + (hash(i, 4, 61) - 0.4) * 5; at.push([x, top - s * 0.42, z, s, hash(i, 5, 61), d]); }
    at.sort((p, q) => q[5] - p[5]); at.unshift(...Array.from({ length: layers }, (_, l) => [0, 1.4 + (l / Math.max(1, layers - 1)) * 6.4, -555, 0, l / Math.max(1, layers - 1), 0]));
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('at', new InstancedBufferAttribute(new Float32Array(at.flatMap(p => p.slice(0, 4))), 4)); g.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(at.map(p => p[4])), 1)); g.instanceCount = at.length;
    this.mat = new Glow({
      name: 'nuvens', uniforms: { ...G }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */`${GLSL_SAFE}
attribute vec4 at; attribute float seed; varying vec2 vP; varying vec3 vWp, vS; uniform vec3 uMoonDir;
void main() { // vS: seed or height in the stack, how much it faces the moon sideways, 1 for a sheet
  vec2 to = unit( cameraPosition.xz - at.xz ); vec3 r = vec3( to.y, 0.0, - to.x ); vP = position.xy; vS = vec3( seed, dot( unit( uMoonDir.xz ), r.xz ), 0.0 ); vWp = at.xyz + r * position.x * at.w * 1.35 + vec3( 0.0, position.y * at.w * 0.62, 0.0 );
  if ( at.w < 0.5 ) { vWp = at.xyz + vec3( position.x * 460.0, 0.0, - position.y * 305.0 ); vS.z = 1.0; }
  gl_Position = projectionMatrix * viewMatrix * vec4( vWp, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec3 vWp, vS;
void main() {
  bool sheet = vS.z > 0.5; vec2 p = vP, q = sheet ? vWp.xz * 0.0105 + uTime * vec2( 0.0035, 0.00105 ) : p * vec2( 0.3, 0.16 ) + vec2( vS.x * 7.3 + uTime * 0.0009, vS.x * 3.1 );
  vec4 n = noiseTex( q ), m = noiseTex( q * 2.9 + 0.2 ), f = noiseTex( q * 8.3 ); vec2 gx = dFdx( q ), gy = dFdy( q ); float fw = max( dot( unit( vWp - cameraPosition ), uMoonDir ), 0.0 ), a, li, back;
  if ( sheet ) {
    float h = n.g * 0.62 + m.r * 0.28 + f.b * 0.1, L = vS.x, th = mix( 0.08, 0.56, L ), lit = clamp( ( n.g - noiseGrad( q + uMoonDir.xz * 0.0945, gx, gy ).g ) * 2.4 + ( m.r - 0.5 ) * 0.9 + 0.5, 0.0, 1.0 );
    a = ramp( th, th + 0.2, h ) * ramp( 5.0, 30.0, abs( vWp.x ) + max( 0.0, - vWp.z - 262.0 ) * 1.4 ) * ramp( - 250.0, - 264.0, vWp.z ) * ( 0.98 - 0.26 * L ); li = lit * ( 0.4 + 0.6 * L ); back = ip5( fw ) * 0.3 * lit;
  } else {
    float body = 1.0 - length( p * vec2( 1.0, p.y < 0.0 ? 0.85 : 1.1 ) ) + ( n.r - 0.5 ) * 0.7 + ( m.g - 0.5 ) * 0.42 + ( f.b - 0.5 ) * 0.14; a = ramp( 0.2, 0.34, body ) * ramp( - 0.95, - 0.2, p.y ) * ramp( 1.0, 0.8, abs( p.x ) ) * ramp( 12.0, 32.0, distance( vWp, cameraPosition ) );
    li = clamp( 0.12 + ramp( - 0.6, 0.8, p.y + ( m.r - 0.5 ) * 0.9 ) * 0.6 + vS.y * p.x * 0.35 + ( n.b - 0.5 ) * 0.6 + ( f.r - 0.5 ) * 0.25, 0.0, 1.0 ); back = ramp( 0.62, 0.22, body ) * ( 0.1 + 1.1 * ip7( fw ) );
  }
  if ( a < 0.01 ) discard;
  vec3 c = mix( mix( uZen, uHor, 0.62 ), mix( uHor * 1.25, uLow, 0.3 + 0.5 * fw * fw ), li ) + uMoonGlow * back;
  gl_FragColor = finish( vec4( sane( applyFog( c, vWp, cameraPosition ) ), share( a ) ) );
}`,
    });
    const o = this.mesh = new Mesh(g, this.mat); o.frustumCulled = false; o.renderOrder = 56; o.matrixAutoUpdate = false;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
