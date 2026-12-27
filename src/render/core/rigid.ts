import { Bone, BufferAttribute, type BufferGeometry, DetachedBindMode, Matrix4, MeshDepthMaterial, Skeleton, SkinnedMesh } from 'three';
import type { UberMaterial } from './materials';

/** A skeleton of a single bone that never moves. */
class Still extends Skeleton {
  constructor() { super([new Bone()], [new Matrix4()]); (this.boneMatrices as Float32Array).set(new Matrix4().elements); }
  override update(): void { if (!this.boneTexture) this.computeBoneTexture(); }
}
const STILL = new Still(), IDENT = new Matrix4();

/** Shadow material of everything with bones. three's own one would be prepared again each time it goes from masonry to a body and back. */
export const BODY_DEPTH = new MeshDepthMaterial();

/** Binds every vertex to the still bone. */
const still = (g: BufferGeometry): BufferGeometry => {
  if (g.getAttribute('skinIndex')) return g; const n = g.getAttribute('position').count, w = new Uint8Array(n * 4); for (let i = 0; i < w.length; i += 4) w[i] = 255;
  g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(n * 4), 4)); g.setAttribute('skinWeight', new BufferAttribute(w, 4, true)); return g;
};

/** Something stiff: a weapon, a bell, a gate. Drawn as a body with one still bone, so all of them share the bodies' program and a phone has one less to build. */
export class Rigid extends SkinnedMesh {
  constructor(geo: BufferGeometry, mat: UberMaterial) { super(still(geo), mat); this.bindMode = DetachedBindMode; this.bind(STILL, IDENT); this.boundingSphere = geo.boundingSphere; this.customDepthMaterial = BODY_DEPTH; }
}
