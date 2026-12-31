// The tables of docs/rules.md section 9, written here as literals.
import { describe, expect, it } from 'vitest';
import * as rules from '../src/index.js';

// [id, type, g, price, floor cost, rent or fee], sums in thousands of hryvnias
type Row = [string, string, (number | null)?, number?, number?, number[]?];
const BOARD: Row[] = [
  ['start', 'start'],
  ['kulynychi', 'street', 0, 600, 500, [20, 100, 280, 640, 800, 1000]],
  ['cashback-1', 'cashback'],
  ['avrora', 'street', 0, 800, 500, [40, 200, 560, 1280, 1600, 2000]],
  ['komunalka', 'tax'],
  ['ukrposhta', 'transport', null, 2000],
  ['aroma', 'street', 1, 1000, 600, [60, 300, 840, 1920, 2400, 3000]],
  ['notice-1', 'notice'],
  ['lviv', 'street', 1, 1100, 600, [70, 350, 980, 2240, 2800, 3500]],
  ['puzata', 'street', 1, 1300, 600, [90, 450, 1260, 2880, 3600, 4500]],
  ['pound', 'jail'],
  ['prostor', 'street', 2, 1500, 1000, [110, 550, 1540, 3520, 4400, 5500]],
  ['kyivstar', 'connection', null, 1500],
  ['podorozhnyk', 'street', 2, 1500, 1000, [110, 550, 1540, 3520, 4400, 5500]],
  ['eva', 'street', 2, 1700, 1000, [130, 650, 1820, 4160, 5200, 6500]],
  ['nova', 'transport', null, 2000],
  ['fora', 'street', 3, 1900, 1400, [150, 750, 2100, 4800, 6000, 7500]],
  ['cashback-2', 'cashback'],
  ['silpo', 'street', 3, 1900, 1400, [150, 750, 2100, 4800, 6000, 7500]],
  ['atb', 'street', 3, 2100, 1400, [170, 850, 2380, 5440, 6800, 8500]],
  ['parking', 'rest'],
  ['budmen', 'street', 4, 2300, 1400, [190, 950, 2660, 6080, 7600, 9500]],
  ['notice-2', 'notice'],
  ['jysk', 'street', 4, 2300, 1400, [190, 950, 2660, 6080, 7600, 9500]],
  ['epicentr', 'street', 4, 2500, 1400, [210, 1050, 2940, 6720, 8400, 10500]],
  ['uz', 'transport', null, 2000],
  ['foxtrot', 'street', 5, 2700, 1500, [230, 1150, 3220, 7360, 9200, 11500]],
  ['comfy', 'street', 5, 2700, 1500, [230, 1150, 3220, 7360, 9200, 11500]],
  ['yasno', 'connection', null, 1500],
  ['rozetka', 'street', 5, 2900, 1500, [250, 1250, 3500, 8000, 10000, 12500]],
  ['tow', 'gojail'],
  ['oschad', 'street', 6, 3100, 1600, [270, 1350, 3780, 8640, 10800, 13500]],
  ['mono', 'street', 6, 3200, 1600, [280, 1400, 3920, 8960, 11200, 14000]],
  ['cashback-3', 'cashback'],
  ['privat', 'street', 6, 3400, 1600, [300, 1500, 4200, 9600, 12000, 15000]],
  ['okko', 'transport', null, 2000],
  ['notice-3', 'notice'],
  ['smartass', 'street', 7, 3800, 2000, [340, 1700, 4760, 10880, 13600, 17000]],
  ['subs', 'tax'],
  ['bukovel', 'street', 7, 4200, 2000, [380, 1900, 5320, 12160, 15200, 19000]],
];
const RENT: Record<string, number[]> = { transport: [250, 500, 1000, 2000], connection: [40, 100] };
const FEES: Record<string, number> = { komunalka: 1500, subs: 1000 };

const thousands = (sum: number) => sum * 1000;

describe('the board', () => {
  it('is the table of rules.md', () => {
    const expected = BOARD.map(([id, type, g, price, floorCost, rent = RENT[type]], i) => ({
      i,
      id,
      type,
      ...(typeof g === 'number' && { g }),
      ...(price && { price: thousands(price) }),
      ...(floorCost && { floorCost: thousands(floorCost) }),
      ...(rent && { rent: rent.map(thousands) }),
      ...(FEES[id] && { fee: thousands(FEES[id]) }),
    }));
    expect(rules.BOARD).toStrictEqual(expected);
  });

  it('has the 10 groups', () => {
    expect(rules.GROUPS.map((group) => [group.id, group.spaces])).toEqual([
      ['daily', [1, 3]],
      ['food', [6, 8, 9]],
      ['beauty', [11, 13, 14]],
      ['grocery', [16, 18, 19]],
      ['home', [21, 23, 24]],
      ['tech', [26, 27, 29]],
      ['banks', [31, 32, 34]],
      ['leisure', [37, 39]],
      ['transport', [5, 15, 25, 35]],
      ['connection', [12, 28]],
    ]);
  });

  it('has the 8 cards', () => {
    expect(rules.CARDS).toEqual([
      { id: 'grandma', effect: 'collect', amount: 1_000_000 },
      { id: 'water-refund', effect: 'collect', amount: 800_000 },
      { id: 'cat-vase', effect: 'pay', amount: 600_000 },
      { id: 'colleague-gift', effect: 'pay', amount: 400_000 },
      { id: 'repairs', effect: 'payPerFloor', amount: 250_000 },
      { id: 'to-start', effect: 'moveTo', space: 0 },
      { id: 'to-post', effect: 'moveTo', space: 5 },
      { id: 'to-pound', effect: 'jail' },
    ]);
  });

  it('has the constants', () => {
    expect([rules.START_CASH, rules.SALARY, rules.JAIL_FINE]).toEqual([15_000_000, 2_000_000, 600_000]);
    expect([rules.TRADE_STEP, rules.TRADE_MARGIN]).toEqual([100_000, 200_000]);
    expect([rules.JAIL_SPACE, rules.MAX_FLOORS, rules.TRADE_CEILING, rules.BOT_OFFER_EVERY]).toEqual([10, 5, 2, 4]);
    expect(rules.BOT_RESERVE).toEqual({ cautious: 2_500_000, steady: 1_500_000, bold: 500_000 });
    expect(rules.ROUND_LIMIT).toEqual({ long: 40, short: 20 });
  });
});

describe('the version of the rules', () => {
  it('is the first one', () => {
    expect(rules.RULES_VERSION).toBe(1);
  });
});
