// How long a room waits for a person, and whose decisions the stand-in makes meanwhile (docs/protocol.md section 5).
import { actor, type GameEvent, type GameState, type SeatId } from '@game/rules';

export const DECISION_SECONDS = 45;
export const BID_SECONDS = 20;
// What the page needs to show one turn of a bot, and for how many of them it is waited.
export const WATCH_SECONDS = 8;
const WATCHED_TURNS = 3;
// When a report that did not reach the counter is sent again.
export const REPORT_SECONDS = 600;

export interface Seconds {
  decision: number;
  bid: number;
  watch: number;
  report: number;
}
export const SECONDS: Seconds = {
  decision: DECISION_SECONDS,
  bid: BID_SECONDS,
  watch: WATCH_SECONDS,
  report: REPORT_SECONDS,
};

export interface Presence {
  online: ReadonlySet<SeatId>; // the seats of people with an open socket
  away: readonly SeatId[];
}

// People still in the game who answer in time. A bankrupt one only watches.
const present = (state: GameState, { online, away }: Presence) =>
  [...online].filter((seat) => !away.includes(seat) && !state.seats[seat]?.bankrupt);

// The seats that are not waited for: nobody plays on while no person still in the game is present.
export const standIns = (state: GameState, presence: Presence): SeatId[] =>
  present(state, presence).length > 0 ? [...presence.away] : [];

// The turns of bots a page has to show from this batch.
export const botTurns = (state: GameState, events: readonly GameEvent[]) =>
  events.filter((event) => event.type === 'turnStarted' && state.seats[event.seat]?.kind === 'bot').length;

// Until when the room waits for the actor, in ms since 1970, or null when nobody is hurried. `running` is the deadline
// this very decision already has.
export function deadline(
  state: GameState,
  presence: Presence,
  { now, turns, running }: { now: number; turns: number; running: number | null },
  seconds = SECONDS,
): number | null {
  const seat = actor(state);
  if (state.status !== 'active' || state.seats[seat]?.kind !== 'human' || presence.away.includes(seat)) return null;
  if (!present(state, presence).some((other) => other !== seat)) return null;
  const own = state.auction ? seconds.bid : seconds.decision;
  return running ?? now + (own + Math.min(turns, WATCHED_TURNS) * seconds.watch) * 1000;
}
