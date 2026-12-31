import { evolve } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { print, record } from './helpers/record.js';

const game = record(197);

describe('the recorded game', () => {
  it('is the one of the engine', async () => {
    await expect(print(game)).toMatchFileSnapshot('./fixtures/game.json');
  });

  it('is a whole game whose batches join', () => {
    let version = 0;
    let state = game.start;
    for (const batch of game.batches) {
      expect([batch.from, batch.version]).toEqual([version, version + batch.events.length]);
      version = batch.version;
      state = batch.events.reduce(evolve, state);
    }
    expect(state).toEqual(game.end);
    expect(state.status).toBe('finished');
  });

  it('shows every event that a full game brings by now, a sale of the person among them', () => {
    const events = game.batches.flatMap((batch) => batch.events);
    expect(new Set(events.map((event) => event.type))).toEqual(
      new Set([
        'rolled',
        'moved',
        'salaryPaid',
        'purchaseOffered',
        'purchaseDeclined',
        'cannotAfford',
        'auctionStarted',
        'bidAsked',
        'bidPlaced',
        'bidPassed',
        'auctionWon',
        'cardDrawn',
        'cardCollected',
        'cardPaid',
        'sentToJail',
        'finePaid',
        'jailWaited',
        'deedBought',
        'rentPaid',
        'taxPaid',
        'deedSold',
        'buildStarted',
        'floorBuilt',
        'floorSold',
        'tradeProposed',
        'tradeDeclined',
        'turnStarted',
        'gameFinished',
      ]),
    );
    expect(events.some((event) => event.type === 'deedSold' && event.seat === game.yourSeat)).toBe(true);
  });
});
