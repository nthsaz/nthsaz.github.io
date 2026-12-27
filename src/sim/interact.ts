import { ARMORS, CHARMS, SHIELDS, WEAPONS } from '../shared/content';
import type { GameState, ItemRef } from '../shared/types';
import { BELLS, GATES, LEVERS } from '../shared/world';
import { setAction } from './actor';
import { summon } from './echo';
import { rest } from './flow';
import { enterFog } from './fog';
import { refreshGates } from './gates';
import { isFree, yields } from './hero';
import { findCrit, startCrit } from './heroAttack';
import { dist } from './math';
import { giveItem } from './progress';
import { emit } from './sim';
import type { Sim } from './sim';
import { ECHO } from './tuning';

type Prompt = NonNullable<GameState['prompt']>;
interface Use { kind: Prompt['kind']; text: string; run(): void }
const REACH = { bell: 2.4, pickup: 1.8, lever: 2.1, gate: 1.9 };

export function itemName(i: ItemRef): string {
  switch (i.type) {
    case 'weapon': return WEAPONS[i.id].name;
    case 'shield': return SHIELDS[i.id].name;
    case 'armor': return ARMORS[i.id].name;
    case 'charm': return CHARMS[i.id].name;
    case 'bronze': return i.n > 1 ? `Bronze de sino (${i.n})` : 'Bronze de sino';
    case 'flask': return 'Frasco';
  }
}
/** What the interact button would do here. Your own echo comes first, so nothing hides it in a fight. */
function findUse(sim: Sim): Use | null {
  const st = sim.state, a = st.player, p = st.progress;
  if (st.echoMark && dist(a, st.echoMark) < ECHO.reach) return { kind: 'echo', text: 'Despertar seu eco', run: () => summon(sim) };
  const item = st.pickups.filter(i => dist(a, i) < REACH.pickup).sort((l, r) => dist(a, l) - dist(a, r))[0];
  if (item) return { kind: 'pickup', text: `Pegar ${itemName(item.item)}`, run: () => take(sim, item.id) };
  const lever = LEVERS.find(l => !p.levers.includes(l.id) && dist(a, l) < REACH.lever);
  if (lever) return { kind: 'lever', text: 'Puxar a alavanca', run: () => { p.levers.push(lever.id); refreshGates(sim); emit(sim, { type: 'leverPulled' }); } };
  const bell = BELLS.find(b => dist(a, b) < REACH.bell);
  if (bell && !p.bells.includes(bell.id)) return { kind: 'bell', text: `Acender o ${bell.name}`, run: () => { p.bells.push(bell.id); p.lastBell = bell.id; emit(sim, { type: 'bellLit', name: bell.name }); } };
  if (bell) return { kind: 'bell', text: `Descansar no ${bell.name}`, run: () => rest(sim, bell) };
  const gate = GATES.find(g => st.closedGates.includes(g.id) && a.x > g.x0 && a.x < g.x1 && Math.abs(a.z - g.z) < REACH.gate);
  if (!gate || (gate.kind === 'bossDoor' && st.boss)) return null;
  if (gate.kind === 'fog') return a.z > gate.z && !st.boss ? { kind: 'gate', text: 'Atravessar a névoa', run: () => enterFog(sim, gate) } : null;
  const text = gate.kind === 'lever' ? 'Trancada. Há uma alavanca em algum lugar' : 'Não abre deste lado';
  return { kind: 'gate', text, run: () => emit(sim, { type: 'uiDenied', x: a.x, y: a.y, z: a.z }) };
}
function take(sim: Sim, id: string): void {
  const st = sim.state, i = st.pickups.findIndex(p => p.id === id);
  if (i < 0) return;
  const [found] = st.pickups.splice(i, 1);
  st.progress.taken.push(id);
  giveItem(sim, found.item);
}

/** Runs a pending interact press and refreshes the on-screen prompt. */
export function updateInteract(sim: Sim): void {
  const st = sim.state, h = sim.hero;
  if (h.fog || st.player.hp <= 0) { st.prompt = null; return; }
  const crit = h.crit ? null : findCrit(sim), use = findUse(sim);
  // Using something may cut the tail of a move short, like drinking does.
  if (h.use > 0 && (crit || use) && yields(h.a, 'heal')) {
    if (!isFree(h.a)) { h.swing = null; setAction(h.a, 'idle'); }
    if (crit) { h.use = 0; startCrit(sim, crit.foe, crit.back); }
    else if (use) { h.use = 0; use.run(); }
  }
  if (crit) set(st, 'riposte', crit.back ? 'Golpe pelas costas' : 'Golpe fatal');
  else if (use) set(st, use.kind, use.text);
  else st.prompt = null;
}
function set(st: GameState, kind: Prompt['kind'], text: string): void {
  if (st.prompt?.kind !== kind || st.prompt.text !== text) st.prompt = { kind, text };
}
