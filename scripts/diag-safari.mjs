// Temporary: finds what Safari on a Mac cannot draw. Opens a plain control page and the game with parts switched off, one after the other. node diag-safari.mjs <dist> <out> [variants]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
const [dist, out, only] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const wait = ms => new Promise(d => setTimeout(d, ms)), t0 = Date.now(), said = []; let current = '', finished = false;
const say = (k, v) => { const l = `${((Date.now() - t0) / 1000).toFixed(1)}s [${current}] ${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`; said.push(l); console.log(l.slice(0, 700)); };
const VARIANTS = only ? only.split(',') : ['longo', 'longo&copia'];

function reporter() {
  const q = new URLSearchParams(location.search), tell = (k, v) => fetch('/tell', { method: 'POST', body: JSON.stringify([k, v]) }).catch(() => {}), T0 = performance.now(), P = WebGL2RenderingContext.prototype;
  addEventListener('error', e => tell('ERROR', String(e.error?.stack ?? e.message).slice(0, 500)));
  for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...a) => { tell('CONSOLE ' + k, a.map(String).join(' ').slice(0, 900)); f.apply(console, a); }; }
  addEventListener('webglcontextlost', e => tell('CONTEXT LOST', { at: +((performance.now() - T0) / 1000).toFixed(1), why: e.statusMessage }), true);
  const swap = (name, f) => { const old = P[name]; P[name] = function (...a) { return f.call(this, old, a); }; };
  if (q.get('msaa') === '0') swap('renderbufferStorageMultisample', function (old, [t, , ...r]) { return old.call(this, t, 0, ...r); });
  if (q.get('invalidar') === '0') swap('invalidateFramebuffer', () => undefined);
  if (q.get('paralelo') === '0') swap('getExtension', function (old, [n]) { return /parallel/.test(n) ? null : old.call(this, n); });
  try { localStorage.clear(); if (!q.has('longo')) localStorage.setItem('ultimo-dobre:opcoes', JSON.stringify({ quality: q.get('q') ?? 'alta', autoQuality: false })); } catch { /* fine */ }
  const sleep = ms => new Promise(d => setTimeout(d, ms)), until = async (f, s) => { for (const end = Date.now() + s * 1000; Date.now() < end; await sleep(100)) { try { if (f()) return true; } catch { /* not yet */ } } return false; };
  /** Some seconds of images: how many were asked for, how many the graphics card finished, and how late. */
  const pace = (gl, secs) => new Promise(ok => {
    const t = performance.now(), wait = [], late = []; let n = 0, most = 0, last = t, gap = 0;
    const f = () => {
      const now = performance.now(); n++; gap = Math.max(gap, now - last); last = now;
      for (let i = wait.length - 1; i >= 0; i--) if (gl.getSyncParameter(wait[i][0], gl.SYNC_STATUS) === gl.SIGNALED) { late.push(now - wait[i][1]); gl.deleteSync(wait[i][0]); wait.splice(i, 1); }
      if (now - t > secs * 1000) { late.sort((a, b) => a - b); return ok({ asked: n, finished: late.length, open: wait.length, most, typical: late.length && Math.round(late[late.length >> 1]), worst: late.length && Math.round(late.at(-1)), longestGap: Math.round(gap), secs: +((now - t) / 1000).toFixed(1), lost: gl.isContextLost(), error: gl.getError() }); }
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (s) { gl.flush(); wait.push([s, now]); } most = Math.max(most, wait.length); requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  /** What is on the canvas right after it was drawn. */
  const photo = (gl, name) => new Promise(ok => requestAnimationFrame(() => {
    const t = performance.now(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    // this Mac shows no canvas and encodes no picture, so the points themselves travel, one in four
    const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 3); let sum = 0, n = 0, text = '';
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = ((h - 1 - y * 2) * w + x * 2) * 4; for (let k = 0; k < 3; k++) sum += o[n++] = px[a + k]; }
    for (let i = 0; i < n; i += 24000) text += btoa(String.fromCharCode(...o.subarray(i, i + 24000)));
    ok(tell('PHOTO', [`${name}-${W}x${H}`, ',' + text, { size: [w, h], light: +(sum / n).toFixed(1), took: Math.round(performance.now() - t), error: gl.getError(), lost: gl.isContextLost() }]));
  }));
  const report = async (gl, name) => { await tell(name + ' frames', await pace(gl, 6)); await tell('SHOT', name); await photo(gl, name); };
  if (q.has('controle')) return addEventListener('DOMContentLoaded', async () => {
    const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; c.width = innerWidth; c.height = innerHeight; document.body.append(c);
    const gl = c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }), mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, '#version 300 es\nuniform float t; out vec3 v; void main() { float a = t + float( gl_VertexID ) * 2.094; v = vec3( gl_VertexID == 0, gl_VertexID == 1, gl_VertexID == 2 ); gl_Position = vec4( cos( a ) * .8, sin( a ) * .8, 0., 1. ); }'));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; in vec3 v; out vec4 o; void main() { o = vec4( v, 1. ); }')); gl.linkProgram(p); gl.useProgram(p); const u = gl.getUniformLocation(p, 't');
    const f = t => { gl.viewport(0, 0, c.width, c.height); gl.clearColor(.1, .2, .4, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(u, t / 700); gl.drawArrays(gl.TRIANGLES, 0, 3); requestAnimationFrame(f); }; requestAnimationFrame(f);
    await sleep(1500); await report(gl, '1'); tell('done', '');
  });
  if (q.has('longo')) return void (async () => { // a real minute of play, as a player would have it; with `copia` the canvas is also turned into a picture file
    addEventListener('webglcontextlost', () => { gone = +((performance.now() - T0) / 1000).toFixed(1); }, true); let gone = 0, images = 0; const count = () => { images++; requestAnimationFrame(count); }; requestAnimationFrame(count);
    if (!await until(() => window.__game?.renderer && !document.querySelector('.boot'), 90)) return tell('done', 'never drawn'); const app = __game.app, gl = __game.renderer.gl.getContext(), secs = () => +((performance.now() - T0) / 1000).toFixed(1);
    const state = () => { const s = app.game.state, n = images; images = 0; return { at: secs(), images: n, ticks: s.tick, mode: s.mode, x: +s.player.x.toFixed(1), z: +s.player.z.toFixed(1), act: s.player.action.kind, menu: app.menus.open, q: app.settings.value.quality, scale: app.pace.scale, lost: gl.isContextLost(), gone, fatal: app.fatalEl ? (document.querySelector('.fatal')?.innerText ?? '?').slice(0, 160) : null }; };
    const copy = async n => { if (!q.has('copia')) return; await new Promise(ok => requestAnimationFrame(() => { const t = performance.now(); let l = -1; try { l = __game.renderer.gl.domElement.toDataURL('image/jpeg', .85).length; } catch (e) { l = String(e); } tell('copy ' + n, { length: l, took: Math.round(performance.now() - t), lost: gl.isContextLost(), at: secs() }); ok(); })); };
    await tell('title', state()); await sleep(5000); await copy('title'); await sleep(3000); await tell('title later', state()); document.querySelector('.title button').click(); await until(() => app.scene === 'play' && app.lit, 60); await tell('play', state());
    const key = (type, code, k) => window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true })), press = async (code, k, ms) => { key('keydown', code, k); await sleep(ms); key('keyup', code, k); };
    for (let i = 0; i < 8; i++) { await press(['KeyW', 'KeyD', 'KeyW', 'KeyA'][i % 4], 'wdwa'[i % 4], 4200); await press('KeyJ', 'j', 80); await sleep(700); await press('Space', ' ', 80); await sleep(900); await press('KeyK', 'k', 90); await sleep(3900); await tell('play ' + i, state()); if (i === 1 || i === 3) await copy(i); if (q.has('copia') && i === 5) break; }
    await photo(gl, 'fim'); tell('done', state());
  })().catch(e => tell('REPORTER', String(e.stack ?? e).slice(0, 500)));
  (async () => {
    if (q.get('fila') === '0') swap('fenceSync', () => null);
    if (q.get('tela') === 'metade') Object.defineProperty(window, 'innerWidth', { get: () => 512 });
    const drawn = await until(() => window.__game?.renderer && !document.querySelector('.boot'), 90), R = window.__game?.renderer, gl = R?.gl.getContext(); if (!drawn || !gl) return tell('done', 'never drawn');
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    await tell('title', { seconds: +((performance.now() - T0) / 1000).toFixed(1), gpu: d && gl.getParameter(d.UNMASKED_RENDERER_WEBGL), quality: __game.app.settings.value.quality, size: [gl.drawingBufferWidth, gl.drawingBufferHeight], programs: R.gl.info.programs.length, samples: gl.getParameter(gl.MAX_SAMPLES), ext: gl.getSupportedExtensions().join(' ').slice(0, 900) });
    await report(gl, '1'); await sleep(1500);
    document.querySelector('.title button').click(); await until(() => __game.app.scene === 'play' && __game.app.lit, 40); await sleep(5000); const s = __game.game.state.tick; await report(gl, '2');
    tell('done', { ticks: __game.game.state.tick - s, broken: !!__game.app.fatalEl, scale: __game.app.pace.scale, quality: __game.app.settings.value.quality });
  })().catch(e => tell('REPORTER', String(e.stack ?? e).slice(0, 500)));
}
const html = readFileSync(join(dist, 'index.html'), 'utf8').replace('<head>', `<head><script>(${reporter})()</script>`), plain = `<!doctype html><title>controle</title><body style="background:#333"><script>(${reporter})()</script>`;
const sh = (...a) => { const r = spawnSync(a[0], a.slice(1), { encoding: 'utf8', maxBuffer: 5e7, timeout: 60000 }); return (r.stdout ?? '') + (r.stderr ?? ''); };
const file = n => `${out}/${current.replace(/[^a-z0-9]+/g, '-')}-${n}`;
createServer((q, s) => {
  if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { try { const [k, v] = JSON.parse(b); if (k === 'SHOT') sh('screencapture', '-x', file(v + '-tela.png')); else if (k === 'PHOTO') { writeFileSync(file(v[0] + '.rgb'), Buffer.from(v[1].split(',')[1] ?? '', 'base64')); say('photo ' + v[0], v[2]); } else say(k, v); if (k === 'done') finished = true; } catch { /* not ours */ } s.writeHead(204); s.end(); }); return; }
  const u = new URL(q.url, 'http://localhost'); if (u.pathname !== '/') { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(u.searchParams.has('controle') ? plain : html);
}).listen(8123);
say('mac', sh('sw_vers').replace(/\s+/g, ' ') + sh('sysctl', '-n', 'machdep.cpu.brand_string', 'hw.memsize').replace(/\s+/g, ' ')); const crashes = join(homedir(), 'Library/Logs/DiagnosticReports'), seen = new Set(existsSync(crashes) ? readdirSync(crashes) : []);
for (const v of VARIANTS) {
  current = v; finished = false; const from = Date.now(); sh('open', '-a', 'Safari', `http://localhost:8123/?${v}`);
  while (Date.now() - from < 200000 && !finished) await wait(300); if (!finished) { say('NOT FINISHED', ''); sh('screencapture', '-x', file('parou.png')); }
  const log = sh('log', 'show', '--last', `${Math.ceil((Date.now() - from) / 1000) + 2}s`, '--style', 'compact', '--predicate', '(process CONTAINS "WebKit.GPU" OR process == "WindowServer" OR process == "kernel") AND (eventMessage CONTAINS[c] "GPU" OR eventMessage CONTAINS[c] "metal" OR eventMessage CONTAINS[c] "WebGL") AND (messageType == error OR messageType == fault)');
  writeFileSync(file('log.txt'), log); const kinds = new Map(); for (const l of log.split('\n').slice(1)) { const m = l.replace(/^\S+ \S+ \S+\s+/, '').replace(/0x[0-9a-f]+|\d+/g, '#').slice(0, 260); kinds.set(m, (kinds.get(m) ?? 0) + 1); }
  for (const [m, n] of [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 6)) say('log', `${n}x ${m}`);
  for (const f of existsSync(crashes) ? readdirSync(crashes) : []) if (!seen.has(f) && /WebKit|Safari/.test(f)) { seen.add(f); const t = readFileSync(join(crashes, f), 'utf8'); writeFileSync(file('crash-' + f), t); say('CRASH', f + ' ' + (t.match(/"termination"[^}]*}/)?.[0] ?? '') + (t.match(/"exception"[^}]*}/)?.[0] ?? '')); }
  sh('killall', 'Safari'); await wait(2500);
}
writeFileSync(`${out}/safari.txt`, said.join('\n')); process.exit(0);
