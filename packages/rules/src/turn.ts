// How an action ends (rules.md section 6): after-landing, or the end of the turn at once.
import { ROUND_LIMIT } from './board.js';
import type { Run } from './evolve.js';
import { finish } from './payment.js';

// After-landing of the seat in turn, whoever acted last. Nothing while the auction waits for a bid.
// The `build` phase joins here in slice 3.
export function afterLanding(run: Run) {
  if (run.state.status !== 'active' || run.state.auction) return;
  endTurn(run);
}

export function endTurn(run: Run) {
  const { turn, round, mode, seats } = run.state;
  const after = [...seats.slice(turn + 1), ...seats.slice(0, turn)];
  const next = after.find((seat) => !seat.bankrupt);
  if (!next) return;
  const nextRound = next.id > turn ? round : round + 1;
  if (nextRound > ROUND_LIMIT[mode]) finish(run, 'round_limit');
  else run.emit({ type: 'turnStarted', seat: next.id, round: nextRound });
}
