import { BOARD, createGame, type Deed, type GameState, SALARY, type SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { money } from '../src/i18n/money.js';
import { linesOf, tagOf } from '../src/over/tag.js';

const at = (id: string) => BOARD.findIndex((space) => space.id === id);

function state(deeds: [string, SeatId, number?][] = []): GameState {
  const seat = { kind: 'bot', bot: 'steady', name: 'Бублик', piece: 'mug' } as const;
  return {
    ...createGame({ mode: 'long', deal: null, seats: [seat, seat, seat, seat] }),
    deeds: Object.fromEntries(deeds.map(([id, owner, floors = 0]): [number, Deed] => [at(id), { owner, floors }])),
  };
}

const short = (text: string) => text.replaceAll(' ', '\u00a0');

describe('the words of a space', () => {
  it('stand on two lines in a row and on one at the sides', () => {
    expect(linesOf(at('lviv'))).toEqual(['Львівські', 'круасани']);
    expect(linesOf(at('nova'))).toEqual(['Нова пошта']);
    expect(linesOf(at('uz'))).toEqual(['Залізниця']);
  });

  it('show the price of a free place, the fee of a tax and the salary of the start', () => {
    expect(tagOf(state(), at('kulynychi'))).toEqual({ sum: short('600 тис ₴') });
    expect(tagOf(state(), at('komunalka'))).toEqual({ sum: `−${money(1_500_000)}` });
    expect(tagOf(state(), at('start'))).toEqual({ sum: `+${money(SALARY)}`, pay: true });
    expect(tagOf(state(), at('parking'))).toBeNull();
  });

  it('show the rent paid now on an owned place, with its floors and the whole district', () => {
    expect(tagOf(state([['kulynychi', 2]]), at('kulynychi'))).toEqual({ sum: short('20 тис ₴'), owner: 2 });
    const whole = state([
      ['kulynychi', 2],
      ['avrora', 2],
    ]);
    expect(tagOf(whole, at('kulynychi'))).toEqual({ sum: short('40 тис ₴'), owner: 2, whole: true });
    const built = state([
      ['kulynychi', 2, 1],
      ['avrora', 2],
    ]);
    expect(tagOf(built, at('kulynychi'))).toEqual({ sum: short('100 тис ₴'), owner: 2, whole: true });
  });

  it('show the rule of a connection place, by the number held', () => {
    expect(tagOf(state([['kyivstar', 1]]), at('kyivstar'))).toEqual({ sum: short('40 тис ×'), owner: 1, die: true });
    const both = state([
      ['kyivstar', 1],
      ['yasno', 1],
    ]);
    expect(tagOf(both, at('yasno'))?.sum).toBe(short('100 тис ×'));
  });
});
