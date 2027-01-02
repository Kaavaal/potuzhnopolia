// What the page knows: the state on the screen, the batches still to be shown, and what the subscribers have written
// for the components (docs/architecture.md section 8). Components see it as view.ts says.
import type { ClientMessage, ServerMessage } from '@game/protocol';
import {
  type Action,
  canOffer,
  type GameEvent,
  type GameState,
  legalActions,
  type SeatId,
  tradeAllowed,
} from '@game/rules';
import type { Bids, BoardView, ConnectionState, Drawn, GameView, RecapRow, Sale, Toast } from './view.js';

// The last seconds of a decision are said and shown bold.
const SOON = 15;

// What only the person of a seat, or the stand-in for them, brings about: the event of each action.
const EVENT_OF: Partial<Record<Action['type'], GameEvent['type']>> = {
  roll: 'rolled',
  payFine: 'finePaid',
  wait: 'jailWaited',
  buy: 'deedBought',
  decline: 'purchaseDeclined',
  bid: 'bidPlaced',
  pass: 'bidPassed',
  build: 'floorBuilt',
  proposeTrade: 'tradeProposed',
  acceptTrade: 'tradeAccepted',
  declineTrade: 'tradeDeclined',
};
const DECISIONS = Object.values(EVENT_OF);
// An offer is of the seat it comes from, the answer of the one it was made to.
function seatOf(event: GameEvent): SeatId | null {
  if ('trade' in event) return event.type === 'tradeProposed' ? event.trade.from : event.trade.to;
  return 'seat' in event ? event.seat : null;
}
const decidedBy = (event: GameEvent, seat: SeatId | null) =>
  seat !== null &&
  seatOf(event) === seat &&
  DECISIONS.includes(event.type) &&
  !(event.type === 'bidPassed' && event.reason === 'cash');

export class Store implements GameView, BoardView {
  // What the press of the person brought about, as against the stand-in deciding for them.
  readonly own = new WeakSet<GameEvent>();
  // What the live region has said, written by listen/toasts.ts: the recap does not say it again.
  readonly said = new WeakSet<GameEvent>();
  #shown = $state.raw<GameState | null>(null);
  // The same value outside the rune, for over/ and the scene.
  board: GameState | null = null;

  // Changed only by `evolve`, in playback, or replaced by a snapshot.
  get shown() {
    return this.#shown;
  }
  set shown(state: GameState | null) {
    this.board = state;
    this.#shown = state;
  }

  yourSeat = $state.raw<SeatId | null>(null);
  host = $state.raw<SeatId | null>(null);
  connection = $state.raw<ConnectionState>('connecting');
  // The batches not yet shown, the one being shown first.
  queue = $state.raw<GameEvent[][]>([]);
  // «Чекати на мене»: a bot's turn is over and the next one waits for the person.
  stopped = $state.raw(false);
  // An action is on its way.
  waiting = $state.raw(false);
  gathering = $state.raw<GameView['gathering']>(null);
  table = $state.raw<GameView['table']>(null);
  left = $state.raw<GameView['left']>(null);

  // Written by listen/.
  toast = $state.raw<Toast | null>(null);
  notice = $state.raw<Toast | null>(null);
  heard = $state.raw('');
  journal = $state.raw<string[]>([]);
  recap = $state.raw<RecapRow[] | null>(null);
  sale = $state.raw<Sale | null>(null);
  bids = $state.raw<Bids>({});
  drawn = $state.raw<Drawn | null>(null);
  finale = $state.raw(false);
  book = $state.raw<GameEvent[] | null>(null);

  // The version at the end of the queue, what this browser has; null asks the next hello for a snapshot.
  version: number | null = null;
  // Grows with every snapshot: what was being played is dropped.
  epoch = 0;
  recent: GameEvent[] = [];
  // Until when the room waits for a seat, by the `performance.now()` of this page.
  deadline: { seat: SeatId; until: number } | null = null;
  // The stand-in has decided for this person since they last began a turn themselves.
  missed = $state.raw(false);
  // The last action of this page and the version it was sent at.
  #acted: { version: number; type: Action['type'] } | null = null;
  // The batches after a `hello`: who was away in them is not told.
  #catching = false;
  // The batch with a decision of this seat: the next `table` tells whose it was.
  #decided: GameEvent[] = [];
  // Given by the session; false when there is no line.
  send: (message: ClientMessage) => boolean = () => false;
  // Given by the session: the gate of the playback.
  hold: GameView['hold'] = () => () => {};
  sat: () => void = () => {};
  skip: () => void = () => {};
  hurry: () => void = () => {};

  // Answers 'gap' when batches were missed.
  receive(message: ServerMessage): 'gap' | undefined {
    switch (message.type) {
      case 'snapshot':
        this.epoch++;
        this.queue = [];
        this.shown = message.state;
        this.version = message.version;
        this.recent = message.recent;
        this.yourSeat = message.yourSeat;
        this.host = message.host;
        this.gathering = null;
        this.waiting = false;
        return;
      case 'events': {
        if (message.from !== this.version) return 'gap';
        this.version = message.version;
        this.queue = [...this.queue, message.events];
        this.waiting = false;
        const decisions = message.events.filter((event) => decidedBy(event, this.yourSeat)).map(({ type }) => type);
        if (decisions.length === 0) return;
        const acted = this.#acted;
        const own = message.from === acted?.version && decisions.join() === EVENT_OF[acted.type];
        if (own) for (const event of message.events) if (seatOf(event) === this.yourSeat) this.own.add(event);
        if (!own && (this.#catching || this.away)) this.missed = true;
        else this.#decided = message.events;
        return;
      }
      case 'gathering':
        this.gathering = message;
        this.yourSeat = message.yourSeat;
        this.host = message.host;
        return;
      case 'table':
        this.table = message;
        this.deadline = message.deadline && {
          seat: message.deadline.seat,
          until: performance.now() + message.deadline.leftMs,
        };
        if (this.#decided.length > 0 && this.away) {
          this.missed = true;
          for (const event of this.#decided) this.own.delete(event);
        }
        this.#catching = false;
        this.#decided = [];
        return;
      case 'refused':
        this.waiting = false;
    }
  }

  setConnection(state: ConnectionState) {
    this.connection = state;
    // What was sent over a lost line is shown by the batches of the next hello.
    if (state === 'live') this.#catching = true;
    else this.waiting = false;
  }

  // Whole seconds, rounded up.
  count() {
    const { deadline, left } = this;
    if (!deadline) {
      this.left = null;
      return;
    }
    const { seat, until } = deadline;
    const seconds = Math.max(0, Math.ceil((until - performance.now()) / 1000));
    if (left?.seat !== seat || left.seconds !== seconds) this.left = { seat, seconds, soon: seconds <= SOON };
  }

  get away() {
    return this.yourSeat !== null && (this.table?.seats[this.yourSeat]?.away ?? false);
  }

  get friends() {
    return (this.shown?.seats.filter((seat) => seat.kind === 'human').length ?? 0) > 1;
  }

  get playing() {
    return this.queue.length > 0;
  }

  get ready() {
    return this.connection === 'live' && !this.waiting;
  }

  choices(): Action[] {
    const { shown, yourSeat } = this;
    return !shown || yourSeat === null || this.playing ? [] : legalActions(shown, yourSeat);
  }

  // Deals are too many to list, so an offer is asked of the engine as `apply` asks it; all else has to be a choice.
  #allows(action: Action) {
    if (action.type !== 'proposeTrade') return this.choices().some((choice) => choice.type === action.type);
    const { shown, yourSeat } = this;
    if (!shown || yourSeat === null || this.playing) return false;
    const { to, give, take } = action;
    return canOffer(shown, yourSeat) && tradeAllowed(shown, { from: yourSeat, to, give, take });
  }

  act(action: Action) {
    const { version, shown } = this;
    if (version === null || !this.ready || !this.#allows(action)) return;
    if (shown?.turn === this.yourSeat && shown.phase === 'roll') this.missed = false;
    this.#acted = { version, type: action.type };
    this.waiting = this.send({ type: 'act', version, action });
  }

  start() {
    this.waiting = this.send({ type: 'start' });
  }

  back() {
    this.send({ type: 'back' });
  }

  closeFinale() {
    this.finale = false;
  }

  closeRecap() {
    this.recap = null;
  }

  closeSale() {
    this.sale = null;
  }

  closeDrawn() {
    this.drawn = null;
  }
}
