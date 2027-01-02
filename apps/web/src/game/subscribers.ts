// Who hears the events (docs/architecture.md section 8). Nobody knows the others, playback knows only the list.
import type { RefusalCode, TableSeat } from '@game/protocol';
import type { GameEvent, GameState } from '@game/rules';

export interface Subscriber {
  name: string;
  // A returned promise is waited for before the next event: an animation, the time to read.
  hear(event: GameEvent, shown: GameState, after: GameState): unknown;
  // A state came without its events: it is drawn as it is.
  snapshot?(state: GameState, recent: GameEvent[]): void;
  // Playback is in a hurry: end what moves now.
  hurry?(): void;
  // Playback stands after a bot's turn until the person goes on.
  stopped?(): void;
  refused?(code: RefusalCode): void;
  // Who is here, when that may have changed.
  table?(seats: TableSeat[], before: TableSeat[]): void;
  // The person of this browser has the last seconds left.
  soon?(): void;
}

const LONGEST = 10_000;

// Each subscriber in its own try: one that throws or hangs stops nothing.
export async function tell(subscribers: Subscriber[], event: GameEvent, shown: GameState, after: GameState) {
  await Promise.all(
    subscribers.map(async (subscriber) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const busy = subscriber.hear(event, shown, after);
        if (!(busy instanceof Promise)) return;
        const late = new Promise((_, drop) => {
          timer = setTimeout(() => drop(new Error('took too long')), LONGEST);
        });
        await Promise.race([busy, late]);
      } catch (error) {
        console.error(`${subscriber.name} failed on ${event.type}`, error);
      } finally {
        clearTimeout(timer);
      }
    }),
  );
}
