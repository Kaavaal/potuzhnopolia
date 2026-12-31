// The same model in the short game, in a file of its own so that the two thousands run at the same time.
import { describe, expect, it } from 'vitest';
import { thousand } from './simulation.js';

describe('seeded games', () => {
  it('of the short game stay inside its bounds too', () => {
    const { bankrupt } = thousand('short');
    // rules.md section 13, the short game
    expect(bankrupt, 'games with a bankruptcy').toBeGreaterThanOrEqual(440);
    expect(bankrupt, 'games with a bankruptcy').toBeLessThanOrEqual(640);
  }, 30_000);
});
