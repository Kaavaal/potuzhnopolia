// What a bot says of its win (design-spec.md section 12). The same line after a reload.
import type { GameState } from '@game/rules';
import { PIECE_TALK, TALK } from '../talk/talk.js';
import { resultRows } from './result.js';

export function winnersLine(state: GameState): string | null {
  const winner = state.result && state.seats[state.result.winner];
  if (!winner?.bot || resultRows(state).filter(({ place }) => place === 1).length > 1) return null;
  const lines = [...TALK[winner.bot].win, ...(PIECE_TALK[winner.piece].win ?? [])];
  return lines[(winner.cash / 10_000) % lines.length] ?? null;
}
