// The result window (design-spec.md section 12): the places of the engine, and net worth by its parts.
import { BOARD, type GameState, netWorth, type SeatId, standings } from '@game/rules';

export interface ResultRow {
  seat: SeatId;
  place: number;
  netWorth: number;
  cash: number;
  places: number;
  floors: number;
  bankrupt: boolean;
}

export function resultRows(state: GameState): ResultRow[] {
  const order = state.result?.standings ?? standings(state);
  const rows = order.map(({ seat, place }) => {
    const { cash, bankrupt } = state.seats[seat] as GameState['seats'][number];
    const total = netWorth(state, seat);
    const places = BOARD.filter(({ i }) => state.deeds[i]?.owner === seat).reduce((sum, s) => sum + (s.price ?? 0), 0);
    return { seat, place: place as number, netWorth: total, cash, places, floors: total - cash - places, bankrupt };
  });
  // Equal net worth and cash: the rules still name a winner, the screen says a draw and shows equal places.
  const [first] = rows;
  return rows.map((row) =>
    first && !row.bankrupt && row.netWorth === first.netWorth && row.cash === first.cash
      ? { ...row, place: first.place }
      : row,
  );
}

// More than one in a draw: ask here who has won, not `winner` of the rules.
export const firstSeats = (state: GameState): SeatId[] =>
  resultRows(state).flatMap(({ seat, place }) => (place === 1 ? seat : []));
