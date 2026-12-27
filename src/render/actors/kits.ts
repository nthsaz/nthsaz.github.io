import type { BufferGeometry } from 'three';
import type { Actor, ArmorId, ShieldId } from '../../shared/types';
import type { Quality } from '../api';
import { bakeAO, toGeometry } from '../core/bake';
import { setDetail } from '../core/sculpt';
import { type Arm, type ArmId, type ShieldModel, buildArm, buildShield } from '../items/weapons';
import { buildAbadessa } from './abadessa';
import type { Extra, Model } from './anatomy';
import { buildCoveiro } from './coveiro';
import { buildArqueiro, buildGuardiao, buildLanceiro, buildPenitente } from './foes';
import { buildPlayer } from './player';
import { buildRei } from './rei';
import type { ClothSpec, Rig } from './rig';

/** A finished character mesh plus what is needed to move it. */
export interface Kit { geo: BufferGeometry; /** the same bones with a third of the triangles, for actors far from the viewer */ lo: BufferGeometry; rig: Rig; cloths: ClothSpec[]; bones: number; height: number; extras: Extra[]; tris: number }
export interface ArmKit extends Omit<Arm, 'baked'> { /** the point farthest out: height and depth */ end: readonly [number, number]; geo: BufferGeometry; /** for shadows and for far away */ lo: BufferGeometry }
export interface ShieldKit extends Omit<ShieldModel, 'baked'> { geo: BufferGeometry; lo: BufferGeometry }

const BUILD: Record<string, () => Model> = {
  penitente: buildPenitente, lanceiro: buildLanceiro, arqueiro: buildArqueiro, guardiao: buildGuardiao,
  coveiro1: () => buildCoveiro(1), coveiro2: () => buildCoveiro(2), abadessa1: () => buildAbadessa(1), abadessa2: () => buildAbadessa(2), rei_badalo1: () => buildRei(1), rei_badalo2: () => buildRei(2),
  trapos: () => buildPlayer('trapos'), peregrino: () => buildPlayer('peregrino'), cavaleiro: () => buildPlayer('cavaleiro'), sineiro: () => buildPlayer('sineiro'),
};
const HERO = new Set<string>(['trapos', 'peregrino', 'cavaleiro', 'sineiro']);
const BOSS = new Set(['coveiro', 'abadessa', 'rei_badalo']);
export const kitKey = (a: Actor, phase = a.phase): string => (a.kind === 'player' || a.kind === 'echo' ? a.armor ?? 'trapos' : BOSS.has(a.kind) ? a.kind + phase : a.kind);

/** Geometry built once and shared by every actor of a kind. Building is slow (0.05-0.2 s), so it can be queued ahead of need. */
export class Kits {
  private kits = new Map<string, Kit>(); private arms = new Map<ArmId, ArmKit>(); private shields = new Map<ShieldId, ShieldKit>();
  private queue: (() => void)[] = [];
  constructor(private q: Quality) {}

  private detail(key: string): number { return this.q === 'alta' ? (HERO.has(key) || /\d$/.test(key) ? 1 : 0.78) : this.q === 'media' ? (HERO.has(key) ? 0.8 : /\d$/.test(key) ? 0.72 : 0.6) : HERO.has(key) ? 0.58 : /\d$/.test(key) ? 0.5 : 0.42; }
  private get rigid(): number { return this.q === 'alta' ? 0.9 : this.q === 'media' ? 0.72 : 0.44; }
  has(key: string): boolean { return this.kits.has(key); }
  kit(key: string): Kit {
    let k = this.kits.get(key);
    if (!k) {
      setDetail(this.detail(key));
      const m = BUILD[key]();
      setDetail(1);
      const geo = toGeometry(bakeAO(m.b.bake(), { cells: this.q === 'baixa' ? 44 : 60 }));
      setDetail(this.q === 'baixa' ? 0.14 : 0.34, this.q === 'baixa' ? 0.16 : 0.09); const m2 = BUILD[key](); setDetail(1); const lo = m2.bones === m.bones ? toGeometry(bakeAO(m2.b.bake(), { cells: 34 })) : geo;
      this.kits.set(key, k = { geo, lo, rig: m.rig, cloths: m.cloths, bones: m.bones, height: m.height, extras: m.extras ?? [], tris: geo.index!.count / 3 });
    }
    return k;
  }
  arm(id: ArmId): ArmKit {
    let a = this.arms.get(id);
    if (!a) { setDetail(this.rigid); const { baked, ...rest } = buildArm(id); setDetail(0.2, this.q === 'baixa' ? 0.07 : 0.05); const lo = toGeometry(buildArm(id).baked); setDetail(1); this.arms.set(id, a = { ...rest, end: [rest.trail[2], rest.trail[3]], geo: toGeometry(baked), lo }); }
    return a;
  }
  shield(id: ShieldId): ShieldKit {
    let a = this.shields.get(id);
    if (!a) { setDetail(this.rigid); const { baked, ...rest } = buildShield(id); setDetail(0.2, 0.07); const lo = toGeometry(buildShield(id).baked); setDetail(1); this.shields.set(id, a = { ...rest, geo: toGeometry(baked), lo }); }
    return a;
  }
  /** Builds later, one per call of `work`. */
  want(keys: string[], arms: ArmId[] = [], shields: ShieldId[] = []): void {
    for (const k of keys) if (!this.kits.has(k)) this.queue.push(() => { this.kit(k); });
    for (const k of arms) if (!this.arms.has(k)) this.queue.push(() => { this.arm(k); });
    for (const k of shields) if (!this.shields.has(k)) this.queue.push(() => { this.shield(k); });
  }
  get pending(): number { return this.queue.length; }
  /** What has been built so far, to ask another set for the same. */
  get built(): [string[], ArmId[], ShieldId[]] { return [[...this.kits.keys()], [...this.arms.keys()], [...this.shields.keys()]]; }
  /** Runs one queued build. Returns false when nothing is left. */
  work(): boolean { const j = this.queue.shift(); j?.(); return !!j; }
  dispose(): void { for (const k of this.kits.values()) { k.geo.dispose(); k.lo.dispose(); } for (const a of [...this.arms.values(), ...this.shields.values()]) { a.geo.dispose(); a.lo.dispose(); } this.kits.clear(); this.arms.clear(); this.shields.clear(); this.queue.length = 0; }
}
export type { ArmorId };
