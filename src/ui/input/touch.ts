import { Cell, h, text, toggle } from '../dom';
import { TOUCH_ICONS } from '../glyphs';
import { icon, type IconName } from '../icons';
import type { Settings } from '../settings';
import { ACTION_NAMES, type Action } from './actions';
import { radialDeadzone, type Vec2 } from './analog';
import type { Input } from './input';

const TOUCH_YAW = .0056, TOUCH_PITCH = .0042, STICK = 54, FAR = 1.8, SWIPE = 48;
/** Dragging from these also turns the camera, so the thumb can strike and look in one move. */
const LOOKING: Action[] = ['light', 'heavy', 'block', 'dodge'];
const BUTTONS: Action[] = ['light', 'heavy', 'block', 'parry', 'dodge', 'heal', 'lock', 'swapWeapon', 'twoHand', 'interact', 'equipment', 'pause'];

interface Finger { id: number; role: 'stick' | 'look' | 'button'; action: Action | null; el: HTMLElement | null; x0: number; y0: number; x: number; y: number; far: boolean }

/** On-screen controls: a stick that appears under the left thumb, a camera area on the right, buttons on top. */
export class TouchControls {
  readonly root = h('div', 'touch');
  /** Size actually used, after fitting to the screen. */
  scale = 1;
  private base = h('div', 'stick'); private knob = h('div', 'stick-knob');
  private fingers: Finger[] = Array.from({ length: 8 }, () => ({ id: -1, role: 'look', action: null, el: null, x0: 0, y0: 0, x: 0, y: 0, far: false }));
  private raw: Vec2 = { x: 0, y: 0 };
  private prompt: HTMLElement; private promptCell: Cell<string>;
  private flasks: Cell<number | string>; private weapon: Cell<IconName>; private locked: Cell<boolean>; private twoHand: Cell<boolean>;

  constructor(parent: HTMLElement, private input: Input, private settings: Settings) {
    this.base.append(h('div', 'stick-run', null, icon('correr')), this.knob);
    this.root.append(this.base);
    const els = {} as Record<Action, HTMLElement>;
    for (const a of BUTTONS) {
      const b = els[a] = h('div', `tb tb-${a}`, { role: 'button', 'aria-label': ACTION_NAMES[a], 'data-action': a }, icon(TOUCH_ICONS[a]!));
      this.root.append(b);
    }
    const count = h('span', 'tb-count');
    els.heal.append(count);
    this.flasks = text(count);
    const label = h('span', 'tb-label');
    this.prompt = els.interact; this.prompt.append(label); this.prompt.classList.add('off');
    this.promptCell = new Cell(v => { this.prompt.classList.toggle('off', !v); if (v) { label.textContent = v; this.prompt.setAttribute('aria-label', v); } });
    this.weapon = new Cell(v => { els.swapWeapon.querySelector('svg')!.replaceWith(icon(v)); });
    this.locked = toggle(els.lock, 'lit'); this.twoHand = toggle(els.twoHand, 'lit');

    this.root.addEventListener('pointerdown', this.down);
    this.root.addEventListener('pointermove', this.move);
    this.root.addEventListener('pointerup', this.up); this.root.addEventListener('pointercancel', this.up);
    this.root.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // no zoom, no fake mouse
    parent.append(this.root);
  }

  setPrompt(t: string | null) { this.promptCell.set(t ?? ''); }
  setState(flasks: number, weapon: IconName, locked: boolean, twoHand: boolean) { this.flasks.set(flasks); this.weapon.set(weapon); this.locked.set(locked); this.twoHand.set(twoHand); }

  show(on: boolean) {
    if (on === this.root.classList.contains('on')) return;
    this.root.classList.toggle('on', on);
    if (!on) for (const f of this.fingers) if (f.id !== -1) this.drop(f);
  }

  private find(id: number) { for (const f of this.fingers) if (f.id === id) return f; return null; }
  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    const f = this.find(-1);
    if (!f || this.find(e.pointerId)) return;
    const el = (e.target as Element).closest<HTMLElement>('.tb');
    f.id = e.pointerId; f.x0 = f.x = e.clientX; f.y0 = f.y = e.clientY; f.far = false; f.el = el;
    f.action = (el?.dataset.action as Action) ?? null;
    try { this.root.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
    if (el) { f.role = 'button'; el.classList.add('down'); this.input.press(f.action!); return; }
    const left = e.clientX < innerWidth * .44 && e.clientY > innerHeight * .24;
    f.role = left && !this.fingers.some(o => o !== f && o.id !== -1 && o.role === 'stick') ? 'stick' : 'look';
    if (f.role === 'stick') {
      this.base.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      this.knob.style.transform = '';
      this.base.classList.add('live');
    }
  };
  private move = (e: PointerEvent) => {
    const f = this.find(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    if (f.role === 'stick') return this.steer(f);
    if (f.role === 'button' && !LOOKING.includes(f.action!)) return;
    const ox = f.x - f.x0;
    if (!f.far && Math.hypot(ox, f.y - f.y0) < (f.role === 'button' ? 14 : 4)) return;
    if (this.input.targetLocked) { // the camera follows the target: a swipe picks the next one
      if (Math.abs(ox) > SWIPE && !f.far && f.role === 'look') { f.far = true; const a = ox < 0 ? 'lockPrev' : 'lockNext'; this.input.press(a); this.input.release(a); }
      return;
    }
    f.far = true;
    this.input.addLook(dx * TOUCH_YAW * this.settings.touchSens, dy * TOUCH_PITCH * this.settings.touchSens);
  };
  private up = (e: PointerEvent) => { const f = this.find(e.pointerId); if (f) this.drop(f); };
  private drop(f: Finger) {
    f.id = -1;
    if (f.role === 'button') { f.el?.classList.remove('down'); this.input.release(f.action!); }
    if (f.role !== 'stick') return;
    this.input.touchMove.x = this.input.touchMove.y = 0; this.input.touchSprint = false;
    this.base.style.transform = ''; this.knob.style.transform = '';
    this.base.classList.remove('live', 'run');
  }
  /** Full speed at the ring; pushing well past it, forwards, runs. */
  private steer(f: Finger) {
    const r = STICK * this.scale, x = (f.x - f.x0) / r, y = (f.y0 - f.y) / r, m = Math.hypot(x, y), k = m > 1 ? 1 / m : 1;
    radialDeadzone(x, y, .14, this.raw, 1);
    this.input.touchMove.x = this.raw.x; this.input.touchMove.y = this.raw.y;
    const run = m > (this.input.touchSprint ? 1.3 : FAR) && y > m * .5;
    if (run !== this.input.touchSprint) { this.input.touchSprint = run; this.base.classList.toggle('run', run); }
    this.knob.style.transform = `translate(${(x * k * r).toFixed(1)}px,${(-y * k * r).toFixed(1)}px)`;
  }
}
