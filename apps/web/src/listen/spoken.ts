// What the live region says at once. Of the rest the recap tells only what it has a row for (journal.ts), and toasts.ts says
// the message that stays when playback stops for the person.
import type { GameEvent, SeatId } from '@game/rules';
import type { Pace } from '../game/playback.js';

// They are short and rare, and the person was asked in the auction.
const ALWAYS: readonly GameEvent['type'][] = ['auctionWon', 'auctionUnsold', 'wentBankrupt'];

const concerns = (event: GameEvent, me: SeatId | null) =>
  me !== null &&
  (('seat' in event && event.seat === me) ||
    (event.type === 'rentPaid' && event.to === me) ||
    ('trade' in event && (event.trade.from === me || event.trade.to === me)));

// At «Швидко» the bots do more than can be listened to.
export const spoken = (event: GameEvent, pace: Pick<Pace, 'hurried' | 'quick'>, me: SeatId | null) =>
  !pace.hurried && (!pace.quick || ALWAYS.includes(event.type) || concerns(event, me));
