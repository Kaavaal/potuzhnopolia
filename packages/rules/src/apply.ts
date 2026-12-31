import { passBid, placeBid, startAuction } from './auction.js';
import { JAIL_FINE, ROUND_LIMIT, SALARY, START_CASH } from './board.js';
import { type Run, seatOf, startRun } from './evolve.js';
import { land } from './landing.js';
import { finish } from './payment.js';
import { legalActions, priceOf } from './queries.js';
import {
  type Action,
  type Chance,
  type Deed,
  type GameSetup,
  type GameState,
  IllegalAction,
  type SeatId,
  type Step,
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

export function apply(state: GameState, seat: SeatId, action: Action, chance: Chance): Step {
  if (!legalActions(state, seat).some((legal) => legal.type === action.type)) {
    throw new IllegalAction('the action is not legal now');
  }
  const run = startRun(state);
  const space = seatOf(state, seat).position;
  if (action.type === 'payFine') {
    // The phase stays `roll`: the same seat throws next.
    run.emit({ type: 'finePaid', seat, amount: JAIL_FINE });
    return { state: run.state, events: run.events };
  }
  if (action.type === 'roll') {
    roll(run, seat, chance);
    // The call waits for `buy` or `decline`.
    if (run.state.phase === 'buy') return { state: run.state, events: run.events };
  } else if (action.type === 'buy') {
    run.emit({ type: 'deedBought', seat, space, price: priceOf(space) });
  } else if (action.type === 'bid') {
    placeBid(run, seat);
  } else if (action.type === 'pass') {
    passBid(run, seat);
  } else if (action.type === 'wait') {
    run.emit({ type: 'jailWaited', seat });
  } else {
    run.emit({ type: 'purchaseDeclined', seat, space });
    startAuction(run, space);
  }
  // The call waits for the seat that is asked to bid or pass.
  if (run.state.auction) return { state: run.state, events: run.events };
  // After-landing; the `build` phase joins it in slice 3.
  if (run.state.status === 'active') endTurn(run);
  return { state: run.state, events: run.events };
}

function roll(run: Run, seat: SeatId, { dice }: Chance) {
  const sum = dice[0] + dice[1];
  const from = seatOf(run.state, seat).position;
  run.emit({ type: 'rolled', seat, dice });
  run.emit({ type: 'moved', seat, from, to: (from + sum) % 40 });
  if (from + sum >= 40) run.emit({ type: 'salaryPaid', seat, amount: SALARY });
  land(run, seat, sum);
}

function endTurn(run: Run) {
  const { turn, round, mode, seats } = run.state;
  const after = [...seats.slice(turn + 1), ...seats.slice(0, turn)];
  const next = after.find((seat) => !seat.bankrupt);
  if (!next) return;
  const nextRound = next.id > turn ? round : round + 1;
  if (nextRound > ROUND_LIMIT[mode]) finish(run, 'round_limit');
  else run.emit({ type: 'turnStarted', seat: next.id, round: nextRound });
}
