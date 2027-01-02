// What a component may read and call: nothing else of game/, api/ or listen/ is for table/. over/ and the scene take
// BoardView. To build against the recorded game without a room: `pnpm --filter @game/web dev`, then `/?recorded`.
import type { ServerMessage } from '@game/protocol';
import type { Action, CardId, GameEvent, GameState, SeatId } from '@game/rules';
import type { ConnectionState } from '../api/connection.js';

export type { ConnectionState };

export interface Toast {
  title: string;
  note?: string;
  // The title with its sums in full, for the window of an auction.
  full?: string;
  // Whose colour it takes.
  seat?: SeatId;
  // 'auction': in its window while that is open, then over the board.
  at: 'board' | 'dice' | 'auction';
}

// The last thing each seat did in the auction that is open: the sum it bid, or why it passed.
export type Bids = Partial<Record<SeatId, number | 'choice' | 'cash'>>;

// What happened since the person's turn: to the others, and what the stand-in did for the person. `sum` is what it was to
// the person: got, lost or 0.
export interface RecapRow {
  seat: SeatId;
  text: string;
  // The same with its sums in full.
  full: string;
  sum: number;
}

// The window after a forced sale, or after the person's own bankruptcy (design-spec.md section 10).
export interface Sale {
  // `floor`: which floor of the place went; none: the place itself.
  rows: { space: number; amount: number; floor?: number }[];
  paid: number;
  missing: number;
  left: number;
  // The round of the bankruptcy.
  bankrupt: number | null;
}

// A card the person has drawn, until the window is closed.
export interface Drawn {
  card: CardId;
  space: number;
}

type Message<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

// For a frame loop: plain values, no rune stands behind them.
export interface BoardView {
  // The state on the screen, the same object as `GameView.shown`. Read it each frame.
  readonly board: GameState | null;
}

// For components: every property redraws what reads it.
export interface GameView {
  // The state on the screen, one event behind what is being shown. Standings and prices come from the queries of
  // @game/rules on it.
  readonly shown: GameState | null;
  // null: a viewer.
  readonly yourSeat: SeatId | null;
  readonly host: SeatId | null;
  readonly connection: ConnectionState;
  readonly gathering: Message<'gathering'> | null;
  readonly table: Pick<Message<'table'>, 'seats'> | null;
  // How long the room still waits for the seat that must decide, `soon` in the last seconds; null: nobody is hurried.
  readonly left: { seat: SeatId; seconds: number; soon: boolean } | null;
  // The stand-in plays for this person.
  readonly away: boolean;
  // The stand-in has decided for this person since they last began a turn themselves.
  readonly missed: boolean;
  // More than one person has a seat.
  readonly friends: boolean;
  // Events are still being shown.
  readonly playing: boolean;
  // Playback stands after a bot's turn until `hurry` (the setting «Чекати на мене»).
  readonly stopped: boolean;

  // What this person has to decide on the state on the screen. A window that asks opens by this, and by
  // `shown.auction` and `shown.trade`, never by `shown.phase`: a finished game keeps its last one.
  choices(): Action[];
  // False while the line is down or an action is on its way: the buttons that act are off.
  readonly ready: boolean;
  // Sends one of `choices()`, or an offer of a trade the engine allows; anything else, or anything while not ready, does
  // nothing.
  act(action: Action): void;
  start(): void;
  // This browser has just taken a seat at the gathering table: says hello again, with its token.
  sat(): void;
  back(): void;
  // A window that waits for the person: playback stands still until the returned function is called. With `all` false
  // only the bots wait, for a window that is read and not answered.
  hold(all?: boolean): () => void;
  // Plays what is still to be shown without pauses.
  skip(): void;
  // Ends the pauses of the one turn that is being shown, or goes on when playback has stopped after a bot's turn.
  hurry(): void;

  readonly toast: Toast | null;
  // About a person who has gone or come back: no event, it stands before the toast.
  readonly notice: Toast | null;
  // For the polite live region, sums in full.
  readonly heard: string;
  // Newest first.
  readonly journal: string[];
  // Set when the turn comes back, empty when nothing concerned anybody; null after the next roll, a waited turn or
  // `closeRecap`.
  readonly recap: RecapRow[] | null;
  readonly sale: Sale | null;
  readonly bids: Bids;
  readonly drawn: Drawn | null;
  // The podium stands on the board: first alone, while `playing`, then beside the result until `closeFinale`.
  readonly finale: boolean;
  // Every event of the game once it is over; null when this page has missed a part of it.
  readonly book: readonly GameEvent[] | null;
  closeFinale(): void;
  closeRecap(): void;
  closeSale(): void;
  closeDrawn(): void;
}
