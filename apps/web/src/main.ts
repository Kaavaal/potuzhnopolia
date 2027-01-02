// The entry of the page: shows the screen of the path, "/" or "/g/{gameId}", and takes down the one before it.
import { mount, unmount } from 'svelte';
import './fonts.css';
import './tokens.css';
import './table/base.css';
import { uk } from './i18n/uk.js';
import { openGame } from './openGame.svelte.js';
import Start from './table/Start.svelte';

document.title = uk.title;
const app = document.getElementById('app') as HTMLElement;

let leave = () => {};
function play(opened: ReturnType<typeof openGame>) {
  leave = opened.leave;
  // For the console and the tests: `opened.view` is what the page knows, `opened.scene` the board.
  if (import.meta.env.DEV) Object.assign(window, { opened });
}
function show() {
  leave();
  const gameId = /^\/g\/([0-9a-f-]{36})$/.exec(location.pathname)?.[1];
  if (gameId) {
    play(openGame(gameId, app));
  } else {
    const start = mount(Start, { target: app });
    leave = () => void unmount(start);
  }
}

// `/?recorded` or `/?recorded=12` under `vite` only: the recorded game from its 12th batch, with no room.
const recorded = import.meta.env.DEV ? new URLSearchParams(location.search).get('recorded') : null;
if (recorded !== null) {
  void import('../test/helpers/recorded.js').then(({ recordedRoom }) => {
    play(openGame('recorded', app, recordedRoom(Number(recorded))));
  });
} else {
  show();
}
addEventListener('popstate', show);
