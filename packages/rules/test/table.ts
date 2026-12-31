// What the tests of a turn start from.
import {
  apply,
  type CardId,
  type Chance,
  createGame,
  type Die,
  type GameState,
  type Seat,
  type SeatId,
  type SeatSetup,
} from '../src/index.js';

export const BOTS: SeatSetup[] = [
  { kind: 'bot', bot: 'cautious', name: 'Гречка', piece: 'varenyk' },
  { kind: 'bot', bot: 'steady', name: 'Бублик', piece: 'melon' },
  { kind: 'bot', bot: 'bold', name: 'Калач', piece: 'mug' },
  { kind: 'bot', bot: 'steady', name: 'Сирник', piece: 'corn' },
];

export const chance = (a: Die, b: Die, card: CardId = 'grandma'): Chance => ({ dice: [a, b], card, nerve: 100 });

export const CARD_IDS: CardId[] = [
  'grandma',
  'water-refund',
  'cat-vase',
  'colleague-gift',
  'repairs',
  'to-start',
  'to-post',
  'to-pound',
];

export function chances(random: () => number) {
  const die = () => (1 + Math.floor(random() * 6)) as Die;
  const card = () => CARD_IDS[Math.floor(random() * 8)] as CardId;
  return (): Chance => ({ dice: [die(), die()], card: card(), nerve: 85 + Math.floor(random() * 16) });
}

interface Change {
  turn?: SeatId;
  round?: number;
  seats?: Partial<Record<SeatId, Partial<Seat>>>;
  // space -> owner
  owns?: Record<number, SeatId>;
  // space -> floors, on a place of `owns`
  floors?: Record<number, number>;
}

export function game(
  { turn = 0, round = 1, seats = {}, owns = {}, floors = {} }: Change = {},
  setup = BOTS,
): GameState {
  const fresh = createGame({ mode: 'long', deal: null, seats: setup });
  return {
    ...fresh,
    turn,
    round,
    seats: fresh.seats.map((seat) => ({ ...seat, ...seats[seat.id] })),
    deeds: Object.fromEntries(
      Object.entries(owns).map(([space, owner]) => [space, { owner, floors: floors[Number(space)] ?? 0 }]),
    ),
  };
}

export const roll = (state: GameState, a: Die, b: Die, card?: CardId) =>
  apply(state, state.turn, { type: 'roll' }, chance(a, b, card));
