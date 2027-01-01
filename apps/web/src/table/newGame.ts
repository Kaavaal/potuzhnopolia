// A new game against bots, or a gathering table for friends, from the start screen and from the result. Returns what to
// say when it did not work.
import type { Person } from '@game/protocol';
import type { Mode } from '@game/rules';
import { ApiError, createGame } from '../api/client.js';
import { uk } from '../i18n/uk.js';
import { go } from './go.js';

export async function newGame({ name, piece }: Person, mode: Mode, friends = false): Promise<string | null> {
  let left = false;
  const leave = () => {
    left = true;
  };
  addEventListener('popstate', leave);
  try {
    const { gameId } = await createGame({ name, piece, mode, friends });
    if (!left) go(`/g/${gameId}`);
    return null;
  } catch (error) {
    return error instanceof ApiError && error.status === 429 ? uk.start.tooMany : uk.start.failed;
  } finally {
    removeEventListener('popstate', leave);
  }
}
