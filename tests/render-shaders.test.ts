import { describe, expect, it } from 'vitest';
import { NormalBlending } from 'three';
import { tight } from '../src/render/core/glsl';
import { cloneUber, createGlobals, createUber, type UberKind, type UberMaterial } from '../src/render/core/materials';
import type { Quality } from '../src/render/api';

const SRC = import.meta.glob('../src/render/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** Template strings that hold GLSL, without comments. */
const glsl = (src: string): string[] => (src.match(/`(?:[^`\\]|\\.)*`/gs) ?? []).filter(t => /gl_FragColor|gl_Position|\bvec[234]\b|outgoingLight/.test(t)).map(t => t.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));
/** `pow` is allowed only on a base that is clamped on the spot. */
const bare = /(^|[^A-Za-z0-9_.])(smoothstep\(|normalize\(|atan\([^()]*,|inversesqrt\(|pow\((?! max\( vec3\( 1e-6 \)))/;

/** Reads that work out their mip level or slope by themselves in a place where the pixels next door may have gone another way: inside a branch or a loop, or after a way out. */
function stray(code: string): string[] {
  const src = code.replace(/^\s*#.*$/gm, ''), out: string[] = [], forks: boolean[] = []; let start = 0, parens = 0, parted = false;
  const guarded = (end: number): boolean => {
    const s = src.slice(start, end).trimStart(); if (/^else\b/.test(s)) return true; if (!/^(?:if|for|while)\s*\(/.test(s)) return false;
    let p = 0; for (let i = s.indexOf('('); i < s.length; i++) { if (s[i] === '(') p++; else if (s[i] === ')' && --p === 0) return true; } return false;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '(') { parens++; if (forks.length && /\b(?:texture|texture2D|noiseTex|dFdx|dFdy|fwidth)\s*\($/.test(src.slice(Math.max(0, i - 14), i + 1)) && (parted || forks.some(Boolean) || guarded(i))) out.push(src.slice(start, i + 40).trim()); }
    else if (c === ')') parens--;
    else if (c === '{') { forks.push(guarded(i)); start = i + 1; }
    else if (c === '}') { forks.pop(); if (!forks.length) parted = false; start = i + 1; }
    else if (c === ';' && !parens) { if (/\b(?:return|discard)\b/.test(src.slice(start, i)) && (forks.some(Boolean) || guarded(i))) parted = true; start = i + 1; }
  }
  return out;
}

/** Comparisons with a shadow map in a loop that three.js does not write out: Direct3D counts them among the reads that need slopes, even at a fixed level. */
function looped(code: string): string[] {
  const src = code.replace(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g, '$3'), out: string[] = [];
  for (const m of src.matchAll(/\bfor\s*\(/g)) { let p = 0, i = src.indexOf('{', m.index); const from = i; for (; i < src.length; i++) { if (src[i] === '{') p++; else if (src[i] === '}' && --p === 0) break; } if (/ShadowMap\b/.test(src.slice(from, i))) out.push(src.slice(m.index, m.index + 80)); }
  return out;
}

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

  it.each(all)('%s: no automatic mip levels or slopes where neighbouring pixels may part', (_name, parts) => { for (const t of parts) expect(stray(t)).toEqual([]); });
  it('would notice one', () => {
    const f = (body: string): number => stray(`void main() { ${body} }`).length;
    expect([f('vec4 a = noiseTex( p ); { float b = fwidth( q ); }'), f('if ( noiseTex( p ).r > 0.5 ) a = 1.0;'), f('if ( k > 1 ) a = noiseTex( p );'), f('for ( int i = 0; i < 5; i ++ ) { a += texture( t, p ); }'), f('if ( a < 0.1 ) discard; b = texture2D( t, p );'), f('if ( k ) { a = 1.0; } else a = dFdx( p );')]).toEqual([0, 0, 1, 1, 1, 1]);
  });

  it.each(all)('%s: no comparison with a shadow map inside a loop', (_name, parts) => { for (const t of parts) expect(looped(t)).toEqual([]); });
  it('would notice that too, but not in a loop three.js writes out', () => {
    const tap = '{ k += textureLod( directionalShadowMap[ 0 ], c, 0.0 ); }';
    expect(looped(`for ( int i = 0; i < 5; i ++ ) ${tap}`)).toHaveLength(1); expect(looped(`#pragma unroll_loop_start\nfor ( int i = 0; i < 5; i ++ ) { ${tap}\n}\n#pragma unroll_loop_end`)).toEqual([]);
  });

  it.each(all)('%s: every colour written to the picture is finite and never negative', (_name, parts) => {
    const out = parts.flatMap(t => t.match(/gl_FragColor\s*=\s*[^;]+;/g) ?? []).filter(l => !/vec4\( 0\.0, 0\.0, 0\.0/.test(l));
    // the bloom chain and the final pass clamp what they read instead
    if (/post\.ts|preview\.ts/.test(_name)) return;
    for (const l of out) expect(l).toMatch(/sane\(/);
  });
});

describe('the shared surface', () => {
  type Shader = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string };
  const build = (kind: UberKind, q: Quality, ghost = false): { m: UberMaterial; sh: Shader } => { const m = createUber(createGlobals(null), kind, q, ghost), sh: Shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }; m.onBeforeCompile(sh as never, null as never); return { m, sh }; };

  it('keeps its switches and hooks when cloned', () => {
    const { m } = build('body', 'media', true), c = cloneUber(m);
    expect(c.defines).toEqual(m.defines); expect(c.defines).not.toBe(m.defines); expect(c.onBeforeCompile).toBe(m.onBeforeCompile); expect(c.customProgramCacheKey()).toBe(m.customProgramCacheKey()); expect(c.u).toBe(m.u);
  });
  it('reads its layers from a uniform array of sixteen', () => {
    const { sh } = build('body', 'baixa'); expect(sh.uniforms.uLayer.value).toHaveLength(16); expect(sh.vertexShader).toContain('uniform vec4 uLayer[16]'); expect(sh.vertexShader).toContain('vLayer = uLayer[');
  });
  it('builds its lighting without the half-float table', () => { const { sh } = build('world', 'alta'); expect(sh.fragmentShader).toContain('dfgFit('); expect(sh.fragmentShader).not.toContain('dfgLUT'); });
  it('declares every uniform it reads', () => {
    for (const kind of ['world', 'sway', 'body'] as const) {
      const { sh } = build(kind, 'alta'), src = sh.vertexShader + sh.fragmentShader, names = [...src.matchAll(/\buniform\s+(?:highp\s+|mediump\s+)?\w+\s+([^;]+);/g)].flatMap(m => m[1].split(',').map(n => n.trim().replace(/\[.*$/, ''))).filter(n => /^u[A-Z]/.test(n));
      expect(names.length).toBeGreaterThan(10); for (const n of names) expect(Object.keys(sh.uniforms), n).toContain(n);
    }
  });
  it('is one program for everybody that moves, echoes included', () => {
    const body = build('body', 'media').m, ghost = build('body', 'media', true).m, opaque = (m: UberMaterial): boolean => !m.transparent && m.blending === NormalBlending;
    expect(ghost.defines).toEqual(body.defines); expect(ghost.customProgramCacheKey()).toBe(body.customProgramCacheKey()); expect(ghost.side).toBe(body.side); expect(opaque(ghost)).toBe(opaque(body)); expect([body.u.uGhost.value, ghost.u.uGhost.value]).toEqual([0, 1]);
  });
});

describe('tight', () => {
  it('works out steps with written edges', () => { expect(tight('a = ramp( 0.5, 0.75, x );')).toBe('a = rise( 0.5, 4.0, x );'); expect(tight('ramp( - 0.5, 0.0, x )')).toBe('rise( -0.5, 2.0, x )'); expect(tight('ramp( 1.2, 0.0, abs( y ) )')).toBe('rise( 1.2, -0.83333333, abs( y ) )'); });
  it('leaves steps alone whose edges are only known later', () => { for (const t of ['ramp( r * 0.35, r, x )', 'ramp( 0.03 + px, 0.016, g )', 'float ramp( float a, float b, float x )']) expect(tight(t)).toBe(t); });
  it('turns whole powers of a name into products', () => { expect(tight('power( m, 24.0 ) + power( m, 1.5 )')).toBe('ip24( m ) + power( m, 1.5 )'); });
  it('drops comments, not code', () => { expect(tight('float a; // one\n// two\n/* three\n */float b;')).toBe('float a;\n\nfloat b;'); });
});
