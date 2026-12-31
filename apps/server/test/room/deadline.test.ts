// The table of docs/protocol.md section 5, row by row.
import { createGame, type GameState, type SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { botTurns, deadline, standIns } from '../../src/room/deadline.js';
import { seatTable } from '../../src/room/seating.js';

const NOW = 1_000_000;
// People in seats 0, 2 and 3, a bot in seat 1; seat 0 decides.
const people = [
  { seat: 0, name: 'Оля', piece: 'varenyk' },
  { seat: 2, name: 'Іван', piece: 'melon' },
  { seat: 3, name: 'Леся', piece: 'mug' },
] as const;
const game = (change: Partial<GameState> = {}): GameState => ({
  ...createGame({ mode: 'long', deal: null, seats: seatTable(people, () => 0) }),
  ...change,
});
const bankrupt = (...gone: SeatId[]) => {
  const state = game();
  return { ...state, seats: state.seats.map((seat) => ({ ...seat, bankrupt: gone.includes(seat.id) })) } as GameState;
};
const auction = (seat: SeatId) => ({
  phase: 'auction' as const,
  auction: { space: 1, price: 0, leader: null, seat, in: [0, 1, 2, 3] as SeatId[] },
});

// The seconds the room waits.
function waits(
  state: GameState,
  online: SeatId[],
  { away = [], turns = 0 }: { away?: SeatId[]; turns?: number } = {},
  seconds?: Parameters<typeof deadline>[3],
) {
  const at = deadline(state, { online: new Set(online), away }, { now: NOW, turns, running: null }, seconds);
  return at === null ? null : (at - NOW) / 1000;
}

describe('when there is a deadline', () => {
  it.each([
    ['another person is present', [0, 2], [], 45],
    ['the actor has lost the line', [2], [], 45],
    ['nobody else is online', [0], [], null],
    ['nobody at all is online', [], [], null],
    ['the only other one online is away', [0, 2], [2], null],
    ['one of the others is present', [0, 2, 3], [2], 45],
    ['the actor is away', [0, 2], [0], null],
  ] as const)('%s', (_, online, away, seconds) => {
    expect(waits(game(), [...online], { away: [...away] })).toBe(seconds);
  });

  it('a bankrupt person who watches is not another one present', () => {
    const state = bankrupt(2);
    expect(waits(state, [0, 2])).toBeNull();
    expect(waits(state, [2])).toBeNull();
    expect(waits(state, [0, 2, 3])).toBe(45);
  });

  it('never for a bot, nor in a finished game', () => {
    expect(waits(game({ turn: 1 }), [0, 2])).toBeNull();
    expect(waits(game({ status: 'finished' }), [0, 2])).toBeNull();
  });

  it('for the one who is asked, not the one in turn', () => {
    expect(waits(game(auction(2)), [2])).toBeNull();
    expect(waits(game(auction(2)), [0])).toBe(20);
    const side = { deeds: [], cash: 0 };
    const trade = { from: 0, to: 2, give: side, take: side } as const;
    expect(waits(game({ trade }), [2])).toBeNull();
    expect(waits(game({ trade }), [0])).toBe(45);
  });
});

describe('how long', () => {
  it.each([
    [0, 45, 20],
    [1, 53, 28],
    [3, 69, 44],
    [7, 69, 44],
  ])('after %i turns of bots', (turns, decision, bid) => {
    expect(waits(game(), [0, 2], { turns })).toBe(decision);
    expect(waits(game(auction(0)), [0, 2], { turns })).toBe(bid);
  });

  it('counts the turns bots have started, not those of people', () => {
    const started = (seat: SeatId) => ({ type: 'turnStarted' as const, seat, round: 2 });
    const passed = { type: 'bidAsked' as const, seat: 1 as const };
    expect(botTurns(game(), [started(1), passed, started(2), started(1), started(3)])).toBe(2);
  });

  it('takes the times it is given', () => {
    expect(waits(game(), [0, 2], { turns: 2 }, { decision: 1, bid: 2, watch: 0.5, report: 0 })).toBe(2);
  });

  it('keeps the deadline a decision already has, while there is one', () => {
    const at = (online: SeatId[]) =>
      deadline(game(), { online: new Set(online), away: [] }, { now: NOW, turns: 0, running: NOW + 7 });
    expect(at([0, 2])).toBe(NOW + 7);
    expect(at([0])).toBeNull();
  });
});

describe('the stand-in', () => {
  it('plays for those who are away while another person is present', () => {
    expect(standIns(game(), { online: new Set([2]), away: [0, 3] })).toEqual([0, 3]);
    expect(standIns(game(), { online: new Set([0, 2]), away: [0] })).toEqual([0]);
    expect(standIns(game(), { online: new Set([0]), away: [0] })).toEqual([]);
    expect(standIns(game(), { online: new Set(), away: [0] })).toEqual([]);
  });

  it('plays for nobody while only bankrupt people watch', () => {
    expect(standIns(bankrupt(2), { online: new Set([0, 2]), away: [0] })).toEqual([]);
    expect(standIns(bankrupt(2), { online: new Set([2]), away: [0, 3] })).toEqual([]);
    expect(standIns(bankrupt(2), { online: new Set([2, 3]), away: [0] })).toEqual([0]);
  });
});
