import type { Quality } from '../render/api';
import { DEFAULT_KEYS, DEFAULT_PAD, type KeyMap, type PadMap } from './input/actions';
import { copyKeys, copyPad, readKeys, readPad } from './input/bindings';
import { inPhoneApp } from './native';
import type { Store } from './storage';

export type Bus = 'geral' | 'musica' | 'efeitos' | 'ambiente';
export type PadGlyphs = 'auto' | 'letras' | 'posicao';
export type Output = 'cheio' | 'pequeno';
export type Rate = '60' | 'tela';
export interface Settings {
  quality: Quality;
  /** The game lowers the resolution, and then the quality, when the device cannot keep up. */
  autoQuality: boolean;
  /** When the automatic choice last changed the quality (ms since 1970, 0 for never), and how often it went back up. */
  judged: number; raised: number;
  /** Images per second: no more than 60, or as many as the screen shows. */
  rate: Rate;
  volume: Record<Bus, number>;
  /** What plays the sound: headphones and speakers, or the small loudspeaker of a phone. */
  output: Output;
  mouseSens: number; padSens: number; touchSens: number;
  invertY: boolean; deadLeft: number; deadRight: number;
  autoCamera: boolean; camDistance: number;
  vibration: boolean; reducedMotion: boolean;
  textScale: number; touchScale: number; hints: boolean; padGlyphs: PadGlyphs;
  keys: KeyMap; pad: PadMap;
}

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** Where the picture starts, before anything was measured. Little memory (`gb`, unknown in some browsers) goes with a modest graphics chip. */
export const firstQuality = (phone: boolean, gb = 8): Quality => phone ? gb <= 4 ? 'baixa' : 'media' : gb <= 4 ? 'media' : 'alta';
const handheld = () => coarse() || (typeof location === 'object' && inPhoneApp(location));
const guess = () => firstQuality(handheld(), typeof navigator === 'object' ? (navigator as { deviceMemory?: number }).deviceMemory : undefined);
const LEVELS = ['baixa', 'media', 'alta'] as const, DAY = 864e5;
/** One slow evening must not mean a poorer picture for good: some days after the automatic choice went down it climbs one level and is judged again. The wait doubles every time. */
export function secondChance(s: Settings, now: number, first: Quality): Partial<Settings> | null {
  const at = LEVELS.indexOf(s.quality);
  if (!s.autoQuality || !s.judged || at >= LEVELS.indexOf(first) || now - s.judged < 2 * DAY * 2 ** s.raised) return null;
  return { quality: LEVELS[at + 1]!, judged: now, raised: s.raised + 1 };
}
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const defaults = (): Settings => ({
  quality: guess(), autoQuality: true, judged: 0, raised: 0, rate: handheld() ? '60' : 'tela',
  volume: { geral: .8, musica: .7, efeitos: .9, ambiente: .7 }, output: handheld() ? 'pequeno' : 'cheio',
  mouseSens: 1, padSens: 1, touchSens: 1, invertY: false, deadLeft: .14, deadRight: .12,
  autoCamera: true, camDistance: 5, vibration: true, reducedMotion: calm(), textScale: 1, touchScale: 1, hints: true, padGlyphs: 'auto',
  keys: copyKeys(DEFAULT_KEYS), pad: copyPad(DEFAULT_PAD),
});

/** [min, max, step] of every slider; also the limits applied to whatever was saved. */
export const RANGES = {
  volume: [0, 1, .05], mouseSens: [.2, 3, .1], padSens: [.3, 2.5, .1], touchSens: [.3, 2.5, .1],
  deadLeft: [.04, .4, .02], deadRight: [.04, .4, .02], camDistance: [3.6, 7, .2], textScale: [.9, 1.5, .1], touchScale: [.8, 1.3, .05],
} as const;

export function readSettings(raw: unknown): Settings {
  const d = defaults(), s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const num = (v: unknown, [lo, hi]: readonly [number, number, number], dflt: number) => typeof v === 'number' && v >= lo && v <= hi ? v : dflt;
  const bool = (v: unknown, dflt: boolean) => typeof v === 'boolean' ? v : dflt;
  const one = <T extends string>(v: unknown, of: readonly T[], dflt: T) => of.includes(v as T) ? v as T : dflt;
  const volume = { ...d.volume };
  for (const b of Object.keys(volume) as Bus[]) volume[b] = num(s.volume?.[b], RANGES.volume, volume[b]);
  return {
    quality: one(s.quality, LEVELS, d.quality), autoQuality: bool(s.autoQuality, true), judged: num(s.judged, [0, 1e14, 1], 0), raised: num(s.raised, [0, 20, 1], 0), rate: one(s.rate, ['60', 'tela'], d.rate), volume, output: one(s.output, ['cheio', 'pequeno'], d.output),
    mouseSens: num(s.mouseSens, RANGES.mouseSens, 1), padSens: num(s.padSens, RANGES.padSens, 1), touchSens: num(s.touchSens, RANGES.touchSens, 1),
    invertY: bool(s.invertY, false), deadLeft: num(s.deadLeft, RANGES.deadLeft, d.deadLeft), deadRight: num(s.deadRight, RANGES.deadRight, d.deadRight),
    autoCamera: bool(s.autoCamera, true), camDistance: num(s.camDistance, RANGES.camDistance, d.camDistance),
    vibration: bool(s.vibration, true), reducedMotion: bool(s.reducedMotion, d.reducedMotion),
    textScale: num(s.textScale, RANGES.textScale, 1), touchScale: num(s.touchScale, RANGES.touchScale, 1), hints: bool(s.hints, true), padGlyphs: one(s.padGlyphs, ['auto', 'letras', 'posicao'], 'auto'),
    keys: readKeys(s.keys), pad: readPad(s.pad),
  };
}

/** Live settings: change them through `set`, listen with `on`. Saved on every change. */
export class SettingsStore {
  readonly value: Settings;
  private listeners: ((s: Settings) => void)[] = [];
  constructor(private store: Store) {
    let raw: unknown = null;
    try { raw = JSON.parse(store.get('opcoes') ?? 'null'); } catch { /* damaged: defaults */ }
    this.value = readSettings(raw);
    const again = secondChance(this.value, Date.now(), guess());
    if (again) this.set(again);
  }
  on(fn: (s: Settings) => void) { this.listeners.push(fn); fn(this.value); }
  set(patch: Partial<Settings>) {
    Object.assign(this.value, patch);
    this.store.set('opcoes', JSON.stringify(this.value));
    for (const fn of this.listeners) fn(this.value);
  }
  /** Back to defaults, except the controls: those have their own reset. */
  reset() { const { keys, pad } = this.value; this.set({ ...defaults(), keys, pad }); }
}
