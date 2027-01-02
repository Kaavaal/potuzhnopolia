// What the live region says at once. What it leaves out the recap says when the turn is the person's again.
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
