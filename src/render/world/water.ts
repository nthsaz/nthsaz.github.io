import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { FLOORS } from '../../shared/world';
import { GLSL_COMMON, type Globals } from '../core/materials';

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
    this.mat = new ShaderMaterial({
      uniforms: { ...G, uRip: { value: this.rip }, uLight: { value: new Vector3(1, 1, 1) } }, defines: { Q: q, RIPPLES }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */`attribute float deep; varying float vDeep; varying vec3 vWp; void main() { vDeep = deep; vWp = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying float vDeep; varying vec3 vWp; uniform vec4 uRip[ RIPPLES ]; uniform vec3 uLight;
void main() {
  vec3 toCam = cameraPosition - vWp; float dist = length( toCam ); vec3 V = toCam / dist; float t = uTime;
  vec4 n1 = noiseTex( vWp.xz * 0.16 + vec2( t * 0.013, t * 0.009 ) ), n2 = noiseTex( vWp.xz * 0.43 - vec2( t * 0.021, - t * 0.017 ) );
  float calm = 1.0 / ( 1.0 + dist * 0.045 );
  vec2 s = ( ( n1.rg - 0.5 ) * 0.09 + ( n2.gr - 0.5 ) * 0.11 ) * ( 0.35 + calm * 0.75 );
  float crest = 0.0;
  for ( int i = 0; i < RIPPLES; i ++ ) { vec4 r = uRip[ i ]; float a = t - r.z; if ( a > 2.4 || a < 0.0 ) continue; vec2 d = vWp.xz - r.xy; float l = length( d ), f = l - a * 1.7; float w = sin( f * 15.0 ) * exp( - f * f * 9.0 ) * exp( - a * 1.7 ) * r.w; s += d / max( l, 0.05 ) * w * 0.3; crest += w; }
  float bed = noiseTex( vWp.xz * 0.045 + 0.13 ).g * 0.7 + noiseTex( vWp.xz * 0.17 ).r * 0.3;
  float wet = mix( smoothstep( 0.70, 0.52, bed ), 1.0, vDeep );
  if ( wet < 0.01 ) discard;
  vec3 N = normalize( vec3( - s.x, 1.0, - s.y ) );
  float c = max( dot( N, V ), 0.0 ), F = 0.03 + 0.97 * pow( 1.0 - c, 5.0 );
  vec3 R = reflect( - V, N ); R.y = abs( R.y );
  // the ruins on the horizon are mirrored as a dark ragged band
  float jag = noiseTex( vec2( atan( R.x, R.z ) * 0.9, 0.7 ) ).r * 0.16 + noiseTex( vec2( atan( R.x, R.z ) * 3.1, 0.2 ) ).g * 0.07;
  vec3 sky = skyRad( R, 0.06 ) * mix( 0.42, 1.0, smoothstep( jag - 0.03, jag + 0.05, R.y ) );
  float g = max( dot( R, uMoonDir ), 0.0 ); sky += uMoonGlow * ( pow( g, 420.0 ) * 26.0 + pow( g, 60.0 ) * 1.3 );
  vec3 body = mix( uGnd * 0.6, uHor * 0.18, 0.4 );
  vec3 col = mix( body, sky, F ) + uMoonGlow * max( crest, 0.0 ) * 0.12;
  float rim = smoothstep( 0.0, 0.25, wet ) * ( 1.0 - smoothstep( 0.25, 0.6, wet ) ) * ( 1.0 - vDeep );
  col += uHor * rim * 0.12;
  float al = mix( mix( 0.36, 0.96, F ), 0.97, vDeep ) * wet;
  col = applyFog( col, vWp, cameraPosition );
  gl_FragColor = vec4( col, al );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 55; this.mesh.matrixAutoUpdate = false;
  }
  ripple(x: number, z: number, t: number, k: number): void { this.rip[this.next].set(x, z, t, k); this.next = (this.next + 1) % RIPPLES; }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

/** Sea of cloud under the belfry: stacked sheets, each a little higher and thinner. */
export class CloudSea {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial;
  constructor(G: Globals, layers: number) {
    const pos: number[] = [], lay: number[] = [], idx: number[] = [];
    for (let l = 0; l < layers; l++) { const n = pos.length / 3, y = 1.2 + (l / Math.max(1, layers - 1)) * 5.2; for (const [x, z] of [[-460, -254], [460, -254], [460, -860], [-460, -860]]) { pos.push(x, y, z); lay.push(l / Math.max(1, layers - 1)); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('lay', new BufferAttribute(new Float32Array(lay), 1)); g.setIndex(idx);
    this.mat = new ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */`attribute float lay; varying float vL; varying vec3 vWp; void main() { vL = lay; vWp = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying float vL; varying vec3 vWp;
float puff( vec2 p ) { float t = uTime * 0.0045; return noiseTex( p * 0.0105 + vec2( t, t * 0.3 ) ).g * 0.62 + noiseTex( p * 0.031 - vec2( t * 1.4, t ) ).r * 0.28 + noiseTex( p * 0.09 + vec2( t * 2.0, 0.0 ) ).b * 0.1; }
void main() {
  float n = puff( vWp.xz ), th = mix( 0.12, 0.6, vL ), a = smoothstep( th, th + 0.2, n );
  a *= smoothstep( - 254.0, - 282.0, vWp.z ); if ( a < 0.01 ) discard;
  float lit = clamp( ( n - puff( vWp.xz + uMoonDir.xz * 9.0 ) ) * 3.2 + 0.5, 0.0, 1.0 );
  vec3 d = normalize( vWp - cameraPosition ); float m = max( dot( d, uMoonDir ), 0.0 );
  vec3 c = mix( mix( uZen, uHor, 0.35 ) * 0.75, uHor * 0.85 + uMoonGlow * 0.42, lit * ( 0.35 + 0.65 * vL ) ) + uMoonGlow * pow( m, 6.0 ) * 0.35;
  c = applyFog( c, vWp, cameraPosition );
  gl_FragColor = vec4( c, a * mix( 0.98, 0.7, vL ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 56; this.mesh.matrixAutoUpdate = false;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
