// Seeded games at tables the model does not reach: poor seats, and people among the bots.
import { describe, expect, it } from 'vitest';
import { actor, apply, createGame, legalActions, runBots, type SeatSetup } from '../src/index.js';
import { seeded } from './seeded.js';
import { type Count, followed, frozen, must, play } from './simulation.js';
import { BOTS, chances } from './table.js';

describe('seeded games', () => {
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
  }, 30_000);

  const person: SeatSetup = { kind: 'human', name: 'Оля', piece: 'corn' };
  const bot = (i: number) => BOTS[i] as SeatSetup;

  it.each([
    ['one person in seat 2', [bot(0), bot(1), person, bot(2)]],
    ['people in seats 1 and 3', [bot(0), person, bot(1), person]],
  ])(
    'with %s finish too, offers made, taken and refused',
    (_name, setup) => {
      const count: Count = new Map();
      for (let seed = 0; seed < 100; seed++) play(seed, setup, count);
      for (const happened of ['tradeProposed', 'tradeAccepted', 'tradeDeclined']) {
        expect(count.get(happened), happened).toBeGreaterThan(0);
      }
    },
    30_000,
  );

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
