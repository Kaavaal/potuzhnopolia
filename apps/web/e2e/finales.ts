// Every way a game can end (design-spec.md section 12) as the room could send it, with names of 12 wide letters and the
// largest sums: the state before the last event, what happened in the game, and the last event.
import { evolve, type GameEvent, type GameState, type SeatId, standings } from '@game/rules';
import { test } from '@playwright/test';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { recording } from '../test/helpers/room.js';
import { ME, type Shown } from './auctions.js';

export const NAMES = ['ЩЩЩЩЩЩЩЩЩЩЩЩ', 'WWWWWWWWWWWW', 'ЖЖЖЖЖЖЖЖЖЖЖЖ', 'ШШШШШШШШШШШШ'];

const STORY: GameEvent[] = [
  { type: 'moved', seat: 0, from: 0, to: 24 },
  { type: 'rentPaid', seat: 0, to: 1, space: 24, amount: 12_940_000 },
  { type: 'rentPaid', seat: 2, to: 0, space: 8, amount: 11_170_000 },
  { type: 'taxPaid', seat: 0, space: 4, amount: 2_000_000 },
  { type: 'cardCollected', seat: 0, card: 'water-refund', amount: 1_000_000 },
];

interface Table {
  cash?: [number, number, number, number];
  // The seats that are out, the first to go first.
  out?: SeatId[];
  bots?: SeatId[];
  deeds?: GameState['deeds'];
  names?: string[];
}

function before({ cash, out = [], bots = [1, 2, 3], deeds = MOCKUP.deeds, names = NAMES }: Table): GameState {
  const held = Object.entries(deeds).filter(([, deed]) => !out.includes(deed.owner));
  const seats = recording.start.seats.map((seat, i) => ({
    ...seat,
    kind: bots.includes(i as SeatId) ? ('bot' as const) : ('human' as const),
    bot: bots.includes(i as SeatId) ? ('steady' as const) : null,
    name: names[i] as string,
    piece: MOCKUP.seats[i]?.piece ?? seat.piece,
    position: MOCKUP.seats[i]?.position ?? 0,
    cash: out.includes(i as SeatId) ? 0 : (cash?.[i] ?? 0),
    bankrupt: out.includes(i as SeatId),
    place: out.includes(i as SeatId) ? ((4 - out.indexOf(i as SeatId)) as 2 | 3 | 4) : null,
  }));
  return { ...recording.start, round: 40, turn: 3, phase: 'roll', deeds: Object.fromEntries(held), seats };
}

export interface End extends Shown {
  last: GameEvent;
}

export function end(table: Table, yourSeat: SeatId | null = ME, recent = STORY): End {
  const state = before(table);
  const list = standings(state);
  const last: GameEvent = {
    type: 'gameFinished',
    reason: state.seats.filter((seat) => !seat.bankrupt).length === 1 ? 'last_standing' : 'round_limit',
    winner: list[0]?.seat ?? 0,
    standings: list,
  };
  return { state, recent, yourSeat, version: recent.length, last };
}

const RICH: [number, number, number, number] = [298_750_000, 238_340_000, 112_340_000, 61_260_000];
const bot: [number, number, number, number] = [238_340_000, 298_750_000, 112_340_000, 61_260_000];

export const ENDS = {
  wins: end({ cash: RICH }),
  'bot-wins': end({ cash: bot }),
  bankrupt: end({ cash: bot, out: [0], bots: [2, 3] }),
  'last-standing': end({ cash: RICH, out: [3, 2, 1] }),
  draw: end({ cash: [290_000_000, 290_000_000, 9_000_000, 1_000_000], deeds: {} }),
  viewer: end({ cash: bot }, null),
  // Opened in the middle of the game: a part of it was not seen.
  late: { ...end({ cash: RICH }), version: 400 },
} satisfies Record<string, End>;
export type Kind = keyof typeof ENDS;

export const finished = ({ state, last, ...rest }: End): Shown => ({ ...rest, state: evolve(state, last) });

// No dependence on the motion the config asks for.
export const moving = () => test.use({ contextOptions: { reducedMotion: 'no-preference' } });
