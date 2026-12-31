// How a seat is spoken of by the person of this browser (design-spec.md section 1).
import type { Seat, SeatId } from '@game/rules';

// A bot's name: nominative, genitive, dative, vocative.
const FORMS = [
  ['Копійка', 'Копійки', 'Копійці', 'Копійко'],
  ['Гречка', 'Гречки', 'Гречці', 'Гречко'],
  ['Галушка', 'Галушки', 'Галушці', 'Галушко'],
  ['Пампушка', 'Пампушки', 'Пампушці', 'Пампушко'],
  ['Бублик', 'Бублика', 'Бублику', 'Бублику'],
  ['Борщик', 'Борщика', 'Борщику', 'Борщику'],
  ['Сирник', 'Сирника', 'Сирнику', 'Сирнику'],
  ['Перчик', 'Перчика', 'Перчику', 'Перчику'],
  ['Деруник', 'Деруника', 'Дерунику', 'Дерунику'],
  ['Калач', 'Калача', 'Калачу', 'Калачу'],
] as const;

export interface Who {
  // The person of this browser: the verb takes its «ви» form.
  you: boolean;
  name: string;
  // «платить …», «місце …»
  to: string;
  of: string;
}

// What one bot calls another by.
export const vocative = (name: string): string => FORMS.find((forms) => forms[0] === name)?.[3] ?? name;

export function who(seat: Seat, yourSeat: SeatId | null): Who {
  if (seat.id === yourSeat) return { you: true, name: 'Ви', to: 'вам', of: 'вас' };
  const forms = seat.kind === 'bot' ? FORMS.find(([name]) => name === seat.name) : undefined;
  if (forms) return { you: false, name: seat.name, of: forms[1], to: forms[2] };
  // A person's name is never changed, a noun takes the case.
  return { you: false, name: seat.name, of: `гравця ${seat.name}`, to: `гравцеві ${seat.name}` };
}
