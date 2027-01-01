import { BOARD, createGame, GROUPS } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { money } from '../src/i18n/money.js';
import { who } from '../src/i18n/names.js';
import { uk } from '../src/i18n/uk.js';

const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('money', () => {
  it.each([
    [600_000, '600 тис ₴'],
    [40_000, '40 тис ₴'],
    [1_000_000, '1 млн ₴'],
    [2_100_000, '2,1 млн ₴'],
    [1_260_000, '1,26 млн ₴'],
    [112_340_000, '112,34 млн ₴'],
    [0, '0 ₴'],
  ])('writes %i short as «%s»', (amount, text) => {
    expect(plain(money(amount))).toBe(text);
  });

  it('writes a sum in full', () => {
    expect(plain(money(2_100_000, true))).toBe('2 100 000 ₴');
  });

  it('never breaks a sum over two lines', () => {
    for (const text of [money(1_260_000), money(600_000), money(2_100_000, true)]) expect(text).not.toContain(' ');
  });
});

describe('texts', () => {
  it('names all 40 spaces and all 10 groups', () => {
    expect(Object.keys(uk.spaces).sort()).toEqual([...new Set(BOARD.map((space) => space.id))].sort());
    expect(Object.keys(uk.groups).sort()).toEqual(GROUPS.map((group) => group.id).sort());
  });

  it.each([
    [1, '1 місце'],
    [2, '2 місця'],
    [5, '5 місць'],
    [11, '11 місць'],
    [21, '21 місце'],
    [24, '24 місця'],
  ])('counts %i as «%s»', (n, text) => {
    expect(uk.places(n)).toBe(text);
  });

  // The person of this browser sits in seat 2; seat 3 is another person.
  const state = createGame({
    mode: 'long',
    deal: null,
    seats: [
      { kind: 'bot', bot: 'steady', name: 'Бублик', piece: 'melon' },
      { kind: 'bot', bot: 'cautious', name: 'Гречка', piece: 'mug' },
      { kind: 'human', name: 'Магнат', piece: 'varenyk' },
      { kind: 'human', name: 'Оля', piece: 'corn' },
    ],
  });
  const [bot, , me, friend] = state.seats.map((seat) => who(seat, 2));

  it('says «ви» for the own seat only', () => {
    if (!bot || !me || !friend) throw new Error('four seats');
    expect([me.you, bot.you, friend.you]).toEqual([true, false, false]);
    expect(uk.journal.rent(me, bot, '1 ₴', 'Аврору')).toBe('Ви платите Бублику 1 ₴ за Аврору');
    expect(uk.journal.rent(bot, me, '1 ₴', 'Аврору')).toBe('Бублик платить вам 1 ₴ за Аврору');
    expect(uk.journal.rent(bot, friend, '1 ₴', 'Аврору')).toBe('Бублик платить гравцеві Оля 1 ₴ за Аврору');
    expect(uk.journal.cannotAfford(me, 'Фору')).toBe('Вам не вистачає на Фору');
    expect(uk.journal.cannotAfford(friend, 'Фору')).toBe('Гравцеві Оля не вистачає на Фору');
    expect(uk.journal.turn(me, 3)).toBe('Коло 3. Ваш хід');
  });

  it('speaks to a viewer by names only', () => {
    expect(state.seats.every((seat) => !who(seat, null).you)).toBe(true);
  });

  it('changes a bot’s name by its forms and never a person’s', () => {
    expect([bot?.of, bot?.to]).toEqual(['Бублика', 'Бублику']);
    expect([friend?.name, friend?.of, friend?.to]).toEqual(['Оля', 'гравця Оля', 'гравцеві Оля']);
  });

  it('says whose the places of a group are', () => {
    if (!bot || !me || !friend) throw new Error('four seats');
    expect([bot, me, friend].map(uk.list.whole)).toEqual(['усі у Бублика', 'усі ваші', 'усі у гравця Оля']);
    expect([me, friend].map(({ of }) => uk.list.share(of))).toEqual(['у вас', 'у гравця Оля']);
    expect(uk.list.shareCount(1, 3)).toBe('1 з 3');
  });

  it('tells the rules with the numbers of the game, the gift in a short one only', () => {
    const now = { limit: 40, salary: '2 млн ₴', fine: '600 тис ₴', floors: 5 };
    const long = uk.rules.lines({ ...now, gift: false });
    const short = uk.rules.lines({ ...now, limit: 20, gift: true });
    expect(long).toHaveLength(8);
    expect(long[0]).toMatch(/^Після 40 кіл /);
    expect(short[0]).toMatch(/^Після 20 кіл /);
    expect(short.filter((line) => !long.includes(line)).slice(1)).toEqual([
      'У швидкій грі кожен починає з двома місцями одного району.',
    ]);
  });

  it('uses the accusative only where a name changes', () => {
    expect([uk.spaceAcc('nova'), uk.spaceAcc('rozetka')]).toEqual(['Нову пошту', 'Rozetka']);
  });
});
