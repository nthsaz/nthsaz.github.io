import { EMPTY_INPUT, type InputFrame } from '../../shared/types';
import type { Settings } from '../settings';
import { ACTIONS, type Action, DEFAULT_PAD, PAD_ACTIONS } from './actions';
import { EdgeLatch, Flick, radialDeadzone, TapHold, triggerDown, type Vec2 } from './analog';
import { isReserved, KeyLookup, SHIFT } from './bindings';
import { PadReader, padState } from './pads';

export type Device = 'keys' | 'pad' | 'touch';
export type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'prev' | 'next' | 'close' | 'start';
export interface InputHooks {
  /** Menu buttons pressed while playing. Losing the mouse (Esc under pointer lock) also arrives as 'pause'. */
  onAction(a: 'equipment' | 'pause'): void;
  onDevice(d: Device): void;
  /** Gamepad navigation while a menu is open. */
  onNav(n: Nav, repeat: boolean): void;
  /** Right stick in menus, pixels to scroll. */
  onScroll(dy: number): void;
  /** Every key press while a menu is open. */
  onMenuKey(e: KeyboardEvent): void;
  /** Any deliberate press on any device: browsers only allow sound after one. */
  onGesture(): void;
}
/** What a rebinding screen gets back: a binding, a key that can't be used, or null when cancelled. */
export type Captured = { key: string } | { button: number } | { refused: string } | null;

const N = ACTIONS.length;
const IDX = Object.fromEntries(ACTIONS.map((a, i) => [a, i])) as Record<Action, number>;
/** Followed for as long as the key is down, even if it went down in a menu. The rest needs a fresh press. */
const LEVEL = new Set<Action>(['up', 'down', 'left', 'right', 'camUp', 'camDown', 'camLeft', 'camRight', 'block']);
/** Browser shortcuts that would break the game even when nothing is bound to them. */
const SWALLOW = /^(Tab|Space|Arrow\w+|Slash|Quote|Backspace|PageUp|PageDown|Home|End|F1|F3)$/;
const PAD_NAV: Partial<Record<number, Nav>> = { 0: 'ok', 1: 'back', 4: 'prev', 5: 'next', 8: 'close', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

const MOUSE_RAD = .0023, DRAG_RAD = .0048, KEY_RATE = 2.3, PAD_YAW = 3.4, PAD_PITCH = 2.1;

const anyButton = (p: Gamepad) => { for (let i = 0; i < p.buttons.length; i++) if (p.buttons[i].pressed) return true; return false; };
/** Only on standard pads: odd devices rest with an axis at the end of its range. */
const leaning = (p: Gamepad) => { if (p.mapping === 'standard') for (let i = 0; i < 4 && i < p.axes.length; i++) if (Math.abs(p.axes[i]) > .5) return true; return false; };

/** Reads keyboard, mouse, gamepad and touch into one InputFrame per tick, and keeps the pending camera motion. */
export class Input {
  /** Reused every tick. */
  readonly frame: InputFrame = { ...EMPTY_INPUT };
  device: Device;
  /** Set by the main loop: with a locked target the right stick flicks between targets instead of looking. */
  targetLocked = false;
  /** Camera motion waiting for the camera, radians: x to the right, y downwards. */
  readonly look: Vec2 = { x: 0, y: 0 };
  /** Mouse wheel notches waiting for the camera. */
  zoom = 0;
  /** Left stick on screen, written by the touch controls: x right, y forward. */
  readonly touchMove: Vec2 = { x: 0, y: 0 };
  touchSprint = false;
  pointerLocked = false;
  /** Pointer lock was refused (sandboxed frame, no support): the mouse looks by dragging. */
  dragLook = false;

  private mode: 'play' | 'menu' = 'menu';
  private held = new Uint8Array(N); private stale = new Uint8Array(N);
  private edges = new EdgeLatch(N); private roll = new TapHold();
  private flick = new Flick();
  private keys: KeyLookup;
  private padAction = new Array<Action | undefined>(32);
  private codeAction = new Map<string, Action | undefined>();
  private pads = new PadReader(); private padNow = padState();
  private padDown = new Uint8Array(32); private padSent = new Array<Action | undefined>(32);
  private padIndex = -1; private padsAllowed = typeof navigator !== 'undefined' && 'getGamepads' in navigator;
  private navDir: Nav | null = null; private navWait = 0;
  private stick: Vec2 = { x: 0, y: 0 }; private aim: Vec2 = { x: 0, y: 0 };
  private lockPending = false; private everLocked = false; private lockFails = 0; private lockLostAt = -1e9; /** when the game itself gave the mouse back */ private letAt = -1e9;
  private drag: { moved: number; tap: Action | null } | null = null;
  private mouseButtons = 0; private lastTouch = -1e9; private coming: Device | null = null; private comingAt = 0;
  private captured = '';
  private capture: { kind: 'key' | 'pad'; done: (c: Captured) => void; armed: boolean; shift: string } | null = null;
  private off: (() => void)[] = [];

  constructor(private surface: HTMLElement, private settings: Settings, private hooks: InputHooks, touchFirst: boolean) {
    this.device = touchFirst ? 'touch' : 'keys';
    this.keys = new KeyLookup(settings.keys);
    this.applyBindings();
    const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K | string, fn: (e: any) => void, o: AddEventListenerOptions = {}) => {
      t.addEventListener(type, fn, o); this.off.push(() => t.removeEventListener(type, fn, o));
    };
    const cap = { capture: true };
    on(window, 'keydown', this.onKeyDown, cap); on(window, 'keyup', this.onKeyUp, cap);
    on(window, 'mousedown', this.onMouseDown, cap); on(window, 'mouseup', this.onMouseUp, cap); on(window, 'mousemove', this.onMouseMove);
    on(window, 'wheel', this.onWheel, { passive: false });
    on(window, 'contextmenu', (e: Event) => e.preventDefault());
    on(window, 'pointerdown', this.onPointerDown, cap); on(window, 'click', this.onClick, cap);
    on(window, 'blur', () => this.releaseAll());
    on(document, 'visibilitychange', () => this.releaseAll());
    on(document, 'pointerlockchange', this.onLockChange); on(document, 'pointerlockerror', this.onLockError);
    on(window, 'gamepaddisconnected', (e: GamepadEvent) => {
      if (e.gamepad.index !== this.padIndex) return;
      this.dropPad();
      if (this.device === 'pad' && this.mode === 'play') this.hooks.onAction('pause');
    });
  }
  dispose() { for (const f of this.off) f(); this.off = []; }

  /** Call after the bindings in settings change. */
  applyBindings() {
    this.keys.set(this.settings.keys);
    this.padAction.fill(undefined);
    for (const a of PAD_ACTIONS) { const b = this.settings.pad[a] ?? DEFAULT_PAD[a]; if (b >= 0) this.padAction[b] = a; }
    this.releaseAll();
  }

  setMode(mode: 'play' | 'menu') {
    if (mode === this.mode) return;
    this.mode = mode;
    this.edges.clear(); this.roll.cancel(); this.drag = null;
    this.look.x = this.look.y = this.zoom = 0; this.navDir = null;
    for (let i = 0; i < N; i++) this.stale[i] = this.held[i] && !LEVEL.has(ACTIONS[i]) ? 1 : 0;
    if (mode === 'menu') this.unlockPointer();
  }

  // ---- presses, whatever they come from ----
  press(a: Action, menu = this.mode === 'menu') {
    const i = IDX[a], first = !this.held[i];
    this.held[i]++;
    if (menu) { if (!LEVEL.has(a)) this.stale[i] = 1; return; }
    if (a === 'dodge') { if (first) this.roll.press(); } else if (a === 'equipment' || a === 'pause') this.hooks.onAction(a);
    else this.edges.press(i);
  }
  release(a: Action) {
    const i = IDX[a];
    if (!this.held[i] || --this.held[i]) return;
    this.stale[i] = 0;
    if (a === 'dodge' && this.roll.release()) this.edges.press(i);
  }
  isHeld(a: Action) { const i = IDX[a]; return this.held[i] > 0 && !this.stale[i]; }
  releaseAll() {
    this.held.fill(0); this.stale.fill(0); this.codeAction.clear(); this.padSent.fill(undefined);
    this.roll.cancel(); this.drag = null; this.mouseButtons = 0;
    this.touchMove.x = this.touchMove.y = 0; this.touchSprint = false;
  }
  setDevice(d: Device) { this.coming = null; if (d !== this.device) { this.device = d; this.hooks.onDevice(d); } }

  /** Once per frame, before the ticks. */
  update(dt: number) {
    dt = Math.min(dt, .05); // a stall must not turn a tap into a hold
    this.roll.update(dt);
    this.pollPad(dt);
    if (this.coming && performance.now() - this.comingAt > 700) this.setDevice(this.coming); // it was a scroll, no click is coming
    if (this.mode !== 'play') return;
    this.look.x += (+this.isHeld('camRight') - +this.isHeld('camLeft')) * KEY_RATE * dt;
    this.look.y += (+this.isHeld('camDown') - +this.isHeld('camUp')) * KEY_RATE * .6 * dt;
  }

  /** Once per tick. Takes the pending presses, so each one reaches exactly one tick. */
  sample(camYaw: number): InputFrame {
    const f = this.frame, e = this.edges;
    let x = +this.isHeld('right') - +this.isHeld('left') + this.stick.x + this.touchMove.x;
    let y = +this.isHeld('up') - +this.isHeld('down') + this.stick.y + this.touchMove.y;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    f.mx = x * c - y * s; f.mz = -x * s - y * c;
    f.sprint = this.roll.holding || (this.touchSprint && m > .5);
    f.block = this.isHeld('block'); f.heavyHeld = this.isHeld('heavy');
    f.light = e.take(IDX.light); f.heavy = e.take(IDX.heavy); f.dodge = e.take(IDX.dodge); f.parry = e.take(IDX.parry);
    f.heal = e.take(IDX.heal); f.interact = e.take(IDX.interact); f.lock = e.take(IDX.lock);
    f.lockNext = e.take(IDX.lockPrev) ? -1 : e.take(IDX.lockNext) ? 1 : 0;
    f.swapWeapon = e.take(IDX.swapWeapon); f.twoHand = e.take(IDX.twoHand);
    f.camYaw = camYaw;
    return f;
  }
  /** A tick in which the player gives no orders (resting, dead, victory). */
  idle(camYaw: number): InputFrame { Object.assign(this.frame, EMPTY_INPUT); this.frame.camYaw = camYaw; return this.frame; }

  // ---- keyboard ----
  private onKeyDown = (e: KeyboardEvent) => {
    if (this.capture) return this.captureKey(e);
    if (e.repeat && e.code === this.captured) { e.preventDefault(); e.stopPropagation(); return; } // still held after rebinding
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave reload, zoom, copy... to the browser
    this.setDevice('keys'); this.hooks.onGesture();
    const menu = this.mode === 'menu'; // closing a menu must not turn the same press into an action
    if (e.code === 'Escape' && !menu) { // never tracked as held: under pointer lock the browser hides its release
      e.preventDefault();
      if (!e.repeat) this.hooks.onAction('pause');
      return;
    }
    if (e.code === 'Escape' && performance.now() - this.lockLostAt < 300) return; // the press that released the mouse
    const a = this.keys.find(e.code, e.shiftKey), fresh = !e.repeat && !this.codeAction.has(e.code);
    if (menu) this.hooks.onMenuKey(e);
    else if (a || SWALLOW.test(e.code)) e.preventDefault();
    if (!fresh || e.code === 'Escape') return;
    this.codeAction.set(e.code, a);
    if (a) this.press(a, menu);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    if (this.capture) return this.captureKeyUp(e);
    if (e.code === this.captured) { this.captured = ''; e.preventDefault(); }
    if (e.key === 'Meta') { this.releaseAll(); return; } // macOS drops the other key-ups
    const a = this.codeAction.get(e.code);
    this.codeAction.delete(e.code);
    if (a) this.release(a);
  };

  // ---- mouse ----
  private onPointerDown = (e: PointerEvent) => {
    this.hooks.onGesture();
    if (e.pointerType !== 'mouse') {
      this.lastTouch = performance.now(); this.pointWith('touch');
      if (this.capture) this.endCapture(null);
    }
  };
  /** Buttons change size and place with the device. In a menu that waits for the click, or it would land on whatever moved under the finger. */
  private pointWith(d: Device) { if (this.mode === 'play') this.setDevice(d); else if (d !== this.device) { this.coming = d; this.comingAt = performance.now(); } }
  private onClick = () => { if (this.coming) this.setDevice(this.coming); };
  /** Browsers follow a touch with fake mouse events. */
  private fakeMouse = () => performance.now() - this.lastTouch < 900;
  private onMouseDown = (e: MouseEvent) => {
    if (this.fakeMouse()) return;
    if (this.capture) return this.captureMouse(e);
    this.pointWith('keys');
    if (this.mode !== 'play' || !this.surface.contains(e.target as Node)) return;
    if (e.button) e.preventDefault(); // autoscroll, back/forward
    window.focus(); // inside a frame the keyboard only follows after this
    if (!this.pointerLocked && !this.dragLook) {
      this.lockPointer();
      if (!this.dragLook) return; // this click only grabs the mouse
    }
    this.mouseButtons |= 1 << e.button;
    const code = 'Mouse' + e.button, a = this.keys.find(code, e.shiftKey);
    if (this.dragLook) {
      // Dragging looks around, so an instant action waits for the release; what needs holding starts at once.
      const wait = a !== undefined && !LEVEL.has(a) && a !== 'heavy' && a !== 'dodge';
      this.drag ??= { moved: 0, tap: null };
      if (wait) { this.drag.tap = a; return; }
    }
    this.codeAction.set(code, a);
    if (a) this.press(a);
  };
  private onMouseUp = (e: MouseEvent) => {
    if (this.fakeMouse() || this.capture) return;
    const code = 'Mouse' + e.button, a = this.codeAction.get(code), d = this.drag;
    if (this.mode === 'play' && e.button > 2) e.preventDefault();
    this.mouseButtons &= ~(1 << e.button);
    if (d && !this.codeAction.has(code) && d.tap && d.moved < 7) { this.press(d.tap); this.release(d.tap); }
    if (d) { if (!this.codeAction.has(code)) d.tap = null; if (!this.mouseButtons) this.drag = null; }
    this.codeAction.delete(code);
    if (a) this.release(a);
  };
  private onMouseMove = (e: MouseEvent) => {
    const dx = e.movementX, dy = e.movementY;
    if (this.fakeMouse() || Math.abs(dx) > 400 || Math.abs(dy) > 400) return; // some systems report absurd jumps
    if (this.device !== 'keys') { if (Math.abs(dx) + Math.abs(dy) > 3) this.setDevice('keys'); else return; }
    if (this.mode !== 'play') return;
    let k = 0;
    if (this.pointerLocked) k = MOUSE_RAD;
    else if (this.drag) { this.drag.moved += Math.abs(dx) + Math.abs(dy); if (this.drag.moved >= 7) k = DRAG_RAD; }
    if (k) this.addLook(dx * k * this.settings.mouseSens, dy * k * this.settings.mouseSens);
  };
  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'play') return;
    e.preventDefault(); this.zoom += Math.sign(e.deltaY);
  };
  /** Camera motion in radians. The invert option applies here, so it covers mouse, stick and touch but not the arrow keys. */
  addLook(x: number, y: number) { this.look.x += x; this.look.y += this.settings.invertY ? -y : y; }

  // ---- pointer lock ----
  /** Needs a click or key press behind it. Refusal switches to dragging for good. */
  lockPointer() {
    if (this.pointerLocked || this.dragLook || this.device !== 'keys') return;
    if (!this.surface.requestPointerLock) { this.dragLook = true; return; }
    this.lockPending = true;
    try {
      const p = this.surface.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(this.onLockError);
    } catch { this.onLockError(); }
  }
  private unlockPointer() { if (this.pointerLocked) { this.letAt = performance.now(); try { document.exitPointerLock(); } catch { /* already gone */ } } }
  private onLockChange = () => {
    const on = document.pointerLockElement === this.surface, was = this.pointerLocked;
    this.pointerLocked = on; this.lockPending = false;
    if (on) {
      this.everLocked = true; this.lockFails = 0; this.dragLook = false;
      if (this.mode !== 'play') this.unlockPointer(); // a menu opened while the browser was deciding
    } else if (was && this.mode === 'play') {
      // The browser takes a moment to give the mouse back. If the menu that asked for it is already closed, take it again: that was not Esc.
      if (performance.now() - this.letAt < 1000) { this.letAt = -1e9; this.lockPointer(); return; }
      this.lockLostAt = performance.now(); this.releaseAll(); this.hooks.onAction('pause');
    }
  };
  private onLockError = () => {
    if (!this.lockPending) return; // event and promise both report the same failure
    this.lockPending = false;
    // Right after Esc browsers refuse for about a second; that one is worth trying again.
    if (!this.everLocked || ++this.lockFails > 3) this.dragLook = true;
  };

  // ---- gamepad ----
  private pollPad(dt: number) {
    if (!this.padsAllowed) return;
    let pads: (Gamepad | null)[];
    try { pads = navigator.getGamepads(); } catch { this.padsAllowed = false; return; }
    let pad = this.padIndex >= 0 ? pads[this.padIndex] ?? null : null;
    if (pad && !pad.connected) pad = null;
    let fresh = false;
    for (let i = 0; i < pads.length; i++) { // change pads only when another one is pressed and this one is idle
      const p = pads[i];
      if (!p || p === pad || !p.connected || i === this.padIndex || !(pad ? anyButton(p) && !anyButton(pad) : anyButton(p) || leaning(p))) continue;
      this.dropPad(); this.padIndex = i; pad = p; fresh = true;
      break;
    }
    if (!pad) { if (this.stick.x || this.stick.y) this.stick.x = this.stick.y = 0; return; }

    const now = this.pads.read(pad, this.padNow, fresh);
    let any = false;
    for (let b = 0; b < now.n; b++) {
      const was = this.padDown[b] === 1, v = now.buttons[b];
      const down = b === 6 || b === 7 ? triggerDown(v, was) : v > .5;
      any ||= down;
      if (down !== was) { this.padDown[b] = +down; this.padButton(b, down); }
    }
    if (this.capture?.kind === 'pad' && !any) this.capture.armed = true;

    const s = this.settings;
    radialDeadzone(now.lx, -now.ly, s.deadLeft, this.stick);
    radialDeadzone(now.rx, now.ry, s.deadRight, this.aim);
    if (Math.abs(this.stick.x) + Math.abs(this.stick.y) > .35 || Math.abs(this.aim.x) + Math.abs(this.aim.y) > .35) this.setDevice('pad');
    if (this.mode === 'menu') { this.padMenu(dt); return; }
    const step = this.flick.update(now.rx);
    if (this.targetLocked) { if (step) this.edges.press(step < 0 ? IDX.lockPrev : IDX.lockNext); return; }
    const m = Math.hypot(this.aim.x, this.aim.y);
    if (m > 0) {
      const k = Math.pow(m, .7) * s.padSens * dt; // direction * m^1.7: slow near the centre, full speed at the rim
      this.addLook(this.aim.x * k * PAD_YAW, this.aim.y * k * PAD_PITCH);
    }
  }
  private dropPad() {
    for (let b = 0; b < 32; b++) { const a = this.padSent[b]; if (a) this.release(a); }
    this.padSent.fill(undefined); this.padDown.fill(0); this.padIndex = -1;
    this.stick.x = this.stick.y = 0;
  }
  private padButton(b: number, down: boolean) {
    if (this.capture) {
      if (down && this.capture.kind === 'key') this.endCapture(null);
      else if (down && this.capture.armed && b !== 16) this.endCapture({ button: b });
      return;
    }
    if (!down) { const a = this.padSent[b]; this.padSent[b] = undefined; if (a) this.release(a); if (PAD_NAV[b] === this.navDir) this.navDir = null; return; }
    this.setDevice('pad'); this.hooks.onGesture();
    const a = this.padAction[b], menu = this.mode === 'menu';
    this.padSent[b] = a;
    if (a) this.press(a);
    const nav = menu ? PAD_NAV[b] : undefined;
    if (!nav) return;
    if (b >= 12) { this.navDir = nav; this.navWait = .38; }
    this.hooks.onNav(nav, false);
  }
  private padMenu(dt: number) {
    const { x, y } = this.stick, m = Math.max(Math.abs(x), Math.abs(y));
    const dpad = this.padDown[12] | this.padDown[13] | this.padDown[14] | this.padDown[15];
    if (!dpad) {
      const dir: Nav | null = m < (this.navDir ? .3 : .55) ? null : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y > 0 ? 'up' : 'down';
      if (dir !== this.navDir) { this.navDir = dir; this.navWait = .38; if (dir) this.hooks.onNav(dir, false); }
    }
    if (this.navDir && (this.navWait -= dt) <= 0) { this.navWait = .11; this.hooks.onNav(this.navDir, true); }
    if (this.aim.y) this.hooks.onScroll(this.aim.y * 900 * dt);
  }

  // ---- rebinding ----
  startCapture(kind: 'key' | 'pad', done: (c: Captured) => void) {
    this.releaseAll();
    this.capture = { kind, done, armed: false, shift: '' };
  }
  endCapture(c: Captured) { const k = this.capture; this.capture = null; this.releaseAll(); k?.done(c); }
  get capturing() { return this.capture !== null; }
  private captureKey(e: KeyboardEvent) {
    e.preventDefault(); e.stopPropagation();
    const c = this.capture!;
    if (e.repeat) return;
    this.captured = e.code;
    if (e.code === 'Escape') return this.endCapture(null);
    if (c.kind === 'pad') return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { c.shift = e.code; return; } // alone or as part of a combination?
    this.endCapture(isReserved(e.code) ? { refused: e.code } : { key: (e.shiftKey ? SHIFT : '') + e.code });
  }
  private captureKeyUp(e: KeyboardEvent) {
    e.preventDefault(); e.stopPropagation();
    if (this.capture!.kind === 'key' && this.capture!.shift === e.code && e.code) this.endCapture({ key: e.code });
  }
  private captureMouse(e: MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    // The click that comes with the release belongs to this press, not to whatever is under it.
    const type = e.button ? 'auxclick' : 'click', eat = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
    window.addEventListener(type, eat, { capture: true, once: true });
    window.addEventListener('mouseup', () => setTimeout(() => window.removeEventListener(type, eat, true)), { capture: true, once: true });
    this.endCapture(this.capture!.kind === 'pad' ? null : { key: (e.shiftKey ? SHIFT : '') + 'Mouse' + e.button });
  }

  // ---- rumble ----
  rumble(strong: number, weak: number, ms: number) {
    if (!this.settings.vibration) return;
    try {
      if (this.device === 'pad') {
        const pad = navigator.getGamepads()[this.padIndex] as any;
        const act = pad?.vibrationActuator;
        if (act?.playEffect) act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => {});
        else pad?.hapticActuators?.[0]?.pulse?.(Math.max(strong, weak), ms)?.catch?.(() => {});
      } else if (this.device === 'touch') navigator.vibrate?.(Math.round(ms * Math.max(strong, weak) * .5));
    } catch { /* not supported */ }
  }
  get padId(): string { try { return (this.padIndex >= 0 && navigator.getGamepads()[this.padIndex]?.id) || ''; } catch { return ''; } }
}
