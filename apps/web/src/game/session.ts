// One game in this browser: the connection feeds the store, playback empties it, the store sends actions back.
import { RULES_VERSION } from '@game/rules';
import { type ConnectionOptions, connect } from '../api/connection.js';
import { createPlayback, Pace } from './playback.js';
import { Store } from './store.svelte.js';
import type { Subscriber } from './subscribers.js';
import type { BoardView, GameView } from './view.js';

export interface SessionOptions extends Pick<ConnectionOptions, 'url' | 'open' | 'status'> {
  token(): string | null;
  subscribers(store: Store, pace: Pace): Subscriber[];
  hidden?(): boolean;
  reload?(): void;
}

const RELOADED = 'reloadedForRules';

// The room has newer rules than this page. One reload for one version of the page: when that did not bring the new
// code, the page stays and says so.
function reloadOnce(reload: () => void) {
  try {
    if (sessionStorage.getItem(RELOADED) === String(RULES_VERSION)) return;
    sessionStorage.setItem(RELOADED, String(RULES_VERSION));
  } catch {
    // Without a memory of it a reload could repeat for ever.
    return;
  }
  reload();
}

export function createSession({ url, open, status, token, subscribers, hidden, reload }: SessionOptions) {
  const store = new Store();
  const pace = new Pace();
  const list = subscribers(store, pace);
  const resync = () => {
    store.version = null;
    connection.reconnect();
  };
  const playback = createPlayback(store, list, pace, resync, hidden);

  const connection = connect({
    url,
    ...(open && { open }),
    ...(status && { status }),
    hello: () => ({ token: token(), after: store.version }),
    state(state) {
      store.setConnection(state);
      if (state === 'outdated') reloadOnce(reload ?? (() => location.reload()));
    },
    message(message) {
      if (store.receive(message) === 'gap') return connection.reconnect();
      if (message.type === 'refused') for (const subscriber of list) subscriber.refused?.(message.code);
      playback.update();
    },
  });
  store.send = connection.send;
  store.hold = (all) => pace.hold(all);
  store.skip = playback.skip;
  store.hurry = playback.hurryTurn;

  return {
    store,
    // What components, and over/ with the scene, are given.
    view: store as GameView & BoardView,
    pace,
    // The speed of the bots and «Чекати на мене».
    choose: playback.choose.bind(playback),
    wake: () => connection.wake(),
    // The tab was hidden or seen again.
    visibility() {
      if (hidden?.() ?? document.hidden) playback.update();
      else connection.wake();
    },
    // The game is left: nothing of it is played any more and no pause is waited out.
    close() {
      connection.close();
      store.epoch++;
      store.queue = [];
      pace.hurry();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
