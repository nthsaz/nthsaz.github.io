// Opens a finished desktop app the way a player would, starts a journey with the keyboard, walks and quits.
// node scripts/smoke-desktop.mjs <the .exe or .AppImage> [screenshot.png]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [exe, shot] = process.argv.slice(2), port = 9333, t0 = Date.now(), problems = [];
const wait = ms => new Promise(done => setTimeout(done, ms));
const step = text => console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${text}`);
const app = spawn(exe, [
  `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'dobre-'))}`,
  // the build machines have no graphics card; on Windows the game still goes through DirectX, as it will for players
  `--use-angle=${process.platform === 'win32' ? 'd3d11-warp' : 'swiftshader'}`, '--enable-unsafe-swiftshader',
  ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
], { stdio: 'inherit', env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: '1' } });
let left = null; app.on('exit', code => { left = code ?? 'killed'; }); app.on('error', e => { left = e.message; });

async function until(what, seconds, test) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(400)) {
    if (left !== null && what !== 'the app closed') throw new Error(`the app ended by itself (${left}) before: ${what}`);
    const r = await test().catch(() => null); if (r) { step(what); return r; }
  }
  throw new Error(`took more than ${seconds} s: ${what}`);
}

try {
  const page = await until('the window opened', 60, async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'));
  const ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(); let id = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { open.get(m.id)?.(m.result ?? m); open.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise(ok => { open.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const see = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
  const key = (type, code, k, vk) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: vk, ...(type === 'keyDown' && k === 'Enter' ? { text: '\r' } : {}) });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // without focus the game pauses itself, as it should

  await until('the title is on screen', 90, () => see('!!window.__game?.renderer && !document.getElementById("boot")'));
  if (await see('typeof require + typeof process') !== 'undefinedundefined') problems.push('the page can reach Node');
  await key('keyDown', 'Enter', 'Enter', 13); await key('keyUp', 'Enter', 'Enter', 13);
  await until('a new journey began', 30, () => see('__game.game?.state.mode === "playing" && !__game.app.menus.open'));
  const from = await see('__game.game.state.player.z');
  await key('keyDown', 'KeyW', 'w', 87);
  await until('the hero walked', 60, async () => Math.abs(await see('__game.game.state.player.z') - from) > .5);
  await key('keyUp', 'KeyW', 'w', 87);
  const image = Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  if (shot) writeFileSync(shot, image);
  if (image.length < 60_000) problems.push(`the picture looks empty (${image.length} bytes)`);
  await see('desktop.quit()');
  await until('the app closed', 30, async () => left !== null);
  if (problems.length) throw new Error(problems.join('\n'));
  step('everything works'); process.exit(0);
} catch (e) {
  console.log(`::error title=${exe.split(/[\\/]/).pop()}::${[e.message, ...problems].join(' | ').replace(/\s+/g, ' ').slice(0, 1500)}`);
  app.kill(); process.exit(1);
}
