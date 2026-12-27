/** Small DOM helpers: element builder and write-on-change cells, so the HUD can run every frame without touching the page. */
type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: any) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (typeof v === 'function') e.addEventListener(k, v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, String(v));
  }
  for (const c of children) if (c) e.append(c);
  return e;
}

const parser = typeof document === 'undefined' ? null : document.createElement('template');
/** Trusted markup from this source tree only (icons). */
export function markup<T extends Element = SVGSVGElement>(html: string): T {
  parser!.innerHTML = html.trim();
  return parser!.content.firstElementChild!.cloneNode(true) as T;
}

/** Remembers the last value and calls the writer only when it changes. */
export class Cell<T> {
  private last: T | undefined;
  constructor(private write: (v: T) => void) {}
  set(v: T) { if (v !== this.last) { this.last = v; this.write(v); } }
  /** Forget, so the next set writes again. */
  reset() { this.last = undefined; }
}
export const text = (e: HTMLElement) => new Cell<string | number>(v => { e.textContent = String(v); });
export const toggle = (e: Element, cls: string) => new Cell<boolean>(v => { e.classList.toggle(cls, v); });

/** Restarts a CSS animation class. */
export function replay(e: HTMLElement, cls: string) { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }

const nf = new Intl.NumberFormat('pt-BR');
export const num = (n: number) => nf.format(Math.round(n));
/** `1 alma`, `1.200 almas`. */
export const count = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export function duration(seconds: number): string {
  const m = Math.floor(seconds / 60), hours = Math.floor(m / 60);
  return m ? (hours ? `${hours} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`).replace(/ /g, '\u00a0') : 'menos de um minuto'; // a number and its unit stay on one line
}
