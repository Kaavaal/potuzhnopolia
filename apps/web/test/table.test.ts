// The pure parts of the table: the main button with every label, the marks and rows of the standings, the facts of a
// place card and the rows of the result.
import type { GameState, SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { resultRows } from '../src/finale/result.js';
import { bare, money } from '../src/i18n/money.js';
import { cardFacts } from '../src/table/card.js';
import { clock, mainButton, type Playback } from '../src/table/mainButton.js';
import { markOf, standingRows } from '../src/table/standings.js';
import { zoomOf } from '../src/table/zoom.js';
import { recording } from './helpers/room.js';

const ME = recording.yourSeat;
const still: Playback = { playing: false, ready: true };
const playing: Playback = { playing: true, ready: true };

// The start of the recorded game: bots in seats 0, 1 and 3, a person in seat 2.
function state(change: (draft: GameState) => void = () => {}): GameState {
  const draft = structuredClone(recording.start);
  draft.turn = ME;
  change(draft);
  return draft;
}
const seat = (draft: GameState, id: SeatId) => draft.seats[id] as GameState['seats'][number];
const friend = (draft: GameState) => {
  Object.assign(seat(draft, 0), { kind: 'human', bot: null, name: 'Ігор' });
  draft.turn = 0;
};

const label = (shown: GameState, playback = still) => mainButton(shown, ME, playback)?.label;

describe('the main button', () => {
  it('throws the dice on the own turn and sends the action', () => {
    expect(mainButton(state(), ME, still)).toEqual({
      kind: 'move',
      label: 'Кинути кубики',
      action: { type: 'roll' },
      off: false,
      seat: ME,
    });
  });

  it('is off while the line is down or an action is on its way', () => {
    expect(mainButton(state(), ME, { playing: false, ready: false })?.off).toBe(true);
  });

  it('is off while the own throw is being shown', () => {
    expect(mainButton(state(), ME, playing)).toMatchObject({ label: 'Кинути кубики', off: true });
  });

  it('pays the fine from the pound, or waits when the cash is short', () => {
    const jailed = state((draft) => {
      seat(draft, ME).inJail = true;
    });
    expect(mainButton(jailed, ME, still)).toMatchObject({
      label: `Сплатити ${money(600_000)} і кинути`,
      action: { type: 'payFine' },
    });
    seat(jailed, ME).cash = 500_000;
    expect(mainButton(jailed, ME, still)).toMatchObject({ label: 'Перечекати хід', action: { type: 'wait' } });
  });

  it('ends the turn where floors can be built', () => {
    const build = state((draft) => {
      draft.phase = 'build';
    });
    expect(mainButton(build, ME, still)).toMatchObject({ label: 'Завершити хід', action: { type: 'endTurn' } });
  });

  it('is not there while a window asks', () => {
    const buy = state((draft) => {
      draft.phase = 'buy';
    });
    expect(mainButton(buy, ME, still)).toBeNull();
    const auction = state((draft) => {
      draft.phase = 'auction';
      draft.auction = { space: 1, price: 0, leader: null, seat: ME, in: [ME, 0] };
    });
    expect(mainButton(auction, ME, still)).toBeNull();
    const offer = state((draft) => {
      draft.turn = 0;
      draft.trade = { from: 0, to: ME, give: { deeds: [], cash: 0 }, take: { deeds: [], cash: 0 } };
    });
    expect(mainButton(offer, ME, still)).toBeNull();
  });

  it('goes to the own turn while bots play, also while they bid', () => {
    const bots = state((draft) => {
      draft.turn = 0;
    });
    expect(mainButton(bots, ME, playing)).toEqual({ kind: 'skip', label: 'До мого ходу', off: false, seat: ME });
    expect(mainButton(bots, ME, still)?.off).toBe(true);
    const bidding = state((draft) => {
      draft.phase = 'auction';
      draft.auction = { space: 1, price: 0, leader: null, seat: 1, in: [ME, 1] };
    });
    expect(label(bidding)).toBe('До мого ходу');
    // The person has won a place in a bot's turn and the result is read.
    bidding.turn = 0;
    bidding.auction = { space: 1, price: 300_000, leader: ME, seat: ME, in: [ME] };
    expect(label(bidding, playing)).toBe('До мого ходу');
  });

  it('says whose turn a friend has, and whose time stands on it', () => {
    expect(mainButton(state(friend), ME, still)).toEqual({ kind: 'friend', label: 'Ходить Ігор', off: true, seat: 0 });
    expect(mainButton(state(), ME, still)?.seat).toBe(ME);
    expect([45, 69, 5, 0].map(clock)).toEqual(['0:45', '1:09', '0:05', '0:00']);
  });

  it('leads a bankrupt person past the bots, for no turn of theirs will come', () => {
    const watching = state((draft) => {
      draft.turn = 0;
      seat(draft, ME).bankrupt = true;
    });
    expect(mainButton(watching, ME, playing)).toMatchObject({ kind: 'skip', label: 'Пропустити', off: false });
  });

  it('says whose turn it is while the own answer to an offer is being shown', () => {
    const answered = (change: (draft: GameState) => void) =>
      state((draft) => {
        change(draft);
        draft.trade = { from: 0, to: ME, give: { deeds: [], cash: 0 }, take: { deeds: [], cash: 0 } };
      });
    const ofBot = answered((draft) => {
      draft.turn = 0;
    });
    expect(mainButton(ofBot, ME, playing)).toEqual({ kind: 'skip', label: 'До мого ходу', off: false, seat: ME });
    // The time on it is the friend's, not the person's own.
    const ofFriend = { kind: 'friend', label: 'Ходить Ігор', off: true, seat: 0 };
    expect(mainButton(answered(friend), ME, playing)).toEqual(ofFriend);
  });

  it('waits for the answer to the own offer', () => {
    const offered = state((draft) => {
      draft.trade = { from: ME, to: 0, give: { deeds: [], cash: 0 }, take: { deeds: [], cash: 0 } };
    });
    // The time on it is of who has to answer.
    expect(mainButton(offered, ME, still)).toMatchObject({ label: 'Чекаємо на відповідь', seat: 0 });
  });

  it('goes on when playback waits after a bot', () => {
    expect(mainButton(state(), ME, { ...still, waits: true })).toEqual({ kind: 'next', label: 'Далі', off: false });
  });

  it('plays again after the end, but only when the end has been shown', () => {
    expect(mainButton(recording.end, ME, still)).toMatchObject({ kind: 'again', label: 'Зіграти ще раз' });
    expect(mainButton(recording.end, ME, playing)?.kind).not.toBe('again');
  });

  it('is not there for a viewer nor before the game', () => {
    expect(mainButton(state(), null, still)).toBeNull();
    expect(mainButton(null, ME, still)).toBeNull();
  });
});

describe('the standings', () => {
  const here = { online: true, away: false };

  it('mark the seat in turn, the pound, a person who is away and a bankrupt one', () => {
    const marked = state((draft) => {
      seat(draft, 0).inJail = true;
      seat(draft, 1).bankrupt = true;
      seat(draft, 3).inJail = true;
      draft.turn = 3;
    });
    expect([0, 1, 2, 3].map((id) => markOf(marked, id as SeatId, { ...here, away: id === 2 }))).toEqual([
      'jail',
      'bankrupt',
      'away',
      'turn',
    ]);
    expect(markOf(recording.end, recording.end.turn, here)).not.toBe('turn');
  });

  it('mark a friend whose line is lost until a bot plays for them, and nobody after the end', () => {
    const gone = { online: false, away: false };
    expect(markOf(state(), 0, gone)).toBe('offline');
    expect(markOf(state(), 0, { ...gone, away: true })).toBe('away');
    expect(markOf(recording.end, 0, gone)).toBeNull();
  });

  it('give equal worth one number and no crown', () => {
    const rows = standingRows(state());
    expect(rows.map((row) => [row.place, row.leads])).toEqual([1, 1, 1, 1].map((place) => [place, false]));
  });

  it('keep the order of the engine, with places, districts and the gap', () => {
    const rows = standingRows(
      state((draft) => {
        draft.deeds = { 1: { owner: ME, floors: 0 }, 3: { owner: ME, floors: 0 }, 5: { owner: ME, floors: 0 } };
      }),
    );
    expect(rows[0]).toMatchObject({ seat: ME, place: 1, leads: true, places: 3, stars: 1, gap: 3_400_000 });
    expect(rows[0]?.groups.map((group) => [group.key, group.spaces, group.whole])).toEqual([
      ['0', [1, 3], true],
      ['transport', [5], false],
    ]);
    expect(rows[1]).toMatchObject({ place: 2, gap: 3_400_000, stars: 0 });
  });
});

describe('a place card', () => {
  const held = (deeds: GameState['deeds']) => state((draft) => Object.assign(draft, { deeds }));

  it('says the rent after the purchase, doubled when it closes the district', () => {
    const first = cardFacts(state(), 1, ME);
    expect(first).toMatchObject({ held: 1, free: 2, cashLeft: 15_000_000 - 600_000, owner: ME });
    expect(first.rent).toBe(20_000);
    const last = cardFacts(held({ 3: { owner: ME, floors: 0 } }), 1, ME);
    expect(last).toMatchObject({ held: 2, rent: 40_000 });
  });

  it('says the list rent of a free place and the rent paid now of an owned one', () => {
    expect(cardFacts(state(), 1, null)).toMatchObject({ owner: null, held: 0, cashLeft: null, rent: 20_000 });
    // The row of space 1 in rules.md section 9.
    const rents = [100_000, 280_000, 640_000, 800_000, 1_000_000];
    for (const [i, rent] of rents.entries()) {
      const floors = i + 1;
      const card = cardFacts(held({ 1: { owner: 0, floors }, 3: { owner: 0, floors } }), 1, null);
      expect(card.rent).toBe(rent);
      expect(card.steps).toEqual(rents.map((sum, n) => ({ count: n + 1, rent: sum, now: n === i })));
    }
    expect(cardFacts(held({ 1: { owner: 0, floors: 0 } }), 1, null).steps.some((step) => step.now)).toBe(false);
  });

  it('counts the places of one owner for transport and connection', () => {
    const two = held({ 5: { owner: 1, floors: 0 }, 15: { owner: 1, floors: 0 } });
    expect(cardFacts(two, 5, null)).toMatchObject({ held: 2, rent: 500_000, holders: [{ seat: 1, count: 2 }] });
    expect(cardFacts(two, 5, null).steps.map((step) => step.now)).toEqual([false, true, false, false]);
    expect(cardFacts(held({ 12: { owner: 1, floors: 0 } }), 12, null)).toMatchObject({ rent: 40_000 });
  });

  it('has no group for a space that cannot be owned', () => {
    expect(cardFacts(state(), 0, null)).toMatchObject({ group: null, steps: [], holders: [], free: 0 });
  });
});

describe('the result', () => {
  it('splits net worth into cash, places and floors and keeps the order', () => {
    const ended = state((draft) => {
      draft.status = 'finished';
      for (const [id, cash] of [1_000_000, 2_000_000, 3_000_000, 4_000_000].entries())
        seat(draft, id as SeatId).cash = cash;
      draft.deeds = {
        1: { owner: 0, floors: 2 },
        3: { owner: 0, floors: 1 },
        5: { owner: 0, floors: 0 },
        39: { owner: 1, floors: 5 },
        12: { owner: 3, floors: 0 },
      };
    });
    // Prices and floor costs of rules.md section 9: 600 + 800 + 2 000 and 3 x 500; 4 200 and 5 x 2 000; 1 500.
    expect(resultRows(ended)).toMatchObject([
      { seat: 1, place: 1, netWorth: 16_200_000, cash: 2_000_000, places: 4_200_000, floors: 10_000_000 },
      { seat: 0, place: 2, netWorth: 5_900_000, cash: 1_000_000, places: 3_400_000, floors: 1_500_000 },
      { seat: 3, place: 3, netWorth: 5_500_000, cash: 4_000_000, places: 1_500_000, floors: 0 },
      { seat: 2, place: 4, netWorth: 3_000_000, cash: 3_000_000, places: 0, floors: 0 },
    ]);
  });

  it('shows equal places only when both net worth and cash are equal', () => {
    const tied = state((draft) => {
      draft.status = 'finished';
    });
    expect(resultRows(tied).map((row) => row.place)).toEqual([1, 1, 1, 1]);
    seat(tied, 3).cash -= 600_000;
    tied.deeds = { 1: { owner: 3, floors: 0 } };
    // Seat 3 has the same net worth and less cash: it is fourth, the other three still share the first place.
    expect(resultRows(tied).map((row) => row.place)).toEqual([1, 1, 1, 4]);
  });
});

it('writes a sum without the sign where a heading has it', () => {
  expect(bare(22_800_000)).toBe('22,8\u00a0млн');
  expect(bare(600_000)).toBe('600\u00a0тис');
});

it('grows the page only in a landscape window larger than 1600x900, up to 1.35 times', () => {
  expect(zoomOf(1440, 900)).toBe(1);
  expect(zoomOf(1920, 1080)).toBeCloseTo(1.2);
  expect(zoomOf(2560, 1440)).toBe(1.35);
  expect(zoomOf(1800, 2400)).toBe(1);
  // Nearly square: the page is laid out as in portrait.
  expect(zoomOf(1700, 1600)).toBe(1);
});
