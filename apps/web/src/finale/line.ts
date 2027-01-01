// What a bot says of its win (design-spec.md section 12). The same line after a reload.
import type { GameState } from '@game/rules';
import { PIECE_TALK, TALK } from '../talk/talk.js';

export function winnersLine({ result, seats }: GameState): string | null {
  const winner = result && seats[result.winner];
  if (!winner?.bot) return null;
  const lines = [...TALK[winner.bot].win, ...(PIECE_TALK[winner.piece].win ?? [])];
  return lines[(winner.cash / 10_000) % lines.length] ?? null;
}
