import { ACTIONS, type Action, DEFAULT_KEYS, DEFAULT_PAD, type KeyMap, PAD_ACTIONS, type PadAction, type PadMap } from './actions';

export const SHIFT = 'Shift+';
const isShift = (code: string) => code === 'ShiftLeft' || code === 'ShiftRight';

/** Keys the browser or the system reacts to even when the page asks it not to. Escape is always pause. */
export const isReserved = (code: string): boolean =>
  /^(Escape|Meta|OS|Control|Alt|ContextMenu|PrintScreen|F5$|F11$|F12$|Unidentified|$)/.test(code);

const validKey = (b: unknown): b is string =>
  typeof b === 'string' && b.length < 40 && /^(Shift\+)?[A-Za-z][A-Za-z0-9]*$/.test(b) && !isReserved(b.replace(SHIFT, ''));
const validButton = (b: unknown): b is number => typeof b === 'number' && Number.isInteger(b) && b >= 0 && b <= 31 && b !== 16;

export const copyKeys = (m: Readonly<KeyMap>): KeyMap =>
  Object.fromEntries(ACTIONS.map(a => [a, [m[a][0], m[a][1]]])) as KeyMap;
export const copyPad = (m: Readonly<PadMap>): PadMap => ({ ...m });

/** Would these two bindings answer the same press? Shift on its own collides with every Shift combination. */
const collide = (a: string, b: string) =>
  a !== '' && (a === b || (isShift(a) && b.startsWith(SHIFT)) || (isShift(b) && a.startsWith(SHIFT)));

/** The other action (and slot) that already answers this key, or null. */
export function keyConflict(m: Readonly<KeyMap>, action: Action, binding: string): { action: Action; slot: 0 | 1 } | null {
  for (const other of ACTIONS) if (other !== action) for (const slot of [0, 1] as const) if (collide(binding, m[other][slot])) return { action: other, slot };
  return null;
}
export function padConflict(m: Readonly<PadMap>, action: PadAction, button: number): PadAction | null {
  return button < 0 ? null : PAD_ACTIONS.find(a => a !== action && m[a] === button) ?? null;
}

/** Binds a key. On conflict the two actions trade keys, so nothing is silently left without one.
 *  Returns null when the key can't be used. */
export function bindKey(m: Readonly<KeyMap>, action: Action, slot: 0 | 1, binding: string): KeyMap | null {
  if (!validKey(binding) || (action === 'pause' && slot === 0)) return null;
  const out = copyKeys(m), old = out[action][slot], twin = slot ? 0 : 1;
  if (out[action][twin] === binding) out[action][twin] = old; // same action, other slot: just trade places
  for (let c = keyConflict(out, action, binding), given = false; c; c = keyConflict(out, action, binding)) {
    const back: string = given || collide(binding, old) || isReserved(old.replace(SHIFT, '')) ? '' : old;
    out[c.action][c.slot] = back; given ||= back !== '';
  }
  out[action][slot] = binding;
  return out;
}
export function bindPad(m: Readonly<PadMap>, action: PadAction, button: number): PadMap | null {
  if (!validButton(button)) return null;
  const out = copyPad(m), other = padConflict(m, action, button);
  if (other) out[other] = m[action];
  out[action] = button;
  return out;
}
export function clearKey(m: Readonly<KeyMap>, action: Action, slot: 0 | 1): KeyMap {
  const out = copyKeys(m);
  if (action !== 'pause' || slot) out[action][slot] = '';
  return out;
}

export const unboundKeys = (m: Readonly<KeyMap>): Action[] => ACTIONS.filter(a => !m[a][0] && !m[a][1]);

/** Reads saved bindings. Anything invalid or duplicated falls back, so a damaged save can't lock the player out. */
export function readKeys(raw: unknown): KeyMap {
  const out = copyKeys(DEFAULT_KEYS), src = raw as Record<string, unknown> | null;
  if (!src || typeof src !== 'object') return out;
  for (const a of ACTIONS) {
    const v = src[a];
    if (!Array.isArray(v)) continue;
    for (const s of [0, 1] as const) if (v[s] === '' || validKey(v[s])) if (a !== 'pause' || s) out[a][s] = v[s];
  }
  for (const a of ACTIONS) for (const s of [0, 1] as const) if (out[a][s] && (keyConflict(out, a, out[a][s]) || (s && out[a][0] === out[a][1]))) return copyKeys(DEFAULT_KEYS);
  return out;
}
export function readPad(raw: unknown): PadMap {
  const out = copyPad(DEFAULT_PAD), src = raw as Record<string, unknown> | null;
  if (!src || typeof src !== 'object') return out;
  for (const a of PAD_ACTIONS) if (validButton(src[a])) out[a] = src[a];
  return PAD_ACTIONS.some(a => padConflict(out, a, out[a])) ? copyPad(DEFAULT_PAD) : out;
}

/** Reverse lookup used on every press. A Shift combination wins; without one, Shift+key still works as the plain key. */
export class KeyLookup {
  private map = new Map<string, Action>();
  constructor(m: Readonly<KeyMap>) { this.set(m); }
  set(m: Readonly<KeyMap>) {
    this.map.clear();
    for (const a of ACTIONS) for (const b of m[a]) if (b) this.map.set(b, a);
  }
  find(code: string, shift: boolean): Action | undefined {
    return (shift && !isShift(code) ? this.map.get(SHIFT + code) : undefined) ?? this.map.get(code);
  }
}
