// The finale (design-spec.md section 12): after the last event the podium stands on the square, alone until it is seen
// or passed by, then beside the result until that is closed. It ends by itself long before playback gives up on it.
import type { GameEvent, GameState, SeatId } from '@game/rules';
import { resultRows } from '../finale/result.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import type { PartyCue, Scene } from '../scene/index.js';

// How long the still picture of reduced motion is looked at.
const LOOK = 1300;

export interface FinaleOptions {
  // Asked each time: the scene loads after the game has begun.
  scene(): Scene | undefined;
  reduced(): boolean;
  hidden?(): boolean;
  // To the sounds; `soft` behind the result.
  cheer(cue: PartyCue, soft: boolean): void;
}

export function finale(store: Store, { scene, reduced, hidden = () => document.hidden, cheer }: FinaleOptions) {
  // Ends the wait for the podium, while it stands alone.
  let leave: (() => void) | null = null;
  let lit = false;

  const cue = (name: PartyCue) => {
    if (name === 'win') lit = true;
    cheer(name, leave === null);
  };

  function stop() {
    leave?.();
    leave = null;
    store.finale = false;
    const board = scene();
    if (board?.party.on) board.party.stop();
  }

  async function play(board: Scene, after: GameState) {
    const rows = resultRows(after);
    const left = new Promise<void>((resolve) => {
      leave = resolve;
    });
    lit = false;
    store.finale = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The play-out before it may have been hurried, and the camera may be on a visit.
      board.setFast(false);
      void board.leave();
      const stands = board.party.start(
        rows.map(({ seat }) => seat),
        rows.map(({ place }) => place),
        cue,
      );
      if (reduced()) timer = setTimeout(() => leave?.(), LOOK);
      await Promise.race(reduced() ? [left] : [left, stands]);
    } catch (error) {
      cheer('win', false);
      stop();
      throw error;
    } finally {
      clearTimeout(timer);
      leave = null;
    }
    // Not after the game was left. What was heard already is not heard twice.
    if (store.finale) cheer('win', false);
  }

  return {
    name: 'finale',
    hear(event: GameEvent, _shown: GameState, after: GameState) {
      if (event.type !== 'gameFinished') return;
      const seat = (id: SeatId) => after.seats[id] as GameState['seats'][number];
      const first = resultRows(after).filter(({ place }) => place === 1);
      store.heard =
        first.length > 1
          ? uk.result.draw(first.map((row) => seat(row.seat).name))
          : uk.journal.finished(who(seat(event.winner), store.yourSeat));
      const board = scene();
      if (board && !hidden()) return play(board, after);
      cheer('win', false);
    },
    // «Пропустити», or the tab was hidden: everybody stands at once.
    hurry() {
      if (!leave) return;
      leave();
      leave = null;
      const party = scene()?.party;
      party?.skip();
      if (!lit && !reduced()) party?.fire(cue);
    },
    // The state came without its events: the result is shown at once.
    snapshot: stop,
    // The result is closed, or the game is left.
    stop,
  } satisfies Subscriber & Record<string, unknown>;
}
