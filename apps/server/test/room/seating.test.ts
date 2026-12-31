import { CARDS } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { chances, source } from '../../src/room/chance.js';
import { BOT_NAMES, seatTable } from '../../src/room/seating.js';

describe('seating', () => {
  it('gives the bots names and pieces no person has, without regard to case', () => {
    // Always the first name that is left.
    const seats = seatTable([{ seat: 2, name: 'КОПІЙКА', piece: 'melon' }], () => 0);
    expect(seats.map((seat) => (seat.kind === 'bot' ? seat.bot : 'human'))).toEqual([
      'cautious',
      'steady',
      'human',
      'bold',
    ]);
    expect(seats.map((seat) => seat.name)).toEqual(['Гречка', 'Бублик', 'КОПІЙКА', 'Перчик']);
    expect(seats.map((seat) => seat.piece)).toEqual(['varenyk', 'mug', 'melon', 'corn']);
  });

  it('draws every name of a profile', () => {
    const last = seatTable([{ seat: 0, name: 'Оля', piece: 'corn' }], () => 0.999);
    expect(last.slice(1).map((seat) => seat.name)).toEqual(
      [BOT_NAMES.cautious, BOT_NAMES.steady, BOT_NAMES.bold].map((names) => names.at(-1)),
    );
  });
});

describe('chance', () => {
  const draw = (version: number, seed?: string) => {
    const each = chances(seed)(version);
    return Array.from({ length: 20 }, () => each.next());
  };

  it('with a seed depends on the seed, the version and the decision only', () => {
    expect(draw(7, 'a')).toEqual(draw(7, 'a'));
    expect(draw(7, 'a')).not.toEqual(draw(8, 'a'));
    expect(draw(7, 'a')).not.toEqual(draw(7, 'b'));
    // A decision is the same however much was drawn before it.
    const one = chances('a')(7);
    one.random();
    expect(one.next()).toEqual(draw(7, 'a')[0]);
  });

  it('covers the whole range and no more', () => {
    let step = 0;
    const each = source(() => (step++ % 1000) / 1000);
    const seen = Array.from({ length: 2000 }, () => each.next());
    const values = (pick: (chance: (typeof seen)[number]) => number | string) => new Set(seen.map(pick));
    expect(values((chance) => chance.dice[0])).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect(values((chance) => chance.card)).toEqual(new Set(CARDS.map((card) => card.id)));
    expect([...values((chance) => chance.nerve)].sort()).toEqual(Array.from({ length: 16 }, (_, i) => 85 + i).sort());
    for (const chance of draw(0)) expect([1, 2, 3, 4, 5, 6]).toContain(chance.dice[1]);
  });
});
