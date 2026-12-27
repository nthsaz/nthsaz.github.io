import { ARMORS, BOSSES, CHARMS, SHIELDS, WEAPONS } from '../shared/content';
import type { BossKind, ItemRef } from '../shared/types';
import { AREA_NAMES, BELLS, type AreaId } from '../shared/world';

/** Display name and one line about any item. */
export function itemInfo(i: ItemRef): { name: string; desc: string } {
  switch (i.type) {
    case 'weapon': return WEAPONS[i.id];
    case 'shield': return SHIELDS[i.id];
    case 'armor': return ARMORS[i.id];
    case 'charm': return CHARMS[i.id];
    case 'bronze': return { name: i.n > 1 ? `Bronze de sino, ${i.n} pedaços` : 'Bronze de sino', desc: 'Num sino, serve para forjar suas armas.' };
    case 'flask': return { name: 'Frasco', desc: 'Você passa a carregar mais um. Descansar enche todos.' };
  }
}
export const areaName = (id: string) => AREA_NAMES[id as AreaId] ?? id;
export const bellName = (id: string) => BELLS.find(b => b.id === id)?.name ?? id;
export const bossName = (k: BossKind) => BOSSES[k].name;

/** Said when each boss falls. */
export const BOSS_END: Record<BossKind, string> = {
  coveiro: 'A última cova que ele abriu era a dele.',
  abadessa: 'A reza parou no meio. Já não faltava nada.',
  rei_badalo: 'A corda está solta. O sino espera por você.',
};

/** Same limits the design uses: under 10 light, under 20 medium. */
export const weightClass = (w: number): { name: string; desc: string } =>
  w < 10 ? { name: 'Leve', desc: 'Esquiva longa, fôlego volta depressa' }
  : w < 20 ? { name: 'Médio', desc: 'Esquiva e fôlego normais' }
  : { name: 'Pesado', desc: 'Esquiva curta, fôlego volta devagar' };
