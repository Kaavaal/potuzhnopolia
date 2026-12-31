import { passBid, placeBid, startAuction } from './auction.js';
import { JAIL_FINE, START_CASH } from './board.js';
import { type Run, seatOf, startRun } from './evolve.js';
import { advance, land } from './landing.js';
import { buildable, canOffer, floorCostOf, legalActions, priceOf } from './queries.js';
import { tradeAllowed } from './trade.js';
import { afterLanding, endTurn } from './turn.js';
import {
  type Action,
  type Chance,
  type Deed,
  type GameSetup,
  type GameState,
  IllegalAction,
  type SeatId,
  type Step,
  type Trade,
  type TradeSide,
} from './types.js';

export function createGame({ mode, deal, seats }: GameSetup): GameState {
  const deeds: Record<number, Deed> = {};
  deal?.forEach((places, seat) => {
    for (const space of places) deeds[space] = { owner: seat as SeatId, floors: 0 };
  });
  return {
    mode,
    status: 'active',
    round: 1,
    turn: 0,
    phase: 'roll',
    dice: null,
    seats: seats.map((setup, id) => ({
      id: id as SeatId,
      kind: setup.kind,
      bot: setup.kind === 'bot' ? setup.bot : null,
      name: setup.name,
      piece: setup.piece,
      cash: START_CASH,
      position: 0,
      inJail: false,
      bankrupt: false,
      lastOffer: null,
      place: null,
    })),
    deeds,
    auction: null,
    trade: null,
    result: null,
  };
}

// One handler for each action. It emits, then says how the action ends: after-landing, the end of the turn, or nothing
// when the same seat goes on.
type Handler<A extends Action = Action> = (run: Run, seat: SeatId, action: A, chance: Chance) => void;

// A deal comes from a browser: only its known fields go into the state, and only in the shape `tradeAllowed` can read.
function dealOf(from: SeatId, { to, give, take }: Extract<Action, { type: 'proposeTrade' }>): Trade {
  const side = (sent: TradeSide): TradeSide => {
    if (!Array.isArray(sent?.deeds) || !sent.deeds.every(Number.isInteger)) {
      throw new IllegalAction('the deal is malformed');
    }
    return { deeds: [...sent.deeds].sort((a, b) => a - b), cash: sent.cash };
  };
  if (!Number.isInteger(to)) throw new IllegalAction('the deal is malformed');
  return { from, to, give: side(give), take: side(take) };
}

const HANDLERS: { [T in Action['type']]: Handler<Extract<Action, { type: T }>> } = {
  roll(run, seat, _action, { dice, card }) {
    const sum = dice[0] + dice[1];
    run.emit({ type: 'rolled', seat, dice });
    advance(run, seat, (seatOf(run.state, seat).position + sum) % 40);
    land(run, seat, sum, card);
    // An offer waits for `buy` or `decline`.
    if (run.state.phase !== 'buy') afterLanding(run);
  },
  payFine(run, seat) {
    // The phase stays `roll`: the same seat throws next.
    run.emit({ type: 'finePaid', seat, amount: JAIL_FINE });
  },
  wait(run, seat) {
    // No after-landing: a seat that waits does not build.
    run.emit({ type: 'jailWaited', seat });
    endTurn(run);
  },
  buy(run, seat) {
    const space = seatOf(run.state, seat).position;
    run.emit({ type: 'deedBought', seat, space, price: priceOf(space) });
    afterLanding(run);
  },
  decline(run, seat) {
    const space = seatOf(run.state, seat).position;
    run.emit({ type: 'purchaseDeclined', seat, space });
    startAuction(run, space);
    afterLanding(run);
  },
  bid(run, seat) {
    placeBid(run, seat);
    afterLanding(run);
  },
  pass(run, seat) {
    passBid(run, seat);
    afterLanding(run);
  },
  build(run, seat, { space }) {
    run.emit({ type: 'floorBuilt', seat, space, cost: floorCostOf(space) });
    if (buildable(run.state, seat).length === 0) endTurn(run);
  },
  endTurn,
  proposeTrade(run, seat, action) {
    const trade = dealOf(seat, action);
    if (!tradeAllowed(run.state, trade)) throw new IllegalAction('the deal is not allowed');
    run.emit({ type: 'tradeProposed', trade });
  },
  // No after-landing after an answer: the seat in turn has not thrown yet.
  acceptTrade(run) {
    run.emit({ type: 'tradeAccepted', trade: run.state.trade as Trade });
  },
  declineTrade(run) {
    run.emit({ type: 'tradeDeclined', trade: run.state.trade as Trade });
  },
};

// `build` names its street; every other action is its type.
const same = (a: Action, b: Action) => a.type === b.type && (a.type !== 'build' || a.space === (b as typeof a).space);

export function apply(state: GameState, seat: SeatId, action: Action, chance: Chance): Step {
  // Deals are too many to list, so an offer is not looked for among the legal actions; its handler checks the deal.
  const legal =
    action.type === 'proposeTrade' ? canOffer(state, seat) : legalActions(state, seat).some((one) => same(one, action));
  if (!legal) {
    throw new IllegalAction('the action is not legal now');
  }
  const run = startRun(state);
  (HANDLERS[action.type] as Handler)(run, seat, action, chance);
  return { state: run.state, events: run.events };
}
