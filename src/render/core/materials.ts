import { Color, CustomBlending, DoubleSide, FrontSide, type IUniform, Matrix4, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, type Texture, Vector2, Vector3, Vector4 } from 'three';
import type { Quality } from '../api';
import { GLSL_FOG, GLSL_SAFE, tight } from './glsl';
import { SURFACE_VERT, surfaceFrag } from './surface';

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
  /** what stands between a wall and a lens that went through it is not drawn: from and to along x, from and to along z; and how much of it is gone (x, z), above what height */
  uSlab: IUniform<Vector4>; uSlabOn: IUniform<Vector3>;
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
  uLow: { value: new Color(0x9fb8b4) }, uBand: { value: new Vector4(0.08, 0.4, 0.7, 0.3) }, uFill: { value: new Color(0.6, 0.6, 0.6) }, uFocus: { value: new Vector4(0, -99, 0, 0.7) }, uSlab: { value: new Vector4() }, uSlabOn: { value: new Vector3() },
  uFoot: { value: new Vector4(0, -99, 0, 0) }, uMirror: { value: null }, uMirrorMat: { value: new Matrix4() }, uMirrorAt: { value: new Vector2() },
});

/** Sky, fog and detail-texture functions used by every shader in the game. */
export const GLSL_COMMON = /* glsl */`${GLSL_SAFE}
uniform highp sampler2DArray uDet;
uniform float uTime, uAmb;
uniform vec3 uMoonDir, uMoonGlow, uZen, uHor, uGnd, uWarm, uLow;
uniform vec4 uWind, uBand;
vec4 noiseTex( vec2 p ) { return texture( uDet, vec3( p, 15.0 ) ); }
/** For reads inside a branch or a loop, where automatic mip levels are undefined: at a fixed level, or with the footprint measured beforehand. */
vec4 noiseLod( vec2 p, float l ) { return textureLod( uDet, vec3( p, 15.0 ), l ); }
vec4 noiseGrad( vec2 p, vec2 dx, vec2 dy ) { return textureGrad( uDet, vec3( p, 15.0 ), dx, dy ); }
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
/** What a rough surface gathers from the whole half of the sky it faces: skyRad with r = 1, worked out. */
vec3 skyDif( vec3 d ) {
  float m = max( dot( d, uMoonDir ), 0.0 ); return mix( uGnd, mix( uHor, uZen, ramp( - 0.2975, 1.35, d.y ) ), ramp( - 0.95, 0.37, d.y ) ) + uMoonGlow * ( m * m * sqrt( m ) * 0.3 );
}
vec3 fogTint( vec3 d ) {
  float m = max( dot( d, uMoonDir ), 0.0 );
  return skyGrad( d ) + uMoonGlow * ( power( m, 5.0 ) * 0.2 + power( m, 24.0 ) * 0.16 );
}
${GLSL_FOG}vec3 applyFog( vec3 c, vec3 wp, vec3 cam ) { return mix( c, fogTint( unit( wp - cam ) ), fogAmount( wp, cam ) ); }
`;

/** Per layer: tiles per metre, normal strength, colour contrast, roughness swing. A uniform array and never a constant one: some phone drivers wreck the whole vertex stage when a constant array is indexed by a variable. */
const LAYERS = [
  [2, 0.35, 0.55, 0.3], [0.5, 1, 1, 0.8], [0.3333, 1, 1, 0.9], [0.6667, 1, 0.9, 0.5], [1, 0.8, 1, 0.6], [2, 0.55, 0.95, 0.9], [2, 0.55, 0.7, 0.3], [1.3333, 0.9, 1, 0.5],
  [0.2778, 0.7, 1, 1], [4, 0.5, 0.9, 0.7], [3, 1, 1, 0.4], [0.45, 1, 1, 0.8], [0.8333, 1, 1, 0.4], [2, 0.35, 0.8, 0.9], [0.6, 0.9, 1, 0.4], [1, 0, 0, 0],
].map(v => new Vector4(...v));
/** Masonry and ground; what grows on it; whoever moves and whatever they hold. */
export type UberKind = 'world' | 'sway' | 'body';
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
  /** 1 turns a body into an echo */
  uGhost: IUniform<number>;
}
export type UberMaterial = MeshStandardMaterial & { u: UberUniforms };

export function createUber(G: Globals, kind: UberKind, q: Quality, ghost = false): UberMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: kind === 'sway' ? DoubleSide : FrontSide }) as UberMaterial;
  const u: UberUniforms = m.u = {
    uRim: { value: new Vector4(0.35, 0.5, 0.6, 3) }, uFlash: { value: new Vector4(1, 0.9, 0.8, 0) },
    uDissolve: { value: new Vector4(0, 6, 2, 0) }, uDissolveCol: { value: new Color(0xffb866) }, uGlow: { value: 1 },
    uSheen: { value: new Vector4(1, 0.7, 0.4, 0) }, uAge: { value: new Vector4(0.4, 0.4, 0, 0) }, uMoss: { value: new Color(0x3c4a2c) }, uKey: { value: 1 }, uGhost: { value: ghost ? 1 : 0 },
  };
  m.defines = { STANDARD: '', Q: q === 'baixa' ? 0 : q === 'media' ? 1 : 2, [kind === 'body' ? 'K_BODY' : 'K_WORLD']: '', KNEE: kind === 'body' ? '0.12' : '0.5' };
  if (kind === 'sway') m.defines.K_SWAY = '';
  // bodies and echoes share one program and one state: colour is laid over what is behind by its alpha, which is 1 for whoever is solid
  if (kind === 'body') { m.blending = CustomBlending; m.blendSrc = m.blendSrcAlpha = OneFactor; m.blendDst = m.blendDstAlpha = OneMinusSrcAlphaFactor; } m.transparent = ghost;
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, G, u, { uLayer: { value: LAYERS } }); sh.vertexShader = VERT; sh.fragmentShader = FRAG; };
  m.customProgramCacheKey = () => 'surface';
  return m;
}
const VERT = tight(SURFACE_VERT), FRAG = tight(surfaceFrag(GLSL_COMMON));
/** `Material.clone` forgets the defines and the hooks. */
export function cloneUber(m: UberMaterial): UberMaterial {
  const c = m.clone() as UberMaterial; c.u = m.u; c.defines = { ...m.defines }; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; return c;
}
