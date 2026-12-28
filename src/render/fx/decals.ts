import { BufferAttribute, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { Glow } from '../core/glsl';
import { GLSL_COMMON, type Globals } from '../core/materials';

/** Flat marks on the ground: contact shadows, warnings, wave fronts, cracks and circles of light. Rewritten every frame. */
export const D = { SHADE: 0, WARN: 1, FRONT: 2, CIRCLE: 3, CRACK: 4 } as const;
export class Decals {
  readonly mesh: Mesh; private readonly at: InstancedBufferAttribute; private readonly hue: InstancedBufferAttribute; private readonly arg: InstancedBufferAttribute; private readonly geo: InstancedBufferGeometry; private readonly mat: ShaderMaterial; private n = 0;
  /** `over` draws after dust and sparks: for whatever the player must be able to read */
  constructor(G: Globals, private readonly max: number, over = false) {
    const g = this.geo = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (k: string): InstancedBufferAttribute => { const a = new InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.at = at('at'); this.hue = at('hue'); this.arg = at('arg');
    this.mat = new Glow({
      name: 'marcas', uniforms: { ...G }, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: /* glsl */`attribute vec4 at, hue, arg; varying vec2 vP; varying vec4 vH, vA; varying vec3 vWp; void main() { vP = position.xz; vH = hue; vA = vec4( arg.xyz, at.w ); vWp = at.xyz + position * at.w; gl_Position = projectionMatrix * viewMatrix * vec4( vWp, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec4 vH, vA; varying vec3 vWp;
// vA: kind, progress, strength, radius
void main() {
  float r = length( vP ), an = turn( vP.y, vP.x ), R = vA.w, q = vA.y; int k = int( vA.x + 0.5 ); vec3 c = vH.rgb; float a = 0.0, s = 0.0, px = 1.0 / max( R, 0.05 );
  vec4 n = noiseTex( vWp.xz * 0.23 ), m = noiseTex( vWp.xz * 0.71 + 0.3 );
  if ( r > 1.0 ) discard;
  if ( k == 0 ) { s = power( max( 0.0, 1.0 - r ), 1.4 ) * vA.z; gl_FragColor = vec4( 0.0, 0.0, 0.0, share( s ) ); return; }
  if ( k == 1 ) { // danger: a hot rim that is always there and a fill that closes in as the blow nears
    float rim = exp( - sq( ( r - 1.0 + 0.09 * px ) / ( 0.055 * px ) ) ) * 1.5, veins = ramp( 0.52, 0.44, abs( n.r - 0.5 ) * 6.0 + ( m.g - 0.5 ) * 0.5 ) * ramp( 1.0, 0.3, r );
    float fill = ramp( q + 0.03, q - 0.06 * px - 0.02, r ) * ( 0.16 + 0.24 * ramp( q - 0.35, q, r ) ), ticks = step( 0.8, sin( an * 12.0 + uTime * 1.4 ) ) * exp( - sq( ( r - 0.86 ) * 22.0 ) );
    float beat = 0.8 + 0.2 * sin( uTime * ( 9.0 + q * 16.0 ) ), small = ramp( 7.0, 3.0, R ); // a whole hall of cracks would bury the rim that matters
    a = ( rim * beat + fill * ( 0.5 + 0.5 * small ) + veins * ( 0.15 + q * 0.6 ) * ( 0.12 + 0.88 * small ) + ticks * 0.8 ) * ramp( 0.0, 0.08, q ) * vA.z; s = ( 0.46 + 0.22 * q ) * ramp( 1.0, 0.93, r ) * vA.z * ( 0.6 + 0.4 * small ); c = mix( c, vec3( 1.0, 0.72, 0.4 ), ramp( 0.8, 1.0, q ) * 0.5 );
  } else if ( k == 2 ) { // travelling wave: q is the front, in radii
    float d = ( r - q ) * R; float head = exp( - sq( d / 0.16 ) ) * 2.4, tail = ( d < 0.0 ? exp( d * 0.95 ) : 0.0 ) * ( 0.25 + n.g * 0.8 ) * ( 0.45 + m.r * 0.7 ); a = ( head + tail * 0.8 ) * vA.z * ramp( 1.0, 0.88, r ); s = clamp( tail * 0.5, 0.0, 0.5 ) * vA.z;
  } else if ( k == 3 ) { // circle of old writing, and a ripple of light that leaves its middle
    float b1 = exp( - sq( ( r - 0.93 ) * R * 30.0 ) ), b2 = exp( - sq( ( r - 0.7 ) * R * 40.0 ) ); float gl = step( 0.25, fract( an * 3.8197 + uTime * 0.05 ) ) * step( 0.35, noiseLod( vec2( floor( an * 11.459 ) * 0.113, 0.3 ), 0.0 ).a ) * ramp( 0.07, 0.03, abs( r - 0.815 ) );
    a = ( b1 * 0.85 + b2 * 0.5 + gl * 0.42 + exp( - r * r * 5.0 ) * 0.2 + exp( - sq( ( r - q ) * 18.0 ) ) * ( 1.0 - q ) * 0.3 * step( 0.001, q ) ) * vA.z;
  } else { // glowing cracks that cool down
    float w = abs( n.r - 0.5 ) * 7.0 + abs( m.b - 0.5 ) * 1.6; float cr = ramp( 0.55, 0.1, w ) * ramp( 1.0, 0.35, r + ( m.r - 0.5 ) * 0.5 ); a = cr * power( 1.0 - q, 2.2 ) * 1.6 * vA.z; s = ( cr * 0.8 + ramp( 0.9, 0.1, r ) * 0.3 ) * ramp( 1.0, 0.5, q ) * vA.z; }
  float f = 1.0 - fogAmount( vWp, cameraPosition );
  gl_FragColor = overlay( vec4( sane( c * a * f * 1.7 ), share( s * f ) ) );
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = over ? 72 : 57; this.mesh.matrixAutoUpdate = false;
  }
  begin(): void { this.n = 0; }
  put(kind: number, x: number, y: number, z: number, radius: number, r: number, g: number, b: number, progress = 0, strength = 1): void { if (this.n >= this.max || radius <= 0) return; const i = this.n++; this.at.setXYZW(i, x, y, z, radius); this.hue.setXYZW(i, r, g, b, 1); this.arg.setXYZW(i, kind, progress, strength, 0); }
  end(): void { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const a of [this.at, this.hue, this.arg]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
