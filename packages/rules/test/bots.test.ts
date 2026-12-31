// rules.md section 11: the purchase, the roll, the stand-in and runBots.
import { describe, expect, it } from 'vitest';
import { actor, botAction, type GameState, runBots, type SeatId, type SeatSetup } from '../src/index.js';
import { BOTS, chance, game } from './table.js';

const CAUTIOUS: SeatId = 0;
const STEADY: SeatId = 1;
const BOLD: SeatId = 2;
const PERSON: SeatSetup = { kind: 'human', name: 'Оля', piece: 'corn' };

// The seat stands on a bank property and must say buy or decline.
function decides(turn: SeatId, position: number, cash: number, owns: Record<number, SeatId> = {}, setup = BOTS) {
  const state: GameState = { ...game({ turn, seats: { [turn]: { position, cash } }, owns }, setup), phase: 'buy' };
  return botAction(state, chance(1, 1)).type;
}

describe('a bot offered a place', () => {
  // Сільпо, 1 900 000
  it.each([
    [CAUTIOUS, 2_500_000],
    [STEADY, 1_500_000],
    [BOLD, 500_000],
  ])('in seat %i keeps its reserve of %i', (seat, reserve) => {
    expect(decides(seat, 18, 1_900_000 + reserve)).toBe('buy');
    expect(decides(seat, 18, 1_900_000 + reserve - 100_000)).toBe('decline');
  });

  it('buys the last place of its district with all it has', () => {
    expect(decides(CAUTIOUS, 18, 1_900_000, { 16: CAUTIOUS, 19: CAUTIOUS })).toBe('buy');
    // two connection places are not a district
    expect(decides(CAUTIOUS, 28, 1_500_000, { 12: CAUTIOUS })).toBe('decline');
  });

  it('leaves a district another seat stands in, unless it is cautious', () => {
    expect(decides(STEADY, 18, 9_000_000, { 16: BOLD })).toBe('decline');
    expect(decides(BOLD, 18, 9_000_000, { 16: STEADY })).toBe('decline');
    expect(decides(CAUTIOUS, 18, 9_000_000, { 16: BOLD })).toBe('buy');
    expect(decides(STEADY, 18, 9_000_000, { 16: STEADY })).toBe('buy');
  });

  it('buys transport and connection beside another seat', () => {
    expect(decides(STEADY, 15, 9_000_000, { 5: BOLD })).toBe('buy');
    expect(decides(STEADY, 28, 9_000_000, { 12: BOLD })).toBe('buy');
  });

  it('rolls before the dice', () => {
    expect(botAction(game(), chance(1, 1))).toEqual({ type: 'roll' });
  });

  it('plays a person who is away as steady', () => {
    const setup = [PERSON, ...BOTS.slice(1)];
    expect(decides(0, 18, 3_400_000, {}, setup)).toBe('buy');
    expect(decides(0, 18, 3_300_000, {}, setup)).toBe('decline');
    expect(decides(0, 18, 9_000_000, { 16: BOLD }, setup)).toBe('decline');
  });
});

describe('runBots', () => {
  const setup = [BOTS[0], PERSON, BOTS[2], PERSON] as SeatSetup[];
  // every roll is 1+2
  const chances = () => {
    let made = 0;
    const next = () => {
      made++;
      return chance(1, 2);
    };
    return { next, made: () => made };
  };

  it('plays until a person who is present must decide', () => {
    const dice = chances();
    const { state, events } = runBots(game({}, setup), dice.next, []);
    expect(actor(state)).toBe(1);
    expect(events[0]).toEqual({ type: 'rolled', seat: 0, dice: [1, 2] });
    expect(events.at(-1)).toEqual({ type: 'turnStarted', seat: 1, round: 1 });
    // roll and buy, a fresh Chance for each
    expect(dice.made()).toBe(2);
  });

  it('does nothing when that is the case already', () => {
    const state = game({ turn: 1 }, setup);
    expect(runBots(state, chances().next, [])).toEqual({ state, events: [] });
  });

  it('plays a person who is away, up to the next present one', () => {
    const { state } = runBots(game({ turn: 1 }, setup), chances().next, [1]);
    expect(actor(state)).toBe(3);
    expect(state.seats[1]?.position).toBe(3);
  });

  it('plays a game of bots to its end', () => {
    const { state } = runBots(game(), chances().next, []);
    expect(state.status).toBe('finished');
    expect(state.result?.standings).toHaveLength(4);
  });
});
