import { GLSL_FOG, GLSL_SAFE } from './glsl';

/**
 * The surface of everything solid, written out in full instead of patched into three's own. Opening the game on a phone is mostly waiting for
 * these programs, so the rules here are: one body of code per idea, every light through the same loop, nothing a kind of surface never shows.
 *
 * K_WORLD  masonry, ground, glass          K_SWAY  grass and reeds (with K_WORLD)          K_BODY  whoever moves and whatever they hold or touch
 */
/** Where the bones carry a vertex. three asks for its four bones one after the other, which is four times the code. */
export const BONES = /* glsl */`
#ifdef USE_SKINNING
uniform mat4 bindMatrix, bindMatrixInverse; uniform highp sampler2D boneTexture;
mat4 bones() {
  mat4 m = mat4( 0.0 ); vec4 at = skinIndex, w = skinWeight; int size = textureSize( boneTexture, 0 ).x;
  for ( int k = 0; k < 4; k ++ ) { if ( w.x > 0.0 ) { int j = int( at.x ) * 4; ivec2 c = ivec2( j % size, j / size ); m += w.x * mat4( texelFetch( boneTexture, c, 0 ), texelFetch( boneTexture, c + ivec2( 1, 0 ), 0 ), texelFetch( boneTexture, c + ivec2( 2, 0 ), 0 ), texelFetch( boneTexture, c + ivec2( 3, 0 ), 0 ) ); } at = at.yzwx; w = w.yzwx; }
  return bindMatrixInverse * m * bindMatrix;
}
#endif`;
export const SURFACE_VERT = /* glsl */`
varying vec3 vViewPosition, vNormal, vWp; varying vec4 vTint, vSurf, vLayer; varying vec2 vTuv; attribute vec4 aTint, aSurf; uniform vec4 uLayer[16];
#include <common>
${GLSL_FOG}
#if defined( K_BODY ) || defined( K_SWAY )
varying float vAir;
#endif
${BONES}
#include <shadowmap_pars_vertex>
#ifdef K_BODY
varying vec3 vBind;
#endif
#ifdef K_SWAY
uniform vec4 uWind, uFoot; uniform float uTime;
${GLSL_SAFE}
#endif
void main() {
  #include <beginnormal_vertex>
  #ifdef USE_SKINNING
  mat4 pose = bones(); objectNormal = mat3( pose ) * objectNormal;
  #endif
  #include <defaultnormal_vertex>
  #include <normal_vertex>
  #include <begin_vertex>
  #if defined( K_SWAY ) && defined( USE_INSTANCING )
  { // stems lean with travelling gusts and part around the wanderer
    mat3 sm = mat3( instanceMatrix ); vec2 root = instanceMatrix[3].xz, off = root - uFoot.xz; float h = position.y * length( sm[1] ), b = min( h * h * 2.4, h * 0.55 ), od = length( off );
    float g = sin( dot( root, uWind.xy ) * 0.42 - uTime * 1.35 ) * 0.5 + sin( dot( root, vec2( 0.83, - 0.61 ) ) - uTime * 2.3 ) * 0.22;
    vec3 w = vec3( uWind.x, 0.0, uWind.y ) * ( 0.32 + g * 0.55 ) * uWind.z * b + vec3( off.x, - 0.35 * od, off.y ) / max( od, 0.08 ) * ramp( 0.62, 0.12, od ) * ramp( 1.2, 0.0, abs( uFoot.y - instanceMatrix[3].y ) ) * b * 3.4;
    transformed += transpose( sm ) * w / dot( sm[1], sm[1] ); }
  #endif
  #ifdef USE_SKINNING
  transformed = ( pose * vec4( transformed, 1.0 ) ).xyz;
  #endif
  #include <project_vertex>
  vViewPosition = - mvPosition.xyz;
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vTint = vec4( pow( max( vec3( 1e-6 ), aTint.rgb ), vec3( 2.2 ) ), aTint.a ); vSurf = aSurf; vTuv = uv; vLayer = uLayer[ int( clamp( aSurf.x * 15.9375 + 0.01, 0.0, 15.0 ) ) ];
  #ifdef K_BODY
  vBind = position;
  #endif
  vec4 wp4 = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
  wp4 = instanceMatrix * wp4;
  #endif
  vWp = ( modelMatrix * wp4 ).xyz;
  #if defined( K_BODY ) || defined( K_SWAY )
  vAir = fogAmount( vWp, cameraPosition );
  #endif
}`;

const BEND = /* glsl */`
vec3 bendNormal( vec3 N, vec3 eye, vec2 uv, vec3 t ) {
  vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv );
  vec3 a = cross( q1, N ), b = cross( N, q0 );
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float det = max( dot( T, T ), dot( B, B ) ), s = det > 1e-20 ? inversesqrt( det ) : 0.0;
  return unit( T * ( t.x * s ) + B * ( t.y * s ) + N * t.z );
}`;

/** `common` is the sky and fog code every shader shares. */
export const surfaceFrag = (common: string): string => /* glsl */`
varying vec3 vViewPosition, vNormal, vWp; varying vec4 vTint, vSurf, vLayer; varying vec2 vTuv;
#include <common>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
${common}
uniform vec4 uRim, uFlash, uDissolve, uSheen, uAge, uFocus, uSlab; uniform vec3 uDissolveCol, uMoss, uFill, uSlabOn; uniform float uGlow, uKey, uGhost;
#ifdef K_BODY
varying vec3 vBind;
#endif
#ifndef K_SWAY
${BEND}
#endif
#if defined( K_WORLD ) && Q > 0
uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorAt;
#endif
#if defined( K_BODY ) || defined( K_SWAY )
varying float vAir;
#endif
float grain() { return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); }
/** Karis' curve for the split sum of GGX, in place of the RG16F table three looks up: some phones cannot filter that format, and the lighting divides by it. */
vec2 dfgFit( float r, float nv ) {
  vec4 k = r * vec4( - 1.0, - 0.0275, - 0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, - 0.04 ); float a = min( k.x * k.x, exp2( - 9.28 * nv ) ) * k.x + k.y;
  return clamp( vec2( - 1.04, 1.04 ) * a + k.zw, vec2( 0.05, 0.0 ), vec2( 1.0 ) );
}
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#ifdef SHADOWMAP_TYPE_PCF
float moonAt( vec3 c ) { return textureLod( directionalShadowMap[ 0 ], c, 0.0 ); }
#else
/** For a chip that cannot compare depths (see depths.ts): the four points around come as numbers, are compared here and blended. */
float moonAt( vec3 c ) {
  vec2 s = directionalLightShadows[ 0 ].shadowMapSize, p = c.xy * s - 0.5, f = fract( p ); ivec2 i = ivec2( floor( p ) ), m = ivec2( s ) - 1, o = ivec2( 0 );
  vec4 d = vec4( texelFetch( directionalShadowMap[ 0 ], clamp( i, o, m ), 0 ).r, texelFetch( directionalShadowMap[ 0 ], clamp( i + ivec2( 1, 0 ), o, m ), 0 ).r, texelFetch( directionalShadowMap[ 0 ], clamp( i + ivec2( 0, 1 ), o, m ), 0 ).r, texelFetch( directionalShadowMap[ 0 ], clamp( i + 1, o, m ), 0 ).r );
  d = step( vec4( c.z ), d ); return mix( mix( d.x, d.y, f.x ), mix( d.z, d.w, f.x ), f.y );
}
#endif
#endif
/** How much of the moon reaches this point. */
float moonlit() {
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vec3 c = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; c.z += directionalLightShadows[ 0 ].shadowBias;
  if ( ! receiveShadow || c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  #if Q > 0
  float k = 0.0, a = grain() * 6.28318; vec2 w = directionalLightShadows[ 0 ].shadowRadius / directionalLightShadows[ 0 ].shadowMapSize;
  // written out five times by three.js: Direct3D takes a comparison for a read that needs slopes, and wants none of those in a loop
  #pragma unroll_loop_start
  for ( int i = 0; i < 5; i ++ ) {
    { float f = float( UNROLLED_LOOP_INDEX ), t = f * 2.39996323 + a; k += moonAt( vec3( c.xy + vec2( cos( t ), sin( t ) ) * sqrt( ( f + 0.5 ) * 0.2 ) * w, c.z ) ); }
  }
  #pragma unroll_loop_end
  return k * 0.2;
  #else
  return moonAt( c );
  #endif
  #else
  return 1.0;
  #endif
}

void main() {
  // --- what it is made of. Everything that needs automatic mip levels or derivatives is read before any branch, and nothing is discarded until the end
  bool gone = false, pane = false; int lay = int( clamp( vSurf.x * 15.9375 + 0.01, 0.0, 15.0 ) ); vec3 alb = vTint.rgb, nrm = unit( vNormal ), hue = vec3( 0.0 ), glow = vTint.rgb * ( vSurf.w * uGlow * 7.0 );
  float rough = vSurf.y, metal = clamp( vSurf.z, 0.0, 1.0 ), cav = 1.0;
  #ifndef K_SWAY
  vec4 lp = vLayer; vec2 duv = vTuv * lp.x; vec4 det = texture( uDet, vec3( duv, float( lay ) ) ); vec3 tn = vec3( ( det.rg * 2.0 - 1.0 ) * lp.y, 1.0 );
  alb *= mix( 1.0, det.b * 2.1, lp.z ); rough = clamp( rough + ( det.a - 0.5 ) * lp.w, 0.05, 1.0 ); cav = mix( 1.0, ramp( 0.1, 0.5, det.b ), 0.5 );
  vec3 bx = abs( dFdx( nrm ) ), by = abs( dFdy( nrm ) ); float crease = max( max( bx.x, by.x ), max( max( bx.y, by.y ), max( bx.z, by.z ) ) );
  #endif
  #ifdef K_WORLD
  vec4 mac = noiseTex( vWp.xz * 0.037 + vWp.y * 0.021 );
  { // masonry between the viewer and the wanderer, or against the lens, is screened away; floors and steps never are
    vec3 ca = vWp - cameraPosition, fa = uFocus.xyz - cameraPosition; float s = dot( ca, fa ) / max( dot( fa, fa ), 1e-4 );
    float keep = min( ramp( 0.4, 1.15, length( ca ) ), mix( 1.0, ramp( uFocus.w * 0.4, uFocus.w, length( ca - fa * clamp( s, 0.0, 1.0 ) ) ), ramp( 0.95, 0.82, s ) ) );
    keep = max( keep, step( vWp.y, uFocus.y - 1.05 ) );
    gone = keep < 0.999 && fract( vSurf.x * 15.9375 + 0.01 ) < 0.8 && keep < grain();
    // the lens went through the wall behind the wanderer: that wall, and all there is up to the lens, is out of the way
    vec4 sl = step( vec4( uSlab.x, vWp.x, uSlab.z, vWp.z ), vec4( vWp.x, uSlab.y, vWp.z, uSlab.w ) );
    gone = gone || ( vWp.y > uSlabOn.z && max( uSlabOn.x * sl.x * sl.y, uSlabOn.y * sl.z * sl.w ) > grain() );
  }
  #ifdef K_SWAY
  alb *= 0.62 + mac.g * 0.8;
  #else
  #if Q > 0
  vec4 mic = noiseTex( vWp.xz * 0.21 + vWp.yy * vec2( 0.17, 0.13 ) );
  #else
  vec4 mic = mac.barg;
  #endif
  float run = noiseTex( vec2( ( vWp.x + vWp.z ) * 0.33, vWp.y * 0.045 ) ).r, tpx = fwidth( vTuv.x ) + fwidth( vTuv.y );
  vec3 gn = unit( cross( dFdx( vWp ), dFdy( vWp ) ) ); if ( dot( gn, vWp - cameraPosition ) > 0.0 ) gn = - gn;
  if ( lay == 15 ) {
    // a piece of leaded glass: the coordinates count from its middle, and its half sizes are where others keep roughness and metalness
    vec2 e = vSurf.yz * 1.2 - abs( vTuv ); float lead = ramp( 0.03 + tpx * 0.5, 0.016 - tpx * 0.1, min( e.x, e.y ) ); pane = true; hue = vTint.rgb * ( ( 1.0 - lead ) * ( 0.8 + 0.4 * mac.r ) );
    alb = mix( hue * 0.05, vec3( 0.03 ), lead ); rough = mix( 0.16, 0.6, lead ); metal = 0.0; cav = 1.0;
  } else {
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
  alb = clamp( alb, 0.0, 1.0 );
  #ifdef K_BODY
  float dis = 0.0; vec3 gx = dFdx( vBind ), gy = dFdy( vBind );
  // a body right against the lens thins out instead of filling the picture, and so does one at the edge of sight
  gone = min( ramp( 0.45, 1.05, distance( vWp, cameraPosition ) ), 1.0 - uDissolve.w ) < grain() * 0.999;
  if ( uDissolve.x > 0.0 ) {
    float dn = noiseGrad( vBind.xy * 1.7 + vBind.z * 0.9, gx.xy * 1.7 + gx.z * 0.9, gy.xy * 1.7 + gy.z * 0.9 ).b * 0.62 + noiseGrad( vBind.zy * 0.7, gx.zy * 0.7, gy.zy * 0.7 ).r * 0.38;
    float dv = dn * 0.55 + ( vBind.y / max( uDissolve.z, 0.1 ) ) * 0.45 - uDissolve.x * 1.12 + 0.06;
    gone = gone || dv < 0.0; dis = ramp( 0.09, 0.0, dv );
  }
  #endif

  // --- which way it faces
  vec3 eye = unit( vViewPosition );
  #ifndef K_SWAY
  #if Q > 0
  { vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); float wl = dot( dx, dx ) + dot( dy, dy );
    float curv = - ( dot( dFdx( nrm ), dx ) + dot( dFdy( nrm ), dy ) ) / max( wl, 1e-8 );
    float wear = ramp( 14.0, 60.0, curv ) * ramp( 0.0009, 0.00002, wl ) * ramp( 0.3, 0.6, det.b + 0.12 );
    alb = mix( alb, alb * 1.7 + 0.035, wear * 0.8 ); rough = mix( rough, rough * 0.72, wear ); }
  #endif
  nrm = bendNormal( nrm, - vViewPosition, duv, tn ); rough = min( max( rough, 0.045 ) + crease, 1.0 );
  #endif
  vec3 wn = unit( ( vec4( nrm, 0.0 ) * viewMatrix ).xyz );

  // --- light from its sources, one after the other: the lamps, the moon and, on bodies, a soft light from the viewer's side
  float shade = moonlit(), nv = saturate( dot( nrm, eye ) ); vec3 dd = vec3( 0.0 ), ds = vec3( 0.0 ), f0 = mix( vec3( 0.04 ), alb, metal );
  #ifndef K_SWAY
  float a2 = sq( rough * rough ), kv = sqrt( a2 + ( 1.0 - a2 ) * nv * nv ); vec2 ab = dfgFit( rough, nv );
  #endif
  #ifdef K_BODY
  const int LAMPS = NUM_POINT_LIGHTS + 2;
  #else
  const int LAMPS = NUM_POINT_LIGHTS + 1;
  #endif
  for ( int k = 0; k < LAMPS; k ++ ) {
    vec3 ld = directionalLights[ 0 ].direction, lc = directionalLights[ 0 ].color * shade;
    // each lamp by its own fixed index: reading them by a variable one takes a rasteriser on the processor far more code
    vec3 at = vec3( 0.0 ); vec2 fall = vec2( 0.0 );
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      if ( k == UNROLLED_LOOP_INDEX ) { at = pointLights[ i ].position; lc = pointLights[ i ].color; fall = vec2( pointLights[ i ].distance, pointLights[ i ].decay ); }
    }
    #pragma unroll_loop_end
    if ( k < NUM_POINT_LIGHTS ) { // very nearly d to the power of 1.8; a lamp without decay shines like the moon
      vec3 v = at + vViewPosition; float d = max( length( v ), 1e-4 ), q = d / max( fall.x, 0.01 ), w = saturate( 1.0 - q * q * q * q ); ld = v / d;
      if ( fall.y > 0.5 ) lc *= w * w / max( d * d * ( 0.55 + 0.9 / ( d + 1.0 ) ), 0.01 );
    } else if ( k > NUM_POINT_LIGHTS ) { ld = vec3( - 0.5, 0.48, 0.721 ); lc = uFill * uKey; }
    float nl = dot( nrm, ld ); lc *= saturate( nl ); if ( max( lc.r, max( lc.g, lc.b ) ) <= 0.0 ) continue;
    #ifdef K_SWAY
    dd += lc;
    #else
    vec3 h = unit( ld + eye ); float nh = saturate( dot( nrm, h ) ), vh = saturate( dot( eye, h ) ), fr = ip5( 1.0 - vh ), dn = nh * nh * ( a2 - 1.0 ) + 1.0;
    dd += lc * ( 0.96 * ( 1.0 - fr ) );
    ds += lc * ( f0 * ( 1.0 - fr ) + fr ) * ( 0.5 / max( nl * kv + nv * sqrt( a2 + ( 1.0 - a2 ) * nl * nl ), 1e-6 ) * RECIPROCAL_PI * a2 / ( dn * dn ) );
    #endif
  }

  // --- light from the sky and what surrounds it
  vec3 dif = alb * ( ( 1.0 - metal ) * RECIPROCAL_PI ), col, sky = ambientLightColor + skyDif( wn ) * PI * uAmb; float bao = vTint.a * cav;
  dd *= mix( 0.5, 1.0, ramp( 0.0, 0.7, vTint.a ) );
  #ifdef K_SWAY
  col = dif * ( dd + sky * bao ) + glow;
  #else
  float ems = 1.0 - ab.x - ab.y, sd = 0.04 * ab.x + ab.y; vec3 fs = f0 * ab.x + ab.y, fa = f0 + ( 1.0 - f0 ) * 0.047619;
  vec3 rv = pane ? unit( vWp - cameraPosition ) : unit( ( vec4( mix( reflect( - eye, nrm ), nrm, rough * rough ), 0.0 ) * viewMatrix ).xyz ), env = skyRad( rv, pane ? 0.1 : rough );
  if ( pane ) { float m = max( dot( rv, uMoonDir ), 0.0 ); glow += hue * ( env * 1.5 + uMoonGlow * ( 0.1 + 1.5 * m * m * m ) ); }
  // ruins ring the horizon and the sky is brighter on the moon's side: gives polished metal dark and light bands
  float lit = dot( rv, unit( uMoonDir + vec3( 0.0, 0.25, 0.0 ) ) ), band = ( rv.y + 0.18 ) / ( 0.1 + rough * 0.5 );
  #if Q > 0
  float jag = noiseTex( vec2( turn( rv.x, rv.z ) * 0.32, 0.3 ) ).r * 0.3;
  #else
  float jag = 0.15;
  #endif
  env *= mix( mix( 0.34, 1.0, ramp( - 0.05 - rough * 0.4, 0.12 + rough * 0.5, abs( rv.y - 0.02 ) - jag * ( 1.0 - rough ) ) ), 1.0, rough * 0.8 ) * mix( 0.42, 2.1, ramp( - 0.55, 0.95, lit ) );
  #if defined( K_WORLD ) && Q > 0
  if ( uMirrorAt.x > 0.5 && lay == 8 && abs( vWp.y - uMirrorAt.y ) < 0.05 && wn.y > 0.7 ) { // polished marble keeps a soft picture of the ruins
    vec4 mq = uMirrorMat * vec4( vWp + vec3( wn.x, 0.0, wn.z ) * 0.9, 1.0 ); vec2 mu = mq.xy / max( mq.w, 1e-4 ); vec4 mc = vec4( 0.0 ); float mw = 0.0025 + 0.004 * rough;
    for ( int i = 0; i < 5; i ++ ) mc += textureLod( uMirror, mu + vec2( float( i & 1 ) - 0.5, float( i ) - 2.0 ) * mw, 0.0 );
    mc *= 0.2; env = mix( env, env * ( 1.0 - share( mc.a ) ) + sane( mc.rgb ) * 1.6, ramp( 0.85, 0.3, rough ) );
  }
  #endif
  env += uWarm * exp( - band * band ) * ( 1.0 - rough * 0.6 );
  // sharp glints are bent under a ceiling so they never burn out
  ds = sane( ds * ( 1.0 + f0 * ( 1.0 / ( ab.x + ab.y ) - 1.0 ) ) * ramp( 0.1, 0.8, vTint.a ) ); ds /= 1.0 + max( ds.r, max( ds.g, ds.b ) ) * KNEE;
  col = dif * ( dd + sky * ( bao * ( 1.0 - sd - sd * 0.0857 / ( 1.0 - ems * 0.0857 ) * ems ) ) ) + ds + ( ambientLightColor * RECIPROCAL_PI + env * uAmb ) * ( fs + fs * fa / ( 1.0 - ems * fa ) * ems ) * mix( bao * bao, bao, metal * 0.5 ) + glow;
  #endif

  #ifdef K_BODY
  // --- what makes a body stand out: its rim, the sheen of a tempered blade, the flash of a blow, the embers of its end
  float edge = 1.0 - abs( dot( nrm, eye ) ), alpha = 1.0; edge = share( edge - fwidth( edge ) * 0.3 ); // a fold narrower than a pixel does not sparkle
  if ( uGhost > 0.5 ) { // an echo: hollow light that runs upwards, dense only at the silhouette
    float run = noiseGrad( vec2( ( vBind.x + vBind.z ) * 0.9, vBind.y * 0.7 - uTime * 0.23 ), vec2( ( gx.x + gx.z ) * 0.9, gx.y * 0.7 ), vec2( ( gy.x + gy.z ) * 0.9, gy.y * 0.7 ) ).g;
    float fine = noiseGrad( vec2( vBind.x - vBind.z, vBind.y * 1.6 - uTime * 0.5 ) * 1.3, vec2( gx.x - gx.z, gx.y * 1.6 ) * 1.3, vec2( gy.x - gy.z, gy.y * 1.6 ) * 1.3 ).r;
    col = uRim.rgb * ( 0.16 + dot( alb, vec3( 0.6, 1.0, 0.6 ) ) * 0.5 + edge * edge * 1.5 + ramp( 0.5, 0.78, run ) * 0.55 + ramp( 0.6, 0.85, fine ) * 0.3 );
    alpha = share( 0.34 + power( edge, 1.5 ) * 0.62 + ramp( 0.52, 0.8, run ) * 0.25 + dis );
  } else {
    float side = 0.4 + 0.6 * saturate( dot( wn, unit( uMoonDir + vec3( 0.0, 0.7, 0.0 ) ) ) * 0.8 + 0.2 );
    col += uRim.rgb * power( edge, uRim.w ) * side * ( 0.3 + 0.7 * vTint.a ) * ( 0.45 + min( 1.0, dot( alb, vec3( 1.6 ) ) ) );
    if ( uSheen.w > 0.0 ) { float sw = noiseGrad( vec2( vBind.y * 0.9 - uTime * 0.22, vBind.x * 1.5 + vBind.z ), vec2( gx.y * 0.9, gx.x * 1.5 + gx.z ), vec2( gy.y * 0.9, gy.x * 1.5 + gy.z ) ).r; col += uSheen.rgb * uSheen.w * ( ramp( 0.56, 0.86, sw ) * ( 0.35 + 0.65 * metal ) + power( edge, 2.5 ) * 0.5 ) * ( 0.3 + metal ); }
    col += uFlash.rgb * uFlash.w * ( 0.1 + 1.3 * edge * edge );
  }
  col += uDissolveCol * ( dis * uDissolve.y );
  #else
  float alpha = 1.0;
  #endif
  #if defined( K_BODY ) || defined( K_SWAY )
  col = mix( col, fogTint( unit( vWp - cameraPosition ) ), vAir ); // small things share one haze from end to end
  #else
  col = applyFog( col, vWp, cameraPosition );
  #endif
  if ( gone ) discard;
  gl_FragColor = finish( vec4( sane( col ), alpha ) ); gl_FragColor.rgb *= alpha;
}`;
