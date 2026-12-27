import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import type { ActorView } from '../actors/view';
import { GLSL_COMMON, type Globals } from '../core/materials';
import { lerp, wrapPi } from '../core/math';

const POOL = 8, SEG = 44, KEEP = 0.15;
interface Ribbon { owner: number; n: number; /** ax ay az bx by bz time */ p: Float32Array; hue: [number, number, number]; power: number; live: boolean }

/** Ribbons behind cutting edges. Frames are joined along an arc around the fighter, so slow machines still see a curve. */
export class Trails {
  readonly mesh: Mesh; private readonly pool: Ribbon[] = []; private readonly pos: BufferAttribute; private readonly inf: BufferAttribute; private readonly mat: ShaderMaterial; private readonly geo: BufferGeometry;
  constructor(G: Globals) {
    for (let i = 0; i < POOL; i++) this.pool.push({ owner: -1, n: 0, p: new Float32Array(SEG * 7), hue: [1, 1, 1], power: 1, live: false });
    const v = POOL * SEG * 2, idx: number[] = []; for (let r = 0; r < POOL; r++) for (let i = 0; i < SEG - 1; i++) { const a = (r * SEG + i) * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    const g = this.geo = new BufferGeometry(); g.setAttribute('position', this.pos = new BufferAttribute(new Float32Array(v * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute); g.setAttribute('inf', this.inf = new BufferAttribute(new Float32Array(v * 4), 4).setUsage(DynamicDrawUsage) as BufferAttribute); g.setIndex(idx);
    const hue = new Float32Array(v * 4); g.setAttribute('hue', new BufferAttribute(hue, 4).setUsage(DynamicDrawUsage));
    this.mat = new ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `attribute vec4 inf, hue; varying vec4 vI, vH; varying vec3 vWp; void main() { vI = inf; vH = hue; vWp = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: /* glsl */`${GLSL_COMMON}
varying vec4 vI, vH; varying vec3 vWp;
void main() { float u = vI.x, a = vI.y; if ( a <= 0.001 ) discard; float n = noiseTex( vec2( vI.z * 0.9, u * 0.35 ) ).r;
  float edge = smoothstep( 1.0, 0.93, u ) * ( exp( - ( 1.0 - u ) * 9.0 ) * 1.5 + pow( u, 2.0 ) * 0.42 ) * ( 0.55 + n * 0.8 );
  gl_FragColor = vec4( vH.rgb * edge * a * a * vH.a * ( 1.0 - fogAmount( vWp, cameraPosition ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 66; this.mesh.matrixAutoUpdate = false;
  }
  private push(r: Ribbon, ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number): void { const p = r.p; if (r.n === SEG) { p.copyWithin(0, 7); r.n--; } const o = r.n++ * 7; p[o] = ax; p[o + 1] = ay; p[o + 2] = az; p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz; p[o + 6] = t; }

  sample(v: ActorView, time: number, hue: [number, number, number], power: number): void {
    let r = this.pool.find(q => q.owner === v.id); const on = v.cutting > 0.05;
    if (!on) { if (r) r.live = false; return; }
    if (!r || !r.live) { r = r ?? this.pool.find(q => q.owner < 0) ?? this.pool[0]; r.owner = v.id; r.n = 0; r.live = true; }
    r.hue = hue; r.power = power * v.cutting;
    // the ribbon reaches a little past the tip, where the blow lands
    const A = v.edgeA, B = v.edgeB, x = 1.16, bx = A.x + (B.x - A.x) * x, by = A.y + (B.y - A.y) * x, bz = A.z + (B.z - A.z) * x, cx = v.pos.x, cz = v.pos.z;
    if (r.n) {
      const o = (r.n - 1) * 7, p = r.p, t0 = p[o + 6], ax0 = p[o], ay0 = p[o + 1], az0 = p[o + 2], bx0 = p[o + 3], by0 = p[o + 4], bz0 = p[o + 5];
      const th0 = Math.atan2(bx0 - cx, bz0 - cz), dth = wrapPi(Math.atan2(bx - cx, bz - cz) - th0), ph0 = Math.atan2(ax0 - cx, az0 - cz), dph = wrapPi(Math.atan2(A.x - cx, A.z - cz) - ph0), rb0 = Math.hypot(bx0 - cx, bz0 - cz), rb1 = Math.hypot(bx - cx, bz - cz), ra0 = Math.hypot(ax0 - cx, az0 - cz), ra1 = Math.hypot(A.x - cx, A.z - cz);
      const steps = Math.min(8, Math.floor(Math.max(Math.abs(dth), Math.abs(by - by0) / 1.6) / 0.16));
      for (let i = 1; i <= steps; i++) { const k = i / (steps + 1), tb = th0 + dth * k, ta = ph0 + dph * k, rb = lerp(rb0, rb1, k), ra = lerp(ra0, ra1, k); this.push(r, cx + Math.sin(ta) * ra, lerp(ay0, A.y, k), cz + Math.cos(ta) * ra, cx + Math.sin(tb) * rb, lerp(by0, by, k), cz + Math.cos(tb) * rb, lerp(t0, time, k)); }
    }
    this.push(r, A.x, A.y, A.z, bx, by, bz, time);
  }
  update(time: number): void {
    const P = this.pos.array as Float32Array, I = this.inf.array as Float32Array, h = this.geo.getAttribute('hue') as BufferAttribute, H = h.array as Float32Array; let any = false;
    this.pool.forEach((r, ri) => {
      let first = 0; while (first < r.n && time - r.p[first * 7 + 6] > KEEP) first++; if (first >= r.n - (r.live ? 0 : 1) && !r.live) { r.n = 0; r.owner = -1; }
      for (let i = 0; i < SEG; i++) {
        const v = (ri * SEG + i) * 2, k = Math.min(r.n - 1, i), o = Math.max(0, k) * 7, dead = r.n < 2 || k < first, a = dead ? 0 : 1 - (time - r.p[o + 6]) / KEEP;
        for (let s = 0; s < 2; s++) { const w = v + s; P[w * 3] = r.p[o + s * 3]; P[w * 3 + 1] = r.p[o + s * 3 + 1]; P[w * 3 + 2] = r.p[o + s * 3 + 2]; I[w * 4] = s; I[w * 4 + 1] = a; I[w * 4 + 2] = i / SEG + ri * 0.37; H[w * 4] = r.hue[0]; H[w * 4 + 1] = r.hue[1]; H[w * 4 + 2] = r.hue[2]; H[w * 4 + 3] = r.power; }
        if (a > 0) any = true;
      }
    });
    this.mesh.visible = any; if (any) { this.pos.needsUpdate = true; this.inf.needsUpdate = true; h.needsUpdate = true; }
  }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
