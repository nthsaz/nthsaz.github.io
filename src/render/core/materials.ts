import { Color, FrontSide, type IUniform, MeshStandardMaterial, type Texture, Vector3, Vector4 } from 'three';
import type { Quality } from '../api';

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
}
export const createGlobals = (det: Texture | null): Globals => ({
  uDet: { value: det }, uTime: { value: 0 },
  uMoonDir: { value: new Vector3(-0.5, 0.6, -0.6).normalize() }, uMoonGlow: { value: new Color(0x9fc4dd) },
  uZen: { value: new Color(0x1b3550) }, uHor: { value: new Color(0x5d8296) }, uGnd: { value: new Color(0x1c2a30) }, uWarm: { value: new Color(0x40250f) },
  uFog: { value: new Vector4(0.012, 0, 0.12, 0.96) }, uFogNear: { value: 0.1 }, uAmb: { value: 1 },
  uWind: { value: new Vector4(0.6, 0.35, 1, 0) },
  uLow: { value: new Color(0x9fb8b4) }, uBand: { value: new Vector4(0.08, 0.4, 0.7, 0.3) }, uFill: { value: new Color(0.6, 0.6, 0.6) }, uFocus: { value: new Vector4(0, -99, 0, 0.7) },
});

/** Sky, fog and detail-texture functions used by every shader in the game. */
export const GLSL_COMMON = /* glsl */`
uniform highp sampler2DArray uDet;
uniform float uTime, uFogNear, uAmb;
uniform vec3 uMoonDir, uMoonGlow, uZen, uHor, uGnd, uWarm, uLow;
uniform vec4 uFog, uWind, uBand;
vec4 noiseTex( vec2 p ) { return texture( uDet, vec3( p, 15.0 ) ); }
vec3 skyGrad( vec3 d ) {
  float y = max( d.y, 0.0 ), a = 0.5 + 0.5 * dot( d.xz, uMoonDir.xz ) / max( 0.02, length( d.xz ) * length( uMoonDir.xz ) );
  return mix( mix( uHor, uZen, smoothstep( 0.0, uBand.z, y ) ), uLow, uBand.w * exp( - y / uBand.x ) * mix( uBand.y, 1.0, a * a * a ) );
}
vec3 skyRad( vec3 d, float r ) {
  float w = mix( 0.05, 0.85, r ), y = d.y;
  vec3 c = mix( uHor, uZen, smoothstep( - w * 0.35, 0.5 + w, y ) );
  c = mix( c, uLow, uBand.w * ( 1.0 - r ) * exp( - abs( y ) / ( uBand.x + r * 0.45 ) ) * clamp( 0.45 + 0.55 * dot( d.xz, uMoonDir.xz ), 0.0, 1.0 ) );
  c = mix( uGnd, c, smoothstep( - 0.1 - w, 0.03 + w * 0.4, y ) );
  float m = max( dot( d, uMoonDir ), 0.0 );
  c += uMoonGlow * ( pow( m, mix( 160.0, 2.5, sqrt( r ) ) ) * mix( 2.6, 0.3, r ) + pow( m, 6.0 ) * 0.16 * ( 1.0 - r ) );
  return c;
}
vec3 fogTint( vec3 d ) {
  float m = max( dot( d, uMoonDir ), 0.0 );
  return skyGrad( d ) + uMoonGlow * ( pow( m, 5.0 ) * 0.2 + pow( m, 24.0 ) * 0.16 );
}
float fogAmount( vec3 wp, vec3 cam ) {
  vec3 v = wp - cam; float d = length( v ), k = uFog.z, y0 = clamp( ( cam.y - uFog.y ) * k, - 1.0, 12.0 ), dy = clamp( v.y * k, - 8.0, 40.0 );
  float h = exp( - y0 ) * ( abs( dy ) > 0.002 ? ( 1.0 - exp( - dy ) ) / dy : 1.0 );
  float od = max( 0.0, uFog.x * d * min( h, 3.0 ) - uFogNear );
  return ( 1.0 - exp( - od ) ) * uFog.w;
}
vec3 applyFog( vec3 c, vec3 wp, vec3 cam ) { return mix( c, fogTint( normalize( wp - cam ) ), fogAmount( wp, cam ) ); }
`;

/* per layer: tiles per metre, normal strength, colour contrast, roughness swing */
const LAYER_TABLE = /* glsl */`
const vec4 LP[16] = vec4[16](
  vec4( 2.0, 0.35, 0.55, 0.3 ), vec4( 0.5, 1.0, 1.0, 0.8 ), vec4( 0.3333, 1.0, 1.0, 0.9 ), vec4( 0.6667, 1.0, 0.9, 0.5 ),
  vec4( 1.0, 0.8, 1.0, 0.6 ), vec4( 2.0, 0.55, 0.95, 0.9 ), vec4( 2.0, 0.55, 0.7, 0.3 ), vec4( 1.3333, 0.9, 1.0, 0.5 ),
  vec4( 0.2778, 0.7, 1.0, 1.0 ), vec4( 4.0, 0.5, 0.9, 0.7 ), vec4( 3.0, 1.0, 1.0, 0.4 ), vec4( 0.45, 1.0, 1.0, 0.8 ),
  vec4( 0.8333, 1.0, 1.0, 0.4 ), vec4( 2.0, 0.35, 0.8, 0.9 ), vec4( 0.6, 0.9, 1.0, 0.4 ), vec4( 1.0, 0.0, 0.0, 0.0 ) );
vec3 bendNormal( vec3 N, vec3 eye, vec2 uv, vec3 t ) {
  vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv );
  vec3 a = cross( q1, N ), b = cross( N, q0 );
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float det = max( dot( T, T ), dot( B, B ) ), s = det <= 0.0 ? 0.0 : inversesqrt( det );
  return normalize( T * ( t.x * s ) + B * ( t.y * s ) + N * t.z );
}
`;

/** Old leaded glass: a border of squares, medallions on the axis, pale lozenges between them, and whole pieces gone. A half width above 3.9 m draws a rose instead. */
const GLASS_GLSL = /* glsl */`
float cellHash( vec2 c ) { return fract( sin( dot( c, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
vec3 jewel( float h ) { return h < 0.3 ? vec3( 0.05, 0.12, 0.4 ) : h < 0.52 ? vec3( 0.36, 0.045, 0.08 ) : h < 0.7 ? vec3( 0.05, 0.24, 0.25 ) : h < 0.88 ? vec3( 0.52, 0.3, 0.09 ) : vec3( 0.2, 0.07, 0.31 ); }
vec3 leaded( vec2 p, float hw, vec2 seed, out float lead ) {
  vec2 cell; float gap; vec3 hue; float sd = seed.x * 7.3 + seed.y * 3.7;
  if ( hw > 3.9 ) {
    float r = length( p ), a = atan( p.y, p.x ) - 0.13; float k = r < 2.35 ? 1.0 : r < 3.05 ? 2.0 : r < 5.05 ? 3.0 : 4.0, r0 = k < 1.5 ? 1.25 : k < 2.5 ? 2.35 : k < 3.5 ? 3.05 : 5.05, rr = k < 1.5 ? 2.35 : k < 2.5 ? 3.05 : k < 3.5 ? 5.05 : 5.7, n = k < 1.5 ? 12.0 : k < 2.5 ? 24.0 : k < 3.5 ? 12.0 : 48.0;
    float s = a * n / 6.28318 + n, f = fract( s ); cell = vec2( mod( floor( s ), n ), k * 9.0 ); gap = min( min( f, 1.0 - f ) * 6.28318 * r / n, min( r - r0, rr - r ) );
    hue = k < 1.5 ? jewel( mod( cell.x, 2.0 ) * 0.4 + 0.05 ) : k < 2.5 ? jewel( mod( cell.x, 2.0 ) * 0.55 + 0.2 ) : k < 3.5 ? jewel( 0.1 ) : jewel( mod( cell.x, 2.0 ) * 0.7 + 0.1 );
    if ( k > 2.5 && k < 3.5 ) { float an = ( floor( s ) - n + 0.5 ) * 6.28318 / n + 0.13; vec2 q = p - vec2( cos( an ), sin( an ) ) * 4.1; float d = length( q );
      if ( d < 0.9 ) { float t = atan( q.y, q.x ) * 0.95493 + 3.0, g = fract( t ); if ( d < 0.36 ) { cell += vec2( 31.0, 5.0 ); gap = 0.36 - d; hue = jewel( 0.8 ); } else { cell += vec2( 40.0 + floor( t ), 7.0 ); gap = min( min( d - 0.36, 0.9 - d ), min( g, 1.0 - g ) * d * 1.047 ); hue = jewel( mod( floor( t ), 2.0 ) * 0.32 + 0.1 ); } } else gap = min( gap, d - 0.9 ); }
  } else {
    float b = min( 0.2, hw * 0.3 ), e = hw - abs( p.x );
    if ( e < b ) { float v = p.y / 0.27, f = fract( v ); cell = vec2( sign( p.x ) * 60.0, floor( v ) ); gap = min( min( f, 1.0 - f ) * 0.27, b - e ); hue = jewel( mod( cell.y, 2.0 ) * 0.4 + 0.08 ); }
    else { float mr = ( hw - b ) * 0.96, st = mr * 2.0 + 0.55, my = ( floor( p.y / st ) + 0.5 ) * st; vec2 m = vec2( p.x, p.y - my ); float r = length( m );
      if ( r < mr ) { float a = atan( m.y, m.x ) * 1.27324 + 4.0, f = fract( a ); if ( r > mr * 0.42 ) { cell = vec2( floor( a ) + 20.0, my ); gap = min( min( mr - r, r - mr * 0.42 ), min( f, 1.0 - f ) * r * 0.785 ); hue = jewel( mod( floor( a ), 2.0 ) * 0.35 + 0.1 ); } else { cell = vec2( 77.0, my ); gap = mr * 0.42 - r; hue = jewel( 0.8 ); } }
      else { vec2 q = vec2( p.x + p.y * 0.62, p.x - p.y * 0.62 ) / 0.29, f = fract( q ); cell = floor( q ); gap = min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) * 0.24; gap = min( gap, r - mr ); hue = mix( vec3( 0.07, 0.15, 0.19 ), vec3( 0.09, 0.12, 0.27 ), cellHash( cell + 3.0 ) ); } }
  }
  float px = fwidth( p.x ) + fwidth( p.y ); lead = smoothstep( 0.03 + px * 0.5, 0.016 - px * 0.1, gap );
  float gone = noiseTex( cell * 0.061 + sd ).g * 0.75 + cellHash( cell + sd ) * 0.25;
  if ( gone > 0.55 && ( lead < 0.5 || gone > 0.6 ) ) discard;
  return hue * ( 0.55 + 0.7 * cellHash( cell + 11.0 + sd ) ) * ( 0.8 + 0.4 * noiseTex( p * 0.9 + sd ).r );
}
`;

export type UberKind = 'world' | 'actor' | 'item' | 'ghost';
export interface UberUniforms {
  [k: string]: IUniform;
  /** rgb strength, power */
  uRim: IUniform<Vector4>; uFlash: IUniform<Vector4>;
  /** amount 0..1, edge brightness, model height, unused */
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
    Object.assign(sh.uniforms, G, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aTint; attribute vec4 aSurf;
varying vec4 vTint; varying vec4 vSurf; varying vec2 vTuv; varying vec3 vWp;
#ifndef K_WORLD
varying vec3 vBind;
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vTint = vec4( pow( aTint.rgb, vec3( 2.2 ) ), aTint.a ); vSurf = aSurf; vTuv = uv;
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
${LAYER_TABLE}
${kind === 'world' ? GLASS_GLSL : ''}
varying vec4 vTint; varying vec4 vSurf; varying vec2 vTuv; varying vec3 vWp;
uniform vec4 uRim, uFlash, uDissolve, uSheen, uAge, uFocus; uniform vec3 uDissolveCol, uMoss, uFill; uniform float uGlow, uKey;
#ifndef K_WORLD
varying vec3 vBind;
#endif`)
      .replace('#include <map_fragment>', /* glsl */`
#ifdef K_WORLD
{ // masonry between the viewer and the wanderer, or against the lens, is screened away; the ground never is
  vec3 ca = vWp - cameraPosition, fa = uFocus.xyz - cameraPosition; float s = dot( ca, fa ) / dot( fa, fa );
  float keep = min( smoothstep( 0.4, 1.15, length( ca ) ), mix( 1.0, smoothstep( uFocus.w * 0.4, uFocus.w, length( ca - fa * clamp( s, 0.0, 1.0 ) ) ), smoothstep( 0.95, 0.82, s ) ) );
  keep = max( keep, step( vWp.y, uFocus.y - 1.05 ) );
  if ( keep < 0.999 && keep < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;
}
#endif
int lay = int( vSurf.x * 255.0 / 16.0 + 0.01 );
vec4 lp = LP[ lay ];
#ifdef K_WORLD
vec3 glassLight = vec3( 0.0 ); vec3 glassHue = vec3( 0.0 ); float glassLead = 0.0;
if ( lay == 15 ) glassHue = leaded( vTuv, vSurf.y * 4.0, vTint.rg, glassLead );
#endif
vec2 duv = vTuv * lp.x;
vec4 det = texture( uDet, vec3( duv, float( lay ) ) );
vec3 alb = vTint.rgb * mix( 1.0, det.b * 2.1, lp.z );
float rough = clamp( vSurf.y + ( det.a - 0.5 ) * lp.w, 0.05, 1.0 ), metal = vSurf.z, cav = mix( 1.0, smoothstep( 0.1, 0.5, det.b ), 0.5 );
vec3 tn = vec3( ( det.rg * 2.0 - 1.0 ) * lp.y, 1.0 );
#ifdef K_WORLD
if ( lay == 15 ) {
  vec3 vd = normalize( vWp - cameraPosition ); float m = max( dot( vd, uMoonDir ), 0.0 );
  glassLight = glassHue * ( skyRad( vd, 0.1 ) * 1.5 + uMoonGlow * ( 0.1 + 1.5 * m * m * m ) ) * ( 1.0 - glassLead );
  alb = mix( glassHue * 0.05, vec3( 0.03 ), glassLead ); rough = mix( 0.16, 0.6, glassLead ); metal = 0.0; cav = 1.0;
} else {
  vec3 gn = normalize( cross( dFdx( vWp ), dFdy( vWp ) ) ); if ( dot( gn, vWp - cameraPosition ) > 0.0 ) gn = - gn;
  vec4 mac = noiseTex( vWp.xz * 0.037 + vWp.y * 0.021 );
  float up = smoothstep( 0.35, 0.9, gn.y );
  alb *= 0.72 + mac.g * 0.56;
  #if Q > 0
  vec4 mic = noiseTex( vWp.xz * 0.21 + vWp.yy * vec2( 0.17, 0.13 ) );
  #else
  vec4 mic = mac.barg;
  #endif
  float moss = uAge.y * smoothstep( 0.42, 0.75, mac.r * 0.6 + mic.g * 0.45 + ( 0.5 - det.b ) * 0.7 + up * 0.16 ) * ( 1.0 - metal );
  alb = mix( alb, uMoss * ( 0.55 + mic.b * 0.9 ), moss * 0.85 ); rough = mix( rough, 0.92, moss );
  float streak = smoothstep( 0.55, 0.9, noiseTex( vec2( ( vWp.x + vWp.z ) * 0.33, vWp.y * 0.045 ) ).r ) * ( 1.0 - up );
  alb *= 1.0 - streak * 0.42;
  float wet = uAge.x * ( up * smoothstep( 0.4, 0.72, mac.b * 0.55 + mic.r * 0.35 + ( 0.45 - det.b ) * 0.9 ) + ( 1.0 - up ) * 0.25 + streak * 0.3 ) * ( 1.0 - moss * 0.6 );
  alb *= 1.0 - wet * 0.5; rough = mix( rough, 0.13, clamp( wet, 0.0, 0.92 ) ); tn.xy *= 1.0 - clamp( wet * 1.1, 0.0, 0.8 ) * up;
}
#endif
diffuseColor.rgb = alb;
#ifdef K_ACTOR
float dis = 0.0;
if ( uDissolve.x > 0.0 ) {
  float dn = noiseTex( vBind.xy * 1.7 + vBind.z * 0.9 ).b * 0.62 + noiseTex( vBind.zy * 0.7 ).r * 0.38;
  float dv = dn * 0.55 + ( vBind.y / uDissolve.z ) * 0.45 - uDissolve.x * 1.12 + 0.06;
  if ( dv < 0.0 ) discard;
  dis = smoothstep( 0.09, 0.0, dv );
}
#endif`)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `normal = bendNormal( normal, - vViewPosition, duv, tn );
#if Q > 0
{ vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); float wl = dot( dx, dx ) + dot( dy, dy );
  float curv = - ( dot( dFdx( nonPerturbedNormal ), dx ) + dot( dFdy( nonPerturbedNormal ), dy ) ) / max( wl, 1e-8 );
  float wear = smoothstep( 14.0, 60.0, curv ) * smoothstep( 0.0009, 0.00002, wl ) * smoothstep( 0.3, 0.6, det.b + 0.12 );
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
{ vec3 wn = normalize( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );
  irradiance += skyRad( wn, 1.0 ) * PI * uAmb;
  vec3 rv = normalize( mix( reflect( - geometryViewDir, geometryNormal ), geometryNormal, material.roughness * material.roughness ) );
  rv = ( vec4( rv, 0.0 ) * viewMatrix ).xyz;
  vec3 env = skyRad( rv, material.roughness );
  // ruins ring the horizon and the sky is brighter on the moon's side: gives polished metal dark and light bands
  float rr = material.roughness, lit = dot( rv, normalize( uMoonDir + vec3( 0.0, 0.25, 0.0 ) ) );
  float jag = noiseTex( vec2( atan( rv.x, rv.z ) * 0.32, 0.3 ) ).r * 0.3;
  env *= mix( mix( 0.34, 1.0, smoothstep( - 0.05 - rr * 0.4, 0.12 + rr * 0.5, abs( rv.y - 0.02 ) - jag * ( 1.0 - rr ) ) ), 1.0, rr * 0.8 );
  env *= mix( 0.42, 2.1, smoothstep( - 0.55, 0.95, lit ) );
  float band = ( rv.y + 0.18 ) / ( 0.1 + material.roughness * 0.5 );
  env += uWarm * exp( - band * band ) * ( 1.0 - material.roughness * 0.6 );
  radiance += env * uAmb; }`)
      .replace('#include <aomap_fragment>', `float bao = vTint.a * cav;
reflectedLight.indirectDiffuse *= bao; reflectedLight.indirectSpecular *= mix( bao * bao, bao, metalnessFactor * 0.5 );
reflectedLight.directDiffuse *= mix( 0.5, 1.0, smoothstep( 0.0, 0.7, vTint.a ) ); reflectedLight.directSpecular *= smoothstep( 0.1, 0.8, vTint.a );`)
      .replace('#include <opaque_fragment>', `
#ifndef K_WORLD
{ float fr = 1.0 - min( 1.0, abs( dot( normal, geometryViewDir ) ) );
  vec3 wn2 = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
  float side = 0.4 + 0.6 * saturate( dot( wn2, normalize( uMoonDir + vec3( 0.0, 0.7, 0.0 ) ) ) * 0.8 + 0.2 );
  outgoingLight += uRim.rgb * pow( fr, uRim.w ) * side * ( 0.3 + 0.7 * vTint.a ) * ( 0.45 + min( 1.0, dot( diffuseColor.rgb, vec3( 1.6 ) ) ) );
  if ( uSheen.w > 0.0 ) { float sw = noiseTex( vec2( vBind.y * 0.9 - uTime * 0.22, vBind.x * 1.5 + vBind.z ) ).r; outgoingLight += uSheen.rgb * uSheen.w * ( smoothstep( 0.56, 0.86, sw ) * ( 0.35 + 0.65 * metalnessFactor ) + pow( fr, 2.5 ) * 0.5 ) * ( 0.3 + metalnessFactor ); }
}
#ifndef K_WORLD
if ( uFlash.w > 0.0 ) { float ff = 1.0 - min( 1.0, abs( dot( normal, geometryViewDir ) ) ); outgoingLight += uFlash.rgb * uFlash.w * ( 0.1 + 1.3 * ff * ff ); }
#endif
#ifdef K_ACTOR
outgoingLight += uDissolveCol * ( dis * uDissolve.y );
#endif
#ifdef K_GHOST
{ // an echo: hollow light that runs upwards, dense only at the silhouette
  float gf = 1.0 - abs( dot( normal, geometryViewDir ) );
  float run = noiseTex( vec2( ( vBind.x + vBind.z ) * 0.9, vBind.y * 0.7 - uTime * 0.23 ) ).g, fine = noiseTex( vec2( vBind.x - vBind.z, vBind.y * 1.6 - uTime * 0.5 ) * 1.3 ).r;
  float lum = dot( diffuseColor.rgb, vec3( 0.6, 1.0, 0.6 ) );
  outgoingLight = uRim.rgb * ( 0.16 + lum * 0.5 + pow( gf, 2.0 ) * 1.5 + smoothstep( 0.5, 0.78, run ) * 0.55 + smoothstep( 0.6, 0.85, fine ) * 0.3 ) + uDissolveCol * dis * uDissolve.y;
  diffuseColor.a = clamp( 0.34 + pow( gf, 1.5 ) * 0.62 + smoothstep( 0.52, 0.8, run ) * 0.25 + dis, 0.0, 1.0 );
}
#endif
#endif
outgoingLight = applyFog( outgoingLight, vWp, cameraPosition );
#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '');
    sh.fragmentShader = cheapShadow(sh.fragmentShader);
  };
  m.customProgramCacheKey = () => `uber:${kind}:${m.defines?.Q ?? 0}`;
  return m;
}
export function setUberQuality(m: MeshStandardMaterial, kind: UberKind, q: Quality): void {
  m.defines = { STANDARD: '', Q: q === 'baixa' ? 0 : q === 'media' ? 1 : 2, [kind === 'world' ? 'K_WORLD' : 'K_ITEM']: '' };
  if (kind === 'actor' || kind === 'ghost') m.defines.K_ACTOR = '';
  if (kind === 'ghost') { m.defines.K_GHOST = ''; m.transparent = true; }
  m.needsUpdate = true;
}
/** One hardware-filtered shadow tap instead of five when the Q define is 0. */
export const cheapShadow = (frag: string): string => frag.replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && Q == 0
float getShadow1( sampler2DShadow m, vec2 s, float k, float b, float r, vec4 c ) { c.xyz /= c.w; c.z += b;
  if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  return mix( 1.0, texture( m, c.xyz ), k ); }
#define getShadow getShadow1
#endif`);
