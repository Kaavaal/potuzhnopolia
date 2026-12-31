// Plays a seeded game with the real engine and cuts it into batches as a room would: one person in seat 2 with three
// bots. The result is test/fixtures/game.json; `pnpm vitest run record -u` writes it anew after a change of a rule.
import {
  actor,
  apply,
  botAction,
  CARDS,
  type Chance,
  createGame,
  type Die,
  type GameEvent,
  type GameState,
  runBots,
  type SeatId,
} from '@game/rules';

export interface Batch {
  from: number;
  version: number;
  events: GameEvent[];
}

export interface Recording {
  yourSeat: SeatId;
  start: GameState;
  batches: Batch[];
  end: GameState;
}

// mulberry32
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function record(seed: number): Recording {
  const random = seeded(seed);
  const die = () => (1 + Math.floor(random() * 6)) as Die;
  const card = () => (CARDS[Math.floor(random() * CARDS.length)] as (typeof CARDS)[number]).id;
  const chance = (): Chance => ({ dice: [die(), die()], card: card(), nerve: 85 + Math.floor(random() * 16) });
  const person: SeatId = 2;
  const start = createGame({
    mode: 'long',
    deal: null,
    seats: [
      { kind: 'bot', bot: 'cautious', name: 'Гречка', piece: 'melon' },
      { kind: 'bot', bot: 'steady', name: 'Бублик', piece: 'mug' },
      { kind: 'human', name: 'Оля', piece: 'varenyk' },
      { kind: 'bot', bot: 'bold', name: 'Калач', piece: 'corn' },
    ],
  });

  let state = start;
  let version = 0;
  const batches: Batch[] = [];
  const push = (events: GameEvent[]) => {
    batches.push({ from: version, version: version + events.length, events });
    version += events.length;
  };

  // Bots sit before the person, so the game begins with their turns.
  const opening = runBots(state, chance, []);
  state = opening.state;
  push(opening.events);
  while (state.status === 'active') {
    // The person decides as the stand-in would.
    const roll = chance();
    const own = apply(state, actor(state), botAction(state, roll), roll);
    const rest = runBots(own.state, chance, []);
    state = rest.state;
    push([...own.events, ...rest.events]);
  }
  return { yourSeat: person, start, batches, end: state };
}

// One event on a line, so that a changed game reads as a diff.
export function print({ yourSeat, start, batches, end }: Recording): string {
  const lines = batches.map(
    ({ from, version, events }) =>
      `{"from":${from},"version":${version},"events":[\n${events.map((event) => JSON.stringify(event)).join(',\n')}\n]}`,
  );
  return `{"yourSeat":${yourSeat},\n"start":${JSON.stringify(start)},\n"batches":[\n${lines.join(',\n')}\n],\n"end":${JSON.stringify(end)}}\n`;
}
