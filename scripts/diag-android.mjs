// Temporary: plays the Android app with real touches of the system and reads the truth from inside the page.
// node diag-android.mjs <http://host:port> <out dir> <first|again>     LOCAL=1 sends the touches through the browser instead of adb.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [base, out, phase = 'first'] = process.argv.slice(2), local = !!process.env.LOCAL; mkdirSync(out, { recursive: true });
const wait = ms => new Promise(d => setTimeout(d, ms)), t0 = Date.now(), say = (k, v) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', k, typeof v === 'string' ? v : JSON.stringify(v));
let page; for (let i = 0; i < 60 && !page; i++) { page = (await (await fetch(base + '/json/list').catch(() => ({ json: () => [] }))).json()).find(t => /index|localhost|file/.test(t.url) && t.webSocketDebuggerUrl); if (!page) await wait(1000); }
const ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
ws.onclose = e => { say('CLOSED', String(e.code)); process.exit(3); };
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { open.get(m.id)?.(m.result ?? m); open.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') say('EXCEPTION', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 400)); else if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) say('CONSOLE', m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300)); };
const send = (method, params = {}) => new Promise(ok => { open.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
const run = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { error: (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 400) } : r.result?.value; };
const until = async (what, seconds) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) if (await run(what) === true) return true; return false; };
await send('Runtime.enable');
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 27 });
let off = [0, 0], dpr = 1;
const at = (x, y) => [Math.round((x + off[0]) * dpr), Math.round((y + off[1]) * dpr)];
const fake = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const tap = async (x, y) => { if (local) { await fake('touchStart', x, y); await wait(60); await fake('touchEnd'); } else adb('shell', 'input', 'touchscreen', 'tap', ...at(x, y).map(String)); };
const drag = async (x, y, x2, y2, ms) => { if (local) { await fake('touchStart', x, y); for (let i = 1; i <= 8; i++) await fake('touchMove', x + (x2 - x) * i / 8, y + (y2 - y) * i / 8); await wait(ms); await fake('touchEnd'); } else adb('shell', 'input', 'touchscreen', 'swipe', ...at(x, y).map(String), ...at(x2, y2).map(String), String(ms)); };
const key = async k => { if (local) await run(k === 'KEYCODE_BACK' ? 'systemBack()' : '1'); else adb('shell', 'input', 'keyevent', k); };
const picture = async name => { if (!local) writeFileSync(`${out}/${phase}-${name}.png`, adb('exec-out', 'screencap', '-p')); };
const box = sel => run(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
const state = () => run(`(() => { const a = __game.app, s = a.game.state, p = s.player; return { scene: a.scene, lit: a.lit, menu: a.menus.open, mode: s.mode, x: +p.x.toFixed(2), z: +p.z.toFixed(2), act: p.action.kind, flasks: s.progress.flasks, q: a.settings.value.quality, scale: a.pace.scale, by: a.input.device, tick: s.tick, broken: !!a.fatalEl }; })()`);
const rate = () => run('new Promise(ok => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t > 4000 ? ok(+(n * 1000 / (performance.now() - t)).toFixed(1)) : requestAnimationFrame(f); }; requestAnimationFrame(f); })');

say('ready', { drawn: await until(`!!window.__game?.renderer && !document.querySelector('.boot')`, 300), sincePageOpened: await run('Math.round(performance.now() / 1000)') });
say('info', await run(`(() => { const R = __game.renderer, gl = R.gl.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return { ua: navigator.userAgent.match(/Chrome\\/\\S+/)?.[0], gpu: gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER), dpr: devicePixelRatio, page: [innerWidth, innerHeight], screen: [screen.width, screen.height], coarse: matchMedia('(pointer: coarse)').matches, gb: navigator.deviceMemory, programs: R.gl.info.programs.length, shadow: R.gl.shadowMap.type, parallel: !!gl.getExtension('KHR_parallel_shader_compile'), draw: [gl.drawingBufferWidth, gl.drawingBufferHeight] }; })()`));
dpr = await run('devicePixelRatio');
say('state', await state()); say('title images per second', String(await rate())); await picture('1-titulo');
if (!local) { // where the page sits on the screen (the camera hole can push it aside)
  await run(`window.cal = null; addEventListener('pointerdown', e => { cal = [e.clientX, e.clientY, e.pointerType]; e.stopPropagation(); }, { capture: true, once: true }); 1`);
  const w = await run('innerWidth'), h = await run('innerHeight'), [x, y] = [w * .62, h * .97]; adb('shell', 'input', 'touchscreen', 'tap', String(Math.round(x * dpr)), String(Math.round(y * dpr))); await wait(2500);
  const c = await run('cal'); say('touch arrives', { sent: [Math.round(x), Math.round(y)], got: c }); if (c) off = [x - c[0], y - c[1]];
}
say('menu', await run(`[...document.querySelectorAll('.title button')].map(b => b.textContent)`));
const start = await box('.title button'); say('tap', start); await tap(...start);
say('playing', { ok: await until(`__game.app.scene === 'play' && __game.app.lit`, 120) }); await wait(9000); say('state', await state()); say('game images per second', String(await rate())); await picture('2-jornada');
if (phase === 'first') {
  await run(`window.acts = new Set(); setInterval(() => acts.add(__game.game.state.player.action.kind), 25); 1`);
  const w = await run('innerWidth'), h = await run('innerHeight'), a = await state(); await drag(w * .16, h * .72, w * .16, h * .42, 5000); const b = await state();
  say('walked', { metres: +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2), from: [a.x, a.z], to: [b.x, b.z], images: b.tick - a.tick }); await picture('3-andar');
  for (const n of ['light', 'heavy', 'dodge', 'block', 'parry', 'heal', 'twoHand', 'swapWeapon']) { const p = await box('.tb-' + n); await run('acts.clear()'); if (p) await tap(...p); await wait(2600); say('button ' + n, { at: p, did: await run('[...acts]') }); }
  const y0 = await run('__game.app.camera.rig.yaw'); await drag(w * .6, h * .4, w * .75, h * .4, 900); say('camera turned', String(+(await run('__game.app.camera.rig.yaw') - y0).toFixed(2)));
  await key('KEYCODE_BACK'); await wait(3000); say('back key', await state()); await picture('4-pausa'); await key('KEYCODE_BACK'); await wait(2000); say('back again', await state());
  const away = () => run(`(() => { const a = __game.app; return { hidden: document.hidden, menu: a.menus.open, tick: a.game.state.tick, sound: a.audio.ctx?.state ?? 'none' }; })()`);
  await run(`window.turns = []; document.addEventListener('visibilitychange', () => turns.push(document.visibilityState)); 1`); say('before leaving', await away());
  if (!local) { await key('KEYCODE_HOME'); await wait(4000); say('4 s away', await away()); await wait(14000); say('18 s away', await away()); adb('shell', 'am', 'start', '-n', 'io.github.nthsaz.ultimodobre/.MainActivity'); await wait(9000); say('back in the game', { ...await away(), turns: await run('turns') }); await picture('5-voltou'); }
  say('saved', await run(`Object.keys(localStorage).map(k => k + ' ' + localStorage[k].length)`));
}
ws.onclose = null; ws.close(); process.exit(0);
