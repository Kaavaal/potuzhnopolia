// The bots and the stand-in (rules.md section 11).
import { apply } from './apply.js';
import { BOARD, BOT_RESERVE, JAIL_FINE } from './board.js';
import { seatOf } from './evolve.js';
import { actor, groupOf, priceOf, spaceAt } from './queries.js';
import type { Action, BotProfile, Chance, GameEvent, GameState, Seat, SeatId, Step } from './types.js';

// The first line that fits.
function buys(state: GameState, { id, cash, position }: Seat, profile: BotProfile) {
  const street = spaceAt(position).type === 'street';
  const others = groupOf(position).filter((space) => space !== position);
  if (street && others.every((space) => state.deeds[space]?.owner === id)) return true;
  if (cash - priceOf(position) < BOT_RESERVE[profile]) return false;
  if (!street || profile === 'cautious') return true;
  return others.every((space) => (state.deeds[space]?.owner ?? id) === id);
}

// For actor(state). A person who is away is played as `steady`. `chance.nerve` is read from slice 2, by the auction.
export function botAction(state: GameState, _chance: Chance): Action {
  const seat = seatOf(state, actor(state));
  if (state.phase === 'buy') return { type: buys(state, seat, seat.bot ?? 'steady') ? 'buy' : 'decline' };
  if (seat.inJail) {
    const free = BOARD.some(({ i, price }) => price !== undefined && !state.deeds[i]);
    const spare = seat.cash - JAIL_FINE >= BOT_RESERVE[seat.bot ?? 'steady'];
    return { type: free && spare ? 'payFine' : 'wait' };
  }
  return { type: 'roll' };
}

export function runBots(state: GameState, nextChance: () => Chance, away: SeatId[]): Step {
  let current = state;
  const events: GameEvent[] = [];
  while (current.status === 'active') {
    const seat = actor(current);
    if (seatOf(current, seat).kind === 'human' && !away.includes(seat)) break;
    const chance = nextChance();
    const step = apply(current, seat, botAction(current, chance), chance);
    current = step.state;
    events.push(...step.events);
  }
  return { state: current, events };
}
