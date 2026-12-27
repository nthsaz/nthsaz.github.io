import { InstancedBufferAttribute, type Mesh, type Vector3 } from 'three';
import type { Glow } from '../core/glsl';
import { hash } from '../core/math';
import { RAY, rayMesh, rayShape } from '../fx/rays';
import { EDGES } from './layout';

/** Moonlight made visible where it falls through the broken cathedral: soft leaning cards, one batch. */
export class Shafts {
  readonly mesh: Mesh;
  constructor(mat: Glow, moon: Vector3, few: boolean) {
    const at: number[] = [], arg: number[] = [], hue: number[] = [];
    const beam = (x: number, y: number, z: number, floor: number, w: number, k: number, c: [number, number, number] = [1, 1, 1]): void => { const t = (y - floor) / moon.y + 1.2; at.push(x + moon.x * 1.2, y + moon.y * 1.2, z + moon.z * 1.2, w); arg.push(-moon.x * t, -moon.y * t, -moon.z * t, RAY.SHAFT); hue.push(...c, k); };
    for (const e of EDGES) if (e.floor.area === 'catedral' && e.floor.y0 === e.floor.y1 && e.floor.id !== 'portao2' && (e.side === 'W' || e.side === 'N')) {
      if (e.floor.id === 'nave' && e.side === 'N') continue; const wall = e.side === 'W' ? e.floor.x0 : e.floor.z0, len = e.b - e.a, n = Math.max(1, Math.round(len / 7.4)), f = e.floor.y0; if (e.floor.id === 'arena2' && e.side === 'N') { for (const x of [-15.4, -9.6, 9.6, 15.4]) beam(x, f + 8.2, wall - 0.4, f, 2.2, 0.75, [0.82, 0.86, 1.15]); continue; }
      for (let i = 0; i < n; i++) { const c = e.a + (len / n) * (i + 0.5), h = hash(Math.round(c * 3), Math.round(wall * 3), 91); if (few && i % 2) continue; const x = e.side === 'W' ? wall - 0.5 : c, z = e.side === 'W' ? c : wall - 0.5; beam(x, f + 6.4, z, f, 3.1, 0.62 + h * 0.4); if (h > 0.3) beam(x, f + 14.2, z, f, 2.3, 0.55 + h * 0.3); }
    }
    // the rose spreads one great tinted shaft over the crossing
    for (const [x, y, w, k, c] of [[0, 14, 7.6, 1.05, [0.92, 0.86, 1.25]], [-1.9, 15.6, 2.6, 0.5, [0.7, 0.85, 1.5]], [2.2, 12.4, 2.4, 0.5, [1.35, 0.8, 0.95]]] as [number, number, number, number, [number, number, number]][]) beam(x, 4 + y, -200.4, 4, w, k, c);
    const g = rayShape(); g.setAttribute('at', new InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('arg', new InstancedBufferAttribute(new Float32Array(arg), 4)); g.setAttribute('hue', new InstancedBufferAttribute(new Float32Array(hue), 4)); g.instanceCount = at.length / 4; this.mesh = rayMesh(g, mat, 63);
  }
  update(cz: number): void { this.mesh.visible = cz < -136 && cz > -262; }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}
