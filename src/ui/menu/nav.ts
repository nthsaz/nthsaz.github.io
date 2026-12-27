import type { Nav } from '../input/input';

export interface Screen {
  root: HTMLElement;
  /** Drawn over the screen below instead of replacing it. */
  dialog?: boolean;
  /** Where the focus starts; the first control otherwise. */
  first?: () => HTMLElement | null;
  /** Back button, Esc. Default: close this screen. Return nothing; do the closing yourself. */
  back?: () => void;
  /** Shoulder buttons, Q and E. */
  tab?: (dir: -1 | 1) => void;
  /** Extra key that also closes it (the one that opened it). */
  closeOn?: 'equipment' | 'pause';
  /** Where left and right lead when they leave a column, for columns that belong together. */
  aside?(from: HTMLElement, dir: 'left' | 'right'): HTMLElement | null;
  /** Start on the gamepad goes on from here instead of going back. */
  startGoes?: boolean;
  onClose?: () => void;
  /** Called when it is on top again after another screen closed. */
  onShow?: () => void;
}
export type UiSound = 'move' | 'ok' | 'back' | 'denied';

const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),[tabindex="0"],summary,a[href]';
const KEYS: Record<string, Nav> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Escape: 'back', KeyQ: 'prev', KeyE: 'next', PageUp: 'prev', PageDown: 'next',
};
/** A group of alternatives is entered at the one in use. */
const chosen = (e: HTMLElement | null) => e?.getAttribute('role') === 'radio' ? e.parentElement!.querySelector<HTMLElement>('[aria-checked="true"]') ?? e : e;
/** Inside someone else's page the browser refuses to move the focus, and complains, until the player does something there. */
export const focus = (el: HTMLElement | null | undefined) => { if (window.top === window.self || navigator.userActivation?.hasBeenActive !== false) el?.focus({ preventScroll: true }); };
const isRange = (e: Element | null): e is HTMLInputElement => e instanceof HTMLInputElement && e.type === 'range';

/** Stack of screens. Real DOM focus is the cursor, so keyboard, gamepad, mouse and screen readers all agree on where it is. */
export class Menus {
  private stack: Screen[] = []; private last = new Map<Screen, HTMLElement>();
  private mx = 0; private my = 0; private rest = 0;
  constructor(readonly host: HTMLElement, private hooks: { change(open: boolean): void; sound(s: UiSound): void }) {
    host.addEventListener('focusin', e => { const t = this.top; if (t) this.last.set(t, e.target as HTMLElement); });
    host.addEventListener('mousemove', e => { // only a mouse that really moved takes the focus
      if (Math.abs(e.clientX - this.mx) + Math.abs(e.clientY - this.my) < 2) return;
      this.mx = e.clientX; this.my = e.clientY; clearTimeout(this.rest);
      const el = (e.target as Element).closest<HTMLElement>(FOCUSABLE), inside = () => el !== document.activeElement && !!this.top?.root.contains(el);
      if (!el || !inside()) return;
      // On the way to a list the mouse crosses things that would change that very list. Those only answer once it rests on them.
      if (el.closest('[data-rest]')) this.rest = window.setTimeout(() => inside() && focus(el), 110); else focus(el);
    });
    host.addEventListener('click', e => {
      const b = (e.target as Element).closest('button');
      if (b && !b.dataset.quiet) this.hooks.sound(b.getAttribute('aria-disabled') === 'true' ? 'denied' : 'ok');
    }, true);
  }
  get top(): Screen | undefined { return this.stack[this.stack.length - 1]; }
  get open() { return this.stack.length > 0; }
  get all(): readonly Screen[] { return this.stack; }
  has(s: Screen) { return this.stack.includes(s); }

  push(s: Screen) {
    if (this.has(s)) return;
    const was = this.open;
    this.stack.push(s); this.host.append(s.root);
    this.layout(); this.focusIn(s, true);
    if (!was) this.hooks.change(true);
  }
  /** Close one screen (the top one by default) and everything above it. */
  pop(s: Screen | undefined = this.top) {
    if (!s || !this.has(s)) return;
    for (let t = this.stack.pop(); t; t = this.stack.pop()) { t.root.remove(); this.last.delete(t); t.onClose?.(); if (t === s) break; }
    this.layout();
    if (this.top) { this.top.onShow?.(); this.focusIn(this.top, false); } else { (document.activeElement as HTMLElement | null)?.blur?.(); this.hooks.change(false); }
  }
  clear() { if (this.open) this.pop(this.stack[0]); }
  private layout() {
    let covered = false;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const s = this.stack[i], top = i === this.stack.length - 1;
      s.root.hidden = covered; s.root.inert = !top;
      covered ||= !s.dialog;
    }
  }
  private focusIn(s: Screen, fresh: boolean) {
    const old = this.last.get(s), el = (!fresh && old && s.root.contains(old) ? old : null) ?? s.first?.() ?? chosen((s.root.querySelector('.page-body') ?? s.root).querySelector<HTMLElement>(FOCUSABLE));
    focus(el);
    if (el && /^(BUTTON|INPUT)$/.test(el.tagName)) el.scrollIntoView({ block: 'nearest' });
  }
  /** Something outside took the focus and is gone now. */
  refocus() { if (this.top) this.focusIn(this.top, false); }
  back() {
    const t = this.top;
    if (!t) return;
    this.hooks.sound('back');
    if (t.back) t.back(); else this.pop();
  }

  private shut(s: Screen) { this.hooks.sound('back'); this.pop(s); }

  nav(n: Nav, repeat: boolean) {
    const t = this.top, el = document.activeElement as HTMLElement | null;
    if (!t) return;
    if (n === 'back') return this.back();
    if (n === 'close' || n === 'start') { // back to the game from any depth
      const from = this.stack.find(s => s.closeOn);
      if (from) this.shut(from); else this.nav(n === 'start' && t.startGoes ? 'ok' : 'back', false);
      return;
    }
    if (n === 'prev' || n === 'next') { t.tab?.(n === 'prev' ? -1 : 1); return; }
    if (n === 'ok') { if (el && t.root.contains(el)) el.click(); else this.focusIn(t, false); return; }
    if (!el || !t.root.contains(el)) return this.focusIn(t, false);
    if (isRange(el) && (n === 'left' || n === 'right')) {
      if (n === 'left') el.stepDown(); else el.stepUp();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    // A page of text: up and down read on, and only leave it at its ends.
    if ((n === 'up' || n === 'down') && el.tabIndex === 0 && !/^(BUTTON|INPUT|A)$/.test(el.tagName) && this.scroll(n === 'up' ? -90 : 90)) return;
    this.move(t, el, n, repeat);
  }
  /** Nearest control in that direction; straight neighbours win over diagonal ones. Up and down wrap around, and stay inside their column. */
  private move(screen: Screen, from: HTMLElement, dir: 'up' | 'down' | 'left' | 'right', repeat: boolean) {
    const a = from.getBoundingClientRect(), vertical = dir === 'up' || dir === 'down', column = from.closest<HTMLElement>('[role=group]'), scope = (vertical && column) || screen.root, sign = dir === 'up' || dir === 'left' ? -1 : 1;
    let best: HTMLElement | null = null, bestScore = Infinity, far: HTMLElement | null = null, farScore = Infinity;
    for (const e of scope.querySelectorAll<HTMLElement>(FOCUSABLE)) {
      if (e === from) continue;
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const main = vertical ? sign * (b.top + b.height / 2 - a.top - a.height / 2) : sign * (b.left + b.width / 2 - a.left - a.width / 2);
      const side = vertical ? Math.max(0, b.left - a.right, a.left - b.right) + Math.abs(b.left - a.left) * .05 : Math.max(0, b.top - a.bottom, a.top - b.bottom) + Math.abs(b.top + b.height / 2 - a.top - a.height / 2) * .2;
      const edge = vertical ? (sign > 0 ? b.top - a.bottom : a.top - b.bottom) : (sign > 0 ? b.left - a.right : a.left - b.right);
      if (edge > -4 && main > 1) {
        if (!vertical && side > a.height) continue; // sideways never jumps to another row
        const score = Math.max(0, edge) + side * 2.5;
        if (score < bestScore) { bestScore = score; best = e; }
      } else if (vertical && !repeat && main < 0) { const score = main + side * 2.5; if (score < farScore) { farScore = score; far = e; } }
    }
    const near = best ?? far, to = dir === 'up' || dir === 'down' ? chosen(near) : column?.contains(near) ? near : screen.aside?.(from, dir) ?? near;
    if (!to) return;
    focus(to);
    to.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.hooks.sound('move');
  }

  key(e: KeyboardEvent, action: string | undefined) {
    const n = KEYS[e.code], el = document.activeElement;
    if (this.top?.closeOn && action === this.top.closeOn && !e.repeat) { e.preventDefault(); return this.shut(this.top); }
    if (!n) return;
    if (isRange(el) && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return; // the slider handles these itself
    e.preventDefault();
    if (e.repeat && !['up', 'down', 'left', 'right'].includes(n)) return;
    this.nav(n, e.repeat);
  }
  /** Right stick, or the arrows on a page of text. Says whether anything moved. */
  scroll(dy: number): boolean {
    let el = document.activeElement as HTMLElement | null;
    if (!el || !this.top?.root.contains(el)) el = this.top?.root ?? null;
    for (; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { const was = el.scrollTop; el.scrollTop += dy; return Math.abs(el.scrollTop - was) > 1; }
    return false;
  }
}
