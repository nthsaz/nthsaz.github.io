import { AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type Vector3 } from 'three';
import { GLSL_SAFE } from '../core/glsl';
import { GLSL_COMMON, type Globals } from '../core/materials';
import { hash } from '../core/math';
import { EDGES } from './layout';

/** Moonlight made visible where it falls through the broken cathedral: soft leaning cards, one batch. */
export class Shafts {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial;
  constructor(G: Globals, moon: Vector3, few: boolean) {
    const a: number[] = [], b: number[] = [], hue: number[] = [];
    const beam = (x: number, y: number, z: number, floor: number, w: number, k: number, c: [number, number, number] = [1, 1, 1]): void => { const t = (y - floor) / moon.y; a.push(x + moon.x * 1.2, y + moon.y * 1.2, z + moon.z * 1.2, w); b.push(x - moon.x * t, floor, z - moon.z * t, k); hue.push(...c); };
    for (const e of EDGES) if (e.floor.area === 'catedral' && e.floor.y0 === e.floor.y1 && e.floor.id !== 'portao2' && (e.side === 'W' || e.side === 'N')) {
      if (e.floor.id === 'nave' && e.side === 'N') continue; const at = e.side === 'W' ? e.floor.x0 : e.floor.z0, len = e.b - e.a, n = Math.max(1, Math.round(len / 7.4)), f = e.floor.y0; if (e.floor.id === 'arena2' && e.side === 'N') { for (const x of [-15.4, -9.6, 9.6, 15.4]) beam(x, f + 8.2, at - 0.4, f, 2.2, 0.75, [0.82, 0.86, 1.15]); continue; }
      for (let i = 0; i < n; i++) { const c = e.a + (len / n) * (i + 0.5), h = hash(Math.round(c * 3), Math.round(at * 3), 91); if (few && i % 2) continue; const x = e.side === 'W' ? at - 0.5 : c, z = e.side === 'W' ? c : at - 0.5; beam(x, f + 6.4, z, f, 3.1, 0.62 + h * 0.4); if (h > 0.3) beam(x, f + 14.2, z, f, 2.3, 0.55 + h * 0.3); }
    }
    // the rose spreads one great tinted shaft over the crossing
    for (const [x, y, w, k, c] of [[0, 14, 7.6, 1.05, [0.92, 0.86, 1.25]], [-1.9, 15.6, 2.6, 0.5, [0.7, 0.85, 1.5]], [2.2, 12.4, 2.4, 0.5, [1.35, 0.8, 0.95]]] as [number, number, number, number, [number, number, number]][]) beam(x, 4 + y, -200.4, 4, w, k, c);
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('from', new InstancedBufferAttribute(new Float32Array(a), 4)); g.setAttribute('to', new InstancedBufferAttribute(new Float32Array(b), 4)); g.setAttribute('hue', new InstancedBufferAttribute(new Float32Array(hue), 3)); g.instanceCount = a.length / 4;
    this.mat = new ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */`${GLSL_SAFE}
attribute vec4 from, to; attribute vec3 hue; varying vec2 vP; varying vec3 vWp, vH; varying float vK, vS;
void main() { vec3 ax = unit( to.xyz - from.xyz ), m = ( from.xyz + to.xyz ) * 0.5, side = cross( ax, unit( cameraPosition - m ) ); float l = length( side ); side /= max( l, 0.001 );
  vP = position.xy; vK = to.w * ramp( 0.05, 0.35, l ); vH = hue; vS = fract( from.x * 0.37 + from.z * 0.13 ); vWp = mix( from.xyz, to.xyz, position.y ) + side * position.x * from.w * 0.62; gl_Position = projectionMatrix * viewMatrix * vec4( vWp, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec2 vP; varying vec3 vWp, vH; varying float vK, vS;
void main() {
  float x = vP.x, y = vP.y, d = distance( vWp, cameraPosition ), t = uTime;
  float streak = noiseTex( vec2( x * 0.16 + vS * 5.0, vS + t * 0.0016 ) ).r * 0.6 + noiseTex( vec2( x * 0.42 + vS * 3.0, y * 0.05 - t * 0.003 ) ).g * 0.4, dust = noiseTex( vWp.xy * 0.11 + vec2( t * 0.006, - t * 0.004 ) ).b;
  float k = power( 1.0 - x * x, 1.6 ) * ramp( 0.3, 0.72, streak ) * ( 0.62 + dust * 0.76 ) * ramp( 0.0, 0.1, y ) * mix( 1.0, 0.22, y ) * ramp( 1.0, 0.8, y );
  float m = max( dot( unit( vWp - cameraPosition ), uMoonDir ), 0.0 );
  k *= vK * ( 0.05 + 0.16 * m * m * m ) * ramp( 2.0, 7.0, d ) * ( 1.0 - fogAmount( vWp, cameraPosition ) );
  gl_FragColor = vec4( sane( uMoonGlow * vH * k ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 63; this.mesh.matrixAutoUpdate = false;
  }
  update(cz: number): void { this.mesh.visible = cz < -136 && cz > -262; }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
