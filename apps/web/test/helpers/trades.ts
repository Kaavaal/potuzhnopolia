// Tables for trades. The first is the example of rules.md section 14: the person holds Фокстрот and Comfy, Бублик holds
// Rozetka.
import type { GameState, SeatId, Trade } from '@game/rules';
import { recording } from './room.js';

export const ME: SeatId = 0;
export const BOT: SeatId = 1;
export const FRIEND: SeatId = 2;
export const [FOXTROT, COMFY, ROZETKA] = [26, 27, 29];
export const [FORA, SILPO, ATB] = [16, 18, 19];
export const plain = (text: string) => text.replaceAll('\u00a0', ' ');

// Бублик is the steady bot, Оля a friend, Калач the bold bot.
export function table(owners: Record<number, SeatId>, cash: number[] = [], change: Partial<GameState> = {}): GameState {
  const names = ['Магнат', 'Бублик', 'Оля', 'Калач'];
  const seats = recording.start.seats.map((seat, i) => ({
    ...seat,
    kind: i === ME || i === FRIEND ? ('human' as const) : ('bot' as const),
    bot: i === BOT ? ('steady' as const) : i === 3 ? ('bold' as const) : null,
    name: names[i] as string,
    cash: cash[i] ?? 10_000_000,
  }));
  const deeds = Object.fromEntries(Object.entries(owners).map(([i, owner]) => [i, { owner, floors: 0 }]));
  return { ...recording.start, round: 10, turn: ME, phase: 'roll', seats, deeds, ...change };
}
export const TECH = { [FOXTROT]: ME, [COMFY]: ME, [ROZETKA]: BOT };
export const side = (deeds: number[] = [], cash = 0) => ({ deeds, cash });
export const deal = (give: Trade['give'], take: Trade['take'], to: SeatId = BOT): Trade => ({
  from: ME,
  to,
  give,
  take,
});
