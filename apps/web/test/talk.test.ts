import { BOARD, CARDS } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { CARD_TEXT, PLACE_TEXT, TAX_TEXT } from '../src/talk/places.js';
import { NAMES, REPLIES, TALK } from '../src/talk/talk.js';

const PROFILES = ['bold', 'cautious', 'steady'];

describe('talk texts', () => {
  it('are keyed by the bot profiles of the engine', () => {
    for (const texts of [TALK, REPLIES, NAMES]) expect(Object.keys(texts).sort()).toEqual(PROFILES);
  });
});

describe('lines of places, cards and fees', () => {
  const ids = (list: readonly { id: string }[]) => list.map((one) => one.id).sort();

  it('have the ids of the engine, all of them and no others', () => {
    expect(Object.keys(PLACE_TEXT).sort()).toEqual(ids(BOARD));
    expect(Object.keys(CARD_TEXT).sort()).toEqual(ids(CARDS));
    expect(Object.keys(TAX_TEXT).sort()).toEqual(ids(BOARD.filter((space) => space.type === 'tax')));
  });

  it('are at most 70 characters', () => {
    for (const line of [...Object.values(PLACE_TEXT), ...Object.values(CARD_TEXT), ...Object.values(TAX_TEXT).flat()]) {
      expect([...line].length, line).toBeLessThanOrEqual(70);
    }
  });

  it('do not compile with an id the engine does not have', () => {
    // @ts-expect-error: not a space
    expect(PLACE_TEXT['Фора']).toBeUndefined();
    // @ts-expect-error: not a card
    expect(CARD_TEXT.taxi).toBeUndefined();
  });
});
