// How an action ends (rules.md section 6): after-landing, or the end of the turn at once.
import { ROUND_LIMIT } from './board.js';
import type { Run } from './evolve.js';
import { finish } from './payment.js';
import { buildable } from './queries.js';

// After-landing of the seat in turn, whoever acted last. Nothing while the auction waits for a bid.
export function afterLanding(run: Run) {
  const { status, auction, turn } = run.state;
  if (status !== 'active' || auction) return;
  // A bankrupt seat has no deeds, so it has nothing to build and its turn ends.
  if (buildable(run.state, turn).length > 0) run.emit({ type: 'buildStarted', seat: turn });
  else endTurn(run);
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
