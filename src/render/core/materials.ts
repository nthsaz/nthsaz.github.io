import { Color, FrontSide, type IUniform, Matrix4, MeshStandardMaterial, type Texture, Vector2, Vector3, Vector4 } from 'three';
import { ShaderChunk } from 'three';
import type { Quality } from '../api';
import { GLSL_SAFE } from './glsl';

/** Uniforms shared by reference between every material, so one write updates the whole scene. */
export interface Globals {
  [k: string]: IUniform;
  uDet: IUniform<Texture | null>; uTime: IUniform<number>;
  /** direction towards the moon, and its halo colour in sky, fog and reflections */
  uMoonDir: IUniform<Vector3>; uMoonGlow: IUniform<Color>;
  uZen: IUniform<Color>; uHor: IUniform<Color>; uGnd: IUniform<Color>;
  /** low warm band that only shows in reflections; gives bronze and steel a second tone */
  uWarm: IUniform<Color>;
  /** density, base height, height falloff, max opacity */
  uFog: IUniform<Vector4>; uFogNear: IUniform<number>;
  uAmb: IUniform<number>;
  /** glow lying on the horizon, strongest under the moon; band = height, share on the far side, zenith reach, strength */
  uLow: IUniform<Color>; uBand: IUniform<Vector4>;
  /** soft light from the viewer's upper left that only falls on bodies and what they hold */
  uFill: IUniform<Color>;
  /** what the camera looks at, and how wide a view of it is kept clear of masonry */
  uFocus: IUniform<Vector4>;
  /** xz direction * strength, gust phase */
  uWind: IUniform<Vector4>;
  /** planar reflection: picture, world to picture, and (in use, height of the surface) */
  uFoot: IUniform<Vector4>;
  uMirror: IUniform<Texture | null>; uMirrorMat: IUniform<Matrix4>; uMirrorAt: IUniform<Vector2>;
}
export const createGlobals = (det: Texture | null): Globals => ({
  uDet: { value: det }, uTime: { value: 0 },
  uMoonDir: { value: new Vector3(-0.5, 0.6, -0.6).normalize() }, uMoonGlow: { value: new Color(0x9fc4dd) },
  uZen: { value: new Color(0x1b3550) }, uHor: { value: new Color(0x5d8296) }, uGnd: { value: new Color(0x1c2a30) }, uWarm: { value: new Color(0x40250f) },
  uFog: { value: new Vector4(0.012, 0, 0.12, 0.96) }, uFogNear: { value: 0.1 }, uAmb: { value: 1 },
  uWind: { value: new Vector4(0.6, 0.35, 1, 0) },
  uLow: { value: new Color(0x9fb8b4) }, uBand: { value: new Vector4(0.08, 0.4, 0.7, 0.3) }, uFill: { value: new Color(0.6, 0.6, 0.6) }, uFocus: { value: new Vector4(0, -99, 0, 0.7) },
  uFoot: { value: new Vector4(0, -99, 0, 0) }, uMirror: { value: null }, uMirrorMat: { value: new Matrix4() }, uMirrorAt: { value: new Vector2() },
});

/** Sky, fog and detail-texture functions used by every shader in the game. */
export const GLSL_COMMON = /* glsl */`${GLSL_SAFE}
uniform highp sampler2DArray uDet;
uniform float uTime, uFogNear, uAmb;
uniform vec3 uMoonDir, uMoonGlow, uZen, uHor, uGnd, uWarm, uLow;
uniform vec4 uFog, uWind, uBand;
vec4 noiseTex( vec2 p ) { return texture( uDet, vec3( p, 15.0 ) ); }
/** For reads inside a branch that differs per pixel, where automatic mip levels are undefined. */
vec4 noiseLod( vec2 p, float l ) { return textureLod( uDet, vec3( p, 15.0 ), l ); }
vec3 skyGrad( vec3 d ) {
  float y = max( d.y, 0.0 ), a = 0.5 + 0.5 * dot( d.xz, uMoonDir.xz ) / max( 0.02, length( d.xz ) * length( uMoonDir.xz ) );
  return mix( mix( uHor, uZen, ramp( 0.0, uBand.z, y ) ), uLow, uBand.w * exp( - y / uBand.x ) * mix( uBand.y, 1.0, a * a * a ) );
}
vec3 skyRad( vec3 d, float r ) {
  float w = mix( 0.05, 0.85, r ), y = d.y;
  vec3 c = mix( uHor, uZen, ramp( - w * 0.35, 0.5 + w, y ) );
  c = mix( c, uLow, uBand.w * ( 1.0 - r ) * exp( - abs( y ) / ( uBand.x + r * 0.45 ) ) * clamp( 0.45 + 0.55 * dot( d.xz, uMoonDir.xz ), 0.0, 1.0 ) );
  c = mix( uGnd, c, ramp( - 0.1 - w, 0.03 + w * 0.4, y ) );
  float m = max( dot( d, uMoonDir ), 0.0 );
  c += uMoonGlow * ( power( m, mix( 160.0, 2.5, sqrt( max( 0.0, r ) ) ) ) * mix( 2.6, 0.3, r ) + power( m, 6.0 ) * 0.16 * ( 1.0 - r ) );
  return c;
}
vec3 fogTint( vec3 d ) {
  float m = max( dot( d, uMoonDir ), 0.0 );
  return skyGrad( d ) + uMoonGlow * ( power( m, 5.0 ) * 0.2 + power( m, 24.0 ) * 0.16 );
}
float fogAmount( vec3 wp, vec3 cam ) {
  vec3 v = wp - cam; float d = length( v ), k = uFog.z, y0 = clamp( ( cam.y - uFog.y ) * k, - 1.0, 12.0 ), dy = clamp( v.y * k, - 8.0, 40.0 );
  float h = exp( - y0 ) * ( abs( dy ) > 0.002 ? ( 1.0 - exp( - dy ) ) / dy : 1.0 );
  float od = max( 0.0, uFog.x * d * min( h, 3.0 ) - uFogNear );
  return ( 1.0 - exp( - od ) ) * uFog.w;
}
vec3 applyFog( vec3 c, vec3 wp, vec3 cam ) { return mix( c, fogTint( unit( wp - cam ) ), fogAmount( wp, cam ) ); }
`;

/** Per layer: tiles per metre, normal strength, colour contrast, roughness swing. A uniform array and never a constant one: some phone drivers wreck the whole vertex stage when a constant array is indexed by a variable. */
const LAYERS = [
  [2, 0.35, 0.55, 0.3], [0.5, 1, 1, 0.8], [0.3333, 1, 1, 0.9], [0.6667, 1, 0.9, 0.5], [1, 0.8, 1, 0.6], [2, 0.55, 0.95, 0.9], [2, 0.55, 0.7, 0.3], [1.3333, 0.9, 1, 0.5],
  [0.2778, 0.7, 1, 1], [4, 0.5, 0.9, 0.7], [3, 1, 1, 0.4], [0.45, 1, 1, 0.8], [0.8333, 1, 1, 0.4], [2, 0.35, 0.8, 0.9], [0.6, 0.9, 1, 0.4], [1, 0, 0, 0],
].map(v => new Vector4(...v));
const BEND = /* glsl */`
vec3 bendNormal( vec3 N, vec3 eye, vec2 uv, vec3 t ) {
  vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv );
  vec3 a = cross( q1, N ), b = cross( N, q0 );
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float det = max( dot( T, T ), dot( B, B ) ), s = det > 1e-20 ? inversesqrt( det ) : 0.0;
  return unit( T * ( t.x * s ) + B * ( t.y * s ) + N * t.z );
}
`;

/** Old leaded glass: a border of squares, medallions on the axis, pale lozenges between them, and whole pieces gone. A half width above 3.9 m draws a rose instead. */
const GLASS_GLSL = /* glsl */`
float cellHash( vec2 c ) { return fract( sin( dot( c, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
vec3 jewel( float h ) { return h < 0.3 ? vec3( 0.05, 0.12, 0.4 ) : h < 0.52 ? vec3( 0.36, 0.045, 0.08 ) : h < 0.7 ? vec3( 0.05, 0.24, 0.25 ) : h < 0.88 ? vec3( 0.52, 0.3, 0.09 ) : vec3( 0.2, 0.07, 0.31 ); }
vec3 leaded( vec2 p, float px, float hw, vec2 seed, out float lead, out bool gone ) {
  vec2 cell; float gap; vec3 hue; float sd = seed.x * 7.3 + seed.y * 3.7;
  if ( hw > 3.9 ) {
    float r = length( p ), a = turn( p.y, p.x ) - 0.13; float k = r < 2.35 ? 1.0 : r < 3.05 ? 2.0 : r < 5.05 ? 3.0 : 4.0, r0 = k < 1.5 ? 1.25 : k < 2.5 ? 2.35 : k < 3.5 ? 3.05 : 5.05, rr = k < 1.5 ? 2.35 : k < 2.5 ? 3.05 : k < 3.5 ? 5.05 : 5.7, n = k < 1.5 ? 12.0 : k < 2.5 ? 24.0 : k < 3.5 ? 12.0 : 48.0;
    float s = a * n / 6.28318 + n, f = fract( s ); cell = vec2( mod( floor( s ), n ), k * 9.0 ); gap = min( min( f, 1.0 - f ) * 6.28318 * r / n, min( r - r0, rr - r ) );
    hue = k < 1.5 ? jewel( mod( cell.x, 2.0 ) * 0.4 + 0.05 ) : k < 2.5 ? jewel( mod( cell.x, 2.0 ) * 0.55 + 0.2 ) : k < 3.5 ? jewel( 0.1 ) : jewel( mod( cell.x, 2.0 ) * 0.7 + 0.1 );
    if ( k > 2.5 && k < 3.5 ) { float an = ( floor( s ) - n + 0.5 ) * 6.28318 / n + 0.13; vec2 q = p - vec2( cos( an ), sin( an ) ) * 4.1; float d = length( q );
      if ( d < 0.9 ) { float t = turn( q.y, q.x ) * 0.95493 + 3.0, g = fract( t ); if ( d < 0.36 ) { cell += vec2( 31.0, 5.0 ); gap = 0.36 - d; hue = jewel( 0.8 ); } else { cell += vec2( 40.0 + floor( t ), 7.0 ); gap = min( min( d - 0.36, 0.9 - d ), min( g, 1.0 - g ) * d * 1.047 ); hue = jewel( mod( floor( t ), 2.0 ) * 0.32 + 0.1 ); } } else gap = min( gap, d - 0.9 ); }
  } else {
    float b = min( 0.2, hw * 0.3 ), e = hw - abs( p.x );
    if ( e < b ) { float v = p.y / 0.27, f = fract( v ); cell = vec2( sign( p.x ) * 60.0, floor( v ) ); gap = min( min( f, 1.0 - f ) * 0.27, b - e ); hue = jewel( mod( cell.y, 2.0 ) * 0.4 + 0.08 ); }
    else { float mr = ( hw - b ) * 0.96, st = mr * 2.0 + 0.55, my = ( floor( p.y / st ) + 0.5 ) * st; vec2 m = vec2( p.x, p.y - my ); float r = length( m );
      if ( r < mr ) { float a = turn( m.y, m.x ) * 1.27324 + 4.0, f = fract( a ); if ( r > mr * 0.42 ) { cell = vec2( floor( a ) + 20.0, my ); gap = min( min( mr - r, r - mr * 0.42 ), min( f, 1.0 - f ) * r * 0.785 ); hue = jewel( mod( floor( a ), 2.0 ) * 0.35 + 0.1 ); } else { cell = vec2( 77.0, my ); gap = mr * 0.42 - r; hue = jewel( 0.8 ); } }
      else { vec2 q = vec2( p.x + p.y * 0.62, p.x - p.y * 0.62 ) / 0.29, f = fract( q ); cell = floor( q ); gap = min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) * 0.24; gap = min( gap, r - mr ); hue = mix( vec3( 0.07, 0.15, 0.19 ), vec3( 0.09, 0.12, 0.27 ), cellHash( cell + 3.0 ) ); } }
  }
  lead = ramp( 0.03 + px * 0.5, 0.016 - px * 0.1, gap );
  float lost = noiseLod( cell * 0.061 + sd, 0.0 ).g * 0.75 + cellHash( cell + sd ) * 0.25; gone = lost > 0.55 && ( lead < 0.5 || lost > 0.6 );
  return hue * ( 0.55 + 0.7 * cellHash( cell + 11.0 + sd ) ) * ( 0.8 + 0.4 * noiseLod( p * 0.9 + sd, 1.0 ).r );
}
`;

export type UberKind = 'world' | 'actor' | 'item' | 'ghost';
export interface UberUniforms {
  [k: string]: IUniform;
  /** rgb strength, power */
  uRim: IUniform<Vector4>; uFlash: IUniform<Vector4>;
  /** amount 0..1, edge brightness, model height, how far it has faded into the distance */
  uDissolve: IUniform<Vector4>; uDissolveCol: IUniform<Color>;
  /** multiplies baked glow; colour override weight in uGlowCol alpha-less mix */
  uGlow: IUniform<number>;
  /** rgb and strength of the travelling upgrade sheen */
  uSheen: IUniform<Vector4>;
  /** wetness, moss amount, dust, unused */
  uAge: IUniform<Vector4>; uMoss: IUniform<Color>;
  /** how much of the fill light this body takes */
  uKey: IUniform<number>;
}
export type UberMaterial = MeshStandardMaterial & { u: UberUniforms };

export function createUber(G: Globals, kind: UberKind, q: Quality): UberMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: FrontSide }) as UberMaterial;
  const u: UberUniforms = {
    uRim: { value: new Vector4(0.35, 0.5, 0.6, 3) }, uFlash: { value: new Vector4(1, 0.9, 0.8, 0) },
    uDissolve: { value: new Vector4(0, 6, 2, 0) }, uDissolveCol: { value: new Color(0xffb866) }, uGlow: { value: 1 },
    uSheen: { value: new Vector4(1, 0.7, 0.4, 0) }, uAge: { value: new Vector4(0.4, 0.4, 0, 0) }, uMoss: { value: new Color(0x3c4a2c) }, uKey: { value: 1 },
  };
  m.u = u;
  setUberQuality(m, kind, q);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, G, u, { uLayer: { value: LAYERS } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aTint; attribute vec4 aSurf;
varying vec4 vTint; varying vec4 vSurf; varying vec4 vLayer; varying vec2 vTuv; varying vec3 vWp;
uniform vec4 uLayer[16];
#ifndef K_WORLD
varying vec3 vBind;
#endif
#ifdef K_SWAY
uniform vec4 uWind, uFoot; uniform float uTime;
${GLSL_SAFE}
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#if defined( K_SWAY ) && defined( USE_INSTANCING )
{ // stems lean with travelling gusts and part around the wanderer
  mat3 im = mat3( instanceMatrix ); vec2 root = instanceMatrix[3].xz, off = root - uFoot.xz; float h = position.y * length( im[1] ), b = min( h * h * 2.4, h * 0.55 ), od = length( off );
  float g = sin( dot( root, uWind.xy ) * 0.42 - uTime * 1.35 ) * 0.5 + sin( dot( root, vec2( 0.83, - 0.61 ) ) - uTime * 2.3 ) * 0.22;
  vec3 w = vec3( uWind.x, 0.0, uWind.y ) * ( 0.32 + g * 0.55 ) * uWind.z * b + vec3( off.x, - 0.35 * od, off.y ) / max( od, 0.08 ) * ramp( 0.62, 0.12, od ) * ramp( 1.2, 0.0, abs( uFoot.y - instanceMatrix[3].y ) ) * b * 3.4;
  transformed += transpose( im ) * w / dot( im[1], im[1] ); }
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vTint = vec4( pow( max( vec3( 1e-6 ), aTint.rgb ), vec3( 2.2 ) ), aTint.a ); vSurf = aSurf; vTuv = uv; vLayer = uLayer[ int( clamp( aSurf.x * 15.9375 + 0.01, 0.0, 15.0 ) ) ];
#ifndef K_WORLD
vBind = position;
#endif
{ vec4 wp4 = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
wp4 = instanceMatrix * wp4;
#endif
vWp = ( modelMatrix * wp4 ).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${GLSL_COMMON}
${BEND}
${kind === 'world' ? GLASS_GLSL : ''}
varying vec4 vTint; varying vec4 vSurf; varying vec4 vLayer; varying vec2 vTuv; varying vec3 vWp;
#if defined( K_WORLD ) && Q > 0
uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorAt;
#endif
uniform vec4 uRim, uFlash, uDissolve, uSheen, uAge, uFocus; uniform vec3 uDissolveCol, uMoss, uFill; uniform float uGlow, uKey;
#ifndef K_WORLD
varying vec3 vBind;
#endif`)
      .replace('#include <map_fragment>', /* glsl */`
// everything that needs automatic mip levels or derivatives is read here, before any branch, and nothing is discarded until the end
bool gone = false; int lay = int( clamp( vSurf.x * 15.9375 + 0.01, 0.0, 15.0 ) ); vec4 lp = vLayer; vec2 duv = vTuv * lp.x;
vec4 det = texture( uDet, vec3( duv, float( lay ) ) );
vec3 alb = vTint.rgb * mix( 1.0, det.b * 2.1, lp.z );
float rough = clamp( vSurf.y + ( det.a - 0.5 ) * lp.w, 0.05, 1.0 ), metal = clamp( vSurf.z, 0.0, 1.0 ), cav = mix( 1.0, ramp( 0.1, 0.5, det.b ), 0.5 );
vec3 tn = vec3( ( det.rg * 2.0 - 1.0 ) * lp.y, 1.0 );
#ifdef K_WORLD
vec3 glassLight = vec3( 0.0 ); vec4 mac = noiseTex( vWp.xz * 0.037 + vWp.y * 0.021 );
#if Q > 0
vec4 mic = noiseTex( vWp.xz * 0.21 + vWp.yy * vec2( 0.17, 0.13 ) );
#else
vec4 mic = mac.barg;
#endif
float run = noiseTex( vec2( ( vWp.x + vWp.z ) * 0.33, vWp.y * 0.045 ) ).r, tpx = fwidth( vTuv.x ) + fwidth( vTuv.y );
vec3 gn = unit( cross( dFdx( vWp ), dFdy( vWp ) ) ); if ( dot( gn, vWp - cameraPosition ) > 0.0 ) gn = - gn;
{ // masonry between the viewer and the wanderer, or against the lens, is screened away; floors and steps never are
  vec3 ca = vWp - cameraPosition, fa = uFocus.xyz - cameraPosition; float s = dot( ca, fa ) / max( dot( fa, fa ), 1e-4 );
  float keep = min( ramp( 0.4, 1.15, length( ca ) ), mix( 1.0, ramp( uFocus.w * 0.4, uFocus.w, length( ca - fa * clamp( s, 0.0, 1.0 ) ) ), ramp( 0.95, 0.82, s ) ) );
  keep = max( keep, step( vWp.y, uFocus.y - 1.05 ) );
  gone = keep < 0.999 && fract( vSurf.x * 15.9375 + 0.01 ) < 0.8 && keep < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
}
if ( lay == 15 ) {
  float lead; bool lost; vec3 hue = leaded( vTuv, tpx, vSurf.y * 4.0, vTint.rg, lead, lost ); gone = gone || lost;
  vec3 vd = unit( vWp - cameraPosition ); float m = max( dot( vd, uMoonDir ), 0.0 );
  glassLight = hue * ( skyRad( vd, 0.1 ) * 1.5 + uMoonGlow * ( 0.1 + 1.5 * m * m * m ) ) * ( 1.0 - lead );
  alb = mix( hue * 0.05, vec3( 0.03 ), lead ); rough = mix( 0.16, 0.6, lead ); metal = 0.0; cav = 1.0;
}
#ifdef K_SWAY
alb *= 0.62 + mac.g * 0.8;
#else
else {
  float up = ramp( 0.35, 0.9, gn.y );
  alb *= 0.72 + mac.g * 0.56;
  float moss = uAge.y * ramp( 0.42, 0.75, mac.r * 0.6 + mic.g * 0.45 + ( 0.5 - det.b ) * 0.7 + up * 0.16 ) * ( 1.0 - metal );
  alb = mix( alb, uMoss * ( 0.55 + mic.b * 0.9 ), moss * 0.85 ); rough = mix( rough, 0.92, moss );
  float streak = ramp( 0.55, 0.9, run ) * ( 1.0 - up );
  alb *= 1.0 - streak * 0.42;
  float wet = uAge.x * ( up * ramp( 0.4, 0.72, mac.b * 0.55 + mic.r * 0.35 + ( 0.45 - det.b ) * 0.9 ) + ( 1.0 - up ) * 0.25 + streak * 0.3 ) * ( 1.0 - moss * 0.6 ) * ( lay == 14 ? 0.22 : 1.0 );
  alb *= 1.0 - wet * 0.5; rough = mix( rough, 0.13, clamp( wet, 0.0, 0.92 ) ); tn.xy *= 1.0 - clamp( wet * 1.1, 0.0, 0.8 ) * up;
}
#endif
#endif
diffuseColor.rgb = clamp( alb, 0.0, 1.0 );
#ifdef K_ACTOR
float dis = 0.0;
// a body right against the lens thins out instead of filling the picture, and so does one at the edge of sight
gone = min( ramp( 0.45, 1.05, distance( vWp, cameraPosition ) ), 1.0 - uDissolve.w ) < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 0.999;
if ( uDissolve.x > 0.0 ) {
  float dn = noiseTex( vBind.xy * 1.7 + vBind.z * 0.9 ).b * 0.62 + noiseTex( vBind.zy * 0.7 ).r * 0.38;
  float dv = dn * 0.55 + ( vBind.y / max( uDissolve.z, 0.1 ) ) * 0.45 - uDissolve.x * 1.12 + 0.06;
  gone = gone || dv < 0.0; dis = ramp( 0.09, 0.0, dv );
}
#endif`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
#ifdef K_SWAY
normal = unit( vNormal );
#endif`)
      .replace('#include <normal_fragment_maps>', `normal = bendNormal( normal, - vViewPosition, duv, tn );
#if Q > 0
{ vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); float wl = dot( dx, dx ) + dot( dy, dy );
  float curv = - ( dot( dFdx( nonPerturbedNormal ), dx ) + dot( dFdy( nonPerturbedNormal ), dy ) ) / max( wl, 1e-8 );
  float wear = ramp( 14.0, 60.0, curv ) * ramp( 0.0009, 0.00002, wl ) * ramp( 0.3, 0.6, det.b + 0.12 );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.035, wear * 0.8 ); roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.72, wear ); }
#endif`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance = vTint.rgb * ( vSurf.w * uGlow * 7.0 );
#ifdef K_WORLD
totalEmissiveRadiance += glassLight;
#endif`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#ifndef K_WORLD
{ IncidentLight fl; fl.color = uFill * uKey; fl.direction = vec3( - 0.5, 0.48, 0.721 ); fl.visible = true; RE_Direct( fl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
#endif`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
{ vec3 wn = unit( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );
  irradiance += skyRad( wn, 1.0 ) * PI * uAmb;
  float rr = clamp( material.roughness, 0.0, 1.0 ); vec3 rv = unit( ( vec4( mix( reflect( - geometryViewDir, geometryNormal ), geometryNormal, rr * rr ), 0.0 ) * viewMatrix ).xyz );
  vec3 env = skyRad( rv, rr );
  // ruins ring the horizon and the sky is brighter on the moon's side: gives polished metal dark and light bands
  float lit = dot( rv, unit( uMoonDir + vec3( 0.0, 0.25, 0.0 ) ) ), jag = noiseTex( vec2( turn( rv.x, rv.z ) * 0.32, 0.3 ) ).r * 0.3;
  env *= mix( mix( 0.34, 1.0, ramp( - 0.05 - rr * 0.4, 0.12 + rr * 0.5, abs( rv.y - 0.02 ) - jag * ( 1.0 - rr ) ) ), 1.0, rr * 0.8 );
  env *= mix( 0.42, 2.1, ramp( - 0.55, 0.95, lit ) );
#if defined( K_WORLD ) && Q > 0
  if ( uMirrorAt.x > 0.5 && lay == 8 && abs( vWp.y - uMirrorAt.y ) < 0.05 && wn.y > 0.7 ) { // polished marble keeps a soft picture of the ruins
    vec4 mq = uMirrorMat * vec4( vWp + vec3( wn.x, 0.0, wn.z ) * 0.9, 1.0 ); vec2 mu = mq.xy / max( mq.w, 1e-4 ); vec4 mc = vec4( 0.0 ); float mw = 0.0025 + 0.004 * rr;
    for ( int i = 0; i < 5; i ++ ) mc += textureLod( uMirror, mu + vec2( float( i & 1 ) - 0.5, float( i ) - 2.0 ) * mw, 0.0 );
    mc *= 0.2; env = mix( env, env * ( 1.0 - share( mc.a ) ) + sane( mc.rgb ) * 1.6, ramp( 0.85, 0.3, rr ) );
  }
#endif
  float band = ( rv.y + 0.18 ) / ( 0.1 + rr * 0.5 );
  env += uWarm * exp( - band * band ) * ( 1.0 - rr * 0.6 );
  radiance += env * uAmb; }`)
      .replace('#include <aomap_fragment>', `float bao = vTint.a * cav;
reflectedLight.indirectDiffuse *= bao; reflectedLight.indirectSpecular *= mix( bao * bao, bao, metalnessFactor * 0.5 );
reflectedLight.directDiffuse *= mix( 0.5, 1.0, ramp( 0.0, 0.7, vTint.a ) ); reflectedLight.directSpecular *= ramp( 0.1, 0.8, vTint.a );
{ vec3 ds = sane( reflectedLight.directSpecular ); reflectedLight.directSpecular = ds / ( 1.0 + max( ds.r, max( ds.g, ds.b ) ) * KNEE ); }`)
      .replace('#include <opaque_fragment>', `
#ifndef K_WORLD
{ float fr = share( 1.0 - abs( dot( normal, geometryViewDir ) ) );
  vec3 wn2 = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
  float side = 0.4 + 0.6 * saturate( dot( wn2, unit( uMoonDir + vec3( 0.0, 0.7, 0.0 ) ) ) * 0.8 + 0.2 );
  outgoingLight += uRim.rgb * power( fr, uRim.w ) * side * ( 0.3 + 0.7 * vTint.a ) * ( 0.45 + min( 1.0, dot( diffuseColor.rgb, vec3( 1.6 ) ) ) );
  if ( uSheen.w > 0.0 ) { float sw = noiseTex( vec2( vBind.y * 0.9 - uTime * 0.22, vBind.x * 1.5 + vBind.z ) ).r; outgoingLight += uSheen.rgb * uSheen.w * ( ramp( 0.56, 0.86, sw ) * ( 0.35 + 0.65 * metalnessFactor ) + power( fr, 2.5 ) * 0.5 ) * ( 0.3 + metalnessFactor ); }
}
#ifndef K_WORLD
if ( uFlash.w > 0.0 ) { float ff = share( 1.0 - abs( dot( normal, geometryViewDir ) ) ); outgoingLight += uFlash.rgb * uFlash.w * ( 0.1 + 1.3 * ff * ff ); }
#endif
#ifdef K_ACTOR
outgoingLight += uDissolveCol * ( dis * uDissolve.y );
#endif
#ifdef K_GHOST
{ // an echo: hollow light that runs upwards, dense only at the silhouette
  float gf = share( 1.0 - abs( dot( normal, geometryViewDir ) ) );
  float run = noiseTex( vec2( ( vBind.x + vBind.z ) * 0.9, vBind.y * 0.7 - uTime * 0.23 ) ).g, fine = noiseTex( vec2( vBind.x - vBind.z, vBind.y * 1.6 - uTime * 0.5 ) * 1.3 ).r;
  float lum = dot( diffuseColor.rgb, vec3( 0.6, 1.0, 0.6 ) );
  outgoingLight = uRim.rgb * ( 0.16 + lum * 0.5 + gf * gf * 1.5 + ramp( 0.5, 0.78, run ) * 0.55 + ramp( 0.6, 0.85, fine ) * 0.3 ) + uDissolveCol * dis * uDissolve.y;
  diffuseColor.a = share( 0.34 + power( gf, 1.5 ) * 0.62 + ramp( 0.52, 0.8, run ) * 0.25 + dis );
}
#endif
#endif
outgoingLight = sane( applyFog( outgoingLight, vWp, cameraPosition ) );
if ( gone ) discard;
#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '');
    sh.fragmentShader = noTable(cheapShadow(sh.fragmentShader));
  };
  m.customProgramCacheKey = () => `uber:${kind}:${m.defines?.Q ?? 0}:${m.defines && 'K_SWAY' in m.defines ? 1 : 0}`;
  return m;
}
/** `Material.clone` forgets the defines and the hooks. */
export function cloneUber(m: UberMaterial): UberMaterial {
  const c = m.clone() as UberMaterial; c.u = m.u; c.defines = { ...m.defines }; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; return c;
}
export function setUberQuality(m: MeshStandardMaterial, kind: UberKind, q: Quality): void {
  m.defines = { STANDARD: '', Q: q === 'baixa' ? 0 : q === 'media' ? 1 : 2, [kind === 'world' ? 'K_WORLD' : 'K_ITEM']: '', KNEE: kind === 'world' ? '0.5' : '0.12' };
  if (kind === 'actor' || kind === 'ghost') m.defines.K_ACTOR = '';
  if (kind === 'ghost') { m.defines.K_GHOST = ''; m.transparent = true; }
  m.needsUpdate = true;
}
/** Karis' curve for the split-sum terms of GGX, in place of the RG16F lookup three samples for every light. Some phones cannot filter that format, and the lighting divides by it. */
const DFG = /* glsl */`
vec2 dfgFit( float r, float nv ) {
  vec4 k = r * vec4( - 1.0, - 0.0275, - 0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, - 0.04 ); float a = min( k.x * k.x, exp2( - 9.28 * nv ) ) * k.x + k.y;
  return clamp( vec2( - 1.04, 1.04 ) * a + k.zw, vec2( 0.05, 0.0 ), vec2( 1.0 ) );
}
`;
const swap = (chunk: string, from: string, to: string): string => { if (!chunk.includes(from)) throw new Error('three changed its lighting code: ' + from); return chunk.split(from).join(to); };
let lights: [string, string] | null = null;
const noTable = (frag: string): string => {
  lights ??= [swap(swap(ShaderChunk.lights_physical_pars_fragment, 'uniform sampler2D dfgLUT;', DFG), 'textureLod( dfgLUT, vec2( roughness, dotNV ), 0.0 ).rg', 'dfgFit( roughness, dotNV )'), swap(ShaderChunk.lights_fragment_begin, 'textureLod( dfgLUT, vec2( material.roughness, dotNVms ), 0.0 ).rg', 'dfgFit( material.roughness, dotNVms )')];
  return frag.replace('#include <lights_physical_pars_fragment>', () => lights![0]).replace('#include <lights_fragment_begin>', () => lights![1]);
};
/** One hardware-filtered shadow tap instead of five when the Q define is 0. */
export const cheapShadow = (frag: string): string => frag.replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && Q == 0
float getShadow1( sampler2DShadow m, vec2 s, float k, float b, float r, vec4 c ) { c.xyz /= c.w; c.z += b;
  if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  return mix( 1.0, texture( m, c.xyz ), k ); }
#define getShadow getShadow1
#endif`);
