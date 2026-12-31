// A game saved in the middle, during an auction, by the engine of the rules version SAVED_BY. A room keeps such a
// state between releases (ADR-0002), so today's engine must still take it up and finish it.
// Red here? Saved games break: give the change a new RULES_VERSION and upgrade this state, never make a new fixture.
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  actor,
  apply,
  BOT_RESERVE,
  botAction,
  evolve,
  type GameState,
  type Piece,
  ROUND_LIMIT,
  RULES_VERSION,
  type Seat,
} from '../src/index.js';
import fixture from './fixtures/saved-v1.json' with { type: 'json' };
import { seeded } from './seeded.js';
import { chances } from './table.js';

// A state as JSON gives it: words and numbers lose their exact values, tuples their length.
type AsJson<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends unknown[]
      ? AsJson<T[number]>[]
      : T extends object
        ? { [K in keyof T]: AsJson<T[K]> }
        : T;
// `pnpm typecheck` fails here when GameState gets a required field that the saved game has not.
// The long name is the message: tsc prints it in the error.
type OldSaveSoRaise_RULES_VERSION<T> = { [K in keyof T]: AsJson<T[K]> };
const saved: OldSaveSoRaise_RULES_VERSION<GameState> = fixture;

// The RULES_VERSION of the engine that wrote the fixture.
const SAVED_BY = 1;

const KINDS: Seat['kind'][] = ['human', 'bot'];
const PIECES: Piece[] = ['varenyk', 'melon', 'mug', 'corn'];

describe('a saved game (red: raise RULES_VERSION and upgrade it, never remake the fixture)', () => {
  it('is of the rules version of the engine', () => {
    // A room stores the version beside the state: after a bump, upgrade the saved state here as the room will.
    expect(RULES_VERSION).toBe(SAVED_BY);
  });

  it('has only words that the engine still knows', () => {
    expect(Object.keys(ROUND_LIMIT)).toContain(saved.mode);
    for (const seat of saved.seats) {
      expect(KINDS).toContain(seat.kind);
      expect(Object.keys(BOT_RESERVE)).toContain(seat.bot);
      expect(PIECES).toContain(seat.piece);
    }
  });

  it('is played to the end', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const chance = chances(seeded(seed));
      let state = saved as GameState;
      for (let actions = 0; state.status === 'active'; actions++) {
        expect(actions, 'the game ends').toBeLessThan(2000);
        const next = chance();
        const step = apply(state, actor(state), botAction(state, next), next);
        const folded = step.events.reduce(evolve, state);
        expect(isDeepStrictEqual(folded, step.state), 'the state is the fold of its events').toBe(true);
        state = folded;
        const whole = state.seats.every((seat) => Number.isInteger(seat.cash) && seat.cash >= 0);
        expect(whole, 'cash is whole and not negative').toBe(true);
      }
      expect(state.result?.standings.map((row) => row.place)).toEqual([1, 2, 3, 4]);
    }
  });
});
