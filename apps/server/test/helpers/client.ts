// What a browser does with the messages of a room: it keeps the snapshot and folds the batches over it.
import type { ServerMessage } from '@game/protocol';
import { actor, evolve, type GameState, legalActions, type SeatId } from '@game/rules';

export function view(received: readonly ServerMessage[]) {
  let state: GameState | undefined;
  let version = -1;
  let seat: SeatId | null = null;
  for (const message of received) {
    if (message.type === 'snapshot') {
      ({ state, version, yourSeat: seat } = message);
    } else if (message.type === 'events') {
      if (message.from !== version || !state) throw new Error(`a batch from ${message.from} at version ${version}`);
      state = message.events.reduce(evolve, state);
      version = message.version;
    }
  }
  if (!state) throw new Error('no snapshot yet');
  return { state, version, seat };
}

// A person who buys what they can and else does the first thing that is legal.
export function choose(state: GameState) {
  const legal = legalActions(state, actor(state));
  const action = legal.find((each) => each.type === 'buy') ?? legal[0];
  if (!action) throw new Error('nothing is legal for the actor');
  return action;
}

export const batches = (received: readonly ServerMessage[]) => received.filter((message) => message.type === 'events');
