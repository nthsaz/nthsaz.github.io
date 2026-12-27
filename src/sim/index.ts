import type { Game } from '../shared/types';
import { command, createSim, step } from './engine';
import { writeSave } from './save';
import type { Sim } from './sim';

/** The public face of a running simulation. */
export function asGame(sim: Sim): Game {
  return {
    state: sim.state,
    step: input => step(sim, input),
    command: cmd => command(sim, cmd),
    drainEvents: () => sim.events.splice(0),
    serialize: () => writeSave(sim),
  };
}
/** Starts from a save when it is a good one, from the beginning otherwise. */
export const createGame = (save?: string, seed?: number): Game => asGame(createSim(save, seed));
