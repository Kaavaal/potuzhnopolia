// Takes events from the queue one at a time, tells the subscribers and keeps the pace (docs/architecture.md section 8).
import { evolve, type GameEvent, type GameState } from '@game/rules';
import type { Store } from './store.svelte.js';
import { type Subscriber, tell } from './subscribers.js';

// The look's step «Звичайно»: the factor of pauses, the walking speed of a piece and the reading time of a letter.
// The person's turn, the own one or a friend's, has one pace of its own. The other steps come with the settings.
const BOTS = { pause: 1.8, walk: 1.65, letter: 45 };
const PEOPLE_WALK = 1.15;
// A bot thinks before its bid or pass: 0.9 s at «Звичайно» (design-spec.md section 8).
const THINKS = 500;

// The bot whose answer in an auction the event is. A seat without the cash is not asked, so it does not think.
const answering = (event: GameEvent, { seats }: GameState) =>
  (event.type === 'bidPlaced' || (event.type === 'bidPassed' && event.reason === 'choice')) &&
  seats[event.seat]?.kind === 'bot';

export class Pace {
  hurried = false;
  botsTurn = false;
  // One person plays, so a window that is only read can make the bots wait for it.
  alone = true;
  #sleepers = new Set<() => void>();
  #holds = new Set<{ all: boolean }>();
  #waiting: (() => void)[] = [];

  // Every pause of the page goes through here.
  sleep(ms: number): Promise<void> {
    if (this.hurried) return Promise.resolve();
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.#sleepers.delete(wake);
        resolve();
      };
      const timer = setTimeout(wake, ms * (this.botsTurn ? BOTS.pause : 1));
      this.#sleepers.add(wake);
    });
  }

  // A pause in which a message is read: on a bot's turn a longer text makes a longer pause.
  read(ms: number, text: string): Promise<void> {
    return this.sleep(this.botsTurn ? Math.max(ms, (text.length * BOTS.letter) / BOTS.pause) : ms);
  }

  get walk() {
    return this.botsTurn ? BOTS.walk : PEOPLE_WALK;
  }

  hurry() {
    this.hurried = true;
    for (const wake of [...this.#sleepers]) wake();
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

  get held() {
    return [...this.#holds].some((hold) => hold.all || (this.botsTurn && this.alone));
  }

  async passed() {
    while (this.held) await new Promise<void>((go) => this.#waiting.push(go));
  }
}

const tabHidden = () => typeof document !== 'undefined' && document.hidden;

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
  // A press on the board: the turn that is being played goes without pauses.
  let rushing = false;

  // Nothing is paced while a newer batch waits, the tab is hidden, or no person is left in the game.
  const inHurry = (shown: GameState) =>
    skipping ||
    rushing ||
    store.queue.length > 1 ||
    hidden() ||
    !shown.seats.some((seat) => seat.kind === 'human' && !seat.bankrupt);

  function hurry() {
    pace.hurry();
    finish();
  }

  // What moves now ends at once.
  function finish() {
    for (const subscriber of subscribers) {
      try {
        subscriber.hurry?.();
      } catch (error) {
        console.error(`${subscriber.name} failed to hurry`, error);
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
        // A bot bids at its own pace in a person's turn too.
        const bids = answering(event, after);
        pace.botsTurn = bids || after.seats[after.turn]?.kind === 'bot';
        pace.alone = shown.seats.filter((seat) => seat.kind === 'human').length === 1;
        // Waited for here and not inside a subscriber, whose promise is given up after 10 s.
        if (pace.held) {
          await pace.passed();
          if (epoch !== store.epoch) return;
        }
        // In a person's turn the bids are hurried, their result is news and is read whole.
        if (event.type === 'turnStarted' || (!pace.botsTurn && !after.auction)) rushing = false;
        if (inHurry(shown)) hurry();
        else pace.hurried = false;
        if (bids) {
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
    skipping = rushing = false;
  }

  return {
    // Call after the store has taken a message, or the tab was hidden.
    update() {
      const { shown, epoch } = store;
      if (!shown) return;
      if (drawn !== epoch) {
        drawn = epoch;
        skipping = rushing = false;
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
      else if (inHurry(shown)) hurry();
    },
    skip() {
      if (store.queue.length === 0) return;
      skipping = true;
      hurry();
    },
    // The one turn that is being played. In a person's turn only what moves ends: its news are read whole.
    hurryTurn() {
      if (store.queue.length === 0) return;
      if (!pace.botsTurn) return finish();
      rushing = true;
      hurry();
    },
  };
}
