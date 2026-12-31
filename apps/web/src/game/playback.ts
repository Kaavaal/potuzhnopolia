// Takes events from the queue one at a time, tells the subscribers and keeps the pace (docs/architecture.md section 8).
import { evolve, type GameState } from '@game/rules';
import type { Store } from './store.svelte.js';
import { type Subscriber, tell } from './subscribers.js';

// The look's step «Звичайно»: the factor of pauses, the walking speed of a piece and the reading time of a letter.
// The person's turn, the own one or a friend's, has one pace of its own. The other steps come with the settings.
const BOTS = { pause: 1.8, walk: 1.65, letter: 45 };
const PEOPLE_WALK = 1.15;

export class Pace {
  hurried = false;
  botsTurn = false;
  #sleepers = new Set<() => void>();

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

  // Nothing is paced while a newer batch waits, the tab is hidden, or no person is left in the game.
  const inHurry = (shown: GameState) =>
    store.queue.length > 1 || hidden() || !shown.seats.some((seat) => seat.kind === 'human' && !seat.bankrupt);

  function hurry() {
    pace.hurry();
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
        pace.botsTurn = after.seats[after.turn]?.kind === 'bot';
        if (inHurry(shown)) hurry();
        else pace.hurried = false;
        await tell(subscribers, event, shown, after);
        // A snapshot came meanwhile: this state is older than the one on the screen.
        if (epoch !== store.epoch) return;
        store.shown = after;
      }
      store.queue = store.queue.slice(1);
    }
    playing = null;
  }

  return {
    // Call after the store has taken a message, or the tab was hidden.
    update() {
      const { shown, epoch } = store;
      if (!shown) return;
      if (drawn !== epoch) {
        drawn = epoch;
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
  };
}
