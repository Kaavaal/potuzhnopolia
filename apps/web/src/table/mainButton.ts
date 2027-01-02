// The one main button (design-spec.md section 3): the next thing to do, with every label it will ever have.
import { type Action, actor, type GameState, JAIL_FINE, legalActions, type SeatId } from '@game/rules';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';

export interface Playback {
  // Events are still being shown.
  playing: boolean;
  // The line is up and no action is on its way.
  ready: boolean;
  // Playback stands after a bot's turn until «Далі».
  waits?: boolean;
}

export interface Main {
  label: string;
  // 'move' sends `action`, 'skip' hurries the bots, 'next' goes on, 'friend' only says, 'again' starts a new game.
  kind: 'move' | 'skip' | 'next' | 'friend' | 'again';
  action?: Action;
  off: boolean;
  // Whose time stands on it, when somebody is waited for.
  seat?: SeatId;
}

// These are answered in the window that asks, so the main button is not there.
const ASKED: readonly Action['type'][] = ['buy', 'bid', 'pass', 'acceptTrade'];
// The order in which one move of the person becomes the label.
const MOVES = ['roll', 'payFine', 'wait', 'endTurn'] as const;
const LABELS = {
  roll: () => uk.button.roll,
  payFine: () => uk.button.payAndRoll(money(JAIL_FINE)),
  wait: () => uk.button.wait,
  endTurn: () => uk.button.endTurn,
};

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function mainButton(
  shown: GameState | null,
  yourSeat: SeatId | null,
  { playing, ready, waits }: Playback,
): Main | null {
  if (!shown) return null;
  if (shown.status === 'finished' && !playing) return { kind: 'again', label: uk.button.again, off: false };
  if (yourSeat === null) return null;
  if (waits) return { kind: 'next', label: uk.button.next, off: false };
  const mine = legalActions(shown, yourSeat);
  // A floor is being shown: the turn is still there to be ended.
  if (playing && mine.some((action) => action.type === 'endTurn')) {
    return { kind: 'move', label: LABELS.endTurn(), action: { type: 'endTurn' }, off: true, seat: yourSeat };
  }
  if (!playing) {
    if (mine.some((action) => ASKED.includes(action.type))) return null;
    for (const type of MOVES) {
      const action = mine.find((other) => other.type === type);
      if (action) return { kind: 'move', label: LABELS[type](), action, off: !ready, seat: yourSeat };
    }
  }
  if (shown.trade?.from === yourSeat) {
    return { kind: 'friend', label: uk.button.awaiting, off: true, seat: shown.trade.to };
  }
  const decides = shown.auction || shown.trade ? actor(shown) : shown.turn;
  // The person's own bid or the result after it, while it is being shown: the turn is another's.
  const seat = shown.auction && decides === yourSeat ? shown.turn : decides;
  // The person's own throw, while it is being shown.
  if (seat === yourSeat) return { kind: 'move', label: uk.button.roll, off: true, seat };
  const other = shown.seats[seat] as GameState['seats'][number];
  if (other.kind === 'bot') {
    const label = shown.seats[yourSeat]?.bankrupt ? uk.friends.skip : uk.button.skip;
    return { kind: 'skip', label, off: !playing, seat: yourSeat };
  }
  return { kind: 'friend', label: uk.button.friendTurn(other.name), off: true, seat };
}
