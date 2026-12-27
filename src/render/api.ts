import type { ArmorId, GameEvent, GameState, ShieldId, WeaponId } from '../shared/types';
export type Quality = 'baixa' | 'media' | 'alta';
export interface CameraRig { yaw: number; pitch: number; distance: number }
export interface Renderer {
  /** alpha = interpolation between previous and current tick; cam is owned by ui/ (orbit intent). The renderer does smoothing, wall avoidance, shake and lock-on framing. */
  render(state: GameState, cam: CameraRig, alpha: number, dt: number): void;
  onEvents(events: GameEvent[], state: GameState): void;
  resize(w: number, h: number): void; setQuality(q: Quality): void;
  /** world point to CSS pixels, null if behind camera */
  project(x: number, y: number, z: number): { x: number; y: number } | null;
  /** camera shake, hit punch and smear off (prefers-reduced-motion) */
  setReducedMotion(on: boolean): void;
  /** 0.5..1, multiplies the drawing resolution on top of the quality's own limit; cheap, call right before render */
  setScale(k: number): void;
  /** Readies whatever the next pictures and the first fights need: shaders above all. In small steps with a pause after each, so the page stays alive; `tell` hears how far it is.
   * Resolves when render() will be quick, never rejects, and may be called again at any time, above all after setQuality. */
  prepare(tell?: (done: number, total: number) => void): Promise<void>;
  /** title-screen cinematic orbit */
  setTitleMode(on: boolean): void;
  /** draws a slowly turning item preview into the given 2D canvas (inventory) */
  drawItemPreview(canvas: HTMLCanvasElement, item: { weapon?: WeaponId; shield?: ShieldId; armor?: ArmorId }, time: number): void;
  stats(): { calls: number; triangles: number };
  dispose(): void;
}
export type CreateRenderer = (canvas: HTMLCanvasElement, quality: Quality) => Renderer;
