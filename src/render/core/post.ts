import { HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, RGBAFormat, ShaderMaterial, Vector2, Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Quality } from '../api';
import { GLSL_SAFE, Glow } from './glsl';
import { fullTriangle } from './sky';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** HDR scene target -> dual-filter bloom -> ACES, grading, vignette and hit punch in one composite. */
export class Post {
  readonly target: WebGLRenderTarget;
  private levels: WebGLRenderTarget[] = [];
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new Mesh(fullTriangle());
  private down: ShaderMaterial; private up: ShaderMaterial; private comp: ShaderMaterial;
  readonly bloom = { strength: 0.62, threshold: 1.05 };
  /** x = radial smear, y = desaturation, z = white lift, w = vignette */
  readonly fx = new Vector4(0, 0, 0, 1);
  readonly lift = new Vector3(0.0, 0.004, 0.012); readonly tint = new Vector3(1, 1, 1);

  constructor(private gl: WebGLRenderer, private q: Quality) {
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, samples: q === 'alta' ? 4 : 2, depthBuffer: true });
    this.down = new Glow({
      name: 'brilho-1', uniforms: { t: { value: null }, px: { value: new Vector2() }, th: { value: 0 } }, vertexShader: VERT, blending: NoBlending, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`${GLSL_SAFE}
uniform sampler2D t; uniform vec2 px; uniform float th; varying vec2 vUv;
vec3 s( vec2 o ) { return min( vec3( 7.0 ), max( vec3( 0.0 ), textureLod( t, vUv + o * px, 0.0 ).rgb ) ); }
void main() { vec3 a = s( vec2( - 1.0, - 1.0 ) ), b = s( vec2( 1.0, - 1.0 ) ), c = s( vec2( - 1.0, 1.0 ) ), d = s( vec2( 1.0, 1.0 ) ), e = s( vec2( 0.0 ) );
  if ( th > 0.0 ) { // luminance weighting stops single hot pixels from flickering
    vec4 w = 1.0 / ( 1.0 + vec4( max( a.r, max( a.g, a.b ) ), max( b.r, max( b.g, b.b ) ), max( c.r, max( c.g, c.b ) ), max( d.r, max( d.g, d.b ) ) ) ); vec3 m = ( a * w.x + b * w.y + c * w.z + d * w.w ) / dot( w, vec4( 1.0 ) );
    float l = max( m.r, max( m.g, m.b ) ); gl_FragColor = vec4( m * ramp( th * 0.7, th * 1.7, l ), 1.0 );
  } else gl_FragColor = vec4( ( a + b + c + d + e * 4.0 ) * 0.125, 1.0 ); }`,
    });
    this.up = new Glow({
      name: 'brilho-2', uniforms: { t: { value: null }, base: { value: null }, px: { value: new Vector2() }, k: { value: 0.7 } }, vertexShader: VERT, blending: NoBlending, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`uniform sampler2D t, base; uniform vec2 px; uniform float k; varying vec2 vUv;
vec3 s( float x, float y ) { return textureLod( t, vUv + vec2( x, y ) * px, 0.0 ).rgb; }
void main() { vec3 c = s( 0.0, 0.0 ) * 4.0 + ( s( 1.0, 0.0 ) + s( - 1.0, 0.0 ) + s( 0.0, 1.0 ) + s( 0.0, - 1.0 ) ) * 2.0 + s( 1.0, 1.0 ) + s( - 1.0, 1.0 ) + s( 1.0, - 1.0 ) + s( - 1.0, - 1.0 );
  gl_FragColor = vec4( textureLod( base, vUv, 0.0 ).rgb + c / 16.0 * k, 1.0 ); }`,
    });
    this.comp = new Glow({
      name: 'imagem', uniforms: { t: { value: null }, b: { value: null }, uB: { value: 0.6 }, uFx: { value: this.fx }, uT: { value: 0 }, uAsp: { value: 1.6 }, uLift: { value: this.lift }, uTint: { value: this.tint }, uCut: { value: 0 }, toneMappingExposure: { value: 1 } },
      vertexShader: VERT, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
      fragmentShader: /* glsl */`${GLSL_SAFE}
uniform sampler2D t, b; uniform float uB, uT, uAsp, uCut; uniform vec4 uFx; uniform vec3 uLift, uTint; varying vec2 vUv;
#include <tonemapping_pars_fragment>
void main() {
  vec2 c = vUv - 0.5; vec3 col; float al = 1.0;
  if ( uFx.x > 0.001 ) { col = vec3( 0.0 ); for ( int i = 0; i < 5; i ++ ) { float k = 1.0 - uFx.x * float( i ) * 0.012; col += vec3( textureLod( t, 0.5 + c * ( k + uFx.x * 0.006 ), 0.0 ).r, textureLod( t, 0.5 + c * k, 0.0 ).g, textureLod( t, 0.5 + c * ( k - uFx.x * 0.006 ), 0.0 ).b ); } col *= 0.2; }
  else { vec4 s = textureLod( t, vUv, 0.0 ); col = s.rgb; if ( uCut > 0.5 ) { al = s.a; col /= max( al, 0.004 ); } } // a portrait keeps its outline
  col = sane( col ) + sane( textureLod( b, vUv, 0.0 ).rgb ) * uB;
  col = ACESFilmicToneMapping( col * uTint );
  col = pow( max( vec3( 1e-6 ), col ), vec3( 1.0 / 2.2 ) );
  float l = dot( col, vec3( 0.3, 0.59, 0.11 ) );
  col = mix( vec3( l ), col, 1.08 - uFx.y );
  col = col + uLift * ( 1.0 - l ) + uFx.z;
  col = mix( col, col * col * ( 3.0 - 2.0 * col ), 0.22 );
  float v = dot( c * vec2( min( uAsp, 1.6 ), 1.1 ), c * vec2( min( uAsp, 1.6 ), 1.1 ) );
  col *= 1.0 - ramp( 0.18, 1.0, v ) * 0.62 * uFx.w;
  float n = fract( sin( dot( gl_FragCoord.xy + fract( uT ) * 61.0, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  gl_FragColor = vec4( col + ( n - 0.5 ) * 0.014, al );
}`,
    });
    this.quad.frustumCulled = false;
  }

  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
    for (const l of this.levels) l.dispose();
    this.levels = [];
    const n = this.q === 'alta' ? 6 : 4;
    let a = this.q === 'alta' ? w >> 1 : w >> 2, b = this.q === 'alta' ? h >> 1 : h >> 2;
    for (let i = 0; i < n && a > 7 && b > 7; i++, a >>= 1, b >>= 1) this.levels.push(new WebGLRenderTarget(a, b, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
    // the upsample chain writes into twins so no target is read while written
    for (let i = 0, m = this.levels.length - 1; i < m; i++) this.levels.push(this.levels[i].clone());
    this.comp.uniforms.uAsp.value = w / h;
  }

  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null): void { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.quad, this.cam); }

  render(exposure: number, time: number): void {
    const n = (this.levels.length + 1) >> 1, L = this.levels;
    let src = this.target;
    for (let i = 0; i < n; i++) {
      this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.th.value = i ? 0 : this.bloom.threshold;
      this.pass(this.down, L[i]); src = L[i];
    }
    for (let i = n - 2; i >= 0; i--) {
      this.up.uniforms.t.value = src.texture; this.up.uniforms.base.value = L[i].texture; this.up.uniforms.px.value.set(1 / src.width, 1 / src.height); this.up.uniforms.k.value = 0.85;
      this.pass(this.up, L[n + i]); src = L[n + i];
    }
    const u = this.comp.uniforms;
    u.t.value = this.target.texture; u.b.value = src.texture; u.uB.value = this.bloom.strength / Math.max(1, n * 0.55); u.toneMappingExposure.value = exposure; u.uT.value = time;
    this.pass(this.comp, null);
  }
  /** Finishes a small picture with a transparent ground the way the screen is finished, without bloom, vignette or tint. */
  portrait(from: WebGLRenderTarget, to: WebGLRenderTarget, exposure: number): void {
    const u = this.comp.uniforms; u.t.value = u.b.value = from.texture; u.uB.value = 0; u.uFx.value = NONE; u.uLift.value = ZERO; u.uTint.value = ONE; u.uCut.value = 1; u.toneMappingExposure.value = exposure; this.pass(this.comp, to); u.uFx.value = this.fx; u.uLift.value = this.lift; u.uTint.value = this.tint; u.uCut.value = 0;
  }
  /** Its three programs, each run once over a few pixels. */
  samples(): { mat: ShaderMaterial; to: WebGLRenderTarget | null; go(): void }[] {
    const small = this.levels[this.levels.length - 1] ?? null, pic = this.target.texture;
    return [this.down, this.up, this.comp].map((mat, i) => { const to = i < 2 ? small : null; return { mat, to, go: () => { for (const k of ['t', 'b', 'base']) if (mat.uniforms[k]) mat.uniforms[k].value = pic; this.pass(mat, to); } }; });
  }
  dispose(): void { this.target.dispose(); for (const l of this.levels) l.dispose(); this.down.dispose(); this.up.dispose(); this.comp.dispose(); this.quad.geometry.dispose(); }
}
const NONE = new Vector4(), ZERO = new Vector3(), ONE = new Vector3(1, 1, 1);
