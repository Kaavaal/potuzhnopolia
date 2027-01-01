// Remembers the game for the facts of the result (design-spec.md section 12). A page that was opened in the middle has
// missed a part, so it has no book: a "largest" of a part may be wrong.
import type { GameEvent, GameState } from '@game/rules';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';

export function book(store: Store): Subscriber {
  let events: GameEvent[] = [];
  let whole = true;

  const close = ({ status }: GameState) => {
    store.book = whole && status === 'finished' ? events : null;
  };

  return {
    name: 'book',
    hear(event, _shown, after) {
      events.push(event);
      close(after);
    },
    // The version counts the events of the game: the last ones come along, and may reach back to what is known.
    snapshot(state, recent) {
      const from = (store.version ?? 0) - recent.length;
      whole &&= from <= events.length;
      events = [...events.slice(0, from), ...recent];
      close(state);
    },
  };
}
