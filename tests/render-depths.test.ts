import { describe, expect, it } from 'vitest';
import { comparesDepths } from '../src/render/core/depths';

/** A graphics context that answers `near` and `far`, and remembers what it was left like. */
function chip(near: number, far: number): { gl: WebGL2RenderingContext; left: Record<string, unknown>; made: Map<string, number> } {
  const left: Record<string, unknown> = {}, made = new Map<string, number>(), count = (k: string, n: number): void => { made.set(k, (made.get(k) ?? 0) + n); };
  const gl = new Proxy({} as Record<string, unknown>, { get: (_t, k: string) => {
    if (/^[A-Z0-9_]+$/.test(k)) return k;
    return (...a: unknown[]): unknown => {
      if (k === 'getParameter') return new Int32Array([0, 0, 640, 360]);
      if (k === 'readPixels') { (a[6] as Uint8Array).set([near, far, 0, 255]); return; }
      const m = /^(create|delete)(.+)$/.exec(k); if (m) { count(m[2]!, m[1] === 'create' ? 1 : -1); return {}; }
      if (/^(bindTexture|bindFramebuffer|useProgram|clearDepth|viewport)$/.test(k)) left[k] = a.length === 1 ? a[0] : a;
    };
  } });
  return { gl: gl as unknown as WebGL2RenderingContext, left, made };
}

describe('asking a graphics chip whether it can compare depths', () => {
  it('believes only the right pair of answers', () => {
    expect(comparesDepths(chip(255, 0).gl)).toBe(true);
    for (const [near, far] of [[0, 0], [255, 255], [0, 255], [128, 128]] as const) expect(comparesDepths(chip(near, far).gl)).toBe(false);
  });
  it('leaves everything as it was, and nothing behind', () => {
    const c = chip(255, 0); comparesDepths(c.gl);
    expect(c.left).toEqual({ bindTexture: ['TEXTURE_2D', null], bindFramebuffer: ['FRAMEBUFFER', null], useProgram: null, clearDepth: 1, viewport: [0, 0, 640, 360] });
    expect([...c.made.values()].every(n => n === 0)).toBe(true); expect(c.made.size).toBe(4);
  });
});
