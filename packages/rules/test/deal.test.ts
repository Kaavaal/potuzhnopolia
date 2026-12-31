import { describe, expect, it } from 'vitest';
import { drawDeal } from '../src/index.js';
import { seeded } from './seeded.js';

// Districts 2..6 of the board of rules.md section 9.
const DISTRICTS = [
  [11, 13, 14],
  [16, 18, 19],
  [21, 23, 24],
  [26, 27, 29],
  [31, 32, 34],
];
const districtOf = (space: number) => DISTRICTS.findIndex((spaces) => spaces.includes(space));

describe('drawDeal', () => {
  it('gives four seats two places of four different districts of 2..6', () => {
    const random = seeded(1);
    const districts = new Set<number>();
    const leftOut = new Set<number>();
    for (let k = 0; k < 1000; k++) {
      const deal = drawDeal(random);
      expect(deal).toHaveLength(4);
      expect(new Set(deal.flat()).size).toBe(8);
      const drawn = deal.map(([a, b]) => {
        const district = districtOf(a);
        expect(district).toBeGreaterThanOrEqual(0);
        expect(districtOf(b)).toBe(district);
        expect(a).toBeLessThan(b);
        leftOut.add(DISTRICTS[district]?.find((space) => space !== a && space !== b) ?? -1);
        return district;
      });
      expect(new Set(drawn).size).toBe(4);
      for (const district of drawn) districts.add(district);
    }
    expect(districts.size).toBe(5);
    expect([...leftOut].sort((a, b) => a - b)).toEqual(DISTRICTS.flat());
  });

  it.each([
    [
      0,
      [
        [13, 14],
        [18, 19],
        [23, 24],
        [27, 29],
      ],
    ],
    [
      1 - Number.EPSILON / 2,
      [
        [31, 32],
        [26, 27],
        [21, 23],
        [16, 18],
      ],
    ],
  ])('draws from the ends of the range: random() = %d', (value, deal) => {
    expect(drawDeal(() => value)).toEqual(deal);
  });
});
