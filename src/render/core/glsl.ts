import { ShaderMaterial, type ShaderMaterialParameters } from 'three';

/**
 * Small replacements for the GLSL built-ins whose result is undefined for some inputs. Phones differ exactly there, so no shader of
 * the game calls smoothstep, pow, normalize or atan( y, x ) directly in a fragment shader (tests/render-shaders.test.ts checks it).
 */
export const GLSL_SAFE = /* glsl */`
float ramp( float a, float b, float x ) { float w = b - a, t = clamp( ( x - a ) / ( abs( w ) < 1e-7 ? 1e-7 : w ), 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
/** The same step when both edges are known beforehand: k = 1 / ( b - a ). Written by tight(), never by hand. */
float rise( float a, float k, float x ) { float t = clamp( ( x - a ) * k, 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
float power( float b, float e ) { return b > 1e-6 ? pow( b, e ) : 0.0; }
float sq( float x ) { return x * x; }
float ip3( float x ) { return x * x * x; }
float ip4( float x ) { x *= x; return x * x; }
float ip5( float x ) { float y = x * x; return y * y * x; }
float ip6( float x ) { x = x * x * x; return x * x; }
float ip7( float x ) { float y = x * x * x; return y * y * x; }
float ip24( float x ) { x = x * x * x; x *= x; x *= x; return x * x; }
vec3 unit( vec3 v ) { float l = dot( v, v ); return l > 1e-12 ? v * inversesqrt( l ) : vec3( 0.0, 1.0, 0.0 ); }
vec2 unit( vec2 v ) { float l = dot( v, v ); return l > 1e-12 ? v * inversesqrt( l ) : vec2( 0.0, 1.0 ); }
/** The angle of a direction, right to a five-thousandth of a radian. The built-in one is among the largest pieces of code a shader can ask for. */
float turn( float y, float x ) {
  float p = abs( x ), q = abs( y ), a = min( p, q ) / max( max( p, q ), 1e-6 ), s = a * a, r = ( ( - 0.0464964749 * s + 0.15931422 ) * s - 0.327622764 ) * s * a + a;
  r = q > p ? 1.57079637 - r : r; r = x < 0.0 ? 3.14159274 - r : r; return y < 0.0 ? - r : r;
}
float share( float x ) { return min( 1.0, max( 0.0, x ) ); }
/** 0 on the line between the lens and what it follows, 1 away from it: lets effects step aside. f: point and radius. */
float aside( vec3 p, vec3 cam, vec4 f, float r ) { vec3 a = p - cam, b = f.xyz - cam; float s = dot( a, b ) / max( dot( b, b ), 1e-4 ); return max( ramp( r * 0.35, r, length( a - b * clamp( s, 0.0, 1.0 ) ) ), ramp( 0.9, 1.0, s ) ); }
/** Last step on the way to the picture. Without the post chain a shader writes finished colours: three's ACES curve, then sRGB by three square roots instead of a power. */
vec4 finish( vec4 c ) {
  #ifdef TONE_MAPPING
  vec3 v = mat3( 0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * ( c.rgb * ( toneMappingExposure / 0.6 ) );
  v = ( v * ( v + 0.0245786 ) - 0.000090537 ) / ( v * ( 0.983729 * v + 0.432951 ) + 0.238081 );
  v = sqrt( clamp( mat3( 1.60475, - 0.10208, - 0.00327, - 0.53108, 1.10813, - 0.07276, - 0.07367, - 0.00605, 1.07602 ) * v, 0.0, 1.0 ) ); vec3 w = sqrt( v );
  c.rgb = max( vec3( 0.0 ), 0.585122381 * v + 0.783140355 * w - 0.368262736 * sqrt( w ) );
  #endif
  return c;
}
/** The same for light and dust laid over a picture that is already finished. Their colour comes multiplied by how much they cover; a little light adds little, as it would have before the curve. */
vec4 overlay( vec4 c ) {
  #ifdef TONE_MAPPING
  c.rgb = max( 1.0 - exp( c.rgb * ( toneMappingExposure * - 1.7 ) ), finish( vec4( c.rgb / max( c.a, 0.02 ), 1.0 ) ).rgb * c.a );
  #endif
  return c;
}
/** Last step of every colour. The order of the arguments matters: max( 0, NaN ) and min( 64, NaN ) both give the first one. */
vec3 sane( vec3 c ) { return min( vec3( 64.0 ), max( vec3( 0.0 ), c ) ); }
`;

/** How much of a point the air hides. Also for vertex shaders. */
export const GLSL_FOG = /* glsl */`
uniform vec4 uFog; uniform float uFogNear;
float fogAmount( vec3 wp, vec3 cam ) {
  vec3 v = wp - cam; float d = length( v ), k = uFog.z, y0 = clamp( ( cam.y - uFog.y ) * k, - 1.0, 12.0 ), dy = clamp( v.y * k, - 8.0, 40.0 );
  float h = exp( - y0 ) * ( abs( dy ) > 0.002 ? ( 1.0 - exp( - dy ) ) / dy : 1.0 );
  float od = max( 0.0, uFog.x * d * min( h, 3.0 ) - uFogNear );
  return ( 1.0 - exp( - od ) ) * uFog.w;
}
`;

const num = (t: string): number => parseFloat(t.replace(/\s/g, '')), lit = (v: number): string => { const t = String(+v.toPrecision(8)); return /[.e]/.test(t) ? t : t + '.0'; };
/**
 * Works out beforehand what does not depend on the pixel: steps between two written numbers lose their division, whole powers become products,
 * comments go. Drivers do not reliably do this themselves, and a smaller program opens sooner on a phone.
 */
export const tight = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, '')
  .replace(/\bramp\(\s*(-?\s*\d[\d.]*)\s*,\s*(-?\s*\d[\d.]*)\s*,/g, (_m, a: string, b: string) => { const d = num(b) - num(a); return `rise( ${lit(num(a))}, ${lit(1 / (Math.abs(d) < 1e-7 ? 1e-7 : d))},`; })
  .replace(/\bpower\( (\w+), (3|4|5|6|7|24)\.0 \)/g, 'ip$2( $1 )');

/** Shader of an effect. */
export class Glow extends ShaderMaterial {
  constructor(p: ShaderMaterialParameters = {}) { super(p.fragmentShader ? { ...p, vertexShader: tight(p.vertexShader!), fragmentShader: tight(p.fragmentShader) } : p); }
}
