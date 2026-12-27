import { describe, expect, it } from 'vitest';
import { cloneUber, createGlobals, createUber } from '../src/render/core/materials';

const SRC = import.meta.glob('../src/render/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** Template strings that hold GLSL, without comments. */
const glsl = (src: string): string[] => (src.match(/`(?:[^`\\]|\\.)*`/gs) ?? []).filter(t => /gl_FragColor|gl_Position|\bvec[234]\b|outgoingLight/.test(t)).map(t => t.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));
/** `pow` is allowed only on a base that is clamped on the spot. */
const bare = /(^|[^A-Za-z0-9_.])(smoothstep\(|normalize\(|atan\([^()]*,|inversesqrt\(|pow\((?! max\( vec3\( 1e-6 \)))/;

describe('shaders do not lean on what GLSL leaves undefined', () => {
  const all = Object.entries(SRC).filter(([f]) => !f.endsWith('glsl.ts')).map(([f, src]) => [f.replace('../src/render/', ''), glsl(src)] as const).filter(([, g]) => g.length);

  it('finds the shaders', () => { expect(all.length).toBeGreaterThan(8); });

  it.each(all)('%s: guarded helpers instead of the raw built-ins', (_name, parts) => {
    const hits = parts.flatMap(t => t.split('\n')).filter(l => bare.test(l.replace('det > 1e-20 ? inversesqrt( det )', '')));
    expect(hits).toEqual([]);
  });

  it.each(all)('%s: no constant arrays, which some phone drivers cannot index', (_name, parts) => {
    for (const t of parts) expect(t).not.toMatch(/\b(?:vec[234]|ivec[234]|mat[234]|float|int)\s*\[\s*\d*\s*\]\s*\(/);
  });

  it.each(all)('%s: every colour written to the picture is finite and never negative', (_name, parts) => {
    const out = parts.flatMap(t => t.match(/gl_FragColor\s*=\s*[^;]+;/g) ?? []).filter(l => !/vec4\( 0\.0, 0\.0, 0\.0/.test(l));
    // the bloom chain and the final pass clamp what they read instead
    if (/post\.ts|preview\.ts/.test(_name)) return;
    for (const l of out) expect(l).toMatch(/sane\(/);
  });
});

describe('the shared material', () => {
  it('keeps its switches and hooks when cloned', () => {
    const m = createUber(createGlobals(null), 'ghost', 'media'), c = cloneUber(m);
    expect(c.defines).toEqual(m.defines); expect(c.defines).not.toBe(m.defines); expect(c.onBeforeCompile).toBe(m.onBeforeCompile); expect(c.customProgramCacheKey()).toBe(m.customProgramCacheKey());
  });
  it('reads its layers from a uniform array of sixteen', () => {
    const m = createUber(createGlobals(null), 'actor', 'baixa'), sh = { uniforms: {} as Record<string, { value: unknown[] }>, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <lights_physical_pars_fragment>\n#include <lights_fragment_begin>' };
    m.onBeforeCompile(sh as never, null as never); expect(sh.uniforms.uLayer.value).toHaveLength(16); expect(sh.vertexShader).toContain('uniform vec4 uLayer[16]'); expect(sh.vertexShader).toContain('vLayer = uLayer[');
  });
  it('builds its lighting without the half-float table', () => {
    const m = createUber(createGlobals(null), 'world', 'alta'), sh = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>\n#include <lights_physical_pars_fragment>\n#include <lights_fragment_begin>' };
    m.onBeforeCompile(sh as never, null as never); expect(sh.fragmentShader).toContain('dfgFit('); expect(sh.fragmentShader).not.toContain('dfgLUT');
  });
});
