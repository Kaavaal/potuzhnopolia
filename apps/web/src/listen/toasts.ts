// The toast over the board and the polite live region (docs/architecture.md section 8), and the data of the windows of
// a forced sale and of the person's own card. Waited for only as long as the toast is read.
import { type GameEvent, type GameState, holdsDistrict, legalActions, rentFor, type SeatId } from '@game/rules';
import { endsTurn, type Pace, waitsAfterTurn } from '../game/playback.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import type { Sale, Toast } from '../game/view.js';
import { inFull, money } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import { CARD_TEXT, TAX_TEXT } from '../talk/places.js';
import { collectedBy, districtName, placeAcc, placeId, placeShort, sideText } from './board.js';
import { journalLine } from './journal.js';
import { spoken } from './spoken.js';

type Sum = (amount: number) => string;

const SILENT: [number, number] = [0, 0];
// The base of the reading time on a bot's turn and on a person's, from the look.
const TIMES: Record<GameEvent['type'], [number, number]> = {
  rolled: [500, 250],
  salaryPaid: [600, 1100],
  cannotAfford: [600, 1200],
  purchaseDeclined: [600, 600],
  deedBought: [650, 1100],
  auctionWon: [650, 1100],
  auctionUnsold: [600, 600],
  cardDrawn: [600, 1100],
  cardCollected: [500, 1200],
  cardPaid: [500, 1200],
  sentToJail: [500, 1200],
  finePaid: [500, 1200],
  jailWaited: [500, 600],
  rentPaid: [750, 1300],
  taxPaid: [500, 1200],
  deedSold: [650, 1100],
  floorSold: [650, 1100],
  wentBankrupt: [750, 1300],
  moved: SILENT,
  purchaseOffered: SILENT,
  auctionStarted: SILENT,
  bidAsked: SILENT,
  bidPlaced: SILENT,
  bidPassed: SILENT,
  turnStarted: SILENT,
  gameFinished: SILENT,
  floorBuilt: [650, 1100],
  // Said by the build bar.
  buildStarted: SILENT,
  tradeProposed: [650, 1100],
  tradeAccepted: [900, 1300],
  tradeDeclined: [650, 1200],
};
const AT: Partial<Record<GameEvent['type'], Toast['at']>> = {
  rolled: 'dice',
  auctionWon: 'auction',
  auctionUnsold: 'auction',
};
// The sum of a bot's throw at «Швидко», where the dice themselves are quick.
const QUICK_SUM = 80;
// Between one turn and the next.
const BREATH = 200;
// How long a refusal is read. It is no event, so it has no pace and a hurry does not take it away.
const REFUSAL = 1200;
// The same for who has gone or come back, a longer text.
const NOTICE = 3000;

// Said once, by the purchase that makes the district whole.
const wholeLine = (own: boolean, space: number) =>
  (own ? uk.toast.yourDistrict : uk.toast.wholeDistrict)(districtName(space));

export function toastFor(
  event: GameEvent,
  after: GameState,
  yourSeat: SeatId | null,
  sum: Sum,
): Omit<Toast, 'at'> | null {
  const by = (seat: SeatId) => who(after.seats[seat] as GameState['seats'][number], yourSeat);
  switch (event.type) {
    case 'rolled':
      return { title: uk.toast.rolled(by(event.seat), ...event.dice) };
    case 'salaryPaid':
      return { title: uk.toast.salary(by(event.seat), sum(event.amount)), note: uk.toast.salaryNote(placeShort(0)) };
    case 'cannotAfford': {
      const missing = sum(event.price - (after.seats[event.seat]?.cash ?? 0));
      return {
        title: uk.toast.cannotAfford(placeAcc(event.space)),
        note: uk.toast.cannotAffordNote(by(event.seat), missing),
      };
    }
    case 'purchaseDeclined':
      return { title: uk.toast.declined(by(event.seat)), note: uk.toast.declinedNote(by(event.seat)) };
    case 'auctionWon': {
      const whole = holdsDistrict(after, event.seat, event.space);
      const title = uk.toast.won(by(event.seat), placeShort(event.space), placeAcc(event.space), sum(event.amount));
      return { title, ...(whole && { note: wholeLine(event.seat === yourSeat, event.space) }), seat: event.seat };
    }
    case 'auctionUnsold':
      return { title: uk.toast.unsold, note: uk.toast.unsoldNote(placeShort(event.space)) };
    case 'deedBought': {
      const whole = holdsDistrict(after, event.seat, event.space);
      return {
        title: uk.toast.bought(by(event.seat), placeShort(event.space), placeAcc(event.space)),
        note: whole ? wholeLine(event.seat === yourSeat, event.space) : `−${sum(event.price)}`,
      };
    }
    case 'rentPaid':
      return {
        title: uk.toast.rent(by(event.seat), sum(event.amount)),
        note: uk.toast.rentNote(by(event.to), placeAcc(event.space)),
        seat: event.to,
      };
    case 'taxPaid': {
      const lines = TAX_TEXT[placeId(event.space) as keyof typeof TAX_TEXT];
      const note = uk.toast.taxNote(by(event.seat), lines[after.round % 2]);
      return { title: uk.toast.tax(placeShort(event.space), sum(event.amount)), ...(note && { note }) };
    }
    // The person's own card has a window.
    case 'cardDrawn':
      if (event.seat === yourSeat) return null;
      return uk.toast.card(by(event.seat), CARD_TEXT[event.card]);
    case 'cardCollected':
      return { title: uk.toast.cardCollected(by(event.seat), sum(event.amount)) };
    case 'cardPaid':
      return { title: uk.toast.cardPaid(by(event.seat), sum(event.amount)) };
    case 'sentToJail':
      return uk.toast.jail(by(event.seat));
    case 'finePaid':
      return { title: uk.toast.fine(by(event.seat), sum(event.amount)) };
    case 'jailWaited':
      return { title: uk.toast.waited(by(event.seat)) };
    case 'wentBankrupt':
      return event.seat === yourSeat ? null : { title: uk.toast.bankrupt(by(event.seat)) };
    // `toasts` collects the sales of one payment into one toast.
    case 'deedSold':
    case 'floorSold':
      return null;
    // Seen on the board and in the windows.
    case 'moved':
    case 'purchaseOffered':
    case 'auctionStarted':
    case 'bidAsked':
    case 'bidPlaced':
    case 'bidPassed':
    case 'turnStarted':
    case 'gameFinished':
      return null;
    case 'floorBuilt': {
      const floors = uk.card.floors(after.deeds[event.space]?.floors ?? 0);
      const title = uk.toast.built(placeShort(event.space), floors, sum(rentFor(after, event.space, 0)));
      // A bot's floor is told with its name and in its colour.
      return { title, ...(event.seat !== yourSeat && { note: by(event.seat).name, seat: event.seat }) };
    }
    case 'tradeProposed': {
      const { from, to, give, take } = event.trade;
      // The one who is asked has the window, the one who asks has just closed theirs.
      if (from === yourSeat || to === yourSeat) return null;
      return {
        title: uk.trade.proposes(by(from), by(to)),
        note: uk.trade.swap(sideText(give, sum), sideText(take, sum)),
      };
    }
    case 'tradeAccepted': {
      const { from, to, give, take } = event.trade;
      const [a, b] = [by(from), by(to)];
      // Said of the person, and of a deal of the others of who offered it.
      const [one, got, gave] = b.you ? [b, give, take] : [a, take, give];
      const text = sideText(got, sum);
      return {
        title: a.you || b.you ? uk.trade.agreed((a.you ? b : a).name) : uk.trade.swapped(a, b),
        note:
          collectedBy(event.trade, after, yourSeat).join('. ') ||
          (text ? uk.trade.gets(one, text) : uk.trade.gives(one, sideText(gave, sum))),
      };
    }
    case 'tradeDeclined': {
      const { from, to } = event.trade;
      if (from === yourSeat) return { title: uk.trade.refused(by(to)), note: uk.trade.refusedNote };
      return { title: uk.trade.refuses(by(to)) };
    }
    case 'buildStarted':
      return null;
  }
}

// «Тепер ваше: JYSK!» ends by itself.
const sentences = (title: string, note?: string) =>
  note ? `${title}${/[!?.…]$/.test(title) ? '' : '.'} ${note}` : title;

// `settled`: when the dice of the last throw lie, where they are seen to roll.
export function toasts(store: Store, pace: Pace, settled?: () => Promise<unknown>): Subscriber {
  // The forced sales of one payment, until the payment itself comes.
  let sold: { seat: SeatId; rows: Sale['rows']; events: GameEvent[]; cash: number } | null = null;
  // The last payment of the person, until the next event tells whether it was enough.
  let paid: Sale | null = null;
  // The person's own throw: a region that changes twice in a moment is not heard, so it is said with where it led.
  let thrown: string | null = null;
  // The refusal that is being read.
  let refusal: Toast | null = null;
  // The last message, when the live region has not said it.
  let unsaid: { toast: Toast; text: string; events: GameEvent[] } | null = null;

  function announce(text: string, events: GameEvent[]) {
    store.heard = text;
    for (const event of events) store.said.add(event);
  }

  // The window of a forced sale or of the bankruptcy, which always follows its payment at once.
  function settle(event: GameEvent, shown: GameState) {
    if (!paid) return;
    if (event.type === 'wentBankrupt') store.sale = { ...paid, missing: 0, bankrupt: shown.round };
    else if (paid.rows.length > 0) store.sale = paid;
    paid = null;
  }

  // The last message of this turn is there until the person goes on, in a hurried turn too.
  const stays = () => waitsAfterTurn(store, pace);

  // `sales`: the events the message tells of, when it is not the payment itself.
  function show(event: GameEvent, said: Omit<Toast, 'at'>, live: Omit<Toast, 'at'>, sales?: GameEvent[]) {
    // The play-out is not announced.
    if (pace.hurried && !(pace.rushing && stays())) return;
    const type = sales ? 'deedSold' : event.type;
    const at = AT[type] ?? 'board';
    const toast: Toast = { ...said, ...(at === 'auction' && { full: live.title }), at };
    if (!refusal) {
      store.toast = toast;
      const text = sentences(live.title, live.note);
      const events = sales ?? [event];
      unsaid = null;
      if (event.type === 'rolled' && event.seat === store.yourSeat) thrown = live.title;
      else if (spoken(event, pace, store.yourSeat)) announce(text, events);
      else unsaid = { toast, text, events };
    }
    const [bot, person] = TIMES[type];
    const ms = pace.botsTurn ? bot : person;
    // The sum stays over the dice while the piece walks.
    if (type === 'rolled') return pace.sleep(pace.quick ? QUICK_SUM : ms);
    return pace.read(ms, `${said.title} ${said.note ?? ''}`).then(() => {
      if (store.toast === toast && !stays()) store.toast = null;
    });
  }

  // Not after a snapshot that came meanwhile.
  function later(when: Promise<unknown>, act: () => unknown) {
    const { epoch } = store;
    return when.then(() => (store.epoch === epoch ? act() : undefined));
  }

  function say(event: GameEvent, after: GameState) {
    const said = toastFor(event, after, store.yourSeat, money);
    const live = toastFor(event, after, store.yourSeat, inFull);
    // A whole district takes the place of the sums on the toast; the live region says both.
    if (live && event.type === 'tradeAccepted') {
      const deal = journalLine(event, after, store.yourSeat);
      live.note = [deal, ...collectedBy(event.trade, after, store.yourSeat)].join('. ');
    }
    // The window of the auction has the name of the place, and nobody is in it yet.
    if (live && event.type === 'purchaseDeclined') live.title = journalLine(event, after, store.yourSeat) as string;
    return said && live ? show(event, said, live) : undefined;
  }

  return {
    name: 'toasts',
    hear(event, shown, after) {
      const silent = !toastFor(event, after, store.yourSeat, money);
      // An auction always ends with a message of its own, so the one before it goes when its window opens.
      const last = silent && !endsTurn(event) && !after.auction && stays();
      const left = (event.type === 'moved' && store.toast?.at === 'dice') || last;
      if (!refusal && !left) store.toast = null;
      settle(event, shown);
      switch (event.type) {
        case 'deedSold':
        case 'floorSold':
          sold ??= { seat: event.seat, rows: [], events: [], cash: shown.seats[event.seat]?.cash ?? 0 };
          sold.events.push(event);
          sold.rows.push({
            space: event.space,
            amount: event.amount,
            ...(event.type === 'floorSold' && { floor: shown.deeds[event.space]?.floors ?? 0 }),
          });
          return;
        case 'rentPaid':
        case 'taxPaid':
        case 'cardPaid': {
          const sales = sold;
          sold = null;
          if (event.seat === store.yourSeat) {
            paid = {
              rows: sales?.rows ?? [],
              paid: event.amount,
              missing: sales ? event.amount - sales.cash : 0,
              left: after.seats[event.seat]?.cash ?? 0,
              bankrupt: null,
            };
          } else if (sales) {
            const total = sales.rows.reduce((all, row) => all + row.amount, 0);
            const seller = who(after.seats[sales.seat] as GameState['seats'][number], store.yourSeat);
            const first = show(
              event,
              { title: uk.toast.sold(seller, money(total)) },
              { title: uk.toast.sold(seller, inFull(total)) },
              sales.events,
            );
            return first && later(first, () => say(event, after));
          }
          return say(event, after);
        }
        case 'buildStarted':
          // The bar comes with no toast: a screen reader is told of it here.
          if (event.seat === store.yourSeat && !pace.hurried) {
            const places = legalActions(after, event.seat).filter((action) => action.type === 'build').length;
            store.heard = uk.build.title(places);
          }
          return;
        case 'cardDrawn':
          if (event.seat !== store.yourSeat) return say(event, after);
          // Playback stands until the window is closed, so a forced sale that pays the card comes after it.
          store.drawn = { card: event.card, space: event.space };
          return;
        case 'moved':
          // Seen on the board only: the next thing may be somebody else's throw.
          if (event.seat === store.yourSeat && !pace.hurried) {
            const where = journalLine(event, after, store.yourSeat) as string;
            store.heard = thrown ? `${thrown}. ${where}` : where;
          }
          thrown = null;
          return;
        case 'turnStarted':
          return pace.sleep(BREATH);
        case 'rolled':
          return settled ? later(settled(), () => say(event, after)) : say(event, after);
        default:
          return say(event, after);
      }
    },
    // What stays on the screen for the person is said, however fast the turn went.
    stopped() {
      if (unsaid && store.toast === unsaid.toast) announce(unsaid.text, unsaid.events);
      unsaid = null;
    },
    snapshot() {
      sold = null;
      paid = null;
      thrown = null;
      refusal = null;
      store.toast = null;
      store.heard = '';
      store.sale = null;
      store.drawn = null;
    },
    table(seats, before) {
      const said = seats.flatMap(({ away }, seat) => {
        const person = store.shown?.seats[seat];
        if (!person || seat === store.yourSeat || away === before[seat]?.away) return [];
        return away ? uk.friends.left(person.name) : uk.friends.back(person.name);
      });
      // At the end nobody is away any more, and nobody has come.
      const ends = store.queue.flat().some((event) => event.type === 'gameFinished');
      if (said.length === 0 || ends || store.shown?.status !== 'active') return;
      const notice: Toast = { title: said.join('. '), at: 'board' };
      store.notice = notice;
      store.heard = notice.title;
      setTimeout(() => {
        if (store.notice === notice) store.notice = null;
      }, NOTICE);
    },
    soon() {
      store.heard = uk.friends.soon;
    },
    refused(code) {
      if (code !== 'conflict') return;
      const toast: Toast = { title: uk.toast.conflict, at: 'board' };
      refusal = toast;
      store.toast = toast;
      store.heard = uk.toast.conflict;
      setTimeout(() => {
        if (refusal !== toast) return;
        refusal = null;
        store.toast = null;
      }, REFUSAL);
    },
  };
}
