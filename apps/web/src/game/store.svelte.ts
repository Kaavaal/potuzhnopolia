// What the page knows: the state on the screen, the batches still to be shown, and what the subscribers have written
// for the components (docs/architecture.md section 8). Components see it as view.ts says.
import type { ClientMessage, ServerMessage } from '@game/protocol';
import { type Action, type GameEvent, type GameState, legalActions, type SeatId } from '@game/rules';
import type { Bids, BoardView, ConnectionState, Drawn, GameView, RecapRow, Sale, Toast } from './view.js';

export class Store implements GameView, BoardView {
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
  deadline = $state.raw<GameView['deadline']>(null);

  // Written by listen/.
  toast = $state.raw<Toast | null>(null);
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
  // Given by the session; false when there is no line.
  send: (message: ClientMessage) => boolean = () => false;
  // Given by the session: the gate of the playback.
  hold: GameView['hold'] = () => () => {};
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
      case 'events':
        if (message.from !== this.version) return 'gap';
        this.version = message.version;
        this.queue = [...this.queue, message.events];
        this.waiting = false;
        return;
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
        return;
      case 'refused':
        this.waiting = false;
    }
  }

  setConnection(state: ConnectionState) {
    this.connection = state;
    // What was sent over a lost line is shown by the batches of the next hello.
    if (state !== 'live') this.waiting = false;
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

  act(action: Action) {
    const { version } = this;
    if (version === null || !this.ready || !this.choices().some((choice) => choice.type === action.type)) return;
    this.waiting = this.send({ type: 'act', version, action });
  }

  start() {
    this.send({ type: 'start' });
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
