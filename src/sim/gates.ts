import { GATES } from '../shared/world';
import type { Gate } from '../shared/world';
import type { PlayerProgress } from '../shared/types';
import { barriersFor } from './collision';
import type { Sim } from './sim';

const isOpen = (g: Gate, p: PlayerProgress) => (g.kind === 'lever' ? p.levers.includes(g.lever!) : p.bossesDead.includes(g.boss!));
export function refreshGates(sim: Sim): void {
  sim.state.closedGates = GATES.filter(g => !isOpen(g, sim.state.progress)).map(g => g.id);
  sim.barriers = barriersFor(sim.state.closedGates);
}
