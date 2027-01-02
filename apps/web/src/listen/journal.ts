// One line of the journal for every event (of an auction only its result), newest first and with sums in full, and the recap of what the others did
// since the person's turn (design-spec.md section 3). Nothing waits for it.
import { type GameEvent, type GameState, holdsDistrict, type SeatId, type Trade } from '@game/rules';
import { firstSeats } from '../finale/result.js';
import type { Pace } from '../game/playback.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import type { RecapRow } from '../game/view.js';
import { inFull, money } from '../i18n/money.js';
import { type Who, who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import { CARD_TEXT } from '../talk/places.js';
import { collectedBy, placeAcc, placeName, sideText } from './board.js';
import { spoken } from './spoken.js';

export function journalLine(
  event: GameEvent,
  state: GameState,
  yourSeat: SeatId | null,
  sum: (amount: number) => string = inFull,
): string | null {
  const by = (seat: SeatId) => who(state.seats[seat] as GameState['seats'][number], yourSeat);
  switch (event.type) {
    case 'rolled':
      return uk.journal.rolled(by(event.seat), ...event.dice);
    case 'moved':
      return uk.journal.moved(by(event.seat), placeAcc(event.to));
    case 'salaryPaid':
      return uk.journal.salary(by(event.seat), sum(event.amount));
    case 'purchaseOffered':
      return uk.journal.offered(by(event.seat), placeAcc(event.space), sum(event.price));
    case 'cannotAfford':
      return uk.journal.cannotAfford(by(event.seat), placeAcc(event.space));
    case 'purchaseDeclined':
      return uk.journal.declined(by(event.seat), placeAcc(event.space));
    case 'deedBought':
      return uk.journal.bought(by(event.seat), placeAcc(event.space), sum(event.price));
    case 'auctionWon':
      return uk.journal.won(by(event.seat), placeAcc(event.space), sum(event.amount));
    case 'auctionUnsold':
      return uk.journal.unsold(placeName(event.space));
    case 'cardDrawn':
      return uk.journal.card(by(event.seat), CARD_TEXT[event.card]);
    case 'cardCollected':
      return uk.journal.cardCollected(by(event.seat), sum(event.amount));
    case 'cardPaid':
      return uk.journal.cardPaid(by(event.seat), sum(event.amount));
    case 'sentToJail':
      return uk.journal.jail(by(event.seat));
    case 'finePaid':
      return uk.journal.fine(by(event.seat), sum(event.amount));
    case 'jailWaited':
      return uk.journal.waited(by(event.seat));
    case 'rentPaid':
      return uk.journal.rent(by(event.seat), by(event.to), sum(event.amount), placeAcc(event.space));
    case 'taxPaid':
      return uk.journal.tax(by(event.seat), placeName(event.space), sum(event.amount));
    case 'deedSold':
      return uk.journal.sold(by(event.seat), placeAcc(event.space), sum(event.amount));
    // Without the number of the floor: after a reload the state no longer tells what it was.
    case 'floorBuilt':
      return uk.journal.built(by(event.seat), placeName(event.space), sum(event.cost));
    case 'floorSold':
      return uk.journal.floorSold(by(event.seat), placeName(event.space), sum(event.amount));
    case 'wentBankrupt':
      return uk.journal.bankrupt(by(event.seat));
    case 'turnStarted':
      return uk.journal.turn(by(event.seat), event.round);
    case 'gameFinished': {
      const first = firstSeats(state);
      return first.length > 1
        ? uk.result.draw(first.map((seat) => state.seats[seat]?.name ?? ''))
        : uk.journal.finished(by(event.winner));
    }
    // An auction gets one line, its result (design-spec.md section 8).
    case 'auctionStarted':
    case 'bidAsked':
    case 'bidPlaced':
    case 'bidPassed':
      return null;
    case 'tradeProposed': {
      const { from, to, give, take } = event.trade;
      return `${uk.trade.proposes(by(from), by(to))}: ${uk.trade.swap(sideText(give, inFull), sideText(take, inFull))}`;
    }
    case 'tradeAccepted': {
      const { from, to, give, take } = event.trade;
      const got = [
        [from, sideText(take, inFull)],
        [to, sideText(give, inFull)],
      ] as const;
      return uk.trade.done(got.flatMap(([seat, what]) => (what ? [uk.trade.got(by(seat), what)] : [])));
    }
    case 'tradeDeclined':
      return uk.trade.refuses(by(event.trade.to));
    case 'buildStarted':
      return null;
  }
}

// A row and what the live region says of it, with the sums in full.
interface Line {
  row: RecapRow;
  live: string;
  // The place of a row that tells of floors.
  built?: number;
  // The event that decided it, when it may have been the person's.
  by?: GameEvent;
  // The live region said it when it happened.
  said?: boolean;
}
const line = (seat: SeatId, text: (sum: (amount: number) => string) => string): Line => ({
  row: { seat, text: text(money), full: text(inFull), sum: 0 },
  live: text(inFull),
});

// What the stand-in did for the person that they have to know when they are back. The salary and a turn waited out in
// the pound are not told on purpose: they cost nothing.
const STAND_IN: readonly GameEvent['type'][] = [
  'finePaid',
  'deedBought',
  'auctionWon',
  'rentPaid',
  'taxPaid',
  'cardCollected',
  'cardPaid',
  'sentToJail',
  'deedSold',
  'floorBuilt',
  'floorSold',
];

export function journal(store: Store, pace: Pick<Pace, 'hurried' | 'quick'>): Subscriber {
  let rows: Line[] = [];
  // The forced sales of one seat come in a row and make one line of the recap.
  let sales: { seat: SeatId; total: number; row: number } | null = null;

  // The person's last bid: an auction is won by it, and the win itself is nobody's press.
  let bid: GameEvent | undefined;

  // A deal the others made, or one of them with the person. What the person offered happened in their own turn.
  function swapped(by: GameEvent, trade: Trade, after: GameState, me: SeatId) {
    const { from, to, give, take } = trade;
    if (from === me) return;
    const [a, b] = [from, to].map((seat) => who(after.seats[seat] as GameState['seats'][number], me)) as [Who, Who];
    const text = [
      to === me ? uk.trade.swappedWithYou(a) : uk.trade.swapped(a, b),
      ...collectedBy(trade, after, me),
    ].join('. ');
    const sum = to === me ? give.cash - take.cash : 0;
    const live = sum ? `${text}. ${sum > 0 ? uk.trade.youGet : uk.trade.youGive} ${inFull(Math.abs(sum))}` : text;
    rows.push({ row: { seat: from, text, full: text, sum }, live, by });
  }

  function recap(event: GameEvent, after: GameState) {
    const me = store.yourSeat;
    if (me !== null && event.type === 'tradeAccepted') return swapped(event, event.trade, after, me);
    // The stand-in says no for the person.
    if (me !== null && event.type === 'tradeDeclined' && event.trade.to === me) {
      rows.push({ ...line(me, (sum) => journalLine(event, after, me, sum) ?? ''), by: event });
      return;
    }
    if (me === null || !('seat' in event)) return;
    const { seat } = event;
    const other = who(after.seats[seat] as GameState['seats'][number], me);
    if (event.type !== 'deedSold' && event.type !== 'floorSold') sales = null;
    if (seat === me) {
      if (event.type === 'bidPlaced') bid = event;
      if (event.type === 'rolled' || event.type === 'jailWaited') {
        // What the stand-in does is no answer to what was told.
        if (store.missed) return;
        rows = [];
        store.recap = null;
      } else if (event.type === 'turnStarted') {
        announce(after);
      } else if (STAND_IN.includes(event.type)) {
        const by = (event.type === 'auctionWon' && bid) || event;
        rows.push({ ...line(me, (sum) => journalLine(event, after, me, sum) ?? ''), by });
      }
      return;
    }
    switch (event.type) {
      case 'rentPaid':
        if (event.to === me) {
          const text = uk.recap.paidYou(other.name, placeAcc(event.space));
          rows.push({ row: { seat, text, full: text, sum: event.amount }, live: `${text} ${inFull(event.amount)}` });
        }
        return;
      case 'deedBought':
      case 'auctionWon': {
        const place = placeAcc(event.space);
        const whole = holdsDistrict(after, seat, event.space) ? `, ${uk.recap.wholeDistrict}` : '';
        rows.push(
          line(seat, (sum) =>
            event.type === 'deedBought'
              ? `${uk.recap.bought(other.name, place, sum(event.price))}${whole}`
              : `${uk.recap.won(other.name, place, sum(event.amount))}${whole}`,
          ),
        );
        return;
      }
      // One row a place, with what stands there now.
      case 'floorBuilt': {
        const floors = uk.card.floors(after.deeds[event.space]?.floors ?? 0);
        const told = line(seat, () => uk.recap.built(other.name, placeAcc(event.space), floors));
        const at = rows.findIndex(({ row, built }) => row.seat === seat && built === event.space);
        rows[at < 0 ? rows.length : at] = { ...told, built: event.space };
        return;
      }
      case 'deedSold':
      case 'floorSold': {
        if (sales?.seat !== seat) sales = { seat, total: 0, row: rows.length };
        sales.total += event.amount;
        const { total, row } = sales;
        rows[row] = line(seat, (sum) => uk.toast.sold(other, sum(total)));
        return;
      }
      case 'wentBankrupt':
        rows.push(line(seat, () => uk.toast.bankrupt(other)));
    }
  }

  // The turn is the person's again: the recap opens, and the live region says it with the sums in full.
  function announce(after: GameState) {
    const name = after.seats[store.yourSeat as SeatId]?.name ?? '';
    // The person knows what they did themselves.
    const told = rows.filter(
      ({ row, by }) => !(by && store.own.has(by)) && (store.missed || row.seat !== store.yourSeat),
    );
    store.recap = told.map(({ row }) => row);
    // Who was away has heard nothing of it.
    const news = told.filter(({ said }) => store.missed || !said);
    if (!store.away) store.heard = [uk.recap.yourTurn(name), ...news.map(({ live }) => `${live}.`)].join(' ');
    if (!store.missed) rows = [];
  }

  return {
    name: 'journal',
    hear(event, _shown, after) {
      const said = journalLine(event, after, store.yourSeat);
      if (said) store.journal = [said, ...store.journal];
      const before = rows;
      const known = new Set(rows);
      recap(event, after);
      if (rows === before && spoken(event, pace, store.yourSeat)) {
        for (const row of rows) if (!known.has(row)) row.said = true;
      }
    },
    snapshot(state, recent) {
      rows = [];
      sales = null;
      bid = undefined;
      store.recap = null;
      // An event of a newer room has no line in an old tab.
      store.journal = recent.flatMap((event) => journalLine(event, state, store.yourSeat) ?? []).reverse();
    },
  };
}
