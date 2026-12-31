// Trade, rules.md section 14. Spaces and sums are written from its tables and examples, not taken from the engine.
import { describe, expect, it } from 'vitest';
import {
  type Action,
  actor,
  apply,
  type BotProfile,
  botAction,
  canOffer,
  canTrade,
  createGame,
  type GameState,
  IllegalAction,
  legalActions,
  type Mode,
  runBots,
  type SeatId,
  type SeatSetup,
  type Trade,
  type TradeSide,
  tradeAnswer,
} from '../src/index.js';
import { botOffer, position, tradeAllowed } from '../src/trade.js';
import { seeded } from './seeded.js';
import { BOTS, chance, game } from './table.js';

const [FORA, SILPO, ATB, FOXTROT, COMFY, ROZETKA] = [16, 18, 19, 26, 27, 29];
const [GRECHKA, BUBLIK, PERSON] = [0, 1, 2] as const;
const TABLE = [BOTS[0], BOTS[1], { kind: 'human', name: 'Оля', piece: 'corn' }, BOTS[2]] as SeatSetup[];

type Change = NonNullable<Parameters<typeof game>[0]>;
const table = (change: Change, mode: Mode = 'long'): GameState => ({ ...game(change, TABLE), mode });

const side = (deeds: number[] = [], cash = 0): TradeSide => ({ deeds, cash });
const deal = (from: SeatId, to: SeatId, give = side(), take = side()): Trade => ({ from, to, give, take });

// The person holds Фокстрот and Comfy, Бублик holds Rozetka and is asked for it.
const buyRozetka = (round: number, mode: Mode = 'long') =>
  tradeAnswer(
    table(
      {
        round,
        seats: { [BUBLIK]: { cash: 10_000_000 } },
        owns: { [FOXTROT]: PERSON, [COMFY]: PERSON, [ROZETKA]: BUBLIK },
      },
      mode,
    ),
    deal(PERSON, BUBLIK, side([], 5_000_000), side([ROZETKA])),
  );

// The other way round: Бублик holds the two, the person sells Rozetka. `need` below zero is what the bot would pay.
const sellRozetka = (round: number, mode: Mode = 'long', cash = 30_000_000, buyer: SeatId = BUBLIK) =>
  tradeAnswer(
    table(
      {
        round,
        seats: { [buyer]: { cash } },
        owns: { [FOXTROT]: buyer, [COMFY]: buyer, [ROZETKA]: PERSON === buyer ? BUBLIK : PERSON },
      },
      mode,
    ),
    deal(PERSON === buyer ? BUBLIK : PERSON, buyer, side([ROZETKA])),
  ).need;

describe('position', () => {
  it.each([
    ['one street of a district', [26], 2_700_000],
    ['two of three', [26, 27], 6_750_000],
    ['a district of three', [26, 27, 29], 24_900_000],
    ['one of a district of two', [1], 600_000],
    ['a district of two', [1, 3], 4_200_000],
    ['one transport place', [5], 2_000_000],
    ['two transport places', [5, 15], 5_200_000],
    ['three transport places', [5, 15, 25], 9_600_000],
    ['four transport places', [5, 15, 25, 35], 16_000_000],
    ['one connection place', [12], 1_500_000],
    ['both connection places', [12, 28], 3_900_000],
  ])('counts %s', (_name, places, worth) => {
    expect(position(places, 1)).toBeCloseTo(worth, 3);
  });

  it('keeps only the list prices when the extra of a set has faded', () => {
    expect(position([26, 27, 29], 0.5)).toBeCloseTo(16_600_000, 3);
    expect(position([26, 27, 29, 5, 15], 0)).toBe(12_300_000);
  });
});

describe('tradeAnswer', () => {
  it('asks 10 600 000 for the last place of a district, 3 100 000 in the last round', () => {
    expect(buyRozetka(10)).toEqual({ accept: false, need: 10_600_000, short: 5_600_000, spare: 0 });
    expect(buyRozetka(40).need).toBe(3_100_000);
  });

  it('pays at most 5 800 000 for it, 2 700 000 in the last round, and keeps its reserve', () => {
    expect(sellRozetka(10)).toBe(-5_800_000);
    expect(sellRozetka(40)).toBe(-2_700_000);
    expect(sellRozetka(10, 'long', 5_000_000)).toBe(-3_500_000);
  });

  it('wants 3 000 000 on top for Rozetka against the last place of its own district', () => {
    const state = table({
      round: 10,
      seats: { [BUBLIK]: { cash: 10_000_000 } },
      owns: {
        [FORA]: BUBLIK,
        [SILPO]: BUBLIK,
        [ROZETKA]: BUBLIK,
        [ATB]: PERSON,
        [FOXTROT]: PERSON,
        [COMFY]: PERSON,
      },
    });
    expect(tradeAnswer(state, deal(PERSON, BUBLIK, side([ATB]), side([ROZETKA]))).need).toBe(3_000_000);
  });

  it.each([
    ['long', 30, 10_600_000, -5_800_000],
    ['long', 31, 9_800_000, -5_500_000],
    ['long', 40, 3_100_000, -2_700_000],
    ['short', 15, 10_600_000, -5_800_000],
    ['short', 16, 9_000_000, -5_200_000],
    ['short', 20, 3_100_000, -2_700_000],
  ] as const)('fades both limits in the %s game, round %i', (mode, round, asked, paid) => {
    expect(buyRozetka(round, mode).need).toBe(asked);
    expect(sellRozetka(round, mode)).toBe(paid);
  });

  it.each([
    ['cautious', GRECHKA, 2_500_000],
    ['steady', BUBLIK, 1_500_000],
    ['bold', 3, 500_000],
  ] as const)(
    'pays nothing with cash at the reserve of a %s bot, and only what is above it',
    (_name, seat, reserve) => {
      expect(sellRozetka(10, 'long', reserve - 100_000, seat)).toBe(0);
      expect(sellRozetka(10, 'long', reserve, seat)).toBe(0);
      expect(sellRozetka(10, 'long', reserve + 100_000, seat)).toBe(-100_000);
    },
  );

  it('keeps no reserve for a person', () => {
    expect(sellRozetka(10, 'long', 4_000_000, PERSON)).toBe(-4_000_000);
  });

  it('counts cash on both sides as the net and says what is left over', () => {
    const state = table({
      round: 10,
      seats: { [BUBLIK]: { cash: 30_000_000 } },
      owns: { [FOXTROT]: BUBLIK, [COMFY]: BUBLIK, [ROZETKA]: PERSON },
    });
    const answer = (give: number, take: number) =>
      tradeAnswer(state, deal(PERSON, BUBLIK, side([ROZETKA], give), side([], take)));
    expect(answer(0, 5_800_000)).toEqual({ accept: true, need: -5_800_000, short: 0, spare: 0 });
    expect(answer(1_000_000, 6_900_000)).toEqual({ accept: false, need: -5_800_000, short: 100_000, spare: 0 });
    expect(answer(0, 5_000_000)).toEqual({ accept: true, need: -5_800_000, short: 0, spare: 800_000 });
  });
});

describe('canTrade', () => {
  const state = table({ owns: { [FOXTROT]: PERSON, [COMFY]: PERSON, [ROZETKA]: PERSON, 5: BUBLIK, [FORA]: BUBLIK } });
  const built: GameState = { ...state, deeds: { ...state.deeds, [ROZETKA]: { owner: PERSON, floors: 1 } } };

  it('passes any deed', () => {
    for (const space of [FOXTROT, COMFY, ROZETKA, 5, FORA]) expect(canTrade(state, space)).toBe(true);
  });

  it('refuses every street of a district with a floor, and no other place', () => {
    for (const space of [FOXTROT, COMFY, ROZETKA]) expect(canTrade(built, space)).toBe(false);
    for (const space of [5, FORA]) expect(canTrade(built, space)).toBe(true);
  });

  it('refuses a place of the bank and a space that is no property', () => {
    for (const space of [SILPO, 0, 40]) expect(canTrade(state, space)).toBe(false);
  });
});

describe('tradeAllowed', () => {
  const state = table({
    seats: {
      [PERSON]: { cash: 1_000_000, inJail: true },
      [BUBLIK]: { cash: 2_000_000 },
      3: { bankrupt: true, cash: 0 },
    },
    owns: { [FOXTROT]: PERSON, [COMFY]: PERSON, [ROZETKA]: BUBLIK },
  });
  const built: GameState = { ...state, deeds: { ...state.deeds, [FOXTROT]: { owner: PERSON, floors: 1 } } };

  it.each([
    ['places of both sides, from the pound', deal(PERSON, BUBLIK, side([FOXTROT]), side([ROZETKA]))],
    ['all the cash of a seat for a place', deal(PERSON, BUBLIK, side([], 1_000_000), side([ROZETKA]))],
    ['cash on both sides', deal(PERSON, BUBLIK, side([COMFY], 100_000), side([], 2_000_000))],
  ])('passes %s', (_name, trade) => {
    expect(tradeAllowed(state, trade)).toBe(true);
  });

  const rozetka = side([ROZETKA]);
  it.each([
    ['no deed', deal(PERSON, BUBLIK, side([], 100_000))],
    ['nothing at all', deal(PERSON, BUBLIK)],
    ['a deed named twice', deal(PERSON, BUBLIK, side(), side([ROZETKA, ROZETKA]))],
    ['a deed named twice, once as text', deal(PERSON, BUBLIK, side(), side([ROZETKA, '29' as unknown as number]))],
    ['a deed the giving seat does not hold', deal(PERSON, BUBLIK, side([ROZETKA]))],
    ['a deed the asked seat does not hold', deal(PERSON, BUBLIK, side(), side([FOXTROT]))],
    ['a place of the bank', deal(PERSON, BUBLIK, side([], 100_000), side([SILPO]))],
    ['cash that is no multiple of 100 000', deal(PERSON, BUBLIK, side([], 150_000), rozetka)],
    ['cash sent as text', deal(PERSON, BUBLIK, side([], '100000' as unknown as number), rozetka)],
    ['cash that is not whole', deal(PERSON, BUBLIK, side([], 100_000.5), rozetka)],
    ['cash below zero', deal(PERSON, BUBLIK, side([], -100_000), rozetka)],
    ['cash above what the seat has', deal(PERSON, BUBLIK, side([], 1_100_000), rozetka)],
    ['cash above what the asked seat has', deal(PERSON, BUBLIK, side([FOXTROT]), side([], 2_100_000))],
    ['a deal with itself', deal(BUBLIK, BUBLIK, rozetka)],
    ['a deal with itself, the asked seat sent as text', deal(BUBLIK, `${BUBLIK}` as unknown as SeatId, rozetka)],
    ['the asked seat sent as text', deal(PERSON, `${BUBLIK}` as unknown as SeatId, side([FOXTROT]), side([], 100_000))],
    ['no asked seat', deal(PERSON, undefined as unknown as SeatId, side([FOXTROT]))],
    ['a bankrupt seat that is asked', deal(PERSON, 3, side([FOXTROT]))],
    ['a bankrupt seat that offers', deal(3, BUBLIK, side(), rozetka)],
    ['a seat that is not at the table', deal(PERSON, 4 as SeatId, side([FOXTROT]))],
  ])('refuses %s', (_name, trade) => {
    expect(tradeAllowed(state, trade)).toBe(false);
  });

  it('refuses a street of a district with a floor on another place', () => {
    expect(tradeAllowed(built, deal(PERSON, BUBLIK, side([COMFY])))).toBe(false);
  });
});

describe('botOffer', () => {
  // Бублик lacks АТБ for Продукти.
  const offer = (holder: SeatId, change: Change = {}, floors: Record<number, number> = {}) => {
    const state = table({
      ...change,
      round: change.round ?? 10,
      seats: { [BUBLIK]: { cash: 10_000_000 }, ...change.seats },
      owns: { [FORA]: BUBLIK, [SILPO]: BUBLIK, [ATB]: holder, ...change.owns },
    });
    for (const [space, count] of Object.entries(floors)) {
      state.deeds[Number(space)] = { owner: BUBLIK, floors: count };
    }
    return botOffer(state, BUBLIK);
  };

  it('offers a person cash, no more than two list prices of the place', () => {
    expect(offer(PERSON)).toEqual(deal(BUBLIK, PERSON, side([], 4_200_000), side([ATB])));
  });

  it('offers a bot one of its places when cash alone does not pass, and takes what that bot would pay', () => {
    const owns = { [ROZETKA]: BUBLIK, [FOXTROT]: GRECHKA, [COMFY]: GRECHKA };
    expect(offer(GRECHKA, { owns })).toEqual(deal(BUBLIK, GRECHKA, side([ROZETKA]), side([ATB], 3_000_000)));
  });

  it('parts with no place when cash alone passes, though a swap would gain more', () => {
    const owns = { [ROZETKA]: BUBLIK, [FOXTROT]: PERSON, [COMFY]: PERSON };
    expect(offer(PERSON, { owns })).toEqual(deal(BUBLIK, PERSON, side([], 4_200_000), side([ATB])));
  });

  it('gives no place with a floor in its district', () => {
    const owns = { [ROZETKA]: BUBLIK, [FOXTROT]: BUBLIK, [COMFY]: BUBLIK };
    expect(offer(GRECHKA, { owns }, { [ROZETKA]: 1 })).toBeNull();
  });

  it('keeps its reserve', () => {
    expect(offer(PERSON, { seats: { [BUBLIK]: { cash: 5_600_000 } } })).toBeNull();
    expect(offer(PERSON, { seats: { [BUBLIK]: { cash: 5_700_000 } } })).not.toBeNull();
  });

  it('offers nothing it would gain less than 200 000 by, as in the last round', () => {
    expect(offer(PERSON, { round: 40 })).toBeNull();
  });

  it('takes the deal it gains most by', () => {
    const owns = { [FOXTROT]: BUBLIK, [COMFY]: BUBLIK, [ROZETKA]: PERSON };
    expect(offer(PERSON, { owns, seats: { [BUBLIK]: { cash: 30_000_000 } } })).toEqual(
      deal(BUBLIK, PERSON, side([], 5_800_000), side([ROZETKA])),
    );
  });

  it('is nothing when no district lacks one place only, and nothing for a person', () => {
    expect(botOffer(table({ owns: { [FORA]: BUBLIK, [ATB]: PERSON } }), BUBLIK)).toBeNull();
    expect(botOffer(table({ owns: { [FORA]: PERSON, [SILPO]: PERSON, [ATB]: BUBLIK } }), PERSON)).toBeNull();
  });
});

// Random tables: any owners, floors on some whole districts, sometimes a bankrupt bot, every other one in the last
// quarter of its game. A person sits in a random seat.
const DISTRICTS = [
  [1, 3],
  [6, 8, 9],
  [11, 13, 14],
  [16, 18, 19],
  [21, 23, 24],
  [26, 27, 29],
  [31, 32, 34],
  [37, 39],
];
const OTHER_PLACES = [5, 12, 15, 25, 28, 35];
const RESERVE: Record<BotProfile, number> = { cautious: 2_500_000, steady: 1_500_000, bold: 500_000 };
const PROFILES = Object.keys(RESERVE) as BotProfile[];

function randomTable(random: () => number) {
  const pick = (n: number) => Math.floor(random() * n);
  const mode: Mode = random() < 0.5 ? 'long' : 'short';
  const limit = mode === 'long' ? 40 : 20;
  const late = random() < 0.5;
  const person = pick(4) as SeatId;
  const out = random() < 0.3 ? (person + 1 + pick(3)) % 4 : -1;
  const living = ([0, 1, 2, 3] as SeatId[]).filter((seat) => seat !== out);
  const anyone = () => living[pick(living.length)] as SeatId;
  const setup: SeatSetup[] = [0, 1, 2, 3].map((seat) =>
    seat === person
      ? { kind: 'human', name: 'Оля', piece: 'corn' }
      : { kind: 'bot', bot: PROFILES[pick(3)] as BotProfile, name: `${seat}`, piece: 'mug' },
  );
  const deeds: GameState['deeds'] = {};
  const own = (space: number, owner: SeatId, floors = 0) => {
    deeds[space] = { owner, floors };
  };
  let built = false;
  let whole = false;
  for (const district of DISTRICTS) {
    if (random() < 0.25) {
      const owner = anyone();
      const floors = random() < 0.4 ? 1 + pick(5) : 0;
      for (const space of district) own(space, owner, floors);
      built ||= floors > 0;
      whole = true;
    } else {
      for (const space of district) if (random() < 0.85) own(space, anyone());
    }
  }
  for (const space of OTHER_PLACES) if (random() < 0.85) own(space, anyone());
  const fresh = createGame({ mode, deal: null, seats: setup });
  const state: GameState = {
    ...fresh,
    round: late ? limit - pick(limit / 4 + 1) : 1 + pick(limit),
    seats: fresh.seats.map((seat) => {
      if (seat.id === out) return { ...seat, cash: 0, bankrupt: true };
      // One seat in ten has exactly its reserve.
      const cash = seat.bot && random() < 0.1 ? RESERVE[seat.bot] : 100_000 * pick(401);
      return { ...seat, cash };
    }),
    deeds,
  };
  return { state, person, pick, has: { built, whole, bankrupt: out >= 0, late: late && mode } };
}

// The state after an accepted deal: what `tradeAccepted` of section 3 does.
function swapped(state: GameState, { from, to, give, take }: Trade): GameState {
  const net = give.cash - take.cash;
  const moved = (deeds: number[], owner: SeatId) => deeds.map((space) => [space, { owner, floors: 0 }]);
  return {
    ...state,
    seats: state.seats.map((seat) => {
      if (seat.id !== from && seat.id !== to) return seat;
      return { ...seat, cash: seat.cash + (seat.id === from ? -net : net) };
    }),
    deeds: { ...state.deeds, ...Object.fromEntries([...moved(give.deeds, to), ...moved(take.deeds, from)]) },
  };
}

describe('20 000 random tables', () => {
  it('make no bot offer a deal that breaks a rule or its own limits', () => {
    const random = seeded(7);
    const seen = { cash: 0, place: 0, person: 0, bot: 0 };
    for (let k = 0; k < 20_000; k++) {
      const { state, person } = randomTable(random);
      const limit = state.mode === 'long' ? 40 : 20;
      const fade = Math.min(1, (limit - state.round) / (limit / 4));
      for (const seat of state.seats) {
        const trade = seat.bot && !seat.bankrupt ? botOffer(state, seat.id) : null;
        if (!trade) continue;
        const after = swapped(state, trade);
        const worth = (at: GameState) =>
          position(
            Object.keys(at.deeds)
              .map(Number)
              .filter((space) => at.deeds[space]?.owner === seat.id),
            fade,
          );
        const net = trade.give.cash - trade.take.cash;
        const listed = (places: number[]) => places.reduce((sum, space) => sum + position([space], 0), 0);
        expect(trade.from).toBe(seat.id);
        expect(trade.take.deeds).toHaveLength(1);
        expect(tradeAllowed(state, trade)).toBe(true);
        expect(net).toBeLessThanOrEqual(seat.cash - RESERVE[seat.bot as BotProfile]);
        expect(net).toBeLessThanOrEqual((1 + fade) * listed(trade.take.deeds) - listed(trade.give.deeds) + 0.01);
        expect(worth(after) - worth(state) - net).toBeGreaterThanOrEqual(200_000 - 0.01);
        if (trade.to !== person) expect(tradeAnswer(state, trade).accept).toBe(true);
        seen[trade.give.deeds.length ? 'place' : 'cash']++;
        seen[trade.to === person ? 'person' : 'bot']++;
      }
    }
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(100);
  }, 60_000);

  it('earn the person nothing by a deal cut into two, there and back, or round two bots', () => {
    const random = seeded(42);
    const seen: Record<string, number> = {};
    const add = (what: string) => {
      seen[what] = (seen[what] ?? 0) + 1;
    };
    const best: Record<string, number> = {};
    const gained = (trick: string, cash: number) => {
      add(trick);
      best[trick] = Math.max(best[trick] ?? -Infinity, cash);
    };
    for (let k = 0; k < 20_000; k++) {
      const { state, person, pick, has } = randomTable(random);
      for (const [what, yes] of Object.entries(has)) if (yes) add(what === 'late' ? `late ${yes}` : what);
      const shuffled = <T>(list: T[]) => {
        for (let i = list.length - 1; i > 0; i--) {
          const j = pick(i + 1);
          [list[i], list[j]] = [list[j] as T, list[i] as T];
        }
        return list;
      };
      const placesOf = (seat: SeatId) =>
        shuffled(
          Object.keys(state.deeds)
            .map(Number)
            .filter((space) => state.deeds[space]?.owner === seat && canTrade(state, space)),
        );
      const [b, c] = shuffled(state.seats.filter((seat) => seat.bot && !seat.bankrupt).map((seat) => seat.id)) as [
        SeatId,
        SeatId,
      ];
      const take = placesOf(b).slice(0, 2);
      const give = placesOf(person).slice(0, pick(2));
      const cash = (at: GameState) => at.seats[person]?.cash ?? 0;
      // The person offers at the lowest price the bot takes; null when they cannot pay it.
      const offer = (at: GameState | null, to: SeatId, gives: number[], takes: number[]) => {
        if (!at) return null;
        const { need } = tradeAnswer(at, deal(person, to, side(gives), side(takes)));
        const trade = deal(person, to, side(gives, Math.max(0, need)), side(takes, Math.max(0, -need)));
        return tradeAllowed(at, trade) ? swapped(at, trade) : null;
      };
      const [p, q] = take;
      if (p === undefined) continue;
      const bought = offer(state, b, give, [p]);
      if (q !== undefined) {
        const one = offer(state, b, give, take);
        const two = offer(bought, b, [], [q]);
        if (one && two) gained('two deals', cash(two) - cash(one));
      }
      const back = offer(bought, b, [p], give);
      if (back) gained('there and back', cash(back) - cash(state));
      if (c !== undefined) {
        const ring = offer(offer(offer(offer(state, b, [], [p]), c, [p], []), c, [], [p]), b, [p], []);
        if (ring) gained('round two bots', cash(ring) - cash(state));
      }
    }
    for (const what of ['built', 'whole', 'bankrupt', 'late long', 'late short']) {
      expect(seen[what], what).toBeGreaterThan(1000);
    }
    for (const trick of ['two deals', 'there and back', 'round two bots']) {
      expect(seen[trick], trick).toBeGreaterThan(3000);
      expect(best[trick], trick).toBeLessThanOrEqual(0);
    }
  }, 60_000);
});

const propose = (to: SeatId, give = side(), take = side()): Action => ({ type: 'proposeTrade', to, give, take });
const act = (state: GameState, seat: SeatId, action: Action) => apply(state, seat, action, chance(1, 2));

// The person, in round 10, holds АТБ, Фокстрот and Comfy; Бублик holds the rest of Продукти and Rozetka.
const mine = (change: Change = {}): GameState =>
  table({
    turn: PERSON,
    round: 10,
    owns: {
      [FORA]: BUBLIK,
      [SILPO]: BUBLIK,
      [ROZETKA]: BUBLIK,
      [ATB]: PERSON,
      [FOXTROT]: PERSON,
      [COMFY]: PERSON,
    },
    ...change,
    seats: { [BUBLIK]: { cash: 10_000_000 }, ...change.seats },
  });
// The third example of section 14: АТБ and 3 000 000 for Rozetka.
const SWAP = propose(BUBLIK, side([ATB], 3_000_000), side([ROZETKA]));

describe('proposeTrade', () => {
  it('opens the offer, uses up the round and asks the other seat', () => {
    const before = mine();
    const { state, events } = act(before, PERSON, SWAP);
    const trade = deal(PERSON, BUBLIK, side([ATB], 3_000_000), side([ROZETKA]));
    expect(events).toEqual([{ type: 'tradeProposed', trade }]);
    expect(state).toEqual({
      ...before,
      trade,
      seats: before.seats.map((seat) => (seat.id === PERSON ? { ...seat, lastOffer: 10 } : seat)),
    });
    expect(actor(state)).toBe(BUBLIK);
  });

  it.each([
    ['from the pound', mine({ seats: { [PERSON]: { inJail: true, position: 10 } } })],
    ['a round after the last one', mine({ seats: { [PERSON]: { lastOffer: 9 } } })],
  ])('is allowed %s', (_name, state) => {
    expect(canOffer(state, PERSON)).toBe(true);
    expect(act(state, PERSON, SWAP).state.trade).not.toBeNull();
  });

  const open = act(mine(), PERSON, SWAP).state;
  const bid: GameState = {
    ...mine(),
    phase: 'auction',
    auction: { space: 1, price: 0, leader: null, seat: PERSON, in: [0, 1, 2, 3] },
  };
  it.each<[string, GameState, SeatId]>([
    ['not the seat in turn', mine(), BUBLIK],
    ['after the dice, at a purchase', { ...mine(), phase: 'buy' }, PERSON],
    ['after the dice, in an auction', bid, PERSON],
    ['after the dice, while building', { ...mine(), phase: 'build' }, PERSON],
    ['a second offer in the round', mine({ seats: { [PERSON]: { lastOffer: 10 } } }), PERSON],
    ['while an offer is open', open, PERSON],
    ['in a finished game', { ...mine(), status: 'finished' }, PERSON],
  ])('is refused: %s', (_name, state, seat) => {
    expect(canOffer(state, seat)).toBe(false);
    // A deal that would pass from this seat, so only the moment is wrong.
    const offer = seat === BUBLIK ? propose(PERSON, side([FORA])) : SWAP;
    expect(() => act(state, seat, offer)).toThrow(IllegalAction);
  });

  const built = mine();
  built.deeds[FOXTROT] = { owner: PERSON, floors: 1 };
  it.each<[string, Action, GameState?]>([
    ['no deed in the deal', propose(BUBLIK, side([], 100_000))],
    ['a deed named twice', propose(BUBLIK, side(), side([ROZETKA, ROZETKA]))],
    ['a deed of somebody else', propose(BUBLIK, side([ROZETKA]))],
    ['a street of a district with a floor on another place', propose(BUBLIK, side([COMFY])), built],
    ['cash that is no multiple of 100 000', propose(BUBLIK, side([ATB], 150_000))],
    ['cash above what the seat has', propose(BUBLIK, side([ATB], 15_100_000))],
    ['a bankrupt seat', propose(3, side([ATB])), mine({ seats: { 3: { bankrupt: true, cash: 0 } } })],
    ['itself', propose(PERSON, side([ATB]))],
  ])('is refused: %s', (_name, action, state = mine()) => {
    expect(() => act(state, PERSON, action)).toThrow(IllegalAction);
  });

  const ok = { deeds: [ATB], cash: 0 };
  const hostile = { toString: 1 };
  it.each<[string, Record<string, unknown>]>([
    ['nothing but its type', {}],
    ['no give', { to: BUBLIK, take: ok }],
    ['a take that is null', { to: BUBLIK, give: ok, take: null }],
    ['deeds that are no list', { to: BUBLIK, give: { deeds: '19', cash: 0 }, take: ok }],
    ['a deed sent as text', { to: BUBLIK, give: { deeds: ['19'], cash: 0 }, take: { deeds: [], cash: 0 } }],
    ['a deed that cannot be read', { to: BUBLIK, give: { deeds: [hostile, 19], cash: 0 }, take: ok }],
    ['a seat that cannot be read', { to: hostile, give: ok, take: { deeds: [], cash: 0 } }],
    ['no cash', { to: BUBLIK, give: { deeds: [ATB] }, take: { deeds: [], cash: 0 } }],
    ['cash that cannot be read', { to: BUBLIK, give: { deeds: [ATB], cash: hostile }, take: { deeds: [], cash: 0 } }],
  ])('takes %s from a browser for an illegal action', (_name, sent) => {
    expect(() => act(mine(), PERSON, { type: 'proposeTrade', ...sent } as Action)).toThrow(IllegalAction);
  });

  it('keeps only the fields of a deal, its deeds ascending', () => {
    const sent = { deeds: [COMFY, FOXTROT], cash: 0, note: 'x' };
    const { state } = act(mine(), PERSON, { ...propose(BUBLIK, sent), note: 'x' } as unknown as Action);
    expect(state.trade).toStrictEqual(deal(PERSON, BUBLIK, side([FOXTROT, COMFY]), side()));
    expect(sent.deeds).toEqual([COMFY, FOXTROT]);
  });
});

describe('an open offer', () => {
  const before = mine();
  const open = act(before, PERSON, SWAP).state;

  it('leaves the asked seat two answers and nothing else to anybody', () => {
    expect(legalActions(open, BUBLIK)).toEqual([{ type: 'acceptTrade' }, { type: 'declineTrade' }]);
    for (const seat of [GRECHKA, PERSON, 3] as const) {
      expect(legalActions(open, seat)).toEqual([]);
      for (const type of ['acceptTrade', 'declineTrade', 'roll'] as const) {
        expect(() => act(open, seat, { type })).toThrow(IllegalAction);
      }
    }
    const others: Action[] = [
      { type: 'roll' },
      { type: 'payFine' },
      { type: 'wait' },
      { type: 'buy' },
      { type: 'decline' },
      { type: 'bid' },
      { type: 'pass' },
      { type: 'build', space: FORA },
      { type: 'endTurn' },
      propose(PERSON, side([ROZETKA])),
    ];
    for (const action of others) expect(() => act(open, BUBLIK, action)).toThrow(IllegalAction);
  });

  it('moves the deeds and the cash when accepted, and no money in or out of the table', () => {
    const { state, events } = act(open, BUBLIK, { type: 'acceptTrade' });
    expect(events).toEqual([{ type: 'tradeAccepted', trade: open.trade }]);
    expect(state.deeds).toEqual({
      ...before.deeds,
      [ATB]: { owner: BUBLIK, floors: 0 },
      [ROZETKA]: { owner: PERSON, floors: 0 },
    });
    expect(state.seats.map((seat) => seat.cash)).toEqual([15_000_000, 13_000_000, 12_000_000, 15_000_000]);
    expect({ ...state, deeds: open.deeds, seats: open.seats }).toEqual({ ...open, trade: null });
    expect(legalActions(state, PERSON)).toEqual([{ type: 'roll' }]);
  });

  it('changes nothing but itself when declined, and the seat in turn then rolls', () => {
    const { state, events } = act(open, BUBLIK, { type: 'declineTrade' });
    expect(events).toEqual([{ type: 'tradeDeclined', trade: open.trade }]);
    expect(state).toEqual({ ...open, trade: null });
    expect(act(state, PERSON, { type: 'roll' }).events[0]).toEqual({ type: 'rolled', seat: PERSON, dice: [1, 2] });
  });
});

describe('a bot and the stand-in', () => {
  // Бублик in turn lacks АТБ for Продукти; `holder` has it.
  const turn = (holder: SeatId, lastOffer: number | null = null, owns: Change['owns'] = {}): GameState =>
    table({
      turn: BUBLIK,
      round: 10,
      seats: { [BUBLIK]: { cash: 10_000_000, lastOffer } },
      owns: { [FORA]: BUBLIK, [SILPO]: BUBLIK, [ATB]: holder, ...owns },
    });
  const offer = propose(PERSON, side([], 4_200_000), side([ATB]));
  const think = (state: GameState) => botAction(state, chance(1, 1));

  it('offers before the roll, and again only 4 rounds later', () => {
    expect(think(turn(PERSON))).toEqual(offer);
    expect(think(turn(PERSON, 6))).toEqual(offer);
    expect(think(turn(PERSON, 7))).toEqual({ type: 'roll' });
  });

  it('accepts exactly what tradeAnswer accepts', () => {
    const asked = (cash: number) =>
      think(
        act(
          table({
            turn: PERSON,
            round: 10,
            seats: { [BUBLIK]: { cash: 10_000_000 } },
            owns: { [FOXTROT]: PERSON, [COMFY]: PERSON, [ROZETKA]: BUBLIK },
          }),
          PERSON,
          propose(BUBLIK, side([], cash), side([ROZETKA])),
        ).state,
      ).type;
    expect(asked(10_600_000)).toBe('acceptTrade');
    expect(asked(10_500_000)).toBe('declineTrade');
    expect(asked(5_000_000)).toBe('declineTrade');
  });

  it('never offers for a person who is away', () => {
    const away = table({ turn: PERSON, round: 10, owns: { [FORA]: PERSON, [SILPO]: PERSON, [ATB]: BUBLIK } });
    expect(think(away)).toEqual({ type: 'roll' });
  });

  it('declines every offer for a person who is away, a gift too', () => {
    // Бублик hands over Rozetka and all its cash for nothing.
    const gift = act(mine({ turn: BUBLIK }), BUBLIK, propose(PERSON, side([ROZETKA], 10_000_000))).state;
    expect(tradeAnswer(gift, gift.trade as Trade).accept).toBe(true);
    expect(think(gift)).toEqual({ type: 'declineTrade' });
  });

  it('is waited for when asked and present, and then rolls in the same turn', () => {
    const stopped = runBots(turn(PERSON), () => chance(1, 2), []);
    expect(stopped.events.map((event) => event.type)).toEqual(['tradeProposed']);
    expect(actor(stopped.state)).toBe(PERSON);
    const declined = act(stopped.state, PERSON, { type: 'declineTrade' }).state;
    expect(think(declined)).toEqual({ type: 'roll' });
    expect(runBots(declined, () => chance(1, 2), []).events[0]).toEqual({ type: 'rolled', seat: BUBLIK, dice: [1, 2] });
  });

  it('is answered for by the stand-in when away, and the turn goes on', () => {
    const { events } = runBots(turn(PERSON), () => chance(1, 2), [PERSON]);
    expect(events.slice(0, 3).map((event) => event.type)).toEqual(['tradeProposed', 'tradeDeclined', 'rolled']);
  });

  it('swaps with a bot and goes on to roll', () => {
    const state = turn(GRECHKA, null, { [ROZETKA]: BUBLIK, [FOXTROT]: GRECHKA, [COMFY]: GRECHKA });
    const { events } = runBots(state, () => chance(1, 2), []);
    expect(events.slice(0, 3).map((event) => event.type)).toEqual(['tradeProposed', 'tradeAccepted', 'rolled']);
  });
});
