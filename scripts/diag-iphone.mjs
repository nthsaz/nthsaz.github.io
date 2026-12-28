// Temporary: why the simulated iPhone puts the whole ground in shadow. First plain tests of the depth comparison, then the game itself as it is, then the game comparing by hand. node diag-iphone.mjs <dist> <out>
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
const [dist, out, local] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const wait = ms => new Promise(d => setTimeout(d, ms)), t0 = Date.now(), said = []; let finished = false;
const say = (k, v) => { const l = `${((Date.now() - t0) / 1000).toFixed(1)}s ${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`; said.push(l); console.log(l.slice(0, 700)); };

function common() {
  window.tell = (k, v) => fetch('/tell', { method: 'POST', body: JSON.stringify([k, v]) }).catch(() => {}); window.sleep = ms => new Promise(d => setTimeout(d, ms));
  addEventListener('error', e => tell('ERROR', String(e.error?.stack ?? e.message).slice(0, 500)));
  for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...a) => { tell('CONSOLE ' + k, a.map(String).join(' ').slice(0, 900)); f.apply(console, a); }; }
}

/** The depth comparison on its own: a slope from 0 at the left to 1 at the right, asked what is nearer than one half. */
function tests() {
  const c = document.createElement('canvas'); c.width = c.height = 64; document.body.append(c); const gl = c.getContext('webgl2', { alpha: false, antialias: false }), N = 64;
  const head = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;\n';
  const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, head + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) tell('SHADER', gl.getShaderInfoLog(o)); return o; };
  const V = 'out vec2 uv; uniform float slope; void main() { vec2 p = vec2( float( gl_VertexID & 1 ), float( gl_VertexID >> 1 ) ); uv = p; gl_Position = vec4( p * 2.0 - 1.0, slope > 0.5 ? p.x * 2.0 - 1.0 : 0.0, 1.0 ); }';
  const prog = f => { const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, V)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, 'in vec2 uv; out vec4 o; uniform float r;\n' + f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) tell('PROGRAM', gl.getProgramInfoLog(p)); return p; };
  const flat = prog('void main() { o = vec4( 1.0 ); }'), plain = prog('uniform sampler2D m; void main() { o = vec4( texture( m, uv ).r, 0.0, 0.0, 1.0 ); }');
  const looks = { texture: prog('uniform sampler2DShadow m; void main() { o = vec4( texture( m, vec3( uv, r ) ), 0.0, 0.0, 1.0 ); }'), lod: prog('uniform sampler2DShadow m; void main() { o = vec4( textureLod( m, vec3( uv, r ), 0.0 ), 0.0, 0.0, 1.0 ); }'), array: prog('uniform sampler2DShadow m[ 1 ]; void main() { o = vec4( texture( m[ 0 ], vec3( uv, r ) ), 0.0, 0.0, 1.0 ); }'), grad: prog('uniform sampler2DShadow m; void main() { o = vec4( textureGrad( m, vec3( uv, r ), vec2( 0.0 ), vec2( 0.0 ) ), 0.0, 0.0, 1.0 ); }') };
  const colour = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); return t; };
  const seen = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, seen); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour(), 0); gl.bindVertexArray(gl.createVertexArray()); gl.viewport(0, 0, N, N);
  const read = (p, t, ref) => { gl.bindFramebuffer(gl.FRAMEBUFFER, seen); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1f(gl.getUniformLocation(p, 'r'), ref); gl.uniform1f(gl.getUniformLocation(p, 'slope'), 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); const px = new Uint8Array(4 * N); gl.readPixels(0, 32, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [8, 24, 40, 56].map(x => px[x * 4]).join(','); };
  const param = (mode, func, filter) => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, mode); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, func); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); };
  const d = gl.getExtension('WEBGL_debug_renderer_info'); tell('gl', { gpu: d && gl.getParameter(d.UNMASKED_RENDERER_WEBGL), version: gl.getParameter(gl.VERSION), ext: gl.getSupportedExtensions().length }); const table = {};
  for (const [name, internal] of [['D16', gl.DEPTH_COMPONENT16], ['D24', gl.DEPTH_COMPONENT24], ['D32F', gl.DEPTH_COMPONENT32F], ['D24S8', gl.DEPTH24_STENCIL8]]) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, internal, N, N); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); param(gl.COMPARE_REF_TO_TEXTURE, gl.LEQUAL, gl.LINEAR);
    const f = gl.createFramebuffer(), col = colour(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, name === 'D24S8' ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(flat); gl.uniform1f(gl.getUniformLocation(flat, 'slope'), 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const row = table[name] = { status: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE };
    for (const [fn, filter] of [['linear', gl.LINEAR], ['nearest', gl.NEAREST]]) for (const [cn, func] of [['lequal', gl.LEQUAL], ['gequal', gl.GEQUAL], ['always', gl.ALWAYS]]) for (const l in looks) { if (cn !== 'lequal' && l !== 'texture') continue; gl.bindTexture(gl.TEXTURE_2D, t); param(gl.COMPARE_REF_TO_TEXTURE, func, filter); row[`${fn} ${cn} ${l}`] = read(looks[l], t, .5); }
    gl.bindTexture(gl.TEXTURE_2D, t); param(gl.NONE, gl.LEQUAL, gl.NEAREST); row.plain = read(plain, t, 0);
    const s = gl.createSampler(); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.bindSampler(0, s); row['sampler object'] = read(looks.texture, t, .5); gl.bindSampler(0, null); row.error = gl.getError();
  }
  (async () => { for (const k in table) await tell('depth ' + k, table[k]); await tell('want', 'plain about 32,96,160,224; lequal 0,0,255,255; gequal 255,255,0,0; always 255 four times'); location.replace('/?normal'); })();
}

/** The game: a photo of the canvas, and what its own shadow picture holds. */
function game() {
  const q = new URLSearchParams(location.search), P = WebGL2RenderingContext.prototype, maps = [], real = {}, swap = (n, f) => { const old = real[n] = P[n]; P[n] = function (...a) { return f.call(this, old, a); }; };
  swap('bindTexture', function (old, [t, x]) { if (t === this.TEXTURE_2D) this.now = x; return old.call(this, t, x); });
  swap('texStorage2D', function (old, a) { if (this.now) this.now.is = [a[2], a[3], a[4]]; return old.apply(this, a); });
  swap('texParameteri', function (old, [t, k, v]) {
    if (k === this.TEXTURE_COMPARE_MODE && v === this.COMPARE_REF_TO_TEXTURE) { if (!maps.includes(this.now)) maps.push(this.now); if (q.has('manual')) { old.call(this, t, this.TEXTURE_MIN_FILTER, this.NEAREST); old.call(this, t, this.TEXTURE_MAG_FILTER, this.NEAREST); v = this.NONE; } }
    return old.call(this, t, k, v);
  });
  let edited = 0; if (q.has('manual')) swap('shaderSource', function (old, [s, t]) {
    if (/textureLod\( directionalShadowMap/.test(t)) { edited++; t = t.replace(/uniform sampler2DShadow (directionalShadowMap\[ 1 \];)/, 'uniform highp sampler2D $1\nfloat tapS( vec3 c, float l ) { return step( c.z, textureLod( directionalShadowMap[ 0 ], c.xy, 0.0 ).r ); }').replace(/textureLod\( directionalShadowMap\[ 0 \], (vec3|c,)/g, 'tapS( $1'); }
    return old.call(this, s, t);
  });
  try { localStorage.clear(); localStorage.setItem('ultimo-dobre:opcoes', JSON.stringify({ quality: q.get('q') ?? 'baixa', autoQuality: false })); } catch { /* fine */ }
  const until = async (f, s) => { for (const end = Date.now() + s * 1000; Date.now() < end; await sleep(150)) { try { if (f()) return true; } catch { /* not yet */ } } return false; };
  const look = gl => { // the shadow picture seen as plain numbers and through the comparison, in this frame, leaving everything as it was
    const t = maps.filter(m => m?.is?.[1] > 64).at(-1); if (!t) return { maps: maps.map(m => m?.is) }; const N = 64, G = n => gl.getParameter(gl[n]), keep = { p: G('CURRENT_PROGRAM'), v: G('VERTEX_ARRAY_BINDING'), d: G('DRAW_FRAMEBUFFER_BINDING'), r: G('READ_FRAMEBUFFER_BINDING'), a: G('ACTIVE_TEXTURE'), w: G('VIEWPORT'), on: ['DEPTH_TEST', 'BLEND', 'CULL_FACE', 'SCISSOR_TEST'].filter(n => gl.isEnabled(gl[n])), m: G('COLOR_WRITEMASK') };
    const mk = (k, s) => { const o = gl.createShader(k); real.shaderSource ? real.shaderSource.call(gl, o, s) : gl.shaderSource(o, s); gl.compileShader(o); return o; }, H = '#version 300 es\nprecision highp float; precision highp sampler2D; precision highp sampler2DShadow;\n', V = H + 'out vec2 uv; void main() { vec2 p = vec2( float( gl_VertexID & 1 ), float( gl_VertexID >> 1 ) ); uv = p; gl_Position = vec4( p * 2.0 - 1.0, 0.0, 1.0 ); }';
    const prog = f => { const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, V)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, H + 'in vec2 uv; out vec4 o; uniform float r;' + f)); gl.linkProgram(p); return p; };
    gl.activeTexture(gl.TEXTURE15); const unit = G('TEXTURE_BINDING_2D'), T = gl.TEXTURE_2D, bind = x => real.bindTexture.call(gl, T, x), set = (k, v) => real.texParameteri.call(gl, T, gl[k], gl[v]); const f = gl.createFramebuffer(), rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    for (const n of ['DEPTH_TEST', 'BLEND', 'CULL_FACE', 'SCISSOR_TEST']) gl.disable(gl[n]); gl.colorMask(true, true, true, true); gl.viewport(0, 0, N, N); gl.bindVertexArray(gl.createVertexArray()); bind(t);
    const was = ['TEXTURE_COMPARE_MODE', 'TEXTURE_COMPARE_FUNC', 'TEXTURE_MIN_FILTER', 'TEXTURE_MAG_FILTER'].map(k => [k, gl.getTexParameter(T, gl[k])]);
    const draw = (p, ref) => { gl.useProgram(p); gl.uniform1i(gl.getUniformLocation(p, 'm'), 15); gl.uniform1f(gl.getUniformLocation(p, 'r'), ref); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); const px = new Uint8Array(4 * N * N); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px); let lo = 255, hi = 0, sum = 0; for (let i = 0; i < px.length; i += 4) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); sum += px[i]; } return [lo, Math.round(sum / N / N), hi]; };
    const cmp = prog('uniform sampler2DShadow m; void main() { o = vec4( texture( m, vec3( uv, r ) ) ); }'), num = prog('uniform sampler2D m; void main() { o = vec4( texture( m, uv ).r ); }'), res = { size: t.is, params: was.map(([, v]) => v), compared: {} };
    set('TEXTURE_COMPARE_MODE', 'COMPARE_REF_TO_TEXTURE'); set('TEXTURE_COMPARE_FUNC', 'LEQUAL'); set('TEXTURE_MIN_FILTER', 'LINEAR'); set('TEXTURE_MAG_FILTER', 'LINEAR'); for (const r of [0, .3, .6, .99]) res.compared[r] = draw(cmp, r);
    set('TEXTURE_COMPARE_MODE', 'NONE'); set('TEXTURE_MIN_FILTER', 'NEAREST'); set('TEXTURE_MAG_FILTER', 'NEAREST'); res.depths = draw(num, 0); for (const [k, v] of was) real.texParameteri.call(gl, T, gl[k], v);
    bind(unit); gl.activeTexture(keep.a); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, keep.d); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, keep.r); gl.bindVertexArray(keep.v); gl.useProgram(keep.p); gl.viewport(...keep.w); gl.colorMask(...keep.m); for (const n of keep.on) gl.enable(gl[n]); res.error = gl.getError(); return res;
  };
  (async () => {
    const name = location.search.slice(1).replace(/\W+/g, '-'), drawn = await until(() => window.__game?.app?.up && __game.app.lit, 150); if (!drawn) { await tell(name + ' never drawn', ''); return; } const R = __game.renderer, gl = R.gl.getContext(), app = __game.app;
    document.querySelector('.title button').click(); await until(() => app.scene === 'play' && app.lit, 90); await sleep(4000);
    const light = await new Promise(ok => requestAnimationFrame(() => { const e = R.gl.domElement, d = e.toDataURL('image/jpeg', .9); let l; try { l = look(gl); } catch (x) { l = String(x); } tell('PHOTO', [name, d]).then(() => ok(l)); }));
    await tell(name, { quality: app.settings.value.quality, scale: app.pace.scale, edited, programs: R.gl.info.programs.length, shadow: light, broken: !!app.fatalEl }); await tell('SHOT', name); const next = { normal: 'manual', manual: 'normal&q=media', 'normal-q-media': null }[name]; if (next) location.replace('/?' + next); else tell('done', '');
  })().catch(e => tell('REPORTER', String(e.stack ?? e).slice(0, 600)));
}

const page = readFileSync(join(dist, 'index.html'), 'utf8').replace('<head>', `<head><script>(${common})();(${game})()</script>`), first = `<!doctype html><meta name="viewport" content="width=device-width"><title>provas</title><body><script>(${common})();(${tests})()</script>`;
const sh = (...a) => { const r = spawnSync(a[0], a.slice(1), { encoding: 'utf8' }); return (r.stdout ?? '') + (r.stderr ?? ''); };
createServer((q, s) => {
  if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { try { const [k, v] = JSON.parse(b); if (k === 'SHOT') { if (!local) sh('xcrun', 'simctl', 'io', 'booted', 'screenshot', '--type=png', `${out}/tela-${v}.png`); } else if (k === 'PHOTO') writeFileSync(`${out}/dentro-${v[0]}.jpg`, Buffer.from(v[1].split(',')[1] ?? '', 'base64')); else say(k, v); if (k === 'done') finished = true; } catch { /* not ours */ } s.writeHead(204); s.end(); }); return; }
  const u = new URL(q.url, 'http://localhost'); if (u.pathname !== '/') { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(u.search ? page : first);
}).listen(8123);
if (!local) {
  const list = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { encoding: 'utf8' })).devices, all = Object.entries(list).filter(([k]) => /iOS/.test(k)).flatMap(([k, v]) => v.filter(d => /^iPhone/.test(d.name)).map(d => ({ ...d, ios: k.replace(/.*iOS-/, '') })));
  const pick = all.filter(d => /Pro$/.test(d.name)).at(-1) ?? all.at(-1); say('phone', { name: pick?.name, ios: pick?.ios, others: [...new Set(all.map(d => d.ios))] });
  sh('xcrun', 'simctl', 'boot', pick.udid); sh('xcrun', 'simctl', 'bootstatus', pick.udid, '-b'); say('booted', ''); await wait(8000); say('open', sh('xcrun', 'simctl', 'openurl', pick.udid, 'http://localhost:8123/').slice(0, 200));
}
for (const end = Date.now() + (local ? 100000 : 600000); Date.now() < end && !finished; await wait(500)); if (!finished) say('NOT FINISHED', '');
writeFileSync(`${out}/iphone.txt`, said.join('\n')); process.exit(0);
