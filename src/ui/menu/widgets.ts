import { h } from '../dom';
import type { Glyphs } from '../glyphs';
import { icon, type IconName } from '../icons';
import { lettering } from '../lettering';

let uid = 0;
const id = () => `u${++uid}`;

/** A widget knows how to re-read its value after something else changed it. */
export interface Widget { el: HTMLElement; refresh(): void }

export function button(label: string, onClick: () => void, cls = 'mi', note = ''): HTMLButtonElement {
  return h('button', cls, { type: 'button', click: onClick }, h('span', 'mi-label', null, label), note && h('span', 'mi-note', null, note));
}
/** Unavailable but still focusable, so its reason can be read. */
export function setDenied(b: HTMLElement, denied: boolean) { if (denied) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); }

function row(label: string, note: string, control: HTMLElement, cls = ''): HTMLElement {
  return h('div', `row${cls}`, null, h('div', 'row-label', null, h('span', '', null, label), note && h('small', '', null, note)), control);
}
export function slider(label: string, [min, max, step]: readonly [number, number, number], get: () => number, set: (v: number) => void, show: (v: number) => string, note = ''): Widget {
  const out = h('output', 'val'), input = h('input', '', { type: 'range', min, max, step, 'aria-label': label });
  const paint = () => { const v = get(); input.value = String(v); out.textContent = show(v); input.setAttribute('aria-valuetext', show(v)); input.style.setProperty('--v', String((v - min) / (max - min))); };
  input.addEventListener('input', () => { set(+input.value); paint(); });
  paint();
  return { el: row(label, note, h('div', 'slider', null, input, out)), refresh: paint };
}
export function choice<T extends string>(label: string, options: readonly (readonly [T, string])[], get: () => T, set: (v: T) => void, note = ''): Widget {
  const bs = options.map(([v, name]) => h('button', 'seg', { type: 'button', role: 'radio', click: () => { set(v); paint(); } }, name));
  const paint = () => options.forEach(([v], i) => bs[i].setAttribute('aria-checked', String(v === get())));
  paint();
  return { el: row(label, note, h('div', 'segs', { role: 'radiogroup', 'aria-label': label }, ...bs), ' wrap'), refresh: paint };
}
export function toggleRow(label: string, get: () => boolean, set: (v: boolean) => void, note = ''): Widget {
  const word = h('span', 'sw-word'), b = h('button', 'switch', { type: 'button', role: 'switch', 'aria-label': label, click: () => { set(!get()); paint(); } }, h('i'), word);
  const paint = () => { b.setAttribute('aria-checked', String(get())); word.textContent = get() ? 'Sim' : 'Não'; };
  paint();
  return { el: row(label, note, b), refresh: paint };
}

/** Tabs with panels. `tab(dir)` is what the shoulder buttons call. */
export function tabs(items: { label: string; icon?: IconName; panel: HTMLElement }[], onChange: (i: number) => void = () => {}) {
  let at = 0;
  const bs = items.map((t, i) => {
    const pid = t.panel.id ||= id(), tid = id();
    t.panel.setAttribute('role', 'tabpanel'); t.panel.setAttribute('aria-labelledby', tid);
    return h('button', 'tab', { type: 'button', role: 'tab', id: tid, 'aria-controls': pid, click: () => select(i) }, t.icon && icon(t.icon), h('span', '', null, t.label));
  });
  const select = (i: number, focus = false) => {
    at = (i + items.length) % items.length;
    items.forEach((t, k) => { t.panel.hidden = k !== at; bs[k].setAttribute('aria-selected', String(k === at)); });
    if (focus) bs[at].focus({ preventScroll: true });
    onChange(at);
  };
  const el = h('div', 'tabs', { role: 'tablist' }, ...bs);
  select(0);
  return { el, select, tab: (dir: -1 | 1) => select(at + dir, true), get at() { return at; }, get current() { return bs[at]; } };
}

/** Full-screen page: title cast between two mouldings, scrolling body, foot with the buttons that work here. */
export class Page {
  readonly root: HTMLElement; readonly body = h('div', 'page-body'); readonly side = h('div', 'page-side'); private foot = h('div', 'page-foot');
  constructor(title: string, cls: string, private glyphs: Glyphs, private hints: string[], onBack?: () => void) {
    const tid = id();
    this.root = h('section', `screen page ${cls}`, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': tid },
      h('header', 'page-head', null, h('h2', '', { id: tid }, lettering(title, '', 20, 1.05)), this.side,
        onBack && h('button', 'close', { type: 'button', 'aria-label': 'Voltar', click: onBack, 'data-quiet': '1' }, '×')),
      this.body, this.foot);
    this.refreshGlyphs();
  }
  setHints(hints: string[]) { this.hints = hints; this.refreshGlyphs(); }
  refreshGlyphs() { this.foot.replaceChildren(...this.hints.map(t => h('span', '', null, this.glyphs.rich(t)))); }
}
