/**
 * Small replacements for the GLSL built-ins whose result is undefined for some inputs. Phones differ exactly there, so no shader of
 * the game calls smoothstep, pow, normalize or atan( y, x ) directly in a fragment shader (tests/render-shaders.test.ts checks it).
 */
export const GLSL_SAFE = /* glsl */`
float ramp( float a, float b, float x ) { float w = b - a, t = clamp( ( x - a ) / ( abs( w ) < 1e-7 ? 1e-7 : w ), 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
float power( float b, float e ) { return b > 1e-6 ? pow( b, e ) : 0.0; }
float sq( float x ) { return x * x; }
vec3 unit( vec3 v ) { float l = dot( v, v ); return l > 1e-12 ? v * inversesqrt( l ) : vec3( 0.0, 1.0, 0.0 ); }
vec2 unit( vec2 v ) { float l = dot( v, v ); return l > 1e-12 ? v * inversesqrt( l ) : vec2( 0.0, 1.0 ); }
float turn( float y, float x ) { return abs( x ) + abs( y ) > 1e-6 ? atan( y, x ) : 0.0; }
float share( float x ) { return min( 1.0, max( 0.0, x ) ); }
/** 0 on the line between the lens and what it follows, 1 away from it: lets effects step aside. f: point and radius. */
float aside( vec3 p, vec3 cam, vec4 f, float r ) { vec3 a = p - cam, b = f.xyz - cam; float s = dot( a, b ) / max( dot( b, b ), 1e-4 ); return max( ramp( r * 0.35, r, length( a - b * clamp( s, 0.0, 1.0 ) ) ), ramp( 0.9, 1.0, s ) ); }
/** Last step of every colour. The order of the arguments matters: max( 0, NaN ) and min( 64, NaN ) both give the first one. */
vec3 sane( vec3 c ) { return min( vec3( 64.0 ), max( vec3( 0.0 ), c ) ); }
`;
