// One game in this browser: the connection feeds the store, playback empties it, buttons send actions back.
import type { Action } from '@game/rules';
import { type ConnectionOptions, connect } from '../api/connection.js';
import { createPlayback, Pace } from './playback.js';
import { Store } from './store.svelte.js';
import type { Subscriber } from './subscribers.js';

export interface SessionOptions extends Pick<ConnectionOptions, 'url' | 'open' | 'status'> {
  token(): string | null;
  subscribers(store: Store, pace: Pace): Subscriber[];
  hidden?(): boolean;
}

export function createSession({ url, open, status, token, subscribers, hidden }: SessionOptions) {
  const store = new Store();
  const pace = new Pace();
  const list = subscribers(store, pace);
  const playback = createPlayback(store, list, pace, hidden);

  const connection = connect({
    url,
    ...(open && { open }),
    ...(status && { status }),
    hello: () => ({ token: token(), after: store.version }),
    state: (state) => store.setConnection(state),
    message(message) {
      if (store.receive(message) === 'gap') return connection.reconnect();
      if (message.type === 'refused') for (const subscriber of list) subscriber.refused?.(message.code);
      playback.update();
    },
  });

  return {
    store,
    pace,
    // Sends a decision made at the version on the screen; nothing when it is not this person's to make now.
    act(action: Action) {
      const { version } = store;
      if (version === null || !store.actions().some((legal) => legal.type === action.type)) return;
      store.waiting = connection.send({ type: 'act', version, action });
    },
    start: () => void connection.send({ type: 'start' }),
    back: () => void connection.send({ type: 'back' }),
    wake: () => connection.wake(),
    // The tab was hidden or seen again.
    visibility() {
      if (hidden?.() ?? document.hidden) playback.update();
      else connection.wake();
    },
    close: () => connection.close(),
  };
}

export type Session = ReturnType<typeof createSession>;
