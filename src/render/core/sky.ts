import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector4 } from 'three';
import { GLSL_COMMON, type Globals } from './materials';

/** Full-screen triangle geometry shared by the sky and every post pass. */
export function fullTriangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}

export interface Sky { mesh: Mesh; /** cloud cover, star amount, moon size (radians), cloud speed */ params: Vector4; /** cloud banks on the horizon: strength, base height, swell */ bank: Vector4; dispose(): void }

/** Night sky drawn behind everything: gradient, stars, broken cloud lit by an oversized pitted moon. */
export function createSky(G: Globals, moonDir: { value: unknown }): Sky {
  const params = new Vector4(0.55, 0.6, 0.075, 1), bank = new Vector4();
  const mat = new ShaderMaterial({
    uniforms: { ...G, uSky: { value: params }, uBank: { value: bank }, uDisc: moonDir as { value: unknown } },
    depthWrite: false, depthTest: true, toneMapped: true,
    vertexShader: /* glsl */`varying vec3 vDir;
void main() { vec4 p = inverse( projectionMatrix ) * vec4( position.xy, 1.0, 1.0 ); vDir = ( vec4( p.xyz / p.w, 0.0 ) * viewMatrix ).xyz; gl_Position = vec4( position.xy, 1.0, 1.0 ); }`,
    fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec3 vDir; uniform vec4 uSky, uBank; uniform vec3 uDisc;
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
void main() {
  vec3 d = normalize( vDir );
  float m = max( dot( d, uDisc ), 0.0 );
  vec3 c = skyGrad( d );
  c += uMoonGlow * ( pow( m, 5.0 ) * 0.2 + pow( m, 24.0 ) * 0.16 + pow( m, 220.0 ) * 0.5 );
  // stars
  vec3 a = abs( d ); vec2 su = a.y > max( a.x, a.z ) ? d.xz / a.y : ( a.x > a.z ? d.zy / a.x : d.xy / a.z );
  vec2 cell = floor( su * 70.0 ), f = fract( su * 70.0 ) - 0.5; float s = h21( cell );
  float star = step( 0.965, s ) * smoothstep( 0.2, 0.0, length( f - ( vec2( h21( cell + 3.1 ), h21( cell + 7.7 ) ) - 0.5 ) * 0.6 ) ) * ( 0.6 + 0.4 * sin( uTime * 1.7 + s * 900.0 ) );
  c += vec3( 0.8, 0.9, 1.0 ) * star * uSky.y * smoothstep( 0.05, 0.4, d.y ) * ( s - 0.955 ) * 26.0;
  // moon
  vec3 mx = normalize( cross( uDisc, vec3( 0.0, 1.0, 0.0 ) ) ), my = cross( mx, uDisc );
  vec2 q = vec2( dot( d, mx ), dot( d, my ) ) / uSky.z; float r = length( q );
  float disc = smoothstep( 1.0, 0.975, r ) * step( 0.0, dot( d, uDisc ) );
  vec4 sea = noiseTex( q * 0.16 + 0.31 ), pit = noiseTex( q * 0.55 );
  float limb = sqrt( max( 0.0, 1.0 - r * r ) );
  vec3 face = vec3( 0.93, 0.97, 1.0 ) * mix( 0.62, 1.0, smoothstep( 0.35, 0.62, sea.g ) ) * ( 0.84 + 0.22 * smoothstep( 0.1, 0.5, pit.a ) ) * ( 0.55 + 0.45 * limb );
  c = mix( c, face * mix( vec3( 1.0 ), uMoonGlow, 0.75 * uBank.x ) * mix( 2.4, 3.1, uBank.x ), disc );
  // two drifting cloud decks
  float t = uTime * 0.0016 * uSky.w; vec2 cu = d.xz / ( abs( d.y ) + 0.16 );
  float n1 = noiseTex( cu * 0.05 + vec2( t, t * 0.4 ) ).g * 0.65 + noiseTex( cu * 0.13 - vec2( t * 1.7, 0.0 ) ).r * 0.35;
  float n2 = noiseTex( cu * vec2( 0.022, 0.05 ) + vec2( t * 0.6, 0.37 ) ).r * 0.6 + noiseTex( cu * vec2( 0.1, 0.19 ) + vec2( t, 0.1 ) ).b * 0.4;
  float cov = 1.0 - uSky.x, k1 = smoothstep( cov, cov + 0.32, n1 ), k2 = smoothstep( cov + 0.04, cov + 0.4, n2 );
  float fade = smoothstep( 0.0, 0.16, d.y );
  vec3 lit = uHor * 0.75 + uMoonGlow * ( 0.1 + pow( m, 7.0 ) * 1.25 );
  c = mix( c, lit * ( 0.62 + 0.4 * ( 1.0 - k1 ) + pow( m, 40.0 ) * 0.7 ), k1 * 0.86 * fade * ( 1.0 - disc * 0.45 ) );
  c = mix( c, lit * 0.95, k2 * 0.42 * fade * ( 1.0 - disc * 0.6 ) );
  c = mix( fogTint( d ), c, max( smoothstep( - 0.03, 0.1, d.y ), disc * uBank.x ) );
  // swollen banks of cloud, far to near, each edge lit from behind
  if ( uBank.x > 0.01 && d.y < 0.3 ) {
    float az = atan( d.x, - d.z ) * 0.15915494, low = smoothstep( 0.02, - 0.12, d.y );
    for ( int i = 0; i < 3; i ++ ) {
      float f = float( i ), n = 5.0 - f, dr = uTime * 0.0004 * ( 1.0 + f );
      vec4 a = noiseTex( vec2( az * n + dr, 0.17 + f * 0.31 ) ), b = noiseTex( vec2( az * n * 4.0 + dr * 2.0, d.y * ( 1.9 - f * 0.3 ) + f * 0.4 ) ), e = noiseTex( vec2( az * n * 11.0 + dr * 3.0, d.y * 6.0 + f * 0.2 ) );
      float h = uBank.y * ( 1.0 - f * 1.4 ) + uBank.z * ( a.g * a.g * ( 1.25 - f * 0.3 ) + ( b.r - 0.5 ) * 0.34 + ( e.r - 0.5 ) * 0.12 ) - f * 0.016, k = h - d.y;
      float al = smoothstep( 0.0, 0.007 + f * 0.003, k ) * uBank.x, rim = exp( - max( k, 0.0 ) / 0.013 ), puff = clamp( 0.5 + ( b.r - 0.5 ) * 1.5 + ( e.r - 0.5 ) * 0.8 - k * 2.4, 0.0, 1.0 );
      vec3 sh = mix( mix( uZen, uHor, 0.62 ), uLow, 0.12 + 0.2 * pow( m, 3.0 ) ), li = mix( uHor * 1.25, uLow, 0.35 + 0.5 * pow( m, 2.0 ) );
      c = mix( c, mix( sh, li, puff ) + uMoonGlow * rim * ( 0.12 + 1.3 * pow( m, 9.0 ) ), al );
    }
    c = mix( c, fogTint( d ), low * uBank.x );
  }
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(fullTriangle(), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 50; mesh.matrixAutoUpdate = false;
  return { mesh, params, bank, dispose() { mat.dispose(); mesh.geometry.dispose(); } };
}
