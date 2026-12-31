// 1000 games of the model in the long game, with the invariants of rules.md section 12 and the bounds of section 13.
import { describe, expect, it } from 'vitest';
import { thousand } from './simulation.js';
import { CARD_IDS } from './table.js';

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
});
