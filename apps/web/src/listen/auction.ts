// An auction as it goes (design-spec.md section 8): what each seat did last, for its window, and every bid for the live
// region. How it opens and ends is said by toasts.ts.
import { type GameEvent, type GameState, nextBid } from '@game/rules';
import type { Pace } from '../game/playback.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import type { Bids } from '../game/view.js';
import { inWords } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';

export function bidsAfter(bids: Bids, event: GameEvent): Bids {
  switch (event.type) {
    case 'auctionStarted':
      return {};
    case 'bidPlaced':
      return { ...bids, [event.seat]: event.amount };
    case 'bidPassed':
      return { ...bids, [event.seat]: event.reason };
    default:
      return bids;
  }
}

export function auction(store: Store, pace: Pick<Pace, 'hurried'>): Subscriber {
  function said(event: GameEvent, after: GameState): string | null {
    const name = 'seat' in event ? (after.seats[event.seat]?.name ?? '') : '';
    const mine = 'seat' in event && event.seat === store.yourSeat;
    switch (event.type) {
      case 'bidPlaced':
        return mine ? uk.auction.youLead : uk.auction.bids(name, inWords(event.amount));
      case 'bidPassed': {
        if (!mine) return uk.auction.passes(name);
        if (event.reason === 'choice') return uk.auction.youPassed;
        return uk.auction.youShort(inWords(nextBid(after) - (after.seats[event.seat]?.cash ?? 0)));
      }
      case 'bidAsked': {
        if (!mine) return null;
        // The bid before it was said a moment ago, or hurried past: the region keeps only its last text.
        const { leader, price } = after.auction as NonNullable<GameState['auction']>;
        const turn = uk.auction.yourTurn(inWords(nextBid(after)), leader === null);
        if (leader === null) return turn;
        return `${uk.auction.bids(after.seats[leader]?.name ?? '', inWords(price))}. ${turn}`;
      }
      default:
        return null;
    }
  }

  return {
    name: 'auction',
    hear(event, _shown, after) {
      store.bids = bidsAfter(store.bids, event);
      const text = said(event, after);
      // The person's own decision is said however fast the bids before it went.
      if (text && (!pace.hurried || event.type === 'bidAsked')) store.heard = text;
    },
    snapshot(_state, recent) {
      store.bids = recent.reduce(bidsAfter, {});
    },
  };
}
