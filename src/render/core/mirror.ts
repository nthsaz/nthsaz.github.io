import { DataTexture, HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, type Scene, Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Globals } from './materials';

/** Layer of the light stand-ins that throw shadows. The reflection draws the same ones. */
export const CAST = 2;
/** Layer of whatever is drawn once, very small, only to have it ready. All lights reach it, because their number is part of each program. */
export const PROBE = 3, PROBE_SHADOW = 4;

/** A real reflection for still water and polished floors: the stand-ins seen from below the surface, at half size. */
export class Mirror {
  readonly target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true });
  private readonly cam = new PerspectiveCamera(); private readonly none = new DataTexture(new Uint8Array(4), 1, 1); private readonly flip = new Matrix4().makeScale(1, -1, 1); private readonly over = new Matrix4(); private readonly plane = new Vector4();
  constructor(private readonly G: Globals, private readonly k: number) { this.none.needsUpdate = true; this.cam.layers.set(CAST); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false; this.off(); }
  setSize(w: number, h: number): void { const f = Math.min(this.k, 900 / w); this.target.setSize(Math.max(8, Math.round(w * f)), Math.max(8, Math.round(h * f))); }
  off(): void { this.G.uMirror.value = this.none; this.G.uMirrorAt.value.set(0, 0); }

  /** Draws what a surface at height `y` shows to `view`. */
  render(gl: WebGLRenderer, scene: Scene, view: PerspectiveCamera, y: number): void {
    const G = this.G, c = this.cam, P = c.projectionMatrix, focus = G.uFocus.value.y;
    // the viewer mirrored in the plane; the second flip keeps triangles wound the right way round
    this.over.makeScale(1, -1, 1).setPosition(0, 2 * y, 0); c.matrixWorld.multiplyMatrices(this.over, view.matrixWorld).multiply(this.flip); c.matrixWorldInverse.copy(c.matrixWorld).invert(); P.copy(view.projectionMatrix);
    // near plane laid on the surface (Lengyel), so nothing under the water gets in
    const e = c.matrixWorldInverse.elements, p = this.plane, d = y + 0.01; p.set(e[4], e[5], e[6], 0); p.w = -(p.x * (e[4] * d + e[12]) + p.y * (e[5] * d + e[13]) + p.z * (e[6] * d + e[14]));
    const m = P.elements, qx = (Math.sign(p.x) + m[8]) / m[0], qy = (Math.sign(p.y) + m[9]) / m[5], qw = (1 + m[10]) / m[14], s = 2 / (p.x * qx + p.y * qy - p.z + p.w * qw);
    m[2] = p.x * s; m[6] = p.y * s; m[10] = p.z * s + 1; m[14] = p.w * s; c.projectionMatrixInverse.copy(P).invert();
    G.uMirror.value = this.none; G.uMirrorAt.value.set(0, y); G.uFocus.value.y = 1e5;
    const auto = gl.shadowMap.autoUpdate, a = gl.getClearAlpha(); gl.shadowMap.autoUpdate = false; gl.setClearAlpha(0); gl.setRenderTarget(this.target); gl.clear(); gl.render(scene, c); gl.setClearAlpha(a); gl.shadowMap.autoUpdate = auto; G.uFocus.value.y = focus;
    G.uMirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(P).multiply(c.matrixWorldInverse); G.uMirror.value = this.target.texture; G.uMirrorAt.value.set(1, y);
  }
  dispose(): void { this.target.dispose(); this.none.dispose(); }
}
