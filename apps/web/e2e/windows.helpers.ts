// The page over a given state, with no room behind it.
import type { GameEvent, GameState, SeatId } from '@game/rules';
import type { Page, WebSocketRoute } from '@playwright/test';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { recording } from '../test/helpers/room.js';
import { engine } from './engine.js';

// The moment of the mock-up, round 7. `long` has the longest names the protocol takes and floors on every whole district.
export function moment(change: Partial<GameState> = {}, long = false): GameState {
  const names = long
    ? ['Щ'.repeat(12), 'Ж'.repeat(12), '🍉'.repeat(12), 'W'.repeat(12)]
    : ['Магнат', 'Пампушка', 'Борщик', 'Оля'];
  const seats = recording.start.seats.map((seat, i) => ({
    ...seat,
    kind: i === 0 || long || i === 3 ? ('human' as const) : ('bot' as const),
    bot: i === 0 || long || i === 3 ? null : ('steady' as const),
    name: names[i] as string,
    piece: MOCKUP.seats[i]?.piece ?? seat.piece,
    position: MOCKUP.seats[i]?.position ?? 0,
    cash: long ? 112_340_000 : 12_400_000,
  }));
  return { ...recording.start, round: 7, turn: 0, phase: 'roll', deeds: { ...MOCKUP.deeds }, seats, ...change };
}

// Gives back what the room says next.
export async function showing(page: Page, state: GameState, yourSeat: SeatId | null = 0) {
  let room: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    room = ws;
    ws.onMessage((message) => {
      if (!String(message).includes('"type":"hello"')) return;
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat, host: 0, version: 1, state, recent: [] }));
    });
  });
  // Firefox ends the load only with the 3D board, which a test may hold back.
  const waitUntil = engine === 'firefox' ? 'commit' : 'load';
  await page.goto('/g/00000000-0000-4000-8000-000000000000', { waitUntil });
  await page.locator('.burger').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return (events: GameEvent[]) => room?.send(JSON.stringify({ type: 'events', from: 1, version: 2, events }));
}
