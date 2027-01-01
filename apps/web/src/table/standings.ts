// The rows of the standings (design-spec.md section 3): the order and the worth are the engine's.
import type { TableSeat } from '@game/protocol';
import { type GameState, GROUPS, netWorth, type SeatId, standings } from '@game/rules';

export type Mark = 'turn' | 'jail' | 'away' | 'offline' | 'bankrupt';

export interface StandingRow {
  seat: SeatId;
  name: string;
  piece: GameState['seats'][number]['piece'];
  // Equal worth, equal number.
  place: number;
  // Richer than everybody else: the crown.
  leads: boolean;
  netWorth: number;
  cash: number;
  // To the leader, or for the leader to the next one.
  gap: number;
  // One fact at a time under the name.
  mark: Mark | null;
  places: number;
  // Districts held whole.
  stars: number;
  // What the seat holds, in the order of the groups; `key` is what `data-group` takes.
  groups: { id: string; key: string; spaces: number[]; whole: boolean }[];
}

export function markOf(state: GameState, seat: SeatId, here?: TableSeat): Mark | null {
  const { bankrupt, inJail } = state.seats[seat] as GameState['seats'][number];
  if (bankrupt) return 'bankrupt';
  if (state.status === 'active' && state.turn === seat) return 'turn';
  if (here?.away) return 'away';
  if (here?.online === false && state.status === 'active') return 'offline';
  return inJail ? 'jail' : null;
}

export function standingRows(state: GameState, table: readonly TableSeat[] = []): StandingRow[] {
  const order = standings(state);
  const worth = order.map(({ seat }) => netWorth(state, seat));
  return order.map(({ seat, place }, i) => {
    const { name, piece, cash, bankrupt } = state.seats[seat] as GameState['seats'][number];
    const mine = worth[i] as number;
    const groups = GROUPS.flatMap((group, g) => {
      const spaces = group.spaces.filter((space) => state.deeds[space]?.owner === seat);
      if (spaces.length === 0) return [];
      // The first eight groups are the districts, their number is their colour.
      const key = g < 8 ? String(g) : group.id;
      return [{ id: group.id, key, spaces, whole: spaces.length === group.spaces.length }];
    });
    const top = worth[0] as number;
    return {
      seat,
      name,
      piece,
      place: bankrupt ? place : 1 + worth.filter((other) => other > mine).length,
      leads: i === 0 && top > (worth[1] ?? 0),
      netWorth: mine,
      cash,
      gap: i === 0 ? top - (worth[1] ?? top) : top - mine,
      mark: markOf(state, seat, table[seat]),
      places: groups.reduce((all, group) => all + group.spaces.length, 0),
      // A star is for a district, not for all transport.
      stars: groups.filter((group) => group.whole && /^\d$/.test(group.key)).length,
      groups,
    };
  });
}
