// What the page knows: the state on the screen, the batches still to be shown, and what the subscribers have written
// for the components (docs/architecture.md section 8).
import type { ServerMessage } from '@game/protocol';
import { type Action, type GameEvent, type GameState, legalActions, type SeatId } from '@game/rules';
import type { ConnectionState } from '../api/connection.js';

export interface Toast {
  title: string;
  note?: string;
  // Whose colour it takes.
  seat?: SeatId;
  at: 'board' | 'dice';
}

// What happened to the others since the person's turn. `sum` is what it was to the person: got, lost or 0.
export interface RecapRow {
  seat: SeatId;
  text: string;
  sum: number;
}

// The window after a forced sale, or after the person's own bankruptcy (design-spec.md section 10).
export interface Sale {
  rows: { space: number; amount: number }[];
  paid: number;
  missing: number;
  left: number;
  // The round of the bankruptcy.
  bankrupt: number | null;
}

type Message<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

export class Store {
  // Changed only by `evolve`, in playback, or replaced by a snapshot.
  shown = $state.raw<GameState | null>(null);
  yourSeat = $state.raw<SeatId | null>(null);
  host = $state.raw<SeatId | null>(null);
  connection = $state.raw<ConnectionState>('connecting');
  // The batches not yet shown, the one being shown first.
  queue = $state.raw<GameEvent[][]>([]);
  // An action is on its way.
  waiting = $state.raw(false);
  gathering = $state.raw<Message<'gathering'> | null>(null);
  table = $state.raw<Message<'table'> | null>(null);

  // Written by listen/.
  toast = $state.raw<Toast | null>(null);
  // The polite live region.
  heard = $state.raw('');
  // Newest first.
  journal = $state.raw<string[]>([]);
  recap = $state.raw<RecapRow[] | null>(null);
  sale = $state.raw<Sale | null>(null);

  // The version at the end of the queue, what this browser has.
  version: number | null = null;
  // Grows with every snapshot: what was being played is dropped.
  epoch = 0;
  recent: GameEvent[] = [];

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

  // What the person's buttons may do now.
  actions(): Action[] {
    const { shown, yourSeat } = this;
    if (!shown || yourSeat === null) return [];
    if (this.connection !== 'live' || this.waiting || this.queue.length > 0) return [];
    return legalActions(shown, yourSeat);
  }
}
