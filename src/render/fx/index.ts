import type { Mesh, Scene } from 'three';
import type { ActorKind, GameEvent, GameState } from '../../shared/types';
import { BELLS, GATES, floorAt, groundY } from '../../shared/world';
import type { Crowd } from '../actors/crowd';
import type { Kits } from '../actors/kits';
import type { Quality } from '../api';
import type { Glow } from '../core/glsl';
import type { Globals } from '../core/materials';
import { TAU, sat, smooth } from '../core/math';
import type { V3 } from '../core/sculpt';
import { LAMPS } from '../world/layout';
import type { World } from '../world/world';
import { D, Decals } from './decals';
import { HOT, HazardView, KIND, surfaceY } from './hazards';
import { P, Particles } from './particles';
import { RAY, Rays } from './rays';
import { Trails } from './trails';

/** What the camera and the final image should do about recent events. */
export interface Impact { shake(k: number): void; punch(k: number): void; flash(k: number): void }
interface Mark { kind: number; x: number; y: number; z: number; r0: number; r1: number; c: V3; t: number; life: number; wait: number; k: number }
const BIG = new Set<ActorKind>(['guardiao', 'coveiro', 'rei_badalo']), BOSS = new Set<ActorKind>(['coveiro', 'abadessa', 'rei_badalo']);
const GOLD: V3 = [1, 0.7, 0.32], STEEL: V3 = [1, 0.86, 0.62], EMBER: V3 = [1, 0.55, 0.25], PALE: V3 = [1, 0.93, 0.72];
const r1 = (k = 1): number => (Math.random() - 0.5) * 2 * k;
/** How a cut lies on the screen, radians: level, falling, or upright. Anything else sparks at random. */
const CUT_LIES: Record<string, number> = { slashR: 0.35, slashL: 2.79, sweep: 0.08, spin: 0.08, overhead: 1.5, slam: 1.5, leap: 1.5 };

export class Fx {
  readonly px: Particles; private readonly dc: Decals; private readonly top: Decals; private readonly tr: Trails; private readonly hz: HazardView; private readonly rays: Rays; private marks: Mark[] = []; private ambient = 0; private ember = 0; private graves: { x: number; y: number; z: number; t: number }[] = []; private time = 0; private readonly dying = new Map<number, number>();
  constructor(scene: Scene, G: Globals, kits: Kits, private readonly q: Quality, private readonly world: World, ray: Glow) {
    this.px = new Particles(G, q === 'alta' ? 1500 : q === 'media' ? 900 : 420); this.dc = new Decals(G, 64); this.top = new Decals(G, 40, true); this.tr = new Trails(ray); this.rays = new Rays(ray, 64, 69); this.hz = new HazardView(scene, G, kits, q, this.px, this.dc, this.top, ray, this.rays); scene.add(this.px.mesh, this.dc.mesh, this.top.mesh, this.tr.mesh, this.rays.mesh);
  }
  private get many(): number { return this.q === 'alta' ? 1 : this.q === 'media' ? 0.7 : 0.4; }
  private mark(kind: number, x: number, y: number, z: number, rA: number, rB: number, c: V3, life: number, k = 1, wait = 0): void { this.marks.push({ kind, x, y: surfaceY(y), z, r0: rA, r1: rB, c, t: 0, life, wait, k }); }
  /** `n` thin streaks of light through one point, spread evenly from `turn` on (0 lies level on the screen). */
  private flare(x: number, y: number, z: number, life: number, r0: number, r1: number, c: V3, n = 2, turn = Math.random() * 3.14, wait = 0): void { for (let i = 0; i < n; i++) this.px.emit(P.STAR, x, y, z, 0, 0, 0, life, i ? r0 * 0.72 : r0, i ? r1 * 0.72 : r1, c[0], c[1], c[2], 0, 0, 0, wait, turn + (i / n) * Math.PI); }
  /** Fan of sparks around a direction. */
  sparks(x: number, y: number, z: number, dx: number, dz: number, n: number, speed: number, c: V3, spread = 0.8): void { for (let i = 0; i < n * this.many; i++) { const s = speed * (0.35 + Math.random() * 0.9); this.px.emit(P.SPARK, x, y, z, (dx + r1(spread)) * s, (0.35 + r1(spread)) * s, (dz + r1(spread)) * s, 0.18 + Math.random() * 0.32, 0.028, 0.006, c[0] * 1.8, c[1] * 1.8, c[2] * 1.8, 0, -11, 2.2); } }
  ash(x: number, y: number, z: number, dx: number, dz: number, n: number, speed: number, tone = 0.09): void { for (let i = 0; i < n * this.many; i++) { const s = speed * (0.3 + Math.random()); this.px.emit(P.ASH, x + r1(0.12), y + r1(0.18), z + r1(0.12), (dx + r1(0.7)) * s, 0.5 + r1(0.9) * s * 0.5, (dz + r1(0.7)) * s, 0.7 + Math.random() * 0.7, 0.035 + Math.random() * 0.035, 0.012, tone, tone, tone * 1.05, 1, -1.6, 2.4); } for (let i = 0; i < n * 0.22 * this.many; i++) this.px.emit(P.SMOKE, x, y, z, dx * speed * 0.4 + r1(0.4), 0.4, dz * speed * 0.4 + r1(0.4), 0.55, 0.12, 0.5, tone * 1.4, tone * 1.35, tone * 1.4, 0.45, 0, 3); }
  dust(x: number, y: number, z: number, n: number, size: number, speed = 0.8): void { const wet = y < -1.8; for (let i = 0; i < n * this.many; i++) { const a = Math.random() * TAU; if (wet) this.px.emit(P.DROP, x, surfaceY(y), z, Math.cos(a) * speed, 1.2 + Math.random() * 1.6, Math.sin(a) * speed, 0.42, 0.022, 0.012, 0.35, 0.5, 0.48, 0.15, -9.5, 0.4); else this.px.emit(P.SMOKE, x + Math.cos(a) * 0.1, y + 0.05, z + Math.sin(a) * 0.1, Math.cos(a) * speed, 0.28, Math.sin(a) * speed, 0.7 + Math.random() * 0.3, size * 0.35, size, 0.2, 0.2, 0.195, 0.8, 0, 2.6); } }
  private motes(x: number, y: number, z: number, n: number, c: V3, spread: number, up: number, life: number, size = 0.05): void { for (let i = 0; i < n * this.many; i++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * spread; this.px.emit(P.GLOW, x + Math.cos(a) * d, y + r1(0.4), z + Math.sin(a) * d, r1(0.3), up * (0.4 + Math.random()), r1(0.3), life * (0.6 + Math.random() * 0.6), size, size * 0.3, c[0] * 1.5, c[1] * 1.5, c[2] * 1.5, 0, 0, 0.6, Math.random() * 0.25); } }
  private burst(x: number, y: number, z: number, n: number, c: V3, speed: number, life = 1.1, R = 0.12): void { for (let i = 0; i < n * this.many; i++) { const a = Math.random() * TAU, e = r1(1), h = Math.sqrt(1 - e * e), s = speed * (0.3 + Math.random()); this.px.emit(i % 4 ? P.SPARK : P.GLOW, x + Math.cos(a) * h * R, y + e * R, z + Math.sin(a) * h * R, Math.cos(a) * h * s, e * s + 1, Math.sin(a) * h * s, life * (0.5 + Math.random() * 0.7), i % 4 ? 0.036 : 0.07, 0.01, c[0] * 1.5, c[1] * 1.5, c[2] * 1.5, 0, -2.4, 1.7, Math.random() * 0.05); } }

  onEvents(ev: GameEvent[], st: GameState, crowd: Crowd, cam: Impact): void {
    const me = st.player.id, px = this.px, near = (x: number, z: number, reach: number): number => sat(1 - Math.hypot(x - st.player.x, z - st.player.z) / reach);
    for (const e of ev) switch (e.type) {
      case 'hit': {
        const s = crowd.views.get(e.sourceId), t = crowd.views.get(e.targetId), big = e.heavy || e.crit; let dx = 0, dz = 0; if (s && t) { dx = t.pos.x - s.pos.x; dz = t.pos.z - s.pos.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
        let { x, y, z } = e; if (t) { const l = Math.min(0.55, t.u * 0.3); x = t.pos.x - dx * l; z = t.pos.z - dz * l; y = Math.min(Math.max(e.y, t.pos.y + t.height * 0.35), t.pos.y + t.height * 0.75); }
        const lie = s ? CUT_LIES[st.actors.find(q => q.id === e.sourceId)?.action.move?.anim ?? (e.sourceId === me ? st.player.action.move?.anim ?? '' : '')] ?? Math.random() * 3.14 : 0.4, turn = (lie + r1(0.3) + 3.14159) % 3.14159;
        if (e.targetId === me) { this.flare(x, y, z, 0.16, 0.4, 0.85, [1.7, 0.5, 0.32], 1, turn); this.ash(x, y, z, dx, dz, big ? 16 : 9, 2.6, 0.16); this.sparks(x, y, z, dx, dz, big ? 12 : 6, 5, [1, 0.45, 0.25]); cam.shake(big ? 0.62 : 0.4); cam.flash(big ? 0.05 : 0.03); }
        else { this.flare(x, y, z, e.crit ? 0.24 : big ? 0.18 : 0.14, big ? 0.6 : 0.45, e.crit ? 1.5 : big ? 1.25 : 0.95, [1.8, 1.45, 1.0], e.crit ? 3 : 1, turn); this.sparks(x, y, z, dx, dz, big ? 22 : 12, big ? 8.5 : 6.5, STEEL); this.ash(x, y, z, dx, dz, big ? 18 : 10, 2.4); if (e.crit) px.emit(P.RING, x, y, z, 0, 0, 0, 0.2, 0.15, 0.8, 0.9, 0.7, 0.42); if (e.sourceId === me) { cam.shake(e.crit ? 0.5 : e.heavy ? 0.34 : 0.13); cam.punch(e.crit ? 1 : e.heavy ? 0.55 : 0.16); } if (e.crit) { this.burst(x, y, z, 34, GOLD, 7); this.mark(D.CRACK, x, e.y - 1, z, 1.6, 2.1, GOLD, 0.9); } } break; }
      case 'blocked': { const t = crowd.views.get(e.targetId); t?.anim.recoil(1); this.flare(e.x, e.y, e.z, 0.17, 0.5, 1.1, [1.6, 1.42, 1.1]); const y = t ? t.yaw : 0; this.sparks(e.x, e.y, e.z, -Math.sin(y) * 0.6, -Math.cos(y) * 0.6, 16, 6.5, STEEL); if (e.targetId === me) cam.shake(0.3); break; }
      case 'parried': this.flare(e.x, e.y, e.z, 0.32, 0.7, 1.75, [1.9, 1.45, 0.8], 3); px.emit(P.RING, e.x, e.y, e.z, 0, 0, 0, 0.26, 0.15, 0.95, 1.1, 0.8, 0.42); this.burst(e.x, e.y, e.z, 36, GOLD, 8.5, 0.8); cam.shake(0.4); cam.punch(1); cam.flash(0.03); break;
      case 'guardBreak': this.flare(e.x, e.y, e.z, 0.28, 0.6, 1.6, [1.7, 1.25, 0.85], 3); px.emit(P.RING, e.x, e.y, e.z, 0, 0, 0, 0.24, 0.2, 0.85, 0.8, 0.5, 0.26); this.burst(e.x, e.y, e.z, 30, STEEL, 7); this.ash(e.x, e.y, e.z, 0, 0, 14, 3); cam.shake(0.5); cam.punch(0.6); break;
      case 'death': if (e.kind !== 'player') { this.graves.push({ x: e.x, y: e.y + 0.9, z: e.z, t: 6 }); if (this.graves.length > 8) this.graves.shift(); } break;
      case 'step': { const w = e.y < -1.8; if (w) this.world.water.ripple(e.x, e.z, this.time, 0.8); this.dust(e.x, e.y, e.z, w ? 5 : 2, 0.3, w ? 0.9 : 0.35); break; }
      case 'dodge': this.dust(e.x, e.y, e.z, 9, 0.55, 1.5); if (e.y < -1.8) this.world.water.ripple(e.x, e.z, this.time, 1.6); break;
      case 'heal': this.motes(e.x, e.y + 0.9, e.z, 26, [1, 0.62, 0.26], 0.55, 1.1, 1.3); px.emit(P.GLOW, e.x, e.y + 1.1, e.z, 0, 0, 0, 0.7, 0.8, 1.7, 0.5, 0.27, 0.1); this.mark(D.CIRCLE, e.x, e.y, e.z, 0.6, 1.3, [1, 0.6, 0.25], 0.8, 0.8); break;
      case 'hazardLive': {
        const k = near(e.x, e.z, 20), y = surfaceY(e.y);
        if (e.kind === 'shockwave') { this.mark(D.CRACK, e.x, e.y, e.z, e.radius * 0.5, e.radius * 0.55, HOT, 2.2, 1.2); for (let i = 0; i < 26 * this.many; i++) { const a = Math.random() * TAU; px.emit(P.SMOKE, e.x + Math.cos(a) * 0.8, y + 0.1, e.z + Math.sin(a) * 0.8, Math.cos(a) * 5, 1.6 + Math.random() * 2.4, Math.sin(a) * 5, 1.1, 0.4, 1.5, 0.15, 0.13, 0.12, 0.5, -1.2, 2.4); } this.burst(e.x, y + 0.3, e.z, 26, HOT, 9); cam.shake(0.3 + k * 0.6); if (y < -1.8) this.world.water.ripple(e.x, e.z, this.time, 3); }
        else if (e.kind === 'pillar') { this.mark(D.CRACK, e.x, e.y, e.z, e.radius * 1.1, e.radius * 1.3, HOT, 1.8); px.emit(P.GLOW, e.x, y + 1, e.z, 0, 0, 0, 0.3, e.radius * 0.9, e.radius * 1.7, 0.7, 0.26, 0.08); for (let i = 0; i < 12 * this.many; i++) { const a = Math.random() * TAU, r = e.radius * Math.random(); px.emit(P.SPARK, e.x + Math.cos(a) * r, y, e.z + Math.sin(a) * r, r1(1.2), 4 + Math.random() * 8, r1(1.2), 0.8, 0.04, 0.01, 1.8, 0.8, 0.25, 0, -5, 0.8); } cam.shake(k * 0.32); }
        else if (e.kind === 'gravehand') { for (let i = 0; i < 14 * this.many; i++) { const a = Math.random() * TAU; px.emit(i % 3 ? P.ASH : P.SMOKE, e.x + Math.cos(a) * 0.5, y, e.z + Math.sin(a) * 0.5, Math.cos(a) * 2.4, 2.6 + Math.random() * 3, Math.sin(a) * 2.4, 1, i % 3 ? 0.07 : 0.3, i % 3 ? 0.05 : 0.9, 0.09, 0.075, 0.06, i % 3 ? 1 : 0.5, i % 3 ? -9 : -1, 1.2); } this.mark(D.CRACK, e.x, e.y, e.z, e.radius, e.radius * 1.1, HOT, 1.6, 0.7); cam.shake(k * 0.26); }
        else if (e.kind === 'bolt') { this.flare(e.x, e.y, e.z, 0.18, 0.4, 1.0, [1.8, 0.7, 0.24]); }
        break; }
      case 'bossStart': { const b = st.boss && crowd.views.get(st.boss.id); if (b) { this.mark(D.CIRCLE, b.pos.x, b.pos.y, b.pos.z, 1, 7, HOT, 1.6, 0.8); cam.shake(0.35); } break; }
      case 'bossPhase': { const b = st.boss && crowd.views.get(st.boss.id); if (b) {
        const y = b.pos.y + b.height * 0.55, c: V3 = e.kind === 'coveiro' ? [0.4, 1, 0.52] : HOT, R = b.u * 0.55; this.flare(b.pos.x, y, b.pos.z, 0.45, 0.9, 3.6, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6], 3, 0, 0.7);
        for (let i = 0; i < 2; i++) this.mark(D.FRONT, b.pos.x, b.pos.y, b.pos.z, 12, 12, c, 1.1, 0.55 - i * 0.2, 0.7 + i * 0.26);
        for (let i = 0; i < 64 * this.many; i++) { const a = Math.random() * TAU, el = r1(1), h = Math.sqrt(1 - el * el), s = 4 + Math.random() * 7; px.emit(i % 3 ? P.SPARK : P.ASH, b.pos.x + Math.cos(a) * h * R, y + el * R, b.pos.z + Math.sin(a) * h * R, Math.cos(a) * h * s, el * s + 2, Math.sin(a) * h * s, 1.2 + Math.random(), i % 3 ? 0.045 : 0.07, 0.015, ...(i % 3 ? [c[0] * 1.5, c[1] * 1.5, c[2] * 1.5] as V3 : [0.06, 0.055, 0.05] as V3), i % 3 ? 0 : 1, -1.6, 1.3, 0.7 + Math.random() * 0.22); }
        for (let i = 0; i < 30 * this.many; i++) { const a = Math.random() * TAU, d = 3.5 + Math.random() * 3; px.emit(P.GLOW, b.pos.x + Math.cos(a) * d, b.pos.y + Math.random() * 3, b.pos.z + Math.sin(a) * d, -Math.cos(a) * d * 1.4, 0.8, -Math.sin(a) * d * 1.4, 0.72, 0.055, 0.02, c[0] * 1.2, c[1] * 1.2, c[2] * 1.2, 0, 0, 0, Math.random() * 0.2); }
        cam.shake(1); cam.flash(0.03); } break; }
      case 'bossDead': { const v = [...crowd.views.values()].find(q => q.kind === e.kind); if (v) { const y = v.pos.y + v.height * 0.5; this.flare(v.pos.x, y, v.pos.z, 0.7, 1, 4.4, [1.6, 1.2, 0.62], 3, 0); this.burst(v.pos.x, y, v.pos.z, 60, GOLD, 8, 1.9, v.u * 0.5); for (let i = 0; i < 3; i++) this.mark(D.FRONT, v.pos.x, v.pos.y, v.pos.z, 15, 15, GOLD, 1.4, 0.5, i * 0.32); cam.shake(0.9); cam.punch(1); cam.flash(0.04); } break; }
      case 'souls': { let g = this.graves[this.graves.length - 1]; for (const q of this.graves) if (q.t > 5.2) { g = q; break; } if (g) { const n = Math.min(26, 6 + Math.round(e.amount / 60)) * this.many; for (let i = 0; i < n; i++) px.emit(P.SOUL, g.x + r1(0.35), g.y + r1(0.5), g.z + r1(0.35), r1(1.6), 1.4 + Math.random() * 1.8, r1(1.6), 1.15 + Math.random() * 0.7, 0.085, 0.045, 0.55, 1.5, 1.25, 0, 0, 1.4, i * 0.025); } break; }
      case 'bellLit': case 'rest': { const b = BELLS.find(q => q.name === e.name); if (b) { const y = groundY(b.x, b.z), k = e.type === 'bellLit' ? 1 : 0.6; this.world.live.ring_(b.id, k); for (let i = 0; i < 4; i++) this.mark(D.FRONT, b.x, y, b.z, 11, 11, GOLD, 1.7, 0.6 * k, i * 0.55); this.flare(b.x, y + 2.2, b.z, 0.55, 0.5, 3.2 * k, [1.8, 1.2, 0.52], 2, 0); this.motes(b.x, y + 1.5, b.z, 46 * k, GOLD, 1.3, 1.1, 2.4); } break; }
      case 'echoSummoned': { const v = [...crowd.views.values()].find(q => q.kind === 'echo'), p = v ? v.pos : { x: st.player.x, y: st.player.y, z: st.player.z }; this.mark(D.CIRCLE, p.x, p.y, p.z, 0.4, 2.6, KIND, 1.4, 1.3); this.mark(D.FRONT, p.x, p.y, p.z, 7, 7, KIND, 0.9, 0.9); this.burst(p.x, p.y + 1.2, p.z, 46, KIND, 5.5, 1.2); cam.flash(0.03); break; }
      case 'leverPulled': { const g = GATES.find(q => q.kind === 'lever')!; this.dust(0, groundY(0, g.z), g.z, 12, 1); cam.shake(0.25); break; }
      case 'levelUp': case 'weaponUpgraded': { const p = st.player; this.motes(p.x, p.y + 0.6, p.z, 40, GOLD, 0.7, 1.9, 1.5); this.mark(D.CIRCLE, p.x, p.y, p.z, 0.5, 1.9, GOLD, 1.2, 1.2); break; }
      case 'pickup': { const p = st.player; this.motes(p.x, p.y + 1, p.z, 16, STEEL, 0.4, 1.2, 1); break; }
      case 'playerDied': cam.shake(0.5); break;
      default:
    }
  }

  /** Dust, embers and will-o'-wisps around the viewer; ash rising from whoever is dissolving. */
  private drift(st: GameState, crowd: Crowd, dt: number, cx: number, cz: number, fx: number, fz: number): void {
    const px = this.px, f = floorAt(fx, fz), area = f?.area ?? 'adro', rate = (area === 'campanario' ? 13 : 9) * this.many; this.ambient += dt * rate;
    while (this.ambient > 1) { this.ambient--; const a = Math.random() * TAU, d = 2 + Math.random() * 13, x = (cx + fx) / 2 + Math.cos(a) * d, z = (cz + fz) / 2 + Math.sin(a) * d, y = (f?.y0 ?? 0) + 0.2 + Math.random() * 4; if (area === 'necropole') px.emit(P.GLOW, x, y * 0.5 - 0.6, z, r1(0.3), 0.12, r1(0.3), 5 + Math.random() * 3, 0.03, 0.035, 0.35, 0.9, 0.62, 0, 0, 0.1); else if (area === 'campanario') px.emit(P.GLOW, x, y, z, 0.6 + r1(0.4), 0.15, r1(0.4), 5, 0.025, 0.02, 1, 0.75, 0.42, 0, 0, 0.05); else px.emit(P.GLOW, x, y, z, r1(0.25), -0.1, r1(0.25), 6, 0.02, 0.02, 0.42, 0.5, 0.58, 0, 0, 0.05); }
    this.ember += dt; if (this.ember > 0.11) { this.ember = 0; for (const l of LAMPS) if (l.kind === 'fire' && Math.hypot(l.x - fx, l.z - fz) < 30 && Math.random() < 0.5 * this.many + 0.1) px.emit(P.SPARK, l.x + r1(0.2), l.y, l.z + r1(0.2), r1(0.35), 1.3 + Math.random(), r1(0.35), 1.3, 0.016, 0.006, 1.8, 0.8, 0.25, 0, 0.4, 0.5); }
    for (const v of crowd.views.values()) {
      if (v.gone > 0 && v.gone < 1) { let n = (this.dying.get(v.id) ?? 0) + dt * 46 * this.many * Math.min(2.5, v.u); while (n > 1) { n--; const y = v.pos.y + v.height * v.gone * 0.8 * Math.random() + 0.1, g = v.kind === 'player' || v.kind === 'echo' || !BOSS.has(v.kind), c = g ? KIND : GOLD; if (Math.random() < 0.5) px.emit(P.GLOW, v.pos.x + r1(0.5 * v.u), y, v.pos.z + r1(0.5 * v.u), r1(0.2), 0.7 + Math.random(), r1(0.2), 1.3, 0.05, 0.015, c[0], c[1], c[2], 0, 0.3, 0.4); else px.emit(P.ASH, v.pos.x + r1(0.5 * v.u), y, v.pos.z + r1(0.5 * v.u), r1(0.3), 0.5 + Math.random() * 0.7, r1(0.3), 1.6, 0.045, 0.02, 0.07, 0.075, 0.08, 1, 0.25, 0.4); } this.dying.set(v.id, n); }
      if (v.stepped && v.visible) { const wet = v.stepAt.y < -1.8, big = BIG.has(v.kind); if (v.kind !== 'player') { if (big || v.speed > 2.6) this.dust(v.stepAt.x, v.pos.y, v.stepAt.z, big ? 6 : 2, big ? 0.75 : 0.3, big ? 1.1 : 0.4); if (wet) this.world.water.ripple(v.stepAt.x, v.stepAt.z, this.time, big ? 1.8 : 0.7); } }
      if (BOSS.has(v.kind) && v.visible && v.gone === 0) { const a = st.actors.find(q => q.id === v.id); if (a && a.phase > 1 && Math.random() < dt * 24 * this.many) { const c: V3 = v.kind === 'coveiro' ? [0.4, 1, 0.55] : [1, 0.5, 0.16]; px.emit(P.GLOW, v.pos.x + r1(0.7), v.pos.y + v.height * (0.3 + Math.random() * 0.6), v.pos.z + r1(0.7), r1(0.3), 0.9, r1(0.3), 1.2, 0.06, 0.02, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0, 0.2, 0.3); } }
    }
    for (const id of this.dying.keys()) if (!crowd.views.has(id)) this.dying.delete(id);
  }

  update(st: GameState, crowd: Crowd, time: number, dt: number, alpha: number, cx: number, cz: number): void {
    this.time = time; const p = crowd.player, dc = this.dc; if (p) this.px.home.set(p.pos.x, p.pos.y + 1.1, p.pos.z);
    dc.begin(); this.top.begin(); this.rays.begin();
    for (const v of crowd.views.values()) if (v.visible && v.kind !== 'echo' && Math.hypot(v.pos.x - cx, v.pos.z - cz) < 30) dc.put(D.SHADE, v.pos.x, surfaceY(v.pos.y), v.pos.z, 0.62 * v.u, 0, 0, 0, 0, 0.55 * (1 - v.gone));
    for (let i = this.marks.length - 1; i >= 0; i--) { const m = this.marks[i]; if (m.wait > 0) { m.wait -= dt; continue; } m.t += dt; const q = m.t / m.life; if (q >= 1) { this.marks.splice(i, 1); continue; } if (m.kind === D.FRONT) dc.put(D.FRONT, m.x, m.y, m.z, m.r1, ...m.c, 1 - (1 - q) * (1 - q), (1 - q) * m.k); else if (m.kind === D.CIRCLE) dc.put(D.CIRCLE, m.x, m.y, m.z, m.r0 + (m.r1 - m.r0) * (1 - Math.pow(1 - q, 3)), ...m.c, q, m.k * smooth(0, 0.12, q) * (1 - smooth(0.55, 1, q))); else dc.put(m.kind, m.x, m.y, m.z, m.r0 + (m.r1 - m.r0) * q, ...m.c, q, m.k); }
    for (const q of st.pickups) if (Math.hypot(q.x - cx, q.z - cz) < 60) this.sign(q.x, q.y, q.z, q.item.type === 'flask' ? EMBER : q.item.type === 'bronze' ? GOLD : PALE, 0.95, 0.9, 3.4, 0.8, time);
    const m = this.world.live.mark; if (m.k > 0.02) this.sign(m.x, m.y, m.z, KIND, 1.7 * m.k, 1.5, 4.6 * m.k, m.k, time);
    this.hz.update(st, alpha, dt); dc.end(); this.top.end(); this.rays.end();
    const lvl = crowd.ctx.level;
    for (const v of crowd.views.values()) { const mine = v.kind === 'player', boss = BOSS.has(v.kind); const hue: V3 = v.kind === 'echo' ? KIND : mine ? (lvl > 0 ? [1, 0.86 - lvl * 0.05, 0.66 - lvl * 0.09] : [0.78, 0.9, 1]) : boss ? [1, 0.62, 0.36] : [0.95, 0.72, 0.56]; this.tr.sample(v, time, hue, (mine ? 1.0 : 1.05) * (v.heavy ? 1.35 : 1)); }
    this.tr.update(time);
    for (let i = this.graves.length - 1; i >= 0; i--) if ((this.graves[i].t -= dt) <= 0) this.graves.splice(i, 1);
    this.drift(st, crowd, dt, cx, cz, st.player.x, st.player.z); this.px.update(dt);
  }
  /** A circle on the ground and a beam over it: something waits here. */
  private sign(x: number, y: number, z: number, c: V3, r: number, w: number, h: number, k: number, time: number): void { this.dc.put(D.CIRCLE, x, surfaceY(y), z, r, ...c, (time * 0.4 + x * 0.13) % 1, k * 0.8); this.rays.put(RAY.BEAM, x, y, z, w, ...c, k * 0.95, h); }
  samples(): { mark: Mesh; spark: Mesh; ribbon: Mesh } { return { mark: this.dc.mesh, spark: this.px.mesh, ribbon: this.tr.mesh }; }
  /** Forget everything in flight: the player is somewhere else. */
  cut(): void { this.marks.length = 0; this.graves.length = 0; this.dying.clear(); }
  dispose(): void { this.px.dispose(); this.dc.dispose(); this.top.dispose(); this.tr.dispose(); this.hz.dispose(); this.rays.dispose(); }
}
