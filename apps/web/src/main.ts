// The entry of the page: picks the screen by the path, "/" or "/g/{gameId}", and mounts it from table/.
import { mount } from 'svelte';
import './fonts.css';
import './tokens.css';
import './table/base.css';
import { tokenFor } from './api/client.js';
import { createSession, type SessionOptions } from './game/session.js';
import { uk } from './i18n/uk.js';
import { journal } from './listen/journal.js';
import { toasts } from './listen/toasts.js';
import GameScreen from './table/GameScreen.svelte';
import Start from './table/Start.svelte';

function openGame(gameId: string, open?: SessionOptions['open']) {
  const url = new URL(`/api/games/${gameId}/socket`, location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const session = createSession({
    url: url.href,
    ...(open && { open }),
    token: () => tokenFor(gameId),
    subscribers: (store, pace) => [toasts(store, pace), journal(store)],
  });
  addEventListener('online', session.wake);
  document.addEventListener('visibilitychange', session.visibility);
  return session;
}

document.title = uk.title;
const app = document.getElementById('app') as HTMLElement;
const table = (view: ReturnType<typeof openGame>['view']) => mount(GameScreen, { target: app, props: { view } });

const gameId = /^\/g\/([0-9a-f-]{36})$/.exec(location.pathname)?.[1];
// `/?recorded` or `/?recorded=12` under `vite` only: the recorded game from its 12th batch, with no room.
const recorded = import.meta.env.DEV ? new URLSearchParams(location.search).get('recorded') : null;

if (recorded !== null) {
  void import('../test/helpers/recorded.js').then(({ recordedRoom }) => {
    const { view } = openGame('recorded', recordedRoom(Number(recorded)));
    // For the console: what the page knows, and `table.select(space)` in place of a press on the board.
    Object.assign(window, { game: view, table: table(view) });
  });
} else if (gameId) {
  table(openGame(gameId).view);
} else {
  mount(Start, { target: app });
}
