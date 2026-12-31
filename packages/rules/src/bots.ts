// The bots and the stand-in (rules.md section 11).
import { apply } from './apply.js';
import { BOARD, BOT_OFFER_EVERY, BOT_RESERVE, JAIL_FINE } from './board.js';
import { auctionOf, seatOf } from './evolve.js';
import { actor, buildable, canOffer, floorCostOf, groupOf, nextBid, priceOf, spaceAt } from './queries.js';
import { botOffer, tradeAnswer } from './trade.js';
import type { Action, BotProfile, Chance, GameEvent, GameState, Seat, SeatId, Step } from './types.js';

// Is this place the only one of a district the seat lacks?
const completes = (state: GameState, id: SeatId, space: number) =>
  spaceAt(space).type === 'street' &&
  groupOf(space).every((other) => other === space || state.deeds[other]?.owner === id);

// Does another seat hold a place of the group?
const contested = (state: GameState, id: SeatId, space: number) =>
  groupOf(space).some((other) => (state.deeds[other]?.owner ?? id) !== id);

// The first line that fits.
function buys(state: GameState, { id, cash, position }: Seat, profile: BotProfile) {
  if (completes(state, id, position)) return true;
  if (cash - priceOf(position) < BOT_RESERVE[profile]) return false;
  if (spaceAt(position).type !== 'street' || profile === 'cautious') return true;
  return !contested(state, id, position);
}

// What a bank property is worth to a bot at an auction, in tenths of its list price.
function worth(state: GameState, id: SeatId, space: number) {
  const held = groupOf(space).filter((other) => state.deeds[other]?.owner === id).length;
  if (spaceAt(space).type !== 'street') return 10 + 2 * held;
  if (completes(state, id, space)) return 20;
  if (contested(state, id, space)) return 7;
  return held > 0 ? 13 : 10;
}

// `nerve` shakes the limit at every decision. Whole numbers only, so a bid at the very limit is taken.
function bids(state: GameState, { id, cash }: Seat, profile: BotProfile, nerve: number) {
  const { space } = auctionOf(state);
  const reserve = completes(state, id, space) ? 0 : BOT_RESERVE[profile];
  const limit = Math.min(cash - reserve, (priceOf(space) * worth(state, id, space)) / 10);
  return nextBid(state) * 100 <= limit * nerve;
}

// Among the floors that leave the reserve: the latest district in board order, then its lowest street.
function builds(state: GameState, { id, cash }: Seat, profile: BotProfile): Action {
  const district = (space: number) => spaceAt(space).g ?? 0;
  const [space] = buildable(state, id)
    .filter((street) => cash - floorCostOf(street) >= BOT_RESERVE[profile])
    .sort((a, b) => district(b) - district(a) || a - b);
  return space === undefined ? { type: 'endTurn' } : { type: 'build', space };
}

// The offer of a bot that has waited long enough, or null. A person has none, so the stand-in never offers.
function offers(state: GameState, { id, lastOffer }: Seat): Action | null {
  const waited = lastOffer === null || state.round - lastOffer >= BOT_OFFER_EVERY;
  const deal = waited && canOffer(state, id) ? botOffer(state, id) : null;
  return deal && { type: 'proposeTrade', to: deal.to, give: deal.give, take: deal.take };
}

// For actor(state). A person who is away is played as `steady`, and declines every offer.
export function botAction(state: GameState, { nerve }: Chance): Action {
  const seat = seatOf(state, actor(state));
  const profile = seat.bot ?? 'steady';
  if (state.trade) {
    return { type: seat.bot && tradeAnswer(state, state.trade).accept ? 'acceptTrade' : 'declineTrade' };
  }
  if (state.phase === 'buy') return { type: buys(state, seat, profile) ? 'buy' : 'decline' };
  if (state.phase === 'auction') return { type: bids(state, seat, profile, nerve) ? 'bid' : 'pass' };
  // Before the pound: a seat towed there builds at the end of the same turn.
  if (state.phase === 'build') return builds(state, seat, profile);
  const offer = offers(state, seat);
  if (offer) return offer;
  if (seat.inJail) {
    const free = BOARD.some(({ i, price }) => price !== undefined && !state.deeds[i]);
    const spare = seat.cash - JAIL_FINE >= BOT_RESERVE[profile];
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
