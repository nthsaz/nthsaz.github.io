/** Numbers the balance tests ask for where shared/content still has others. Adopting them twice changes nothing. */
import { BOSSES, ENEMIES } from '../../shared/content';
import type { FoeDef } from '../../shared/content';
import type { BossKind, EnemyKind } from '../../shared/types';

/** Move id -> damage of the blow, and of what it spawns. */
type Damage = Record<string, number | { dmg?: number; spawn: number }>;
export interface Numbers { hp?: number; poise?: number; damage: Damage }
export const RECOMMENDED: Record<BossKind | EnemyKind, Numbers> = {
  penitente: { hp: 140, poise: 40, damage: { p1: 38, p2: 54 } },
  lanceiro: { hp: 230, poise: 70, damage: { n1: 53, n2: 48, n3: 67 } },
  arqueiro: { hp: 95, poise: 25, damage: { a1: { spawn: 43 }, a2: 26 } },
  guardiao: { hp: 560, poise: 150, damage: { u1: 93, u2: 77, u3: { dmg: 72, spawn: 45 } } },
  coveiro: { hp: 2200, poise: 250, damage: { c1: 88, c2: 88, c3: 130, c4: 105, c5: { dmg: 97, spawn: 80 }, c6: { dmg: 122, spawn: 59 } } },
  abadessa: { hp: 3300, poise: 220, damage: { b1: 97, b2: 97, b3: 105, b4: { spawn: 71 }, b5: { spawn: 101 }, b6: 126 } },
  rei_badalo: { hp: 4700, poise: 340, damage: { k1: 124, k2: 124, k3: 180, k4: 143, k5: { dmg: 130, spawn: 83 }, k6: { spawn: 120 }, k7: 134, k8: { dmg: 167, spawn: 83 } } },
};
type Kind = BossKind | EnemyKind;
const defOf = (kind: Kind): FoeDef => (kind in BOSSES ? BOSSES[kind as BossKind] : ENEMIES[kind as EnemyKind]);
/** Every number that differs, as [name, value now, value wanted, setter]. */
function changes(table: Partial<Record<Kind, Numbers>>): [string, number, number, (v: number) => void][] {
  return (Object.entries(table) as [Kind, Numbers][]).flatMap(([kind, n]) => {
    const def = defOf(kind), out: [string, number, number, (v: number) => void][] = [];
    if (n.hp !== undefined) out.push([`${kind}.hp`, def.hp, n.hp, v => { def.hp = v; }]);
    if (n.poise !== undefined) out.push([`${kind}.poise`, def.poise, n.poise, v => { def.poise = v; }]);
    for (const m of [...def.moves, ...(def.phase2 ?? [])]) {
      const d = n.damage[m.id], blow = typeof d === 'number' ? d : d?.dmg, spawn = typeof d === 'number' ? undefined : d?.spawn;
      if (blow !== undefined) out.push([`${m.id}.dmg`, m.dmg, blow, v => { m.dmg = v; }]);
      if (spawn !== undefined && m.spawn) { const s = m.spawn; out.push([`${m.id}.spawn.dmg`, s.dmg, spawn, v => { s.dmg = v; }]); }
    }
    return out;
  }).filter(([, now, want]) => now !== want);
}
/** What shared/content still has otherwise, in words. */
export const pending = (): string[] => changes(RECOMMENDED).map(([name, now, want]) => `${name} ${now} -> ${want}`);
export function adopt(table: Partial<Record<Kind, Numbers>> = RECOMMENDED): void { for (const [, , want, set] of changes(table)) set(want); }
