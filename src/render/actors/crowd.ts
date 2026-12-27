import { type Frustum, type Scene, Sphere, Vector3 } from 'three';
import type { Actor, ActorKind, GameState } from '../../shared/types';
import type { Quality } from '../api';
import type { Globals } from '../core/materials';
import type { ArmId } from '../items/weapons';
import { type Kits, kitKey } from './kits';
import { ActorView, type ViewCtx } from './view';

const ARMS: Partial<Record<ActorKind, ArmId[]>> = { penitente: ['castical'], lanceiro: ['partasana'], arqueiro: ['arco', 'flecha'], guardiao: ['maco'], coveiro: ['pa'], abadessa: ['foice_ines'], rei_badalo: ['badalo_rei'] };
const BOSS = new Set<ActorKind>(['coveiro', 'abadessa', 'rei_badalo']);
const near = 70, far = 90, SIGHT: Record<Quality, number> = { alta: 66, media: 58, baixa: 38 }, ball = new Sphere(new Vector3(), 1);

/** Owns the visible body of every actor in the state. */
export class Crowd {
  readonly views = new Map<number, ActorView>(); player: ActorView | null = null; readonly ctx: ViewCtx;
  private fightT = 0; private asked = new Set<string>(); private readonly live = new Set<number>();
  constructor(scene: Scene, private readonly kits: Kits, G: Globals, q: Quality) { this.ctx = { scene, kits, G, q, time: 0, dt: 0, alpha: 1, air: { x: 0, z: 0, t: 0 }, level: 0 }; }

  private ready(a: Actor, d: number): boolean {
    const keys = BOSS.has(a.kind) ? [a.kind + '1', a.kind + '2'] : [kitKey(a)], arms = ARMS[a.kind] ?? [];
    if (d < 26 || a.kind === 'player' || a.kind === 'echo') return true;
    for (const k of keys) if (!this.asked.has(k)) { this.asked.add(k); this.kits.want([k], arms); }
    return keys.every(k => this.kits.has(k));
  }

  update(st: GameState, time: number, dt: number, alpha: number, view: Frustum, cx: number, cz: number): void {
    const x = this.ctx, p = st.player, sight = SIGHT[x.q]; x.time = time; x.dt = dt; x.alpha = alpha; x.level = p.weapon ? st.progress.weapons[p.weapon] ?? 0 : 0;
    const w = x.G.uWind.value; x.air.x = w.x; x.air.z = w.y; x.air.t = time;
    this.live.clear();
    let danger = st.lockId !== null || p.action.kind === 'attack' || p.action.kind === 'block' || p.action.kind === 'parry';
    for (let i = -1; i < st.actors.length; i++) {
      const a = i < 0 ? p : st.actors[i], d = Math.hypot(a.x - p.x, a.z - p.z); let v = this.views.get(a.id);
      if (a !== p && a.aggro && a.action.kind !== 'dead' && a.kind !== 'echo' && d < 14) danger = true;
      if (v && (v.kind !== a.kind || (a !== p && d > far))) { v.dispose(); this.views.delete(a.id); v = undefined; }
      if (!v) { if ((a !== p && d > near) || !this.ready(a, d)) continue; v = new ActorView(a.id, a.kind, a, x); this.views.set(a.id, v); if (d > sight - 5) v.fade = 1; }
      this.live.add(a.id);
      if (a === p) this.player = v;
      const veil = a !== p && !BOSS.has(a.kind) && d > sight ? 1 : 0; v.fade += Math.max(-dt * 1.8, Math.min(dt * 1.8, veil - v.fade)); if (v.fade >= 1) { if (v.visible) v.setVisible(false); continue; }
      ball.center.set(a.x, a.y + a.height * 0.6, a.z); ball.radius = a.height * 1.25 + 0.6;
      const seen = view.intersectsSphere(ball), cd = Math.hypot(a.x - cx, a.z - cz);
      if (!seen && d > 13 && a !== p) { if (v.visible) v.setVisible(false); continue; }
      if (!v.visible) v.setVisible(true);
      v.update(a, a === p ? this.fightT > 0 : a.aggro, null);
      v.setFar(cd > (BOSS.has(a.kind) ? 24 : x.q === 'baixa' ? 9 : 15)); v.setShadow(cd < (BOSS.has(a.kind) ? 40 : x.q === 'baixa' ? 12 : 26));
      if (v.gone >= 1) v.setVisible(false);
    }
    this.fightT = danger ? 2.2 : Math.max(0, this.fightT - dt);
    for (const [id, v] of this.views) if (!this.live.has(id)) { if (this.player === v) this.player = null; v.dispose(); this.views.delete(id); }
  }
  dispose(): void { for (const v of this.views.values()) v.dispose(); this.views.clear(); this.player = null; }
}
