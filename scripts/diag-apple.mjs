// Temporary: serves the built page with a small reporter inside, opens it in Safari (a simulated iPhone or the Mac's own) and collects what it tells. node diag-apple.mjs <dist> <out> <iphone|safari>
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
const [dist, out, where = 'iphone'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const wait = ms => new Promise(d => setTimeout(d, ms)), t0 = Date.now(), said = []; let finished = false;
const say = (k, v) => { const l = `${((Date.now() - t0) / 1000).toFixed(1)}s ${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`; said.push(l); console.log(l); };
function reporter() {
  const tell = (k, v) => fetch('/tell', { method: 'POST', body: JSON.stringify([k, v]) }).catch(() => {}), T0 = performance.now();
  addEventListener('error', e => tell('ERROR', String(e.error?.stack ?? e.message).slice(0, 700))); addEventListener('unhandledrejection', e => tell('REJECTION', String(e.reason?.stack ?? e.reason).slice(0, 700)));
  for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...a) => { tell('CONSOLE ' + k, a.map(String).join(' ').slice(0, 1200)); f.apply(console, a); }; }
  const sleep = ms => new Promise(d => setTimeout(d, ms)), until = async (f, s) => { for (const end = Date.now() + s * 1000; Date.now() < end; await sleep(200)) { try { if (f()) return true; } catch { /* not yet */ } } return false; };
  const state = () => { const a = __game.app, s = a.game.state, p = s.player; return { scene: a.scene, menu: a.menus.open, x: +p.x.toFixed(2), z: +p.z.toFixed(2), act: p.action.kind, flasks: s.progress.flasks, q: a.settings.value.quality, scale: a.pace.scale, by: a.input.device, tick: s.tick, broken: !!a.fatalEl }; };
  const rate = () => new Promise(ok => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t > 4000 ? ok(+(n * 1000 / (performance.now() - t)).toFixed(1)) : requestAnimationFrame(f); }; requestAnimationFrame(f); });
  // the picture from inside the page, right after the game drew it: a screen capture on a virtual machine can miss what the graphics card drew
  // (on the virtual Mac, turning the canvas into a picture file stalls the graphics until they are taken away: there the points themselves travel, one in four)
  const raw = !/iPhone/.test(navigator.userAgent), points = (name, tries = 12) => new Promise(ok => requestAnimationFrame(() => {
    const gl = __game.renderer.gl.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 3); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0, sum = 0, text = ''; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = ((h - 1 - y * 2) * w + x * 2) * 4; for (let k = 0; k < 3; k++) sum += o[n++] = px[a + k]; } for (let i = 0; i < n; i += 24000) text += btoa(String.fromCharCode(...o.subarray(i, i + 24000)));
    if (!sum && tries) return ok(points(name, tries - 1)); // a frame in which the game drew nothing
    tell('light ' + name, +(sum / n).toFixed(1)); ok(tell('PHOTO', [`${name}-${W}x${H}.rgb`, ',' + text]));
  }));
  const photo = name => raw ? points(name) : new Promise(ok => setTimeout(() => requestAnimationFrame(() => { let d = ''; try { d = __game.renderer.gl.domElement.toDataURL('image/jpeg', .85); } catch (e) { tell('PHOTO failed', String(e)); } ok(tell('PHOTO', [name, d])); })));
  const ev = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  (async () => {
    tell('page', { ua: navigator.userAgent, page: [innerWidth, innerHeight], dpr: devicePixelRatio, coarse: matchMedia('(pointer: coarse)').matches, webgl2: !!document.createElement('canvas').getContext('webgl2') });
    const drawn = await until(() => window.__game?.renderer && !document.querySelector('.boot'), 200); const R = window.__game?.renderer, gl = R?.gl.getContext(), d = gl?.getExtension('WEBGL_debug_renderer_info');
    tell('title', { drawn, seconds: +((performance.now() - T0) / 1000).toFixed(1), gpu: d && gl.getParameter(d.UNMASKED_RENDERER_WEBGL), parallel: !!gl?.getExtension('KHR_parallel_shader_compile'), programs: R?.gl.info.programs.length, shadow: R?.gl.shadowMap.type, failed: R?.gl.info.programs.filter(p => p.diagnostics).map(p => JSON.stringify(p.diagnostics).slice(0, 700)), size: gl && [gl.drawingBufferWidth, gl.drawingBufferHeight], state: R && state() });
    tell('title images per second', await rate()); await tell('SHOT', '1-titulo'); await photo('1-titulo'); await sleep(4000);
    document.querySelector('.title button').click(); await until(() => __game.app.scene === 'play' && __game.app.lit, 60); await sleep(7000); tell('in play', { ...state(), images: await rate() }); await tell('SHOT', '2-jornada'); await photo('2-jornada'); await sleep(4000);
    const acts = new Set(); setInterval(() => acts.add(__game.game.state.player.action.kind), 25);
    __game.input.device !== 'touch' && window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 9, clientX: 5, clientY: 5, bubbles: true })); await sleep(600);
    const root = document.querySelector('.touch'), a = state(), w = innerWidth, h = innerHeight; ev('pointerdown', root, w * .16, h * .72); for (let i = 1; i < 9; i++) { ev('pointermove', root, w * .16, h * (.72 - .035 * i)); await sleep(30); } await sleep(4000); ev('pointerup', root, w * .16, h * .44); const b = state();
    tell('walked', { metres: +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2), ticks: b.tick - a.tick }); await tell('SHOT', '3-andar'); await photo('3-andar'); await sleep(3000);
    for (const n of ['light', 'heavy', 'dodge', 'block', 'heal']) { const e = document.querySelector('.tb-' + n), r = e.getBoundingClientRect(); acts.clear(); ev('pointerdown', e, r.x + 9, r.y + 9); await sleep(90); ev('pointerup', e, r.x + 9, r.y + 9); await sleep(2200); tell('button ' + n, [...acts]); }
    __game.app.open('pause'); await sleep(1500); await tell('SHOT', '4-pausa'); await photo('4-pausa'); await sleep(2500); __game.app.menus.clear(); await sleep(900); __game.app.open('equipment'); await sleep(3000);
    const faces = () => [...document.querySelectorAll('.screen canvas')].filter(c => c.getClientRects().length).map(c => { let sum = 0; try { const o = document.createElement('canvas'); o.width = o.height = 32; const g = o.getContext('2d'); g.drawImage(c, 0, 0, 32, 32); for (const v of g.getImageData(0, 0, 32, 32).data) sum += v; } catch (e) { return String(e); } return [c.width, c.height, Math.round(sum / 4096)]; });
    tell('equipment', { ...state(), page: [innerWidth, innerHeight], portraits: faces() }); await tell('SHOT', '5-equipamento'); await sleep(2500); document.querySelector('.slot')?.click(); await sleep(2500); tell('choosing', { items: document.querySelectorAll('.it').length, portraits: faces() }); await tell('SHOT', '6-escolher'); await sleep(2500); tell('done', { ...state(), kept: Object.keys(localStorage) });
  })().catch(e => tell('REPORTER', String(e.stack ?? e).slice(0, 600)));
}
const html = readFileSync(join(dist, 'index.html'), 'utf8').replace('<head>', `<head><script>(${reporter})()</script>`);
const sh = (...a) => { const r = spawnSync(a[0], a.slice(1), { encoding: 'utf8' }); return (r.stdout ?? '') + (r.stderr ?? ''); };
const picture = n => where === 'iphone' ? sh('xcrun', 'simctl', 'io', 'booted', 'screenshot', '--type=png', `${out}/iphone-${n}.png`) : sh('screencapture', '-x', `${out}/safari-${n}.png`);
createServer((q, s) => {
  if (q.method === 'POST') { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { try { const [k, v] = JSON.parse(b); if (k === 'SHOT') picture(v); else if (k === 'PHOTO') writeFileSync(`${out}/${where}-dentro-${v[0]}${/rgb$/.test(v[0]) ? '' : '.jpg'}`, Buffer.from(v[1].split(',')[1] ?? '', 'base64')); else say(k, v); if (k === 'done') finished = true; } catch { /* not ours */ } s.writeHead(204); s.end(); }); return; }
  if (q.url === '/') { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(html); } else { s.writeHead(404); s.end(); }
}).listen(8123);
if (where === 'iphone') {
  const list = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { encoding: 'utf8' })).devices, all = Object.entries(list).filter(([k]) => /iOS/.test(k)).flatMap(([k, v]) => v.filter(d => /^iPhone/.test(d.name)).map(d => ({ ...d, ios: k.replace(/.*iOS-/, '') })));
  const pick = all.filter(d => /Pro$/.test(d.name)).at(-1) ?? all.at(-1); say('phone', { name: pick?.name, ios: pick?.ios });
  sh('xcrun', 'simctl', 'boot', pick.udid); sh('xcrun', 'simctl', 'bootstatus', pick.udid, '-b'); say('booted', ''); await wait(8000); say('open', sh('xcrun', 'simctl', 'openurl', pick.udid, 'http://localhost:8123/'));
} else say('open', sh('open', '-a', 'Safari', 'http://localhost:8123/'));
for (const end = Date.now() + 420000; Date.now() < end && !finished; await wait(500)); if (!finished) { say('NOT FINISHED', ''); picture('5-parou'); }
writeFileSync(`${out}/${where}.txt`, said.join('\n')); process.exit(0);
