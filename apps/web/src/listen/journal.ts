// One line of the journal for every event (of an auction only its result), newest first and with sums in full, and the recap of what the others did
// since the person's turn (design-spec.md section 3). Nothing waits for it.
import type { GameEvent, GameState, SeatId } from '@game/rules';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import type { RecapRow } from '../game/view.js';
import { inFull, money } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import { placeAcc, placeName, wholeDistrict } from './board.js';

export function journalLine(event: GameEvent, state: GameState, yourSeat: SeatId | null): string | null {
  const by = (seat: SeatId) => who(state.seats[seat] as GameState['seats'][number], yourSeat);
  switch (event.type) {
    case 'rolled':
      return uk.journal.rolled(by(event.seat), ...event.dice);
    case 'moved':
      return uk.journal.moved(by(event.seat), placeAcc(event.to));
    case 'salaryPaid':
      return uk.journal.salary(by(event.seat), inFull(event.amount));
    case 'purchaseOffered':
      return uk.journal.offered(by(event.seat), placeAcc(event.space), inFull(event.price));
    case 'cannotAfford':
      return uk.journal.cannotAfford(by(event.seat), placeAcc(event.space));
    case 'purchaseDeclined':
      return uk.journal.declined(by(event.seat), placeAcc(event.space));
    case 'deedBought':
      return uk.journal.bought(by(event.seat), placeAcc(event.space), inFull(event.price));
    case 'auctionWon':
      return uk.journal.won(by(event.seat), placeAcc(event.space), inFull(event.amount));
    case 'auctionUnsold':
      return uk.journal.unsold(placeName(event.space));
    case 'cardDrawn':
      return uk.journal.card(by(event.seat), uk.cards[event.card]);
    case 'cardCollected':
      return uk.journal.cardCollected(by(event.seat), inFull(event.amount));
    case 'cardPaid':
      return uk.journal.cardPaid(by(event.seat), inFull(event.amount));
    case 'sentToJail':
      return uk.journal.jail(by(event.seat));
    case 'finePaid':
      return uk.journal.fine(by(event.seat), inFull(event.amount));
    case 'jailWaited':
      return uk.journal.waited(by(event.seat));
    case 'rentPaid':
      return uk.journal.rent(by(event.seat), by(event.to), inFull(event.amount), placeAcc(event.space));
    case 'taxPaid':
      return uk.journal.tax(by(event.seat), placeName(event.space), inFull(event.amount));
    case 'deedSold':
      return uk.journal.sold(by(event.seat), placeAcc(event.space), inFull(event.amount));
    case 'wentBankrupt':
      return uk.journal.bankrupt(by(event.seat));
    case 'turnStarted':
      return uk.journal.turn(by(event.seat), event.round);
    case 'gameFinished':
      return uk.journal.finished(by(event.winner));
    // An auction gets one line, its result (design-spec.md section 8). The other events start with their slices.
    default:
      return null;
  }
}

export function journal(store: Store): Subscriber {
  let rows: RecapRow[] = [];
  // The forced sales of one seat come in a row and make one line of the recap.
  let sales: { seat: SeatId; total: number; row: number } | null = null;

  function recap(event: GameEvent, after: GameState) {
    const me = store.yourSeat;
    if (me === null || !('seat' in event)) return;
    const { seat } = event;
    const other = who(after.seats[seat] as GameState['seats'][number], me);
    if (event.type !== 'deedSold') sales = null;
    if (seat === me) {
      if (event.type === 'rolled') {
        rows = [];
        store.recap = null;
      } else if (event.type === 'turnStarted') {
        announce(after);
      }
      return;
    }
    switch (event.type) {
      case 'rentPaid':
        if (event.to === me) {
          rows.push({ seat, text: uk.recap.paidYou(other.name, placeAcc(event.space)), sum: event.amount });
        }
        return;
      case 'deedBought':
      case 'auctionWon': {
        const text =
          event.type === 'deedBought'
            ? uk.recap.bought(other.name, placeAcc(event.space), money(event.price))
            : uk.recap.won(other.name, placeAcc(event.space), money(event.amount));
        const whole = wholeDistrict(after, event.space, seat);
        rows.push({ seat, text: whole ? `${text}, ${uk.recap.wholeDistrict}` : text, sum: 0 });
        return;
      }
      case 'deedSold': {
        if (sales?.seat !== seat) sales = { seat, total: 0, row: rows.length };
        sales.total += event.amount;
        rows[sales.row] = { seat, text: uk.toast.sold(other, money(sales.total)), sum: 0 };
        return;
      }
      case 'wentBankrupt':
        rows.push({ seat, text: uk.toast.bankrupt(other), sum: 0 });
    }
  }

  // The turn is the person's again: the recap opens, and the live region says it with the sums in full.
  function announce(after: GameState) {
    store.recap = rows;
    rows = [];
    const name = after.seats[store.yourSeat as SeatId]?.name ?? '';
    const full = store.recap.map((row) => (row.sum ? `${row.text} ${inFull(row.sum)}` : row.text));
    store.heard = [uk.recap.yourTurn(name), ...full].join(' ');
  }

  return {
    name: 'journal',
    hear(event, _shown, after) {
      const line = journalLine(event, after, store.yourSeat);
      if (line) store.journal = [line, ...store.journal];
      recap(event, after);
    },
    snapshot(state, recent) {
      rows = [];
      sales = null;
      store.recap = null;
      store.journal = recent
        .map((event) => journalLine(event, state, store.yourSeat))
        .filter((line) => line !== null)
        .reverse();
    },
  };
}
