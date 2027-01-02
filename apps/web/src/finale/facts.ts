// Up to four facts of this very game for the result and its picture (design-spec.md section 12), from the events. `book`
// is null when the page has missed a part of the game: then only what the last state proves is told.
import { BOARD, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { money } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import { placeAcc, placeName } from '../listen/board.js';
import { CARD_TEXT } from '../talk/places.js';

export interface Fact {
  title: string;
  value: string;
  note: string;
}

interface Moment {
  sum: number;
  note: string;
}

// The first of the largest.
const largest = <T>(list: T[], size: (one: T) => number): T | undefined =>
  list.reduce<T | undefined>((best, one) => (best && size(best) >= size(one) ? best : one), undefined);

const worth = ({ deeds }: GameState, i: number) =>
  (BOARD[i]?.price ?? 0) + (deeds[i]?.floors ?? 0) * (BOARD[i]?.floorCost ?? 0);

// The first sentence of a card, in quotes.
const cardNote = (card: keyof typeof CARD_TEXT) =>
  `«${CARD_TEXT[card].split('. ')[0]?.replace(/\.$/, '').replace(uk.result.facts.toYou, '')}»`;

function lossOf(event: GameEvent, about: SeatId): Moment | null {
  if (!('seat' in event) || event.seat !== about) return null;
  switch (event.type) {
    case 'rentPaid':
      return { sum: event.amount, note: uk.result.facts.rentFor(placeAcc(event.space)) };
    case 'taxPaid':
      return { sum: event.amount, note: placeName(event.space) };
    case 'finePaid':
      return { sum: event.amount, note: uk.result.facts.fine };
    case 'cardPaid':
      return { sum: event.amount, note: cardNote(event.card) };
    default:
      return null;
  }
}

function gainOf(event: GameEvent, about: SeatId): Moment | null {
  if (event.type === 'rentPaid' && event.to === about) {
    return { sum: event.amount, note: uk.result.facts.rentFor(placeAcc(event.space)) };
  }
  if (event.type === 'cardCollected' && event.seat === about) return { sum: event.amount, note: cardNote(event.card) };
  return null;
}

// `about`: whose moments they are. `yourSeat` null: names instead of «ви», as for a viewer.
export function factsOf(
  state: GameState,
  book: readonly GameEvent[] | null,
  about: SeatId,
  yourSeat: SeatId | null,
  sumOf = money,
): Fact[] {
  const t = uk.result.facts;
  const by = (seat: SeatId) => who(state.seats[seat] as GameState['seats'][number], yourSeat);
  const events = book ?? [];
  // A bankrupt pays what is left, which may be nothing.
  const moments = (of: typeof lossOf) => events.flatMap((event) => of(event, about) ?? []).filter(({ sum }) => sum > 0);
  const facts: Fact[] = [];

  const richest = largest(Object.keys(state.deeds).map(Number), (space) => worth(state, space));
  const owner = richest === undefined ? undefined : state.deeds[richest]?.owner;
  if (richest !== undefined && owner !== undefined) {
    const value = `${placeName(richest)}, ${sumOf(worth(state, richest))}`;
    facts.push({ title: t.richest, value, note: t.owner(by(owner)) });
  }

  const rents = events.filter((event) => event.type === 'rentPaid');
  const rent = largest(rents, ({ amount }) => amount);
  if (rent) {
    const value = t.rentValue(sumOf(rent.amount), placeAcc(rent.space));
    facts.push({ title: t.rent, value, note: t.pays(by(rent.seat)) });
  }

  const loss = largest(moments(lossOf), ({ sum }) => sum);
  if (loss) facts.push({ title: t.worst, value: `−${sumOf(loss.sum)}`, note: loss.note });
  else if (events.some((event) => event.type === 'sentToJail' && event.seat === about)) {
    facts.push({ title: t.worst, value: t.towed, note: t.towedNote });
  }

  const gain = largest(moments(gainOf), ({ sum }) => sum);
  if (gain) facts.push({ title: t.best, value: `+${sumOf(gain.sum)}`, note: gain.note });

  const steps = events.reduce(
    (sum, event) =>
      event.type === 'moved' && event.seat === about
        ? sum + ((event.to - event.from + BOARD.length) % BOARD.length)
        : sum,
    0,
  );
  if (facts.length < 4 && steps > 0) {
    facts.push({ title: by(about).you ? t.yourWay : t.way, value: t.steps(steps), note: t.onFoot });
  }
  return facts;
}
