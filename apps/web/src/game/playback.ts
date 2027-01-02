// Takes events from the queue one at a time, tells the subscribers and keeps the pace (docs/architecture.md section 8).
import { evolve, type GameEvent, type GameState } from '@game/rules';
import type { Store } from './store.svelte.js';
import { type Subscriber, tell } from './subscribers.js';

interface Step {
  // The factor of pauses.
  pause: number;
  // The time a letter is read, in ms.
  letter: number;
  // The walking speed of a piece.
  walk: number;
}
// The look's four speeds of the bots: «Спокійно», «Звичайно», «Швидко», «Миттєво». Of the last only the results of
// auctions, the person's answer to an offer and the finale are seen, all else is hurried.
const BOTS: readonly Step[] = [
  { pause: 3, letter: 75, walk: 0.8 },
  { pause: 1.8, letter: 45, walk: 1.65 },
  { pause: 1, letter: 15, walk: 2.4 },
  { pause: 1, letter: 0, walk: 2.4 },
];
const USUAL = 1;
const QUICK = 2;
const AT_ONCE = 3;
// A person's turn, the own one or a friend's, has one pace.
const PEOPLE: Step = { pause: 1, letter: 0, walk: 1.15 };
// A bot thinks before its bid or pass: 0.9 s at «Звичайно» (design-spec.md section 8).
const THINKS = 500;

// The bot whose answer in an auction the event is. A seat without the cash is not asked, so it does not think.
const answering = (event: GameEvent, { seats }: GameState) =>
  (event.type === 'bidPlaced' || (event.type === 'bidPassed' && event.reason === 'choice')) &&
  seats[event.seat]?.kind === 'bot';

interface Sleeper {
  wake(): void;
  // Measures the pause anew, from its beginning.
  aim(): void;
}

export class Pace {
  hurried = false;
  // A press on the board: the turn that is being played goes without pauses.
  rushing = false;
  // What is being shown was decided by a bot: its turn, or its bid in anybody's.
  botsTurn = false;
  // One person plays, so a window that is only read can make the bots wait for it.
  alone = true;
  #speed = USUAL;
  #wait = false;
  #sleepers = new Set<Sleeper>();
  #holds = new Set<{ all: boolean }>();
  #waiting: (() => void)[] = [];

  // The speed and «Чекати на мене», as the person has them now. A pause that runs gets its new length at once.
  choose(speed: number, wait: boolean) {
    this.#speed = speed;
    this.#wait = wait;
    for (const sleeper of this.#sleepers) sleeper.aim();
  }

  get #step(): Step {
    return this.botsTurn ? (BOTS[this.#speed] as Step) : PEOPLE;
  }

  // Every pause of the page goes through here.
  #pause(length: () => number): Promise<void> {
    if (this.hurried) return Promise.resolve();
    return new Promise((resolve) => {
      const since = performance.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const sleeper = {
        wake: () => {
          clearTimeout(timer);
          this.#sleepers.delete(sleeper);
          resolve();
        },
        aim() {
          clearTimeout(timer);
          timer = setTimeout(sleeper.wake, length() - (performance.now() - since));
        },
      };
      this.#sleepers.add(sleeper);
      sleeper.aim();
    });
  }

  sleep(ms: number): Promise<void> {
    return this.#pause(() => ms * this.#step.pause);
  }

  // A pause in which a message is read: on a bot's turn a longer text makes a longer pause.
  read(ms: number, text: string): Promise<void> {
    return this.#pause(() => Math.max(ms * this.#step.pause, text.length * this.#step.letter));
  }

  get walk() {
    return this.#step.walk;
  }

  // «Швидко» or «Миттєво»: the dice of a bot fly shorter, its sounds thin out, the live region says less of it.
  get quick() {
    return this.botsTurn && this.#speed >= QUICK;
  }

  // «Миттєво».
  get atOnce() {
    return this.#speed === AT_ONCE;
  }

  // Playback stops after each bot's turn. Friends are not kept waiting, and at «Миттєво» there is nothing to wait after.
  get stops() {
    return this.#wait && this.alone && !this.atOnce;
  }

  hurry() {
    this.hurried = true;
    for (const sleeper of [...this.#sleepers]) sleeper.wake();
  }

  // The gate of a window: playback stands still before its next event until the returned function is called, however
  // long the person takes. With `all` false only the bots wait.
  hold(all = true): () => void {
    const hold = { all };
    this.#holds.add(hold);
    return () => {
      this.#holds.delete(hold);
      for (const go of this.#waiting.splice(0)) go();
    };
  }

  // `bots`: what comes next is the bots'.
  held(bots: boolean) {
    return [...this.#holds].some((hold) => hold.all || (bots && this.alone));
  }

  async passed(bots: boolean) {
    while (this.held(bots)) await new Promise<void>((go) => this.#waiting.push(go));
  }
}

const tabHidden = () => typeof document !== 'undefined' && document.hidden;

// Seen at «Миттєво» too: the person was asked in that auction.
const RESULTS: readonly GameEvent['type'][] = ['auctionWon', 'auctionUnsold'];

const isBot = (state: GameState, seat: number) => state.seats[seat]?.kind === 'bot';

export const endsTurn = ({ type }: GameEvent) => type === 'turnStarted' || type === 'gameFinished';

// «Чекати на мене»: when the turn on the screen is over, the person is waited for.
export const waitsAfterTurn = ({ shown, yourSeat }: Store, pace: Pace) =>
  pace.stops && yourSeat !== null && shown !== null && isBot(shown, shown.turn);

// Who decided what the event shows: a bid is its seat's, the answer to a bot's offer is of the seat it was made to, all
// else belongs to the seat in turn.
function decider(event: GameEvent, state: GameState) {
  const { turn } = state;
  if (event.type === 'tradeAccepted' || event.type === 'tradeDeclined')
    return isBot(state, turn) ? event.trade.to : turn;
  return event.type === 'bidAsked' || event.type === 'bidPlaced' || event.type === 'bidPassed' ? event.seat : turn;
}

// `resync` asks the room for a snapshot.
export function createPlayback(
  store: Store,
  subscribers: Subscriber[],
  pace: Pace,
  resync: () => void,
  hidden = tabHidden,
) {
  // The epoch of the store that `run` is playing, and the one the subscribers have drawn.
  let playing: number | null = null;
  let drawn = store.epoch;
  // «До мого ходу»: the queue is played to its end without pauses.
  let skipping = false;
  let showing: GameEvent['type'] | null = null;
  // «Чекати на мене»: playback stands after a bot's turn until this is called.
  let go: (() => void) | null = null;
  // The person has gone on from this stop.
  let wentOn = false;

  // Nothing is paced while a newer batch waits, the tab is hidden, or no person is left in the game.
  const unwatched = (shown: GameState) =>
    skipping ||
    store.queue.length > 1 ||
    hidden() ||
    !shown.seats.some((seat) => seat.kind === 'human' && !seat.bankrupt);
  const inHurry = (shown: GameState) =>
    unwatched(shown) || (pace.botsTurn && (pace.rushing || (pace.atOnce && !(showing && RESULTS.includes(showing)))));

  function hurry() {
    go?.();
    pace.hurry();
    each('hurry');
  }

  function stop() {
    const release = pace.hold();
    store.stopped = true;
    each('stopped');
    go = () => {
      go = null;
      store.stopped = false;
      release();
    };
  }

  function each(call: 'hurry' | 'stopped') {
    for (const subscriber of subscribers) {
      try {
        subscriber[call]?.();
      } catch (error) {
        console.error(`${subscriber.name} failed on ${call}`, error);
      }
    }
  }

  async function run(epoch: number) {
    playing = epoch;
    while (epoch === store.epoch && store.queue.length > 0) {
      for (const event of store.queue[0] ?? []) {
        const shown = store.shown as GameState;
        let after: GameState;
        try {
          after = evolve(shown, event);
        } catch (error) {
          // The room is newer than this page. The queue stays, so nothing is asked on a state that is half played.
          console.error(`cannot play ${event.type}`, error);
          playing = null;
          resync();
          return;
        }
        showing = event.type;
        pace.botsTurn = isBot(after, decider(event, after));
        pace.alone = shown.seats.filter((seat) => seat.kind === 'human').length === 1;
        wentOn = false;
        // The end of a bot's turn is the bots' too, whoever comes next.
        const bots = pace.botsTurn || (endsTurn(event) && isBot(shown, shown.turn));
        // Waited for here and not inside a subscriber, whose promise is given up after 10 s. What was chosen in a window
        // meanwhile counts, so the stop is decided anew when the window lets the playback go.
        for (;;) {
          if (!wentOn && endsTurn(event) && waitsAfterTurn(store, pace) && !unwatched(shown)) stop();
          if (!pace.held(bots)) break;
          await pace.passed(bots);
          if (epoch !== store.epoch) return;
        }
        if (event.type === 'turnStarted') pace.rushing = false;
        if (inHurry(shown)) hurry();
        else pace.hurried = false;
        if (answering(event, after)) {
          await pace.sleep(THINKS);
          if (epoch !== store.epoch) return;
        }
        await tell(subscribers, event, shown, after);
        // A snapshot came meanwhile: this state is older than the one on the screen.
        if (epoch !== store.epoch) return;
        store.shown = after;
      }
      store.queue = store.queue.slice(1);
    }
    playing = null;
    skipping = pace.rushing = false;
  }

  return {
    // Call after the store has taken a message, or the tab was hidden.
    update() {
      const { shown, epoch } = store;
      if (!shown) return;
      if (drawn !== epoch) {
        drawn = epoch;
        skipping = pace.rushing = false;
        hurry();
        for (const subscriber of subscribers) {
          try {
            subscriber.snapshot?.(shown, store.recent);
          } catch (error) {
            console.error(`${subscriber.name} failed to draw a snapshot`, error);
          }
        }
      }
      // Without a version the page waits for a snapshot.
      if (store.queue.length === 0 || store.version === null) return;
      if (playing !== epoch) void run(epoch);
      else if (showing === 'gameFinished' ? hidden() : inHurry(shown)) hurry();
    },
    skip() {
      if (store.queue.length === 0) return;
      skipping = true;
      hurry();
    },
    // What the person chose in the settings, at once.
    choose(speed: number, wait: boolean) {
      pace.choose(speed, wait);
      if (!pace.stops) go?.();
      this.update();
    },
    // The one turn that is being played, or on to the next one when playback has stopped. In a person's turn only what
    // moves ends: its news are read whole.
    hurryTurn() {
      if (go) {
        wentOn = true;
        return go();
      }
      if (store.queue.length === 0) return;
      if (!pace.botsTurn) return each('hurry');
      pace.rushing = true;
      hurry();
    },
  };
}
