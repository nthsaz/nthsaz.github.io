import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ACTIONS, DEFAULT_KEYS, DEFAULT_PAD, PAD_ACTIONS } from '../src/ui/input/actions';
import { EdgeLatch, Flick, radialDeadzone, TapHold, triggerDown } from '../src/ui/input/analog';
import { bindKey, bindPad, clearKey, KeyLookup, keyConflict, padConflict, readKeys, readPad, unboundKeys } from '../src/ui/input/bindings';
import { Input, type InputHooks } from '../src/ui/input/input';
import { defaults, readSettings } from '../src/ui/settings';
import { openStore } from '../src/ui/storage';
import type { InputFrame } from '../src/shared/types';

describe('atalhos', () => {
  test('os padrões seguem a tabela de controles e não têm conflito', () => {
    const k = new KeyLookup(DEFAULT_KEYS);
    const table: [string, boolean, string][] = [
      ['KeyW', false, 'up'], ['KeyS', false, 'down'], ['KeyA', false, 'left'], ['KeyD', false, 'right'],
      ['ArrowUp', false, 'camUp'], ['ArrowDown', false, 'camDown'], ['ArrowLeft', false, 'camLeft'], ['ArrowRight', false, 'camRight'],
      ['Mouse0', false, 'light'], ['KeyJ', false, 'light'], ['Mouse0', true, 'heavy'], ['KeyK', false, 'heavy'],
      ['Mouse2', false, 'block'], ['KeyL', false, 'block'], ['KeyF', false, 'parry'], ['Space', false, 'dodge'], ['KeyR', false, 'heal'], ['KeyE', false, 'interact'],
      ['KeyQ', false, 'lock'], ['Mouse1', false, 'lock'], ['KeyZ', false, 'lockPrev'], ['KeyC', false, 'lockNext'],
      ['Tab', false, 'swapWeapon'], ['Digit1', false, 'swapWeapon'], ['KeyG', false, 'twoHand'], ['KeyI', false, 'equipment'], ['Escape', false, 'pause'],
    ];
    for (const [code, shift, action] of table) expect(k.find(code, shift), code).toBe(action);
    expect(DEFAULT_PAD).toEqual({ light: 5, heavy: 7, block: 4, parry: 6, dodge: 1, heal: 2, interact: 0, lock: 11, swapWeapon: 15, twoHand: 3, equipment: 8, pause: 9 });
    for (const a of ACTIONS) for (const b of DEFAULT_KEYS[a]) if (b) expect(keyConflict(DEFAULT_KEYS, a, b), b).toBeNull();
    for (const a of PAD_ACTIONS) expect(padConflict(DEFAULT_PAD, a, DEFAULT_PAD[a])).toBeNull();
  });
  test('Shift não atrapalha teclas sem combinação', () => {
    const k = new KeyLookup(DEFAULT_KEYS);
    expect(k.find('KeyW', true)).toBe('up');
    expect(k.find('KeyJ', true)).toBe('light');
    expect(k.find('KeyP', false)).toBeUndefined();
  });
  test('tecla em uso troca de lugar com a antiga, sem deixar ação vazia', () => {
    const m = bindKey(DEFAULT_KEYS, 'heal', 0, 'KeyE')!;
    expect(m.heal[0]).toBe('KeyE'); expect(m.interact[0]).toBe('KeyR');
    expect(unboundKeys(m)).toEqual([]);
    expect(DEFAULT_KEYS.heal[0]).toBe('KeyR'); // the original is untouched
  });
  test('Shift sozinho conflita com combinações de Shift', () => {
    expect(keyConflict(DEFAULT_KEYS, 'dodge', 'ShiftLeft')).toEqual({ action: 'heavy', slot: 0 });
    const m = bindKey(DEFAULT_KEYS, 'dodge', 0, 'ShiftLeft')!;
    expect(m.dodge[0]).toBe('ShiftLeft'); expect(m.heavy).toEqual(['Space', 'KeyK']);
    for (const a of ACTIONS) for (const b of m[a]) if (b) expect(keyConflict(m, a, b), a).toBeNull();
  });
  test('teclas do navegador são recusadas e Esc continua sendo pausa', () => {
    for (const bad of ['Escape', 'ControlLeft', 'AltRight', 'MetaLeft', 'F5', 'F12', '']) expect(bindKey(DEFAULT_KEYS, 'heal', 0, bad), bad).toBeNull();
    expect(bindKey(DEFAULT_KEYS, 'pause', 0, 'KeyP')).toBeNull();
    expect(bindKey(DEFAULT_KEYS, 'pause', 1, 'KeyP')!.pause).toEqual(['Escape', 'KeyP']);
    expect(clearKey(DEFAULT_KEYS, 'pause', 0).pause[0]).toBe('Escape');
  });
  test('as duas posições da mesma ação trocam entre si', () => {
    expect(bindKey(DEFAULT_KEYS, 'light', 0, 'KeyJ')!.light).toEqual(['KeyJ', 'Mouse0']);
  });
  test('controle: troca em conflito, recusa o botão do sistema', () => {
    const m = bindPad(DEFAULT_PAD, 'heal', 0)!;
    expect(m.heal).toBe(0); expect(m.interact).toBe(2);
    expect(bindPad(DEFAULT_PAD, 'heal', 16)).toBeNull();
  });
  test('atalhos salvos estragados voltam ao padrão', () => {
    expect(readKeys(null)).toEqual(DEFAULT_KEYS);
    expect(readKeys({ light: ['KeyE', ''] })).toEqual(DEFAULT_KEYS); // duplicated with interact
    expect(readKeys({ heal: ['KeyH', 3], pause: ['KeyX', 'KeyP'] })).toMatchObject({ heal: ['KeyH', ''], pause: ['Escape', 'KeyP'] });
    expect(readPad({ heal: 0 })).toEqual(DEFAULT_PAD);
    expect(readPad({ heal: 13, light: 'x' })).toEqual({ ...DEFAULT_PAD, heal: 13 });
    const round = bindKey(DEFAULT_KEYS, 'dodge', 0, 'ShiftLeft')!;
    expect(readKeys(JSON.parse(JSON.stringify(round)))).toEqual(round);
  });
});

describe('analógico', () => {
  const v = { x: 0, y: 0 };
  test('zona morta radial mantém a direção e recomeça do zero', () => {
    expect(radialDeadzone(.1, .1, .15, v)).toEqual({ x: 0, y: 0 });
    radialDeadzone(.151, 0, .15, v); expect(v.x).toBeGreaterThan(0); expect(v.x).toBeLessThan(.01);
    radialDeadzone(.3, .4, .1, v); // 3-4-5: the angle must survive
    expect(Math.atan2(v.y, v.x)).toBeCloseTo(Math.atan2(4, 3)); expect(Math.hypot(v.x, v.y)).toBeCloseTo((.5 - .1) / .85);
  });
  test('nunca passa de 1, nem na diagonal de um analógico quadrado', () => {
    for (const [x, y] of [[1, 1], [-1, 1], [.96, 0], [0, -1]]) { radialDeadzone(x, y, .12, v); expect(Math.hypot(v.x, v.y)).toBeCloseTo(1); }
    radialDeadzone(NaN, 0, .1, v); expect(v).toEqual({ x: 0, y: 0 });
  });
  test('gatilho tem folga entre apertar e soltar', () => {
    expect(triggerDown(.4, false)).toBe(false); expect(triggerDown(.55, false)).toBe(true);
    expect(triggerDown(.4, true)).toBe(true); expect(triggerDown(.2, true)).toBe(false);
  });
  test('peteleco dispara uma vez e só rearma perto do centro', () => {
    const f = new Flick();
    expect([.2, .8, 1, .6, .8, .5, .3, .8, 0, -.9, -1].map(x => f.update(x))).toEqual([0, 1, 0, 0, 0, 0, 0, 1, 0, -1, 0]);
  });
});

describe('toque e segurar', () => {
  test('soltar cedo é toque, segurar não é', () => {
    const t = new TapHold(.2);
    t.press(); t.update(.1); expect(t.holding).toBe(false); expect(t.release()).toBe(true);
    t.press(); t.update(.1); t.update(.11); expect(t.holding).toBe(true); expect(t.release()).toBe(false); expect(t.holding).toBe(false);
    expect(t.release()).toBe(false);
  });
  test('toque inteiro dentro de um quadro ainda conta', () => { const t = new TapHold(); t.press(); expect(t.release()).toBe(true); });
});

test('cada aperto chega a exatamente um passo', () => {
  const l = new EdgeLatch(2);
  l.press(0); expect([l.take(0), l.take(0), l.take(1)]).toEqual([true, false, false]);
  l.press(1); l.press(1); expect([l.take(1), l.take(1), l.take(1)]).toEqual([true, true, false]);
  l.press(0); l.clear(); expect(l.take(0)).toBe(false);
});

/** The real Input on fake window, document and navigator. */
describe('Input', () => {
  class Doc extends EventTarget { pointerLockElement: unknown = null; exitPointerLock = vi.fn(() => { this.pointerLockElement = null; this.dispatchEvent(new Event('pointerlockchange')); }); }
  let win: EventTarget, doc: Doc, pads: any[], input: Input, hooks: { [K in keyof InputHooks]: ReturnType<typeof vi.fn> }, surface: any, settings: ReturnType<typeof defaults>;
  const fire = (type: string, props: object = {}) => { const e = Object.assign(new Event(type, { cancelable: true }), props); win.dispatchEvent(e); return e; };
  const key = (code: string, up = false, o: object = {}) => fire(up ? 'keyup' : 'keydown', { code, key: code, shiftKey: false, repeat: false, ...o });
  const mouse = (type: string, button: number, o: object = {}) => { const e = new Event(type, { cancelable: true }); Object.defineProperty(e, 'target', { value: surface }); Object.assign(e, { button, shiftKey: false, ...o }); win.dispatchEvent(e); return e; };
  const pad = () => ({ index: 0, id: 'teste', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: vi.fn(() => Promise.resolve()) } });
  const set = (p: any, b: number, v: number) => { p.buttons[b] = { pressed: v > 0, value: v }; };
  const frame = (dt = 1 / 60): InputFrame => { input.update(dt); return { ...input.sample(0) }; };
  const flags = (f: InputFrame) => (['light', 'heavy', 'dodge', 'parry', 'heal', 'interact', 'lock', 'swapWeapon', 'twoHand'] as const).filter(k => f[k]);

  beforeEach(() => {
    win = Object.assign(new EventTarget(), { focus: () => {} }); doc = new Doc(); pads = [null, null];
    vi.stubGlobal('window', win); vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', { getGamepads: () => pads, vibrate: vi.fn() });
    surface = { contains: (t: unknown) => t === surface, requestPointerLock: vi.fn(() => { doc.pointerLockElement = surface; doc.dispatchEvent(new Event('pointerlockchange')); return Promise.resolve(); }) };
    hooks = { onAction: vi.fn(), onDevice: vi.fn(), onNav: vi.fn(), onScroll: vi.fn(), onMenuKey: vi.fn(), onGesture: vi.fn() };
    settings = defaults(); settings.reducedMotion = false;
    input = new Input(surface, settings, hooks as unknown as InputHooks, false);
    input.setMode('play');
  });
  afterEach(() => { input.dispose(); vi.unstubAllGlobals(); });

  test('W se afasta da câmera, para qualquer guinada', () => {
    key('KeyW');
    for (const yaw of [0, .7, Math.PI / 2, -2.4]) {
      const f = input.sample(yaw);
      expect(f.mx).toBeCloseTo(-Math.sin(yaw)); expect(f.mz).toBeCloseTo(-Math.cos(yaw)); expect(f.camYaw).toBe(yaw);
    }
    key('KeyD');
    const d = input.sample(0);
    expect(d.mx).toBeCloseTo(Math.SQRT1_2); expect(d.mz).toBeCloseTo(-Math.SQRT1_2); // diagonal keeps length 1
    key('KeyW', true); expect(input.sample(0).mz).toBeCloseTo(0); expect(input.sample(0).mx).toBeCloseTo(1);
    expect(input.sample(Math.PI / 2).mz).toBeCloseTo(-1); // looking west, right is north
  });
  test('aperto rápido entre quadros sem passo não se perde nem se repete', () => {
    key('KeyJ'); key('KeyJ', true);
    input.update(.004); input.update(.004); input.update(.004); // three frames, no tick
    expect(flags(input.sample(0))).toEqual(['light']);
    expect(flags(input.sample(0))).toEqual([]);
  });
  test('repetição automática do teclado não gera novos golpes', () => {
    key('KeyJ'); for (let i = 0; i < 5; i++) key('KeyJ', false, { repeat: true });
    expect(flags(frame())).toEqual(['light']); expect(flags(frame())).toEqual([]);
  });
  test('Espaço: toque esquiva ao soltar, segurar corre e não esquiva', () => {
    key('Space'); expect(flags(frame())).toEqual([]); key('Space', true); expect(flags(frame())).toEqual(['dodge']);
    key('Space'); let f = frame(); for (let i = 0; i < 14; i++) f = frame();
    expect(f.sprint).toBe(true); key('Space', true); f = frame();
    expect(f.sprint).toBe(false); expect(f.dodge).toBe(false);
  });
  test('uma travada longa não transforma toque em corrida', () => {
    key('Space'); input.update(1.2); key('Space', true); expect(input.sample(0).dodge).toBe(true);
  });
  test('Shift + clique é pesado, e soltar o Shift antes não solta o golpe', () => {
    mouse('mousedown', 0); mouse('mouseup', 0); // first click only grabs the mouse
    expect(input.pointerLocked).toBe(true); expect(flags(frame())).toEqual([]);
    mouse('mousedown', 0, { shiftKey: true });
    let f = frame(); expect(flags(f)).toEqual(['heavy']); expect(f.heavyHeld).toBe(true);
    f = frame(); expect(flags(f)).toEqual([]); expect(f.heavyHeld).toBe(true);
    mouse('mouseup', 0, { shiftKey: false }); expect(frame().heavyHeld).toBe(false);
    mouse('mousedown', 0); expect(flags(frame())).toEqual(['light']);
    mouse('mousedown', 2); expect(frame().block).toBe(true); mouse('mouseup', 2); expect(frame().block).toBe(false);
  });
  test('sem captura do mouse: arrastar olha, clicar golpeia', async () => {
    surface.requestPointerLock = vi.fn(() => Promise.reject(new Error('sandbox')));
    mouse('mousedown', 0); mouse('mouseup', 0); await Promise.resolve(); await Promise.resolve();
    expect(input.dragLook).toBe(true);
    mouse('mousedown', 0); mouse('mouseup', 0); expect(flags(frame())).toEqual(['light']);
    mouse('mousedown', 0); for (let i = 0; i < 10; i++) mouse('mousemove', 0, { movementX: 8, movementY: 0 }); mouse('mouseup', 0);
    expect(flags(frame())).toEqual([]); expect(input.look.x).toBeGreaterThan(.2);
    mouse('mousedown', 2); expect(frame().block).toBe(true); input.look.x = 0; mouse('mousemove', 0, { movementX: 30, movementY: 0 }); expect(input.look.x).toBeGreaterThan(0); mouse('mouseup', 2);
    mouse('mousedown', 0, { shiftKey: true }); expect(frame()).toMatchObject({ heavy: true, heavyHeld: true }); mouse('mouseup', 0); expect(frame().heavyHeld).toBe(false);
  });
  test('perder a captura (Esc) pausa; abrir um menu não', () => {
    mouse('mousedown', 0); expect(input.pointerLocked).toBe(true);
    doc.exitPointerLock(); expect(hooks.onAction).toHaveBeenCalledWith('pause');
    hooks.onAction.mockClear(); mouse('mousedown', 0); input.setMode('menu'); expect(input.pointerLocked).toBe(false); expect(hooks.onAction).not.toHaveBeenCalled();
  });
  test('Tab, Espaço e Esc não chegam ao navegador; Ctrl+R chega', () => {
    for (const c of ['Tab', 'Space', 'ArrowDown', 'KeyW', 'Escape', 'Slash']) expect(key(c).defaultPrevented, c).toBe(true);
    expect(key('KeyR', false, { ctrlKey: true }).defaultPrevented).toBe(false); expect(flags(frame())).not.toContain('heal');
    expect(key('KeyP').defaultPrevented).toBe(false);
  });
  test('fechar um menu com uma tecla não vira ação; tecla presa em menu não ataca', () => {
    input.setMode('menu'); hooks.onMenuKey.mockImplementation(() => input.setMode('play'));
    key('KeyJ'); expect(flags(frame())).toEqual([]); expect(frame().heavyHeld).toBe(false); key('KeyJ', true);
    key('KeyJ'); expect(flags(frame())).toEqual(['light']);
  });
  test('perder o foco solta tudo', () => {
    key('KeyW'); key('KeyL'); fire('blur'); expect(frame()).toMatchObject({ mx: 0, mz: -0, block: false });
  });
  test('controle: cada botão da tabela chega ao campo certo', () => {
    const p = pad(); pads[0] = p;
    const expected: [number, string][] = [[5, 'light'], [7, 'heavy'], [6, 'parry'], [2, 'heal'], [0, 'interact'], [11, 'lock'], [15, 'swapWeapon'], [3, 'twoHand']];
    for (const [b, flag] of expected) { set(p, b, 1); expect(flags(frame()), String(b)).toEqual([flag]); expect(flags(frame())).toEqual([]); set(p, b, 0); frame(); }
    set(p, 1, 1); expect(flags(frame())).toEqual([]); set(p, 1, 0); expect(flags(frame())).toEqual(['dodge']);
    set(p, 1, 1); for (let i = 0; i < 14; i++) frame(); expect(frame().sprint).toBe(true); set(p, 1, 0); expect(frame()).toMatchObject({ sprint: false, dodge: false });
    set(p, 4, 1); expect(frame().block).toBe(true); set(p, 4, 0); expect(frame().block).toBe(false);
    set(p, 7, 1); frame(); expect(frame().heavyHeld).toBe(true); set(p, 7, 0); expect(frame().heavyHeld).toBe(false);
    set(p, 8, 1); frame(); expect(hooks.onAction).toHaveBeenLastCalledWith('equipment'); set(p, 8, 0); frame(); set(p, 9, 1); frame(); expect(hooks.onAction).toHaveBeenLastCalledWith('pause');
    expect(input.device).toBe('pad');
  });
  test('controle: analógicos, zona morta e troca de alvo', () => {
    const p = pad(); pads[0] = p; p.axes = [.05, -.08, 0, 0];
    expect(frame()).toMatchObject({ mx: 0 }); p.axes = [0, -1, 0, 0]; expect(frame().mz).toBeCloseTo(-1);
    p.axes = [0, 0, 1, 0]; input.look.x = 0; expect(frame().lockNext).toBe(0); expect(input.look.x).toBeGreaterThan(0);
    p.axes = [0, 0, 0, 0]; frame(); input.targetLocked = true; input.look.x = 0;
    p.axes = [0, 0, .9, 0]; expect(frame().lockNext).toBe(1); expect(frame().lockNext).toBe(0); expect(input.look.x).toBe(0);
    p.axes = [0, 0, .6, 0]; frame(); p.axes = [0, 0, .9, 0]; expect(frame().lockNext).toBe(0);
    p.axes = [0, 0, 0, 0]; frame(); p.axes = [0, 0, -.9, 0]; expect(frame().lockNext).toBe(-1);
  });
  test('controle: navega menus com repetição e não vaza para o jogo', () => {
    const p = pad(); pads[0] = p; input.setMode('menu');
    set(p, 13, 1); frame(); expect(hooks.onNav).toHaveBeenLastCalledWith('down', false);
    for (let i = 0; i < 32; i++) frame(); expect(hooks.onNav.mock.calls.filter(c => c[1]).length).toBeGreaterThan(0);
    set(p, 13, 0); frame(); hooks.onNav.mockClear(); for (let i = 0; i < 40; i++) frame(); expect(hooks.onNav).not.toHaveBeenCalled();
    p.axes = [0, -1, 0, 0]; frame(); expect(hooks.onNav).toHaveBeenLastCalledWith('up', false); p.axes = [0, 0, 0, 0]; frame();
    hooks.onNav.mockImplementation(() => input.setMode('play')); set(p, 0, 1); expect(frame().interact).toBe(false); expect(frame().interact).toBe(false);
    set(p, 0, 0); frame(); set(p, 0, 1); expect(frame().interact).toBe(true);
  });
  test('controle desligado no meio da luta pausa', () => {
    const p = pad(); pads[0] = p; set(p, 4, 1); frame(); pads[0] = null; fire('gamepaddisconnected', { gamepad: p });
    expect(hooks.onAction).toHaveBeenCalledWith('pause'); expect(frame().block).toBe(false);
  });
  test('controle sem mapa padrão no Linux: tudo no lugar, e gatilho solto não gira a câmera', () => {
    // stick, trigger, stick, trigger, cross; eleven buttons, as an Xbox pad comes from a browser that does not know it
    const p: any = { ...pad(), id: '045e-028e-Microsoft X-Box 360 pad', mapping: '', axes: [0, 0, -1, 0, 0, -1, 0, 0] }; p.buttons.length = 11; pads[0] = p;
    set(p, 5, 1); expect(flags(frame())).toEqual(['light']); set(p, 5, 0); frame(); expect(input.device).toBe('pad');
    input.look.x = input.look.y = 0; for (let i = 0; i < 200; i++) frame(); expect(input.look).toEqual({ x: 0, y: 0 });
    key('KeyW'); frame(); expect(input.device).toBe('keys'); key('KeyW', true); // and the keyboard can take over
    p.axes = [0, 0, -1, 1, 0, -1, 0, 0]; frame(); expect(input.look.x).toBeGreaterThan(0); expect(input.device).toBe('pad'); p.axes = [0, 0, -1, 0, 0, -1, 0, 0]; frame();
    for (const [axes, flag] of [[[0, 0, 1, 0, 0, -1, 0, 0], 'parry'], [[0, 0, -1, 0, 0, 1, 0, 0], 'heavy'], [[0, 0, -1, 0, 0, -1, 1, 0], 'swapWeapon']] as const) { p.axes = axes; expect(flags(frame()), flag).toEqual([flag]); p.axes = [0, 0, -1, 0, 0, -1, 0, 0]; frame(); }
    set(p, 10, 1); expect(flags(frame())).toEqual(['lock']); set(p, 10, 0); frame(); set(p, 7, 1); frame(); expect(hooks.onAction).toHaveBeenLastCalledWith('pause');
  });
  test('controle Bluetooth, com os dois analógicos antes dos gatilhos: tudo no lugar, e o teclado pode assumir', () => {
    const still = [0, 0, 0, 0, -1, -1, 0, 0], p: any = { ...pad(), mapping: '', axes: still }; p.buttons.length = 15; pads[0] = p;
    set(p, 7, 1); expect(flags(frame())).toEqual(['light']); set(p, 7, 0); frame(); expect(input.device).toBe('pad');
    input.look.x = input.look.y = 0; for (let i = 0; i < 200; i++) frame(); expect(input.look).toEqual({ x: 0, y: 0 });
    key('KeyW'); frame(); expect(input.device).toBe('keys'); key('KeyW', true);
    p.axes = [0, 0, 1, 0, -1, -1, 0, 0]; frame(); expect(input.look.x).toBeGreaterThan(0); expect(input.device).toBe('pad'); p.axes = still; frame();
    for (const [axes, flag] of [[[0, 0, 0, 0, 1, -1, 0, 0], 'heavy'], [[0, 0, 0, 0, -1, 1, 0, 0], 'parry'], [[0, 0, 0, 0, -1, -1, 1, 0], 'swapWeapon']] as const) { p.axes = axes; expect(flags(frame()), flag).toEqual([flag]); p.axes = still; frame(); }
    set(p, 14, 1); expect(flags(frame())).toEqual(['lock']); set(p, 14, 0); frame(); set(p, 11, 1); frame(); expect(hooks.onAction).toHaveBeenLastCalledWith('pause');
  });
  test('o gatilho que diz 0 até ser tocado pela primeira vez não dispara sozinho', () => {
    const p: any = { ...pad(), mapping: '', axes: [0, 0, 0, 0, 0, 0, 0, 0] }; p.buttons.length = 13; pads[0] = p;
    set(p, 0, 1); expect(flags(frame())).toEqual(['interact']); set(p, 0, 0); for (let i = 0; i < 30; i++) expect(flags(frame())).toEqual([]);
    p.axes = [0, 0, 0, 0, 0, .9, 0, 0]; expect(flags(frame())).toEqual(['heavy']); p.axes = [0, 0, 0, 0, 0, -1, 0, 0]; frame(); expect(frame().heavyHeld).toBe(false);
  });
  test('controle desconhecido de quatro eixos: o que descansa no fim do curso não é analógico, até sossegar no meio', () => {
    const p: any = { ...pad(), mapping: '', axes: [0, 0, -1, -1] }; pads[0] = p; set(p, 5, 1); frame(); set(p, 5, 0);
    for (let i = 0; i < 100; i++) frame(); expect(input.look).toEqual({ x: 0, y: 0 });
    p.axes = [0, 0, 0, 0]; for (let i = 0; i < 40; i++) frame(); p.axes = [0, 0, 1, 0]; frame(); expect(input.look.x).toBeGreaterThan(0);
  });
  test('um aparelho parado com eixo no fim do curso não rouba o controle', () => {
    pads[0] = { ...pad(), mapping: '', axes: [0, 0, -1, -1] }; frame(); expect(input.device).toBe('keys');
    const p = { ...pad(), index: 1 }; pads[1] = p; set(p, 5, 1); expect(flags(frame())).toEqual(['light']);
  });
  test('capturar nova tecla: combinação, Shift sozinho, recusa e cancelamento', () => {
    const got: unknown[] = [], next = () => input.startCapture('key', c => got.push(c));
    next(); key('KeyP'); next(); key('ShiftLeft'); key('KeyX', false, { shiftKey: true }); next(); key('ShiftLeft'); key('ShiftLeft', true); next(); key('F5'); next(); key('Escape'); next(); mouse('mousedown', 2);
    expect(got).toEqual([{ key: 'KeyP' }, { key: 'Shift+KeyX' }, { key: 'ShiftLeft' }, { refused: 'F5' }, null, { key: 'Mouse2' }]);
  });
  test('capturar botão do controle ignora o que já estava apertado', () => {
    const p = pad(), got: unknown[] = []; pads[0] = p; set(p, 0, 1); frame();
    input.startCapture('pad', c => got.push(c)); frame(); expect(got).toEqual([]);
    set(p, 0, 0); frame(); set(p, 13, 1); frame(); expect(got).toEqual([{ button: 13 }]);
  });
  test('vibração respeita a opção e o aparelho', () => {
    const p = pad(); pads[0] = p; set(p, 5, 1); frame();
    input.rumble(1, .5, 100); expect(p.vibrationActuator.playEffect).toHaveBeenCalledOnce();
    settings.vibration = false; input.rumble(1, .5, 100); expect(p.vibrationActuator.playEffect).toHaveBeenCalledOnce();
  });
});

describe('opções e armazenamento', () => {
  test('valores salvos fora do limite são ignorados', () => {
    const s = readSettings({ quality: 'ultra', volume: { geral: 7, musica: .3 }, mouseSens: 'x', invertY: true, textScale: 9 }), d = defaults();
    expect(s.quality).toBe(d.quality); expect(s.volume.geral).toBe(d.volume.geral); expect(s.volume.musica).toBe(.3);
    expect(s.mouseSens).toBe(1); expect(s.invertY).toBe(true); expect(s.textScale).toBe(1);
  });
  test('sem localStorage o jogo guarda na memória', () => {
    const s = openStore(() => { throw new Error('SecurityError'); });
    expect(s.persistent).toBe(false); expect(s.get('x')).toBeNull(); expect(s.set('x', '1')).toBe(false); expect(s.get('x')).toBe('1'); s.remove('x'); expect(s.get('x')).toBeNull();
  });
  test('disco cheio desde a abertura: a jornada guardada antes ainda é encontrada', () => {
    const disk = new Map([['ultimo-dobre:jornada', 'antiga']]); let full = true;
    const s = openStore(() => ({ getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('quota'); disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } }) as unknown as Storage);
    expect(s.persistent).toBe(false); expect(s.get('jornada')).toBe('antiga');
    expect(s.set('jornada', 'nova')).toBe(false); expect(s.get('jornada')).toBe('nova');
    full = false; expect(s.set('jornada', 'nova')).toBe(true); expect(s.persistent).toBe(true); expect(disk.get('ultimo-dobre:jornada')).toBe('nova');
  });
  test('disco cheio cai para a memória sem perder o valor novo', () => {
    const disk = new Map<string, string>(); let full = false;
    const s = openStore(() => ({ getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('quota'); disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } }) as unknown as Storage);
    expect(s.set('a', '1')).toBe(true); full = true; expect(s.set('a', '2')).toBe(false); expect(s.get('a')).toBe('2');
  });
});
