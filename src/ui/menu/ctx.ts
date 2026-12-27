import type { Renderer } from '../../render/api';
import type { Command, Game } from '../../shared/types';
import type { Glyphs } from '../glyphs';
import type { Input } from '../input/input';
import type { SettingsStore } from '../settings';
import type { Menus, UiSound } from './nav';

/** What the screens may use. `game` and `renderer` can be replaced while the page lives, so they are read each time. */
export interface Ctx {
  readonly game: Game; readonly renderer: Renderer | null;
  readonly settings: SettingsStore; readonly glyphs: Glyphs; readonly input: Input; readonly menus: Menus;
  /** Runs a menu command, plays the right sound and saves when something changed. */
  command(c: Command): boolean;
  sound(s: UiSound): void;
}
/** Screens that show live things implement this. */
export interface LiveScreen { frame?(time: number, dt: number): void; refreshGlyphs?(): void }
