import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../src/game/session.js';
import { journal } from '../src/listen/journal.js';
import { toasts } from '../src/listen/toasts.js';
import { recordedRoom } from './helpers/recorded.js';
import { recording } from './helpers/room.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

// What components are built against: the real store, playback and subscribers over the recorded game.
function session(at: number) {
  const { view } = createSession({
    url: 'ws://host/api/games/recorded/socket',
    open: recordedRoom(at),
    token: () => null,
    hidden: () => false,
    subscribers: (store, pace) => [toasts(store, pace), journal(store, pace)],
  });
  const played = async () => {
    do await vi.advanceTimersByTimeAsync(1000);
    while (view.playing || !view.ready);
  };
  return { view, played };
}

describe('the recorded game in a browser', () => {
  it('opens by itself and goes on at each action', async () => {
    const { view, played } = session(0);
    await played();
    expect(view.yourSeat).toBe(recording.yourSeat);
    expect(view.choices()).toEqual([{ type: 'roll' }]);
    const before = view.journal.length;
    view.act({ type: 'roll' });
    await played();
    expect(view.journal.length).toBeGreaterThan(before);
  });

  it('can start anywhere, the end of the game included', async () => {
    const { view, played } = session(recording.batches.length);
    await played();
    expect(view.shown).toEqual(recording.end);
    expect(view.choices()).toEqual([]);
  });
});
