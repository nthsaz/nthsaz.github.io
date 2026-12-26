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
  /** title-screen cinematic orbit */
  setTitleMode(on: boolean): void;
  /** draws a slowly turning item preview into the given 2D canvas (inventory) */
  drawItemPreview(canvas: HTMLCanvasElement, item: { weapon?: WeaponId; shield?: ShieldId; armor?: ArmorId }, time: number): void;
  stats(): { calls: number; triangles: number };
  dispose(): void;
}
export type CreateRenderer = (canvas: HTMLCanvasElement, quality: Quality) => Renderer;
