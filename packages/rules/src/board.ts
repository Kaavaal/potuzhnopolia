// The numbers of docs/rules.md section 9. All money is whole hryvnias.
import type { BotProfile, Card, Group, Mode, Space, SpaceType } from './types.js';

// Goes up when the state or an event changes its shape or meaning: a room stores it beside the state (ADR-0002).
export const RULES_VERSION = 1;
export const START_CASH = 15_000_000;
export const SALARY = 2_000_000;
export const JAIL_FINE = 600_000;
export const JAIL_SPACE = 10;
export const MAX_FLOORS = 5;
export const TRADE_STEP = 100_000;
export const TRADE_MARGIN = 200_000;
export const TRADE_CEILING = 2;
export const BOT_OFFER_EVERY = 4;
export const BOT_RESERVE: Record<BotProfile, number> = { cautious: 2_500_000, steady: 1_500_000, bold: 500_000 };
export const ROUND_LIMIT: Record<Mode, number> = { long: 40, short: 20 };

type Row = Omit<Space, 'i'>;

function street(id: string, g: number, price: number, floorCost: number): Row {
  const base = Math.max(20_000, price / 10 - 40_000);
  return { id, type: 'street', g, price, floorCost, rent: [1, 5, 14, 32, 40, 50].map((times) => base * times) };
}
const transport = (id: string): Row => ({
  id,
  type: 'transport',
  price: 2_000_000,
  rent: [250_000, 500_000, 1_000_000, 2_000_000],
});
const connection = (id: string): Row => ({ id, type: 'connection', price: 1_500_000, rent: [40_000, 100_000] });
const tax = (id: string, fee: number): Row => ({ id, type: 'tax', fee });
const plain = (id: string, type: SpaceType): Row => ({ id, type });

const ROWS: Row[] = [
  plain('start', 'start'),
  street('kulynychi', 0, 600_000, 500_000),
  plain('cashback-1', 'cashback'),
  street('avrora', 0, 800_000, 500_000),
  tax('komunalka', 1_500_000),
  transport('ukrposhta'),
  street('aroma', 1, 1_000_000, 600_000),
  plain('notice-1', 'notice'),
  street('lviv', 1, 1_100_000, 600_000),
  street('puzata', 1, 1_300_000, 600_000),
  plain('pound', 'jail'),
  street('prostor', 2, 1_500_000, 1_000_000),
  connection('kyivstar'),
  street('podorozhnyk', 2, 1_500_000, 1_000_000),
  street('eva', 2, 1_700_000, 1_000_000),
  transport('nova'),
  street('fora', 3, 1_900_000, 1_400_000),
  plain('cashback-2', 'cashback'),
  street('silpo', 3, 1_900_000, 1_400_000),
  street('atb', 3, 2_100_000, 1_400_000),
  plain('parking', 'rest'),
  street('budmen', 4, 2_300_000, 1_400_000),
  plain('notice-2', 'notice'),
  street('jysk', 4, 2_300_000, 1_400_000),
  street('epicentr', 4, 2_500_000, 1_400_000),
  transport('uz'),
  street('foxtrot', 5, 2_700_000, 1_500_000),
  street('comfy', 5, 2_700_000, 1_500_000),
  connection('yasno'),
  street('rozetka', 5, 2_900_000, 1_500_000),
  plain('tow', 'gojail'),
  street('oschad', 6, 3_100_000, 1_600_000),
  street('mono', 6, 3_200_000, 1_600_000),
  plain('cashback-3', 'cashback'),
  street('privat', 6, 3_400_000, 1_600_000),
  transport('okko'),
  plain('notice-3', 'notice'),
  street('smartass', 7, 3_800_000, 2_000_000),
  tax('subs', 1_000_000),
  street('bukovel', 7, 4_200_000, 2_000_000),
];

export const BOARD: readonly Space[] = ROWS.map((row, i) => ({ i, ...row }));

const spacesWhere = (test: (space: Space) => boolean) => BOARD.filter(test).map((space) => space.i);
const DISTRICTS = ['daily', 'food', 'beauty', 'grocery', 'home', 'tech', 'banks', 'leisure'];

// A district is at the index of its `g`; transport and connection follow.
export const GROUPS: readonly Group[] = [
  ...DISTRICTS.map((id, g) => ({ id, spaces: spacesWhere((space) => space.g === g) })),
  { id: 'transport', spaces: spacesWhere((space) => space.type === 'transport') },
  { id: 'connection', spaces: spacesWhere((space) => space.type === 'connection') },
];

export const CARDS: readonly Card[] = [
  { id: 'grandma', effect: 'collect', amount: 1_000_000 },
  { id: 'water-refund', effect: 'collect', amount: 800_000 },
  { id: 'cat-vase', effect: 'pay', amount: 600_000 },
  { id: 'colleague-gift', effect: 'pay', amount: 400_000 },
  { id: 'repairs', effect: 'payPerFloor', amount: 250_000 },
  { id: 'to-start', effect: 'moveTo', space: 0 },
  { id: 'to-post', effect: 'moveTo', space: 5 },
  { id: 'to-pound', effect: 'jail' },
];
