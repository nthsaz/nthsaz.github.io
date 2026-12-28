// Temporary: opens the built page in Chrome with a chosen graphics path and measures what the shaders cost there. node diag-windows.mjs <dist> <out> [angle backend]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [dist, out, angle = 'd3d11-warp'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const html = readFileSync(join(dist, 'index.html')), srv = createServer((q, s) => { if (q.url === '/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(html); } else { s.writeHead(404); s.end(); } }).listen(8123);
const wait = ms => new Promise(d => setTimeout(d, ms)), chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
for (const mode of ['normal', 'each']) for (const quality of mode === 'normal' ? ['alta', 'baixa'] : ['alta']) {
  const tag = `${angle}-${mode}-${quality}`, port = 9300 + Math.floor(Math.random() * 600);
  const p = spawn(chrome, ['--headless=new', '--no-sandbox', '--no-first-run', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'd-'))}`, `--use-angle=${angle}`, '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--disable-gpu-shader-disk-cache', '--window-size=960,540', 'about:blank'], { stdio: 'ignore' });
  let page; for (let i = 0; i < 60 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`).catch(() => ({ json: () => [] }))).json()).find(t => t.type === 'page' && t.webSocketDebuggerUrl); if (!page) await wait(500); }
  if (!page) { console.log(tag, 'chrome did not start'); p.kill(); continue; }
  const ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(), logs = []; let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { open.get(m.id)?.(m.result ?? m); open.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 600)); else if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) logs.push(m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 900)); };
  const send = (method, params = {}) => new Promise(ok => { open.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { error: (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 400) } : r.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('ultimo-dobre:opcoes', JSON.stringify({ quality: '${quality}', autoQuality: false }));
    window.links = []; window.notes = []; const P = WebGL2RenderingContext.prototype, link = P.linkProgram, ask = P.getProgramParameter; window.t0 = performance.now();
    P.linkProgram = function (p) { const t = performance.now(); link.call(this, p); ${mode === 'each' ? `ask.call(this, p, this.LINK_STATUS); links.push([Math.round(t - t0), Math.round(performance.now() - t), this.getAttachedShaders(p).map(s => this.getShaderSource(s).length).join('+'), (this.getProgramInfoLog(p) || '').slice(0, 300)]);` : `links.push(Math.round(t - t0));`} };` });
  const from = Date.now(); await send('Page.navigate', { url: 'http://127.0.0.1:8123/' });
  let up = false; while (!up && Date.now() - from < 240000) { await wait(250); up = await run(`!!window.__game?.renderer && !document.querySelector('.boot')`) === true; }
  const info = await run(`(() => { const R = __game.renderer, gl = R.gl.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return { gpu: gl.getParameter(d.UNMASKED_RENDERER_WEBGL), parallel: !!gl.getExtension('KHR_parallel_shader_compile'), programs: R.gl.info.programs.length, shadow: R.gl.shadowMap.type, failed: R.gl.info.programs.filter(p => p.diagnostics).map(p => JSON.stringify(p.diagnostics).slice(0, 600)), links: links.length }; })()`);
  console.log(tag, JSON.stringify({ up, seconds: (Date.now() - from) / 1000, ...info }));
  const shot = async n => writeFileSync(`${out}/${tag}-${n}.jpg`, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data ?? '', 'base64'));
  await shot('1');
  if (mode === 'each') console.log(tag, 'each program [start ms, ms, characters, note]', JSON.stringify(await run('links')));
  else { const n = await run('links.length'), t = Date.now(); await run(`document.querySelector('.title button').click()`); await wait(9000); await shot('2'); const more = await run('links.length'); console.log(tag, 'in play: programs made after the title', more - n, 'ticks in', (Date.now() - t) / 1000, 's:', await run('__game.game.state.tick')); }
  console.log(tag, 'messages', JSON.stringify([...new Set(logs)].slice(0, 12))); ws.close(); p.kill(); await wait(1500);
}
srv.close(); process.exit(0);
