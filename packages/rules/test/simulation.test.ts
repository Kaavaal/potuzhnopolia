// Seeded games with the invariants of rules.md section 12: after every event, or, for what rules.md marks with *,
// after every action.
// Every sum here is written from the tables of rules.md, not taken from the engine.
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  type Action,
  actor,
  apply,
  botAction,
  type CardId,
  type Chance,
  createGame,
  type Die,
  drawDeal,
  evolve,
  type GameEvent,
  type GameState,
  legalActions,
  type Mode,
  runBots,
  type SeatId,
  type SeatSetup,
  type Step,
  type Trade,
  type TradeSide,
} from '../src/index.js';
import { seeded } from './seeded.js';
import { BOTS } from './table.js';

// Thousands of hryvnias, by space.
const PRICES: Record<number, number> = {
  1: 600,
  3: 800,
  5: 2000,
  6: 1000,
  8: 1100,
  9: 1300,
  11: 1500,
  12: 1500,
  13: 1500,
  14: 1700,
  15: 2000,
  16: 1900,
  18: 1900,
  19: 2100,
  21: 2300,
  23: 2300,
  24: 2500,
  25: 2000,
  26: 2700,
  27: 2700,
  28: 1500,
  29: 2900,
  31: 3100,
  32: 3200,
  34: 3400,
  35: 2000,
  37: 3800,
  39: 4200,
};
const FEES: Record<number, number> = { 4: 1_500_000, 38: 1_000_000 };
const price = (space: number) => (PRICES[space] ?? Number.NaN) * 1000;

// The districts of rules.md section 9 and what one of their floors costs, in thousands.
const DISTRICTS: [floorCost: number, spaces: number[]][] = [
  [500, [1, 3]],
  [600, [6, 8, 9]],
  [1000, [11, 13, 14]],
  [1400, [16, 18, 19]],
  [1400, [21, 23, 24]],
  [1500, [26, 27, 29]],
  [1600, [31, 32, 34]],
  [2000, [37, 39]],
];
const district = (space: number) => DISTRICTS.find(([, spaces]) => spaces.includes(space));
const floorCost = (space: number) => (district(space)?.[0] ?? Number.NaN) * 1000;
const floorsAt = (state: GameState, space: number) => state.deeds[space]?.floors ?? 0;
const floorsOf = (state: GameState, seat: number) =>
  Object.values(state.deeds).reduce((sum, deed) => sum + (deed.owner === seat ? deed.floors : 0), 0);

// The build rule of section 5 for one street, and for any.
function canBuildOn(state: GameState, seat: number, space: number) {
  const streets = district(space)?.[1] ?? [];
  return (
    streets.length > 0 &&
    streets.every((other) => state.deeds[other]?.owner === seat) &&
    floorsAt(state, space) < 5 &&
    streets.every((other) => floorsAt(state, other) >= floorsAt(state, space)) &&
    (state.seats[seat]?.cash ?? 0) >= floorCost(space)
  );
}
const canBuild = (state: GameState, seat: number) =>
  DISTRICTS.some(([, streets]) => streets.some((space) => canBuildOn(state, seat, space)));

// The rows of the cards in rules.md section 9.
const COLLECTS: Partial<Record<CardId, number>> = { grandma: 1_000_000, 'water-refund': 800_000 };
const PAYS: Partial<Record<CardId, number>> = { 'cat-vase': 600_000, 'colleague-gift': 400_000 };
const TARGETS: Partial<Record<CardId, number>> = { 'to-start': 0, 'to-post': 5 };
const CARD_IDS: CardId[] = [
  'grandma',
  'water-refund',
  'cat-vase',
  'colleague-gift',
  'repairs',
  'to-start',
  'to-post',
  'to-pound',
];
const CARD_SPACES = [2, 7, 17, 22, 33, 36];

function chances(random: () => number) {
  const die = () => (1 + Math.floor(random() * 6)) as Die;
  const card = () => CARD_IDS[Math.floor(random() * 8)] as CardId;
  return (): Chance => ({ dice: [die(), die()], card: card(), nerve: 85 + Math.floor(random() * 16) });
}

// A write to a state the engine was given throws.
function frozen<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

function must(holds: boolean, what: string, detail?: unknown): asserts holds {
  if (!holds) throw new Error(`${what}: ${JSON.stringify(detail)}`);
}

// What one event may do to the deeds.
function checkDeeds(before: GameState, event: GameEvent, after: GameState) {
  if (event.type === 'deedBought' || event.type === 'auctionWon') {
    must(!before.deeds[event.space], 'a property of the bank', event);
    const deed = { owner: event.seat, floors: 0 };
    must(isDeepStrictEqual(after.deeds, { ...before.deeds, [event.space]: deed }), 'a new deed', event);
  } else if (event.type === 'deedSold') {
    must(before.deeds[event.space]?.owner === event.seat && !after.deeds[event.space], 'the deed goes back', event);
    must(floorsOf(before, event.seat) === 0, 'floors are sold before deeds', event);
  } else if (event.type === 'floorBuilt' || event.type === 'floorSold') {
    const deed = before.deeds[event.space];
    must(deed?.owner === event.seat, 'a floor on its own street', event);
    const floors = deed.floors + (event.type === 'floorBuilt' ? 1 : -1);
    must(isDeepStrictEqual(after.deeds, { ...before.deeds, [event.space]: { ...deed, floors } }), 'one floor', event);
    if (event.type === 'floorBuilt') {
      must(before.phase === 'build' && event.seat === before.turn, 'built at the end of its own turn', event);
      must(canBuildOn(before, event.seat, event.space), 'the build rule', event);
    } else {
      const better = Object.entries(before.deeds).some(
        ([space, other]) =>
          other.owner === event.seat &&
          (other.floors > deed.floors || (other.floors === deed.floors && Number(space) > event.space)),
      );
      must(!better, 'the most built street is sold first, on a tie the higher', event);
    }
  } else if (event.type === 'tradeAccepted') {
    const { from, to, give, take } = event.trade;
    const deeds = { ...before.deeds };
    for (const [spaces, owner, next] of [
      [give.deeds, from, to],
      [take.deeds, to, from],
    ] as const) {
      for (const space of spaces) {
        must(before.deeds[space]?.owner === owner, 'a deed of the side that gives it', event);
        deeds[space] = { owner: next, floors: 0 };
      }
    }
    must(isDeepStrictEqual(after.deeds, deeds), 'the deeds of a trade', event);
  } else must(isDeepStrictEqual(before.deeds, after.deeds), 'no other event moves a deed', event);
}

// What one event may do to the cash of each seat.
function moneyOf(event: GameEvent): Record<number, number> {
  switch (event.type) {
    case 'salaryPaid':
      return { [event.seat]: 2_000_000 };
    case 'deedBought':
      must(event.price === price(event.space), 'bought at the list price', event);
      return { [event.seat]: -event.price };
    case 'auctionWon':
      must(event.amount >= price(event.space) / 2, 'sold for at least half the price', event);
      return { [event.seat]: -event.amount };
    case 'deedSold':
      return { [event.seat]: price(event.space) / 2 };
    case 'cardCollected':
      must(event.amount === COLLECTS[event.card], 'the sum of the card', event);
      return { [event.seat]: event.amount };
    case 'floorBuilt':
      must(event.cost === floorCost(event.space), 'a floor at the cost of its district', event);
      return { [event.seat]: -event.cost };
    case 'floorSold':
      must(event.amount === floorCost(event.space) / 2, 'a floor back at half its cost', event);
      return { [event.seat]: event.amount };
    case 'cardPaid':
      // the sum of the repairs depends on the floors, checkCard knows them
      must(event.card === 'repairs' || event.amount <= (PAYS[event.card] ?? -1), 'no more than the card asks', event);
      return { [event.seat]: -event.amount };
    case 'finePaid':
      must(event.amount === 600_000, 'the fine', event);
      return { [event.seat]: -600_000 };
    case 'taxPaid':
      must(event.amount <= (FEES[event.space] ?? -1), 'no more than the fee', event);
      return { [event.seat]: -event.amount };
    case 'rentPaid':
      must(event.to !== event.seat, 'rent to another seat', event);
      return { [event.seat]: -event.amount, [event.to]: event.amount };
    case 'tradeAccepted': {
      const { from, to, give, take } = event.trade;
      return { [from]: take.cash - give.cash, [to]: give.cash - take.cash };
    }
    default:
      return {};
  }
}

// Section 14: the deal itself. A bankrupt seat is on neither side (invariant 4), a district with a floor stays
// (invariant 11).
function dealPasses(state: GameState, { from, to, give, take }: Trade) {
  const deeds = [...give.deeds, ...take.deeds];
  const holds = (id: SeatId, side: TradeSide) =>
    state.seats[id]?.bankrupt === false &&
    side.cash >= 0 &&
    side.cash % 100_000 === 0 &&
    side.cash <= (state.seats[id]?.cash ?? 0) &&
    side.deeds.every(
      (space) =>
        state.deeds[space]?.owner === id && !district(space)?.[1].some((street) => floorsAt(state, street) > 0),
    );
  return (
    from !== to && deeds.length > 0 && new Set(deeds).size === deeds.length && holds(from, give) && holds(to, take)
  );
}

function checkTrade(before: GameState, event: GameEvent, after: GameState) {
  if (event.type === 'tradeProposed') {
    const { from } = event.trade;
    must(before.trade === null && before.phase === 'roll' && from === before.turn, 'offered before the dice', event);
    must(before.seats[from]?.lastOffer !== before.round, 'one offer a round', event);
    must(after.seats[from]?.lastOffer === before.round, 'the offer uses up the round', event);
    must(isDeepStrictEqual(after.trade, event.trade), 'the offer is open', event);
  } else if (event.type === 'tradeAccepted' || event.type === 'tradeDeclined') {
    must(isDeepStrictEqual(before.trade, event.trade), 'the answer is to the open offer', event);
    must(after.trade === null, 'an answer closes the offer', event);
  } else must(isDeepStrictEqual(before.trade, after.trade), 'no other event touches the offer', event);
  // Invariant 11, the money: the four of them hold the same before and after.
  const total = (state: GameState) => state.seats.reduce((sum, seat) => sum + seat.cash, 0);
  if (event.type === 'tradeAccepted') must(total(before) === total(after), 'a trade adds no money', event);
  // Invariant 10.
  const { trade } = after;
  if (trade) {
    must(after.phase === 'roll' && trade.from === after.turn, 'an offer of the seat in turn', event);
    must(dealPasses(after, trade), 'the open deal still passes', trade);
  }
}

// Only the piece of the seat in turn moves, and only these events touch the pound.
function checkPieces(before: GameState, event: GameEvent, after: GameState, previous?: GameEvent) {
  const moves = new Map<number, [position: number, inJail: boolean]>();
  const mover = before.seats[before.turn];
  if (event.type === 'rolled') must(event.seat === before.turn && !mover?.inJail, 'no roll from the pound', event);
  if (event.type === 'moved') {
    must(event.seat === before.turn && event.from === mover?.position, 'the piece in turn moves', event);
    moves.set(event.seat, [event.to, false]);
  }
  if (event.type === 'sentToJail') {
    must(event.seat === before.turn, 'the seat in turn is towed', event);
    moves.set(event.seat, [10, true]);
  }
  if (event.type === 'finePaid' || event.type === 'jailWaited') {
    must(event.seat === before.turn && mover?.inJail === true, 'out of the pound from inside it', event);
    if (event.type === 'finePaid') must(mover.cash >= 600_000, 'the fine is at hand', event);
    moves.set(event.seat, [10, false]);
  }
  for (const seat of after.seats) {
    const [position, inJail] = moves.get(seat.id) ?? [before.seats[seat.id]?.position, before.seats[seat.id]?.inJail];
    must(seat.position === position && seat.inJail === inJail, 'the piece is where the event puts it', { event, seat });
  }
  // The salary follows a move that reaches or passes Start, and nothing else.
  const passed = previous?.type === 'moved' && previous.to <= previous.from;
  must(passed === (event.type === 'salaryPaid'), 'the salary is for Start', { previous, event });
}

function check(before: GameState, event: GameEvent, after: GameState) {
  const money = moneyOf(event);
  for (const seat of after.seats) {
    must(Number.isInteger(seat.cash) && seat.cash >= 0, 'cash is whole and not negative', { event, seat });
    must(seat.cash - (before.seats[seat.id]?.cash ?? 0) === (money[seat.id] ?? 0), 'money moves by the event', event);
  }
  checkDeeds(before, event, after);
  checkTrade(before, event, after);
  // Invariant 3.
  for (const [key, deed] of Object.entries(after.deeds)) {
    const space = Number(key);
    must(!Number.isNaN(price(space)), 'a deed is a property', space);
    must(!after.seats[deed.owner]?.bankrupt, 'a bankrupt seat has no deeds', space);
    must(Number.isInteger(deed.floors) && deed.floors >= 0 && deed.floors <= 5, 'from 0 to 5 floors', { space, deed });
    if (deed.floors === 0) continue;
    const streets = district(space)?.[1] ?? [];
    must(
      streets.length > 0 && streets.every((other) => after.deeds[other]?.owner === deed.owner),
      'floors only on a street of a whole district',
      { event, space },
    );
    must(
      streets.every((other) => Math.abs(floorsAt(after, other) - deed.floors) <= 1),
      'a district is built evenly',
      { event, space },
    );
  }
  for (const seat of after.seats) must(!seat.bankrupt || seat.cash === 0, 'a bankrupt seat has no cash', seat);
  if (event.type === 'turnStarted') must(!after.seats[event.seat]?.bankrupt, 'no turn for the bankrupt', event);
  if (event.type === 'buildStarted') {
    must(
      event.seat === before.turn && before.phase !== 'build' && canBuild(before, event.seat),
      'a build phase',
      event,
    );
  }
  if (event.type === 'wentBankrupt') {
    must(event.place === before.seats.filter((seat) => !seat.bankrupt).length, 'the place of a bankrupt', event);
  }
  const limit = after.mode === 'long' ? 40 : 20;
  must(after.round >= 1 && after.round <= limit, 'the round is within the limit', after.round);
  must((after.auction !== null) === (after.phase === 'auction'), 'an auction exactly in its phase', event);
  const { auction } = after;
  if (auction) {
    must(!after.deeds[auction.space], 'only a bank property is auctioned', auction);
    must(
      auction.in.every((id) => !after.seats[id]?.bankrupt),
      'no bankrupt bidder',
      auction,
    );
    const { leader } = auction;
    must(leader === null || (after.seats[leader]?.cash ?? 0) >= auction.price, 'the leader can pay', auction);
  }
}

// Between two actions: the build phase offers a floor, and invariant 8 for the seat that is asked.
function asked(state: GameState) {
  const { auction, seats, phase, status, turn } = state;
  if (status === 'active' && phase === 'build') must(canBuild(state, turn), 'something to build', turn);
  if (!auction) return;
  const { space, seat, leader } = auction;
  const next = auction.price === 0 ? price(space) / 2 : auction.price + Math.ceil(price(space) / 1_000_000) * 100_000;
  must(auction.in.includes(seat) && seat !== leader, 'the seat asked is in and does not lead', auction);
  must((seats[seat]?.cash ?? 0) >= next, 'the seat asked can pay the next bid', auction);
}

// What follows a card is the effect of its row. `floorsThen`: by event index, the floors of the seat when its card came.
function checkCard(events: GameEvent[], floorsThen: Map<number, number>) {
  for (const [i, event] of events.entries()) {
    if (event.type !== 'cardDrawn') continue;
    const { card, seat, space } = event;
    const floors = floorsThen.get(i) ?? 0;
    must(CARD_SPACES.includes(space), 'a card comes from a card space', event);
    // the events of the same turn: runBots hands over many turns at once
    const later = events.slice(i + 1);
    const end = later.findIndex((one) => one.type === 'turnStarted');
    const rest = end < 0 ? later : later.slice(0, end + 1);
    must(!rest.some((one) => one.type === 'cardDrawn'), 'one card a turn', event);
    const [next] = rest;
    must(next !== undefined, 'something follows a card', event);
    if (card in COLLECTS) must(next.type === 'cardCollected' && next.card === card, 'a card that brings', next);
    else if (card in PAYS || (card === 'repairs' && floors > 0)) {
      const due = card === 'repairs' ? 250_000 * floors : (PAYS[card] as number);
      const paid = rest.find((one) => one.type !== 'deedSold' && one.type !== 'floorSold');
      must(paid?.type === 'cardPaid' && paid.card === card && paid.amount <= due, 'a card that takes', paid);
      const short = paid.amount < due;
      const broke = rest.some((one) => one.type === 'wentBankrupt' && one.seat === seat);
      must(short === broke, 'short of the sum means bankrupt', paid);
    } else if (card in TARGETS) {
      must(next.type === 'moved' && next.to === TARGETS[card], 'a card that moves', next);
    } else if (card === 'to-pound') must(next.type === 'sentToJail', 'a card to the pound', next);
    else {
      const ends = ['turnStarted', 'gameFinished', 'buildStarted'];
      must(ends.includes(next.type), 'no floors, no repairs', next);
    }
  }
}

// The step is the fold of its events, and every event keeps the invariants.
function followed(state: GameState, step: Step): GameState {
  let folded = state;
  const floorsThen = new Map<number, number>();
  for (const [i, event] of step.events.entries()) {
    const next = frozen(evolve(folded, event));
    // A turn ends without its build phase only when there is nothing to build, or the seat waits in the pound.
    const ends = event.type === 'turnStarted' || event.type === 'gameFinished';
    if (ends && folded.phase !== 'build' && step.events[i - 1]?.type !== 'jailWaited') {
      must(!canBuild(folded, folded.turn), 'the build phase was not skipped', { event, turn: folded.turn });
    }
    if (event.type === 'cardDrawn') floorsThen.set(i, floorsOf(folded, event.seat));
    check(folded, event, next);
    checkPieces(folded, event, next, step.events[i - 1]);
    folded = next;
  }
  must(isDeepStrictEqual(folded, step.state), 'the state is the fold of the events', step.events);
  asked(folded);
  checkCard(step.events, floorsThen);
  if (folded.status === 'active') must(!folded.seats[actor(folded)]?.bankrupt, 'no bankrupt actor', folded.turn);
  return folded;
}

type Count = Map<string, number>;
const add = (count: Count, key = '') => count.set(key, (count.get(key) ?? 0) + 1);

// Now and then a person offers a deal that passes, fair or not.
function offered(state: GameState, seat: SeatId, random: () => number): Action | null {
  if (state.trade || state.phase !== 'roll' || state.seats[seat]?.lastOffer === state.round) return null;
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)] as T;
  const to = pick(state.seats.filter((other) => other.id !== seat && !other.bankrupt)).id;
  const side = (id: SeatId): TradeSide => {
    const held = Object.keys(state.deeds)
      .map(Number)
      .filter((space) => state.deeds[space]?.owner === id);
    const steps = Math.floor((state.seats[id]?.cash ?? 0) / 100_000);
    return {
      deeds: held.length > 0 && random() < 0.7 ? [pick(held)] : [],
      cash: random() < 0.5 ? 100_000 * Math.floor(random() * (steps + 1)) : 0,
    };
  };
  const trade = { from: seat, to, give: side(seat), take: side(to) };
  return dealPasses(state, trade) ? { type: 'proposeTrade', to, give: trade.give, take: trade.take } : null;
}

// Action by action: a bot decides by botAction, a person picks any legal action or offers a deal.
function play(
  seed: number,
  setup: SeatSetup[],
  count: Count = new Map(),
  { mode = 'long', cash }: { mode?: Mode; cash?: number } = {},
) {
  const random = seeded(seed);
  const chance = chances(random);
  // rules.md section 8: the short game starts with the gift.
  const fresh = createGame({ mode, deal: mode === 'short' ? drawDeal(random) : null, seats: setup });
  const offeredIn = new Map<SeatId, number>();
  const seats = fresh.seats.map((seat) => ({ ...seat, cash: cash ?? seat.cash }));
  let state = frozen({ ...fresh, seats });
  const happened = new Set<GameEvent['type']>();
  for (let actions = 0; state.status === 'active'; actions++) {
    must(actions < 2000, 'the game ends', { seed, round: state.round });
    const seat = actor(state);
    const legal = legalActions(state, seat);
    const next = chance();
    const bot = state.seats[seat]?.kind === 'bot';
    const action = bot
      ? botAction(state, next)
      : ((random() < 0.3 ? offered(state, seat, random) : null) ?? legal[Math.floor(random() * legal.length)]);
    // An offer is not listed among the legal actions: apply checks it.
    must(!!action && (action.type === 'proposeTrade' || legal.some((one) => one.type === action.type)), 'legal', {
      seed,
      action,
    });
    if (bot && action.type === 'proposeTrade') {
      const last = offeredIn.get(seat) ?? -4;
      must(state.round - last >= 4, 'a bot offers once in 4 rounds', { seed, seat, round: state.round, last });
      offeredIn.set(seat, state.round);
    }
    const step = apply(state, seat, action, next);
    must(step.events.length > 0, 'an action emits', { seed, action });
    state = followed(state, step);
    const emitted = new Set(step.events.map((event) => event.type));
    if (emitted.has('cardDrawn') && emitted.has('auctionStarted')) add(count, 'cardAuction');
    for (const event of step.events) {
      add(count, event.type);
      if (event.type === 'bidPlaced' && state.seats[event.seat]?.inJail) add(count, 'bidFromPound');
      if (event.type === 'cardDrawn') add(count, event.card);
      if (event.type === 'cardPaid' && event.card === 'repairs') add(count, 'repairsPaid');
    }
    for (const type of emitted) happened.add(type);
  }
  const places = state.result?.standings.map((row) => row.place);
  must(isDeepStrictEqual(places, [1, 2, 3, 4]), 'four places', { seed, places });
  must(state.result?.winner === state.result?.standings[0]?.seat, 'the winner is first', { seed });
  add(count, state.result?.reason);
  return happened;
}

// The table of the balance model (rules.md section 13): seat 0 plays as `steady` for the person, then the three bots.
const MODEL = [1, 0, 3, 2].map((i) => BOTS[i] as SeatSetup);

// 1000 games of the model, and how many of them saw a floor and a bankruptcy.
function thousand(mode: Mode) {
  const count: Count = new Map();
  let built = 0;
  let bankrupt = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const happened = play(seed, MODEL, count, { mode });
    if (happened.has('floorBuilt')) built++;
    if (happened.has('wentBankrupt')) bankrupt++;
  }
  expect(count.get('gameFinished')).toBe(1000);
  // Between bots every offer is one the other bot takes.
  expect(count.get('tradeAccepted')).toBeGreaterThan(0);
  expect(count.get('tradeAccepted')).toBe(count.get('tradeProposed'));
  return { count, built, bankrupt };
}

describe('seeded games', () => {
  it('of four bots all finish, keep the invariants and stay inside the bounds of the balance', () => {
    const { count, built, bankrupt } = thousand('long');
    for (const happened of ['auctionWon', 'bidPassed', 'bidFromPound', 'floorSold', 'repairsPaid'])
      expect(count.get(happened), happened).toBeGreaterThan(0);
    for (const happened of [...CARD_IDS, 'sentToJail', 'finePaid', 'jailWaited']) {
      expect(count.get(happened), happened).toBeGreaterThan(0);
    }
    // rules.md section 13, the long game
    expect(built, 'games with a floor').toBeGreaterThanOrEqual(950);
    expect(bankrupt, 'games with a bankruptcy').toBeGreaterThanOrEqual(550);
    expect(bankrupt, 'games with a bankruptcy').toBeLessThanOrEqual(750);
  }, 30_000);

  it('of the short game stay inside its bounds too', () => {
    const { bankrupt } = thousand('short');
    // rules.md section 13, the short game
    expect(bankrupt, 'games with a bankruptcy').toBeGreaterThanOrEqual(440);
    expect(bankrupt, 'games with a bankruptcy').toBeLessThanOrEqual(640);
  }, 30_000);

  // Poor tables force what a game from 15 000 000 seldom shows, a property nobody can bid for among them.
  it('from 500 000 a seat keep the invariants through sales, bankruptcies and both endings', () => {
    const count: Count = new Map();
    for (let seed = 0; seed < 300; seed++) play(seed, BOTS, count, { cash: 500_000 });
    for (const happened of [
      'deedSold',
      'wentBankrupt',
      'last_standing',
      'round_limit',
      'auctionUnsold',
      'cardAuction',
    ]) {
      expect(count.get(happened), happened).toBeGreaterThan(0);
    }
  });

  const person: SeatSetup = { kind: 'human', name: 'Оля', piece: 'corn' };
  const bot = (i: number) => BOTS[i] as SeatSetup;

  it.each([
    ['one person in seat 2', [bot(0), bot(1), person, bot(2)]],
    ['people in seats 1 and 3', [bot(0), person, bot(1), person]],
  ])('with %s finish too, offers made, taken and refused', (_name, setup) => {
    const count: Count = new Map();
    for (let seed = 0; seed < 100; seed++) play(seed, setup, count);
    for (const happened of ['tradeProposed', 'tradeAccepted', 'tradeDeclined']) {
      expect(count.get(happened), happened).toBeGreaterThan(0);
    }
  });

  it.each([
    ['one person in seat 2', [bot(0), bot(1), person, bot(2)]],
    ['people in seats 1 and 3', [bot(0), person, bot(1), person]],
  ])('with %s are played by runBots up to each decision of a person', (_name, setup) => {
    for (let seed = 0; seed < 20; seed++) {
      const random = seeded(seed);
      const chance = chances(random);
      let state = frozen(createGame({ mode: 'long', deal: null, seats: setup }));
      while (state.status === 'active') {
        state = followed(state, runBots(state, chance, []));
        if (state.status !== 'active') break;
        const seat = actor(state);
        must(setup[seat]?.kind === 'human', 'runBots stops at a person', { seed, seat });
        const legal = legalActions(state, seat);
        const action = legal[Math.floor(random() * legal.length)];
        must(!!action, 'the person has a choice', { seed });
        state = followed(state, apply(state, seat, action, chance()));
      }
    }
  });
});
