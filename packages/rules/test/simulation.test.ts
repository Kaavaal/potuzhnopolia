// Seeded long games with the invariants of rules.md section 12 that apply to slices 1, 2 and 4: after every event,
// or, for what rules.md marks with *, after every action.
// Every sum here is written from the tables of rules.md, not taken from the engine.
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  actor,
  apply,
  botAction,
  type CardId,
  type Chance,
  createGame,
  type Die,
  evolve,
  type GameEvent,
  type GameState,
  legalActions,
  runBots,
  type SeatSetup,
  type Step,
} from '../src/index.js';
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

// mulberry32
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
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
    case 'cardPaid':
      // nobody has a floor yet, so the repairs are never paid
      must(event.amount <= (PAYS[event.card] ?? -1), 'no more than the card asks', event);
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
    default:
      return {};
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
  if (event.type === 'deedBought' || event.type === 'auctionWon') {
    must(!before.deeds[event.space] && after.deeds[event.space]?.owner === event.seat, 'a new deed', event);
  } else if (event.type === 'deedSold') {
    must(before.deeds[event.space]?.owner === event.seat && !after.deeds[event.space], 'the deed goes back', event);
  } else must(isDeepStrictEqual(before.deeds, after.deeds), 'no other event moves a deed', event);
  const deeds = Object.entries(after.deeds);
  for (const [space, deed] of deeds) {
    must(!Number.isNaN(price(Number(space))) && deed.floors === 0, 'a deed is a property without floors', space);
    must(!after.seats[deed.owner]?.bankrupt, 'a bankrupt seat has no deeds', space);
  }
  for (const seat of after.seats) must(!seat.bankrupt || seat.cash === 0, 'a bankrupt seat has no cash', seat);
  if (event.type === 'turnStarted') must(!after.seats[event.seat]?.bankrupt, 'no turn for the bankrupt', event);
  if (event.type === 'wentBankrupt') {
    must(event.place === before.seats.filter((seat) => !seat.bankrupt).length, 'the place of a bankrupt', event);
  }
  must(after.round >= 1 && after.round <= 40, 'the round is within the limit', after.round);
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
  must(after.trade === null, 'no trade yet', event);
}

// Invariant 8 for the seat that is asked, between two actions.
function asked({ auction, seats }: GameState) {
  if (!auction) return;
  const { space, seat, leader } = auction;
  const next = auction.price === 0 ? price(space) / 2 : auction.price + Math.ceil(price(space) / 1_000_000) * 100_000;
  must(auction.in.includes(seat) && seat !== leader, 'the seat asked is in and does not lead', auction);
  must((seats[seat]?.cash ?? 0) >= next, 'the seat asked can pay the next bid', auction);
}

// What follows a card is the effect of its row.
function checkCard(events: GameEvent[]) {
  for (const [i, event] of events.entries()) {
    if (event.type !== 'cardDrawn') continue;
    const { card, seat, space } = event;
    must(CARD_SPACES.includes(space), 'a card comes from a card space', event);
    // the events of the same turn: runBots hands over many turns at once
    const later = events.slice(i + 1);
    const end = later.findIndex((one) => one.type === 'turnStarted');
    const rest = end < 0 ? later : later.slice(0, end + 1);
    must(!rest.some((one) => one.type === 'cardDrawn'), 'one card a turn', event);
    const [next] = rest;
    must(next !== undefined, 'something follows a card', event);
    if (card in COLLECTS) must(next.type === 'cardCollected' && next.card === card, 'a card that brings', next);
    else if (card in PAYS) {
      const paid = rest.find((one) => one.type !== 'deedSold');
      must(paid?.type === 'cardPaid' && paid.card === card, 'a card that takes', paid);
      const short = paid.amount < (PAYS[card] as number);
      const broke = rest.some((one) => one.type === 'wentBankrupt' && one.seat === seat);
      must(short === broke, 'short of the sum means bankrupt', paid);
    } else if (card in TARGETS) {
      must(next.type === 'moved' && next.to === TARGETS[card], 'a card that moves', next);
    } else if (card === 'to-pound') must(next.type === 'sentToJail', 'a card to the pound', next);
    else must(next.type === 'turnStarted' || next.type === 'gameFinished', 'no floors, no repairs', next);
  }
}

// The step is the fold of its events, and every event keeps the invariants.
function followed(state: GameState, step: Step): GameState {
  let folded = state;
  for (const [i, event] of step.events.entries()) {
    const next = frozen(evolve(folded, event));
    check(folded, event, next);
    checkPieces(folded, event, next, step.events[i - 1]);
    folded = next;
  }
  must(isDeepStrictEqual(folded, step.state), 'the state is the fold of the events', step.events);
  asked(folded);
  checkCard(step.events);
  if (folded.status === 'active') must(!folded.seats[actor(folded)]?.bankrupt, 'no bankrupt actor', folded.turn);
  return folded;
}

type Count = Map<string, number>;
const add = (count: Count, key = '') => count.set(key, (count.get(key) ?? 0) + 1);

// Action by action: a bot decides by botAction, a person picks any legal action.
function play(seed: number, setup: SeatSetup[], count: Count = new Map(), cash?: number) {
  const random = seeded(seed);
  const chance = chances(random);
  const fresh = createGame({ mode: 'long', deal: null, seats: setup });
  const seats = fresh.seats.map((seat) => ({ ...seat, cash: cash ?? seat.cash }));
  let state = frozen({ ...fresh, seats });
  for (let actions = 0; state.status === 'active'; actions++) {
    must(actions < 2000, 'the game ends', { seed, round: state.round });
    const seat = actor(state);
    const legal = legalActions(state, seat);
    const next = chance();
    const action =
      state.seats[seat]?.kind === 'bot' ? botAction(state, next) : legal[Math.floor(random() * legal.length)];
    must(!!action && legal.some((one) => one.type === action.type), 'the action is legal', { seed, action });
    const step = apply(state, seat, action, next);
    must(step.events.length > 0, 'an action emits', { seed, action });
    state = followed(state, step);
    const emitted = new Set(step.events.map((event) => event.type));
    if (emitted.has('cardDrawn') && emitted.has('auctionStarted')) add(count, 'cardAuction');
    for (const event of step.events) {
      add(count, event.type);
      if (event.type === 'bidPlaced' && state.seats[event.seat]?.inJail) add(count, 'bidFromPound');
      if (event.type === 'cardDrawn') add(count, event.card);
    }
  }
  const places = state.result?.standings.map((row) => row.place);
  must(isDeepStrictEqual(places, [1, 2, 3, 4]), 'four places', { seed, places });
  must(state.result?.winner === state.result?.standings[0]?.seat, 'the winner is first', { seed });
  add(count, state.result?.reason);
}

describe('seeded long games', () => {
  it('of four bots all finish and keep the invariants', () => {
    const count: Count = new Map();
    for (let seed = 0; seed < 1000; seed++) play(seed, BOTS, count);
    expect(count.get('gameFinished')).toBe(1000);
    for (const happened of ['auctionWon', 'bidPassed', 'bidFromPound'])
      expect(count.get(happened), happened).toBeGreaterThan(0);
    for (const happened of [...CARD_IDS, 'sentToJail', 'finePaid', 'jailWaited']) {
      expect(count.get(happened), happened).toBeGreaterThan(0);
    }
  }, 30_000);

  // Without floors (slice 3) a game from 15 000 000 seldom ends in a bankruptcy, so poor tables force it.
  it('from 500 000 a seat keep the invariants through sales, bankruptcies and both endings', () => {
    const count: Count = new Map();
    for (let seed = 0; seed < 300; seed++) play(seed, BOTS, count, 500_000);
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
  ])('with %s finish too', (_name, setup) => {
    for (let seed = 0; seed < 100; seed++) play(seed, setup);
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
