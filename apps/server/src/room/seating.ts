// Who sits where, and the names and pieces of the bots (docs/rules.md section 2).
import { PIECES, sameName } from '@game/protocol';
import type { BotProfile, Piece, SeatId, SeatSetup } from '@game/rules';

export const SEATS: readonly SeatId[] = [0, 1, 2, 3];
// The person who creates a game.
export const HOST_SEAT: SeatId = 0;

export const BOT_NAMES: Record<BotProfile, readonly string[]> = {
  cautious: ['Копійка', 'Гречка', 'Галушка', 'Пампушка'],
  steady: ['Бублик', 'Борщик', 'Сирник'],
  bold: ['Перчик', 'Деруник', 'Калач'],
};

export interface Person {
  seat: SeatId;
  name: string;
  piece: Piece;
}

// Where the next friend sits down; undefined: the table is full.
export const freeSeat = (people: readonly Person[]) =>
  SEATS.find((seat) => !people.some((person) => person.seat === seat));

// The four seats: the people where they are, bots in the rest. `random` is in [0, 1).
export function seatTable(people: readonly Person[], random: () => number): SeatSetup[] {
  const profiles: BotProfile[] = ['cautious', 'steady', 'bold'];
  const pieces = PIECES.filter((piece) => !people.some((person) => person.piece === piece));
  let bots = 0;
  return SEATS.map((seat) => {
    const person = people.find((each) => each.seat === seat);
    if (person) return { kind: 'human', name: person.name, piece: person.piece };
    const bot = profiles[bots] as BotProfile;
    const names = BOT_NAMES[bot].filter((name) => !people.some((each) => sameName(each.name, name)));
    const name = names[Math.floor(random() * names.length)] as string;
    return { kind: 'bot', bot, name, piece: pieces[bots++] as Piece };
  });
}
