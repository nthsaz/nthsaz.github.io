// Temporary: finds out why surfaces are too bright on one graphics driver. node diag-android.mjs <http://host:port> <out dir>
import { mkdirSync, writeFileSync } from 'node:fs';
const [base, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const wait = ms => new Promise(d => setTimeout(d, ms));
let page; for (let i = 0; i < 60 && !page; i++) { page = (await (await fetch(base + '/json/list').catch(() => ({ json: () => [] }))).json()).find(t => /index|localhost|file/.test(t.url) && t.webSocketDebuggerUrl); if (!page) await wait(1000); }
const ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
const report = {}; ws.onclose = e => { console.log('CLOSED', e.code, e.reason); writeFileSync(`${out}/diag.json`, JSON.stringify(report, null, 1)); process.exit(3); };
setInterval(() => {}, 1000);
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { open.get(m.id)?.(m.result ?? m); open.delete(m.id); } };
const send = (method, params = {}) => new Promise(ok => { open.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
const run = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return { error: (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 600) }; return r.result?.value; };
for (let i = 0; i < 120; i++) { if (await run('!!window.__game?.renderer && !document.getElementById("boot")') === true) break; await wait(1000); }
report.info = await run(`(() => { const R = __game.renderer, gl = R.gl.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'), g = n => gl.getParameter(gl[n]);
  window.requestAnimationFrame = () => 0; // the game stands still from here on
  const p = (s, k) => { const f = gl.getShaderPrecisionFormat(gl[s], gl[k]); return [f.rangeMin, f.rangeMax, f.precision]; };
  return { ua: navigator.userAgent.slice(0, 200), gpu: gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER), v: g('VERSION'), q: R.s.q, vary: g('MAX_VARYING_VECTORS'), fu: g('MAX_FRAGMENT_UNIFORM_VECTORS'), vu: g('MAX_VERTEX_UNIFORM_VECTORS'), tex: g('MAX_TEXTURE_IMAGE_UNITS'), layers: g('MAX_ARRAY_TEXTURE_LAYERS'), att: g('MAX_VERTEX_ATTRIBS'),
    s16f: [...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)], hi: p('FRAGMENT_SHADER', 'HIGH_FLOAT'), med: p('FRAGMENT_SHADER', 'MEDIUM_FLOAT'), ext: gl.getSupportedExtensions().join(' '), dpr: devicePixelRatio, lights: (() => { const l = []; R.s.scene.traverse(o => { if (o.isLight) l.push([o.type, +o.intensity.toFixed(2), o.distance ?? 0, o.decay ?? 0, o.visible ? 1 : 0]); }); return l; })(), prog: R.gl.info.programs.length, errs: R.gl.info.programs.filter(p => p.diagnostics).map(p => JSON.stringify(p.diagnostics).slice(0, 300)) }; })()`);
console.log('info', JSON.stringify(report.info));
// tiny shaders: what this driver answers to things the language leaves open
report.math = await run(`(() => { const gl = document.createElement('canvas').getContext('webgl2'); const ask = (body, attr) => { const s = (t, c) => { const o = gl.createShader(t); gl.shaderSource(o, c); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, s(gl.VERTEX_SHADER, '#version 300 es\\nin vec4 q; out vec4 v; void main(){ v = q; gl_Position = vec4(0.,0.,0.,1.); gl_PointSize = 4.; }')); gl.attachShader(p, s(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float; in vec4 v; uniform float u; out vec4 o; void main(){ o = ' + body + '; }')); gl.linkProgram(p); gl.useProgram(p); gl.uniform1f(gl.getUniformLocation(p, 'u'), .25);
    const l = gl.getAttribLocation(p, 'q'); if (attr && l >= 0) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(attr), gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.UNSIGNED_BYTE, true, 0, 0); } else if (l >= 0) gl.disableVertexAttribArray(l);
    gl.viewport(0, 0, 4, 4); gl.drawArrays(gl.POINTS, 0, 1); const px = new Uint8Array(4); gl.readPixels(2, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [...px]; };
  return { revConst: ask('vec4(smoothstep(1.,0.,.25), smoothstep(.9,.1,.3), smoothstep(0.0009,0.00002,0.0005), 1.)'), revUniform: ask('vec4(smoothstep(1.,0.,u), smoothstep(.9,.1,u), smoothstep(0.0009,0.00002,u*.002), 1.)'), ubyte: ask('v', [51, 102, 153, 0]), none: ask('v'), pow0: ask('vec4(pow(u-.25,2.5), pow(u-.25,160.), exp(-8.*u), 1.)') }; })()`);
console.log('math', JSON.stringify(report.math));
// each part of the light on its own
const PARTS = { dfg: 'vec3( material.dfg, 0.0 )', essInv: 'vec3( 1.0 / max( 1e-4, material.dfg.x + material.dfg.y ) * 0.1 )', directDiffuse: 'reflectedLight.directDiffuse', directSpecular: 'reflectedLight.directSpecular', indirectDiffuse: 'reflectedLight.indirectDiffuse', indirectSpecular: 'reflectedLight.indirectSpecular', emissive: 'totalEmissiveRadiance', albedo: 'diffuseColor.rgb', shadowless: 'vec3( material.roughness )', surf: 'vSurf.xyz', glow: 'vSurf.www', tint: 'vTint.rgb', ao: 'vTint.aaa', det: 'det.rgb', detA: 'det.aaa', albedo: 'diffuseColor.rgb', rough: 'vec3( roughnessFactor )', metal: 'vec3( metalnessFactor )', normal: 'normal * 0.5 + 0.5',
  directDiffuse: 'reflectedLight.directDiffuse', indirectDiffuse: 'reflectedLight.indirectDiffuse', directSpecular: 'reflectedLight.directSpecular', indirectSpecular: 'reflectedLight.indirectSpecular', emissive: 'totalEmissiveRadiance', outgoing: 'outgoingLight', fog: 'vec3( fogAmount( vWp, cameraPosition ) )', dist: 'vec3( length( vWp - cameraPosition ) * 0.02 )', curv: 'vec3( fwidth( vViewPosition.x ) * 20.0 )' };
await run(`(() => { const R = __game.renderer, S = R.s, st = __game.game.state, rig = __game.app.camera.rig; R.resize(480, 216);
  window.draw = () => { R.render(st, rig, 0, 1 / 60); const c = document.createElement('canvas'); c.width = 480; c.height = 216; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(R.gl.domElement, 0, 0, 480, 216);
    const at = (a, b, w, h) => { const d = x.getImageData(480 * a, 216 * b, 480 * w, 216 * h).data; let s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k]; return s.map(v => Math.round(v / (d.length / 4))); };
    return { sky: at(.05, .05, .3, .1), arch: at(.52, .33, .03, .1), ground: at(.3, .85, .4, .12), jpg: c.toDataURL('image/jpeg', .8) }; };
  const all = new Set(); S.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) if (m.u?.uRim) all.add(m); }); window.ubers = [...all]; window.old = ubers.map(m => [m, m.onBeforeCompile, m.customProgramCacheKey]);
  window.part = (name, glsl) => { for (const [m, f, k] of old) { m.onBeforeCompile = (sh, r) => { f.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace(/}\\s*$/, 'gl_FragColor = vec4( ' + glsl + ', 1.0 ); }'); }; m.customProgramCacheKey = () => k.call(m) + name; m.needsUpdate = true; } };
  window.whole = () => { for (const [m, f, k] of old) { m.onBeforeCompile = f; m.customProgramCacheKey = k; m.needsUpdate = true; } }; return ubers.length; })()`);
const look = async (name, before = '', after = '') => { const r = await run(`(() => { const R = __game.renderer, S = R.s; ${before}; let r, first, again = 0; try { let t = performance.now(); r = draw(); first = performance.now() - t; if (first < 9000) { t = performance.now(); r = draw(); again = performance.now() - t; } } finally { ${after}; } r.ms = [Math.round(first), Math.round(again)]; return r; })()`); if (r?.jpg) { writeFileSync(`${out}/diag-${name}.jpg`, Buffer.from(r.jpg.split(',')[1], 'base64')); delete r.jpg; } report[name] = r; console.log(name, JSON.stringify(r)); };
// the same picture with one thing changed at a time in the step that places the vertices
await run(`window.vary = (name, fn) => { for (const [m, f, k] of old) { m.onBeforeCompile = (sh, r) => { f.call(m, sh, r); if (fn) { const was = sh.vertexShader; sh.vertexShader = fn(was, sh); } }; m.customProgramCacheKey = () => k.call(m) + name; m.needsUpdate = true; } }; 1`);
await look('sem-tabela', `vary('a', s => s.replace(/vLayer = LP\\[[^;]*;/, 'vLayer = vec4( 1.0, 0.8, 1.0, 0.6 );'))`);
await look('indice-fixo', `vary('b', s => s.replace(/vLayer = LP\\[[^;]*;/, 'vLayer = LP[ 4 ];'))`);
await look('tabela-uniforme', `vary('c', (s, sh) => s.replace(/const vec4 LP\\[16\\] = vec4\\[16\\]\\(([\\s\\S]*?)\\);/, (all, body) => { const V = S.G.uFoot.value.constructor; sh.uniforms.LP = { value: [...body.matchAll(/vec4\\(([^)]*)\\)/g)].map(m => new V(...m[1].split(',').map(Number))) }; return 'uniform vec4 LP[16];'; }))`);
await look('como-esta', `vary('', null)`);
await look('sem-espelho', `window.K = S.mirror; S.mirror = null; S.G.uMirrorAt.value.set(0, 0)`, 'S.mirror = K');
await look('sem-grama', `window.I = []; S.scene.traverse(o => { if (o.isInstancedMesh) { I.push([o, o.layers.mask]); o.layers.mask = 0; } })`, 'for (const [o, v] of I) o.layers.mask = v');
await look('sem-pos', 'window.P = S.post; S.post = null', 'S.post = P');
writeFileSync(`${out}/diag.json`, JSON.stringify(report, null, 1));
ws.onclose = null; ws.close(); process.exit(0);
