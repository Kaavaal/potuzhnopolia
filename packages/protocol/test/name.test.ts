import { describe, expect, it } from 'vitest';
import { cleanName, sameName } from '../src/index.js';

describe('cleanName', () => {
  it.each([
    ['  Оля \n', 'Оля'],
    ['Оля\t\t \u0000 Коля', 'Оля Коля'],
    ['Щ'.repeat(12), 'Щ'.repeat(12)],
    ['и\u0306'.repeat(12), 'й'.repeat(12)],
    ['<b>x</b>', '<b>x</b>'],
    ['🙂'.repeat(12), '🙂'.repeat(12)],
    ['a\ud800b', 'a b'],
  ])('cleans %j', (text, name) => {
    expect(cleanName(text)).toBe(name);
  });

  it.each(['', '   \n ', 'Щ'.repeat(13)])('refuses %j', (text) => {
    expect(cleanName(text)).toBeNull();
  });

  it('compares names without case', () => {
    expect(sameName('БУБЛИК', 'Бублик')).toBe(true);
    expect(sameName('Бублик', 'Борщик')).toBe(false);
  });
});
