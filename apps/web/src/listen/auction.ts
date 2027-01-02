// An auction as it goes (design-spec.md section 8): what each seat did last, for its window, and for the live region the
// bids that spoken.ts lets through. How it opens and ends is said by toasts.ts.
import { type GameEvent, type GameState, nextBid } from '@game/rules';
import type { Pace } from '../game/playback.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import type { Bids } from '../game/view.js';
import { inWords } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import { spoken } from './spoken.js';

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

export function auction(store: Store, pace: Pick<Pace, 'hurried' | 'quick'>): Subscriber {
  // What the seats have just done. The next seat is asked at the same moment, so it is said then, in one piece: a
  // region that changes twice at once is read twice or not at all.
  let news: string[] = [];
  // The last bid that was said.
  let heard = 0;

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
      default:
        return null;
    }
  }

  // What is said of the person comes with the bid they missed.
  function addMissed(after: GameState) {
    const { leader, price } = after.auction as NonNullable<GameState['auction']>;
    if (leader !== null && price !== heard) news = [uk.auction.bids(after.seats[leader]?.name ?? '', inWords(price))];
  }

  return {
    name: 'auction',
    hear(event, _shown, after) {
      store.bids = bidsAfter(store.bids, event);
      if (event.type !== 'bidAsked') {
        if (!pace.hurried && (event.type === 'auctionWon' || event.type === 'auctionUnsold')) {
          // How it ended toasts.ts has just said, unless a refusal is being read; what the seats did goes in front of that.
          if (store.said.has(event)) news.push(store.heard);
          if (news.length > 0) store.heard = news.join('. ');
        }
        if (event.type !== 'bidPlaced' && event.type !== 'bidPassed') news = [];
        else if (spoken(event, pace, store.yourSeat)) {
          if (event.type === 'bidPassed' && event.reason === 'cash' && event.seat === store.yourSeat) addMissed(after);
          news.push(said(event, after) as string);
        } else {
          // The person leads no more. That they are out stays true.
          if (event.type === 'bidPlaced') news = news.filter((line) => line !== uk.auction.youLead);
          return;
        }
        if (event.type === 'auctionStarted') heard = 0;
        if (event.type === 'bidPlaced') heard = event.amount;
        return;
      }
      // The bot answers in the same moment then.
      if ((pace.quick || pace.hurried) && event.seat !== store.yourSeat) return;
      if (event.seat === store.yourSeat) {
        // The person's own decision is said however fast the bids before it went.
        addMissed(after);
        news.push(uk.auction.yourTurn(inWords(nextBid(after)), after.auction?.leader === null));
      }
      if (news.length > 0) store.heard = news.join('. ');
      news = [];
    },
    snapshot(_state, recent) {
      news = [];
      heard = 0;
      store.bids = recent.reduce(bidsAfter, {});
    },
  };
}
