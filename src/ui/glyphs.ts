import { ACTION_NAMES, type Action, type PadAction } from './input/actions';
import { SHIFT } from './input/bindings';
import type { Device } from './input/input';
import { h, markup } from './dom';
import { icon, type IconName } from './icons';
import type { Settings } from './settings';

/** Same picture on the touch button and in every hint that mentions it. */
export const TOUCH_ICONS: Partial<Record<Action, IconName>> = {
  light: 'golpe', heavy: 'pesado', block: 'bloquear', parry: 'aparar', dodge: 'esquivar', heal: 'frasco', interact: 'toque',
  lock: 'mira', swapWeapon: 'trocar', twoHand: 'duasMaos', equipment: 'equipamento', pause: 'pausar',
};

// ---- keyboard names ----
const KEY_NAMES: Record<string, string> = {
  Space: 'Espaço', Tab: 'Tab', Enter: 'Enter', Escape: 'Esc', Backspace: 'Apagar', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End',
  PageUp: 'PgUp', PageDown: 'PgDn', CapsLock: 'Caps', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.',
  ControlLeft: 'Ctrl', ControlRight: 'Ctrl dir.', AltLeft: 'Alt', AltRight: 'Alt Gr', MetaLeft: 'A tecla do sistema', MetaRight: 'A tecla do sistema', ContextMenu: 'A tecla de menu',
  NumLock: 'Num Lock', ScrollLock: 'Scroll Lock', PrintScreen: 'Print Screen', Pause: 'Pause',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/',
  Backslash: '\\', IntlBackslash: '\\', IntlRo: '/', Semicolon: ';', Quote: '\'', Backquote: '`', BracketLeft: '[', BracketRight: ']',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num ,', NumpadEnter: 'Num Enter',
  Mouse0: 'Clique esquerdo', Mouse1: 'Clique do meio', Mouse2: 'Clique direito', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
};
/** What each physical key prints on this keyboard: learned from the browser or from the keys pressed so far. */
const printed = new Map<string, string>();
export function learnKey(e: KeyboardEvent) {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || printed.has(e.code) || /^(Numpad|Space)/.test(e.code)) return;
  if (e.key.length === 1) printed.set(e.code, e.key.toUpperCase()); else if (e.key === 'Dead' && DEAD[e.code]) printed.set(e.code, DEAD[e.code]);
}
/** Accents wait for a letter and don't say what they print. These are the Brazilian and the Portuguese keyboards, and the American one with accents. */
const brazilian = () => printed.get('Semicolon') === 'Ç' || printed.get('BracketLeft') === '´' || (printed.get('Semicolon') !== ';' && navigator.language === 'pt-BR');
const DEAD: Record<string, string> = { BracketLeft: '´', BracketRight: '´', Backslash: '~', Backquote: '`', get Quote() { return brazilian() ? '~' : '\''; } };
export function learnLayout() {
  try { (navigator as any).keyboard?.getLayoutMap?.().then((m: Map<string, string>) => m.forEach((v, k) => { if (v.length === 1) printed.set(k, v.toUpperCase()); }), () => {}); } catch { /* not allowed in this frame */ }
}
export function keyName(binding: string): string {
  if (!binding) return 'sem tecla';
  if (binding.startsWith(SHIFT)) return `Shift + ${keyName(binding.slice(SHIFT.length)).toLowerCase().replace(/^(.)$/, c => c.toUpperCase())}`;
  return printed.get(binding) ?? KEY_NAMES[binding] ?? binding.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}

// ---- gamepad names ----
/** Letters follow the most common layout; pads that print something else get a neutral picture of the position. */
const byPosition = (s: Settings, padId: string) =>
  s.padGlyphs === 'posicao' || (s.padGlyphs === 'auto' && /054c|057e|sony|dualshock|dualsense|playstation|nintendo|joy-con|pro controller/i.test(padId));
const LETTERS: Record<number, string> = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT' };
const NEUTRAL: Record<number, string> = { 0: 'Botão de baixo', 1: 'Botão da direita', 2: 'Botão da esquerda', 3: 'Botão de cima', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2' };
const PAD_NAMES: Record<number, string> = {
  8: 'Botão central esquerdo', 9: 'Botão central direito', 10: 'Clique no analógico esquerdo', 11: 'Clique no analógico direito',
  12: 'Direcional para cima', 13: 'Direcional para baixo', 14: 'Direcional para a esquerda', 15: 'Direcional para a direita',
};
export const padName = (b: number, s: Settings, padId = ''): string =>
  b < 0 ? 'sem botão' : PAD_NAMES[b] ?? (byPosition(s, padId) ? NEUTRAL : LETTERS)[b] ?? `Botão ${b + 1}`;

const dot = (x: number, y: number, on: boolean) => `<circle cx="${x}" cy="${y}" r="4.6" class="${on ? 'fill' : ''}"/>`;
const diamond = (n: number) => `<svg class="gl-svg" viewBox="0 0 32 32">${dot(16, 26, n === 0)}${dot(26, 16, n === 1)}${dot(6, 16, n === 2)}${dot(16, 6, n === 3)}</svg>`;
const arms = ['M12 12V5h8v7Z', 'M12 20v7h8v-7Z', 'M12 12H5v8h7Z', 'M20 12h7v8h-7Z'];
const cross = (n: number) => `<svg class="gl-svg" viewBox="0 0 32 32"><path d="M12 5h8v7h7v8h-7v7h-8v-7H5v-8h7Z"/>${n < 0 ? '' : `<path class="fill" d="${arms[n]}"/>`}</svg>`;
const MOUSE = (part: number) => `<svg class="gl-svg" viewBox="0 0 32 32"><path d="M16 3.5a9 9 0 0 1 9 9v7a9 9 0 0 1-18 0v-7a9 9 0 0 1 9-9ZM7 13.5h18M16 3.5v10"/>${
  part === 0 ? '<path class="fill" d="M15 4.5a8 8 0 0 0-7 8h7Z"/>' : part === 2 ? '<path class="fill" d="M17 4.5a8 8 0 0 1 7 8h-7Z"/>' : part === 1 ? '<rect class="fill" x="14" y="6" width="4" height="6.5" rx="2"/>' : ''}</svg>`;
const START = '<svg class="gl-svg" viewBox="0 0 32 32"><rect x="3" y="8" width="26" height="16" rx="8"/><path d="M11 13h10M11 16h10M11 19h10"/></svg>';
const BACK = '<svg class="gl-svg" viewBox="0 0 32 32"><rect x="3" y="8" width="26" height="16" rx="8"/><path d="M11 12.5h7v5h-7ZM14 17.5v2.5h7v-5h-3"/></svg>';

const cap = (label: string, cls: string) => h('span', `gl ${cls}`, null, label);
const wrap = (svg: string) => h('span', 'gl gl-pic', null, markup(svg));

export function keyGlyph(binding: string): HTMLElement {
  if (binding.startsWith(SHIFT)) return h('span', 'gl-combo', null, cap('Shift', 'gl-key'), '+', keyGlyph(binding.slice(SHIFT.length)));
  if (/^Mouse[0-2]$/.test(binding)) return wrap(MOUSE(+binding[5]));
  return cap(keyName(binding), binding ? 'gl-key' : 'gl-key gl-none');
}
export function padGlyph(b: number, s: Settings, padId = ''): HTMLElement {
  const pos = byPosition(s, padId);
  if (b >= 0 && b <= 3) return pos ? wrap(diamond(b)) : cap(LETTERS[b], 'gl-face');
  if (b === 4 || b === 5) return cap(pos ? NEUTRAL[b] : LETTERS[b], 'gl-bump');
  if (b === 6 || b === 7) return cap(pos ? NEUTRAL[b] : LETTERS[b], 'gl-trig');
  if (b === 8) return wrap(BACK);
  if (b === 9) return wrap(START);
  if (b === 10 || b === 11) return cap(b === 10 ? 'L' : 'R', 'gl-stick gl-press');
  if (b >= 12 && b <= 15) return wrap(cross(b - 12));
  return cap(b < 0 ? 'sem botão' : String(b + 1), b < 0 ? 'gl-key gl-none' : 'gl-face');
}

/** Movement and camera are not single buttons on every device. */
export type HintToken = Action | 'move' | 'camera' | 'flick' | 'ok' | 'back' | 'tabs';
export class Glyphs {
  device: Device = 'keys'; padId = '';
  constructor(private settings: Settings) {}

  /** Accessible name plus picture for one action on the current device. */
  of(token: HintToken): HTMLElement {
    const e = h('span', 'gl-wrap', { role: 'img', 'aria-label': this.name(token) }, ...this.pictures(token));
    return e;
  }
  private pictures(t: HintToken): HTMLElement[] {
    const { keys, pad } = this.settings, d = this.device;
    if (t === 'move') return d === 'pad' ? [cap('L', 'gl-stick')] : d === 'touch' ? [h('span', 'gl gl-pic', null, icon('toque'))] : (['up', 'left', 'down', 'right'] as const).map(a => keyGlyph(keys[a][0] || keys[a][1]));
    if (t === 'camera') return d === 'pad' ? [cap('R', 'gl-stick')] : d === 'touch' ? [h('span', 'gl gl-pic', null, icon('toque'))] : [wrap(MOUSE(-1))];
    if (t === 'flick') return d === 'pad' ? [cap('R', 'gl-stick gl-flick')] : d === 'touch' ? [h('span', 'gl gl-pic', null, icon('toque'))] : [keyGlyph(keys.lockPrev[0] || keys.lockPrev[1]), keyGlyph(keys.lockNext[0] || keys.lockNext[1])];
    if (t === 'ok') return d === 'pad' ? [padGlyph(0, this.settings, this.padId)] : [keyGlyph('Enter')];
    if (t === 'back') return d === 'pad' ? [padGlyph(1, this.settings, this.padId)] : [keyGlyph('Escape')];
    if (t === 'tabs') return d === 'pad' ? [padGlyph(4, this.settings, this.padId), padGlyph(5, this.settings, this.padId)] : [keyGlyph('KeyQ'), keyGlyph('KeyE')];
    if (d === 'pad') return [padGlyph(pad[t as PadAction] ?? -1, this.settings, this.padId)];
    if (d === 'touch') return [h('span', 'gl gl-pic', null, icon(TOUCH_ICONS[t] ?? 'toque'))];
    return [keyGlyph(keys[t][0] || keys[t][1])];
  }
  name(t: HintToken): string {
    const { keys, pad } = this.settings, d = this.device;
    if (t === 'move') return d === 'pad' ? 'analógico esquerdo' : d === 'touch' ? 'lado esquerdo da tela' : (['up', 'left', 'down', 'right'] as const).map(a => keyName(keys[a][0] || keys[a][1])).join(' ');
    if (t === 'camera') return d === 'pad' ? 'analógico direito' : d === 'touch' ? 'lado direito da tela' : 'mouse';
    if (t === 'flick') return d === 'pad' ? 'toque no analógico direito para o lado' : d === 'touch' ? 'deslize para o lado' : `${keyName(keys.lockPrev[0])} e ${keyName(keys.lockNext[0])}`;
    if (t === 'ok') return d === 'pad' ? padName(0, this.settings, this.padId) : 'Enter';
    if (t === 'back') return d === 'pad' ? padName(1, this.settings, this.padId) : 'Esc';
    if (t === 'tabs') return d === 'pad' ? `${padName(4, this.settings, this.padId)} e ${padName(5, this.settings, this.padId)}` : 'Q e E';
    return d === 'pad' ? padName(pad[t as PadAction] ?? -1, this.settings, this.padId) : d === 'touch' ? ACTION_NAMES[t] : keyName(keys[t][0] || keys[t][1]);
  }
  /** '{light} golpe leve' -> glyph followed by text. */
  rich(template: string): DocumentFragment {
    const out = document.createDocumentFragment();
    for (const part of template.split(/(\{\w+\})/)) if (part) out.append(/^\{\w+\}$/.test(part) ? this.of(part.slice(1, -1) as HintToken) : part);
    return out;
  }
}
