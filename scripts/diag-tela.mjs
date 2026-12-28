// Temporary: does Safari on the virtual Mac show and give back any 2D canvas at all, and does it show the item portrait? node diag-tela.mjs <dist> <out>
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
const [dist, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const wait = ms => new Promise(d => setTimeout(d, ms)), t0 = Date.now(), said = []; let current = '', finished = false;
const say = (k, v) => { const l = `${((Date.now() - t0) / 1000).toFixed(1)}s [${current}] ${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`; said.push(l); console.log(l.slice(0, 900)); };
const VARIANTS = ['simples', 'simples&gl', 'jogo', 'jogo&leve', 'simples&fim'];

function reporter() {
  const q = new URLSearchParams(location.search), tell = (k, v) => fetch('/tell', { method: 'POST', body: JSON.stringify([k, v]) }).catch(() => {}), T0 = performance.now(), sleep = ms => new Promise(d => setTimeout(d, ms));
  addEventListener('error', e => tell('ERROR', String(e.error?.stack ?? e.message).slice(0, 500)));
  for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...a) => { tell('CONSOLE ' + k, a.map(String).join(' ').slice(0, 600)); f.apply(console, a); }; }
  addEventListener('webglcontextlost', e => tell('CONTEXT LOST', { why: e.statusMessage }), true);
  const until = async (f, s) => { for (const end = Date.now() + s * 1000; Date.now() < end; await sleep(100)) { try { if (f()) return true; } catch { /* not yet */ } } return false; };
  /** What comes back from a 2D canvas: how many points are painted, the middle one, or the refusal, and how long it took. */
  const back = c => { const t = performance.now(), r = { size: [c.width, c.height], shown: c.getClientRects().length > 0 }; try { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; const m = ((c.height >> 1) * c.width + (c.width >> 1)) * 4; r.painted = n; r.middle = [...d.subarray(m, m + 4)]; } catch (e) { r.refused = String(e); } r.took = Math.round(performance.now() - t); return r; };
  if (q.has('leve')) { const old = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { return k === '2d' ? old.call(this, k, { ...o, willReadFrequently: true }) : old.call(this, k, o); }; }
  if (q.has('simples')) return void addEventListener('DOMContentLoaded', async () => {
    document.body.style.cssText = 'background:#333;color:#fff;font:16px sans-serif;margin:20px;display:grid;grid-template-columns:repeat(4,220px);gap:12px';
    const put = (name, el) => { const d = document.createElement('div'); d.append(name, document.createElement('br'), el); document.body.append(d); return el; }, canvas = (w = 200, h = 200) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.style.cssText = 'width:200px;height:200px'; return c; };
    const div = document.createElement('div'); div.style.cssText = 'width:200px;height:200px;background:orange'; put('css', div); const paint = (c, o) => { const g = c.getContext('2d', o); g.fillStyle = 'orange'; g.fillRect(0, 0, c.width, c.height); return c; }, data = (c, o) => { const g = c.getContext('2d', o), im = g.createImageData(c.width, c.height); for (let i = 0; i < im.data.length; i += 4) im.data.set([255, 165, 0, 255], i); g.putImageData(im, 0, 0); return c; };
    if (q.has('gl')) { const c = put('webgl', canvas()), gl = c.getContext('webgl2', { alpha: false }), f = () => { gl.clearColor(1, .65, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); requestAnimationFrame(f); }; f(); const px = new Uint8Array(4); gl.readPixels(9, 9, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); tell('webgl reads', [...px]); }
    const all = { fill: put('fill', paint(canvas())), 'fill, soft': put('fill, soft', paint(canvas(), { willReadFrequently: true })), data: put('data', data(canvas(360, 360))), 'data, soft': put('data, soft', data(canvas(360, 360), { willReadFrequently: true })), small: put('small', paint(canvas(32, 32))) };
    await sleep(2500); await tell('SHOT', 'antes'); for (const [k, c] of Object.entries(all)) await tell(k, back(c)); await sleep(800); await tell('SHOT', 'depois'); tell('done', '');
  });
  try { localStorage.clear(); } catch { /* fine */ }
  (async () => {
    if (!await until(() => window.__game?.renderer && !document.querySelector('.boot'), 90)) return tell('done', 'never drawn'); const app = __game.app; await sleep(2000);
    document.querySelector('.title button').click(); await until(() => app.scene === 'play' && app.lit, 60); await sleep(2500); app.open('equipment'); await sleep(3500);
    const R = __game.renderer, prev = R.s?.prev; tell('portrait drawn by the game', prev ? { buffer: prev.px?.length, painted: prev.px ? prev.px.reduce((n, v, i) => n + (i % 4 === 3 && v > 0 ? 1 : 0), 0) : -1 } : 'no previews object'); await tell('SHOT', 'equipamento');
    await tell('portrait canvas', back(document.querySelector('.preview'))); await sleep(1000); tell('done', { fatal: !!app.fatalEl });
  })().catch(e => tell('REPORTER', String(e.stack ?? e).slice(0, 500)));
}
const html = readFileSync(join(dist, 'index.html'), 'utf8').replace('<head>', `<head><script>(${reporter})()</script>`), plain = `<!doctype html><meta charset="utf-8"><title>simples</title><body><script>(${reporter})()</script>`;
const sh = (...a) => { const r = spawnSync(a[0], a.slice(1), { encoding: 'utf8', maxBuffer: 5e7, timeout: 60000 }); return (r.stdout ?? '') + (r.stderr ?? ''); }, file = n => `${out}/${current.replace(/[^a-z0-9]+/g, '-')}-${n}`;
createServer((q, s) => {
  if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { try { const [k, v] = JSON.parse(b); if (k === 'SHOT') sh('screencapture', '-x', file(v + '.png')); else say(k, v); if (k === 'done') finished = true; } catch { /* not ours */ } s.writeHead(204); s.end(); }); return; }
  const u = new URL(q.url, 'http://localhost'); if (u.pathname !== '/') { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); s.end(u.searchParams.has('simples') ? plain : html);
}).listen(8123);
if (process.env.LOCAL) await wait(1e9);
say('mac', sh('sw_vers').replace(/\s+/g, ' '));
for (const v of VARIANTS) { current = v; finished = false; const from = Date.now(); sh('open', '-a', 'Safari', `http://localhost:8123/?${v}`); while (Date.now() - from < 120000 && !finished) await wait(300); if (!finished) { say('NOT FINISHED', ''); sh('screencapture', '-x', file('parou.png')); } await wait(1500); }
writeFileSync(`${out}/tela.txt`, said.join('\n')); process.exit(0);
