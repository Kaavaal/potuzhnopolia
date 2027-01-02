// A room for the trade windows: the real engine behind the fake socket, so every press of the person is decided by it.
// The dice are always 1 and 2. The tables are those of rules.md section 14, with the longest names and sums where asked.
import type { Deadline } from '@game/protocol';
import {
  type Action,
  apply,
  botAction,
  type Chance,
  canOffer,
  type GameEvent,
  type GameState,
  type SeatId,
} from '@game/rules';
import type { Page } from '@playwright/test';
import { recording } from '../test/helpers/room.js';
import { still } from './auctions.js';

export const ME: SeatId = 0;
export const BUBLYK: SeatId = 2;
export const [FOXTROT, COMFY, ROZETKA, OSCHAD, MONO, PRIVAT, ATB] = [26, 27, 29, 31, 32, 34, 19];
const CHANCE: Chance = { dice: [1, 2], card: 'grandma', nerve: 100 };
const LONG = ['Щ'.repeat(12), 'Ж'.repeat(12), 'W'.repeat(12), 'Ю'.repeat(12)];
export const RICH = 112_340_000;

export interface Table {
  owners?: Record<number, SeatId>;
  cash?: number[];
  // Seats of other people.
  friends?: SeatId[];
  // The longest names the protocol takes, so everybody is a person: a bot has a name of its own list. The largest sums.
  long?: boolean;
  change?: Partial<GameState>;
}

// The person lacks Rozetka, which Бублик holds; Бублик lacks ПриватБанк, which the person holds.
const OWNERS: Record<number, SeatId> = {
  ...{ [FOXTROT]: 0, [COMFY]: 0, [PRIVAT]: 0, [ATB]: 0, 11: 0, 5: 0 },
  ...{ [ROZETKA]: 2, [OSCHAD]: 2, [MONO]: 2, 21: 2, 23: 2, 24: 2 },
  ...{ 6: 1, 8: 1, 25: 1, 13: 3, 1: 3, 12: 3 },
};

export function table({ owners = OWNERS, cash, friends = [], long = false, change }: Table = {}): GameState {
  const names = long ? LONG : ['Магнат', 'Копійка', 'Бублик', 'Перчик'];
  const bots = [null, 'cautious', 'steady', 'bold'] as const;
  const seats = recording.start.seats.map((seat, i) => {
    const human = long || i === ME || friends.includes(i as SeatId);
    return {
      ...seat,
      kind: human ? ('human' as const) : ('bot' as const),
      bot: human ? null : (bots[i] ?? null),
      name: names[i] as string,
      piece: (['varenyk', 'melon', 'mug', 'corn'] as const)[i] ?? seat.piece,
      position: [11, 22, 34, 1][i] ?? 0,
      cash: cash?.[i] ?? (long ? RICH : [12_400_000, 8_650_000, 14_100_000, 5_400_000][i]) ?? 0,
    };
  });
  const levels: Record<string, number> = owners === OWNERS ? { 21: 1, 23: 1, 24: 2 } : {};
  const deeds = Object.fromEntries(Object.entries(owners).map(([i, owner]) => [i, { owner, floors: levels[i] ?? 0 }]));
  return { ...recording.start, round: 7, turn: ME, phase: 'roll', deeds, seats, ...change };
}

// Бублик asks for ПриватБанк and offers 6,4 млн.
export const offered = (base = table(), trade: Partial<NonNullable<GameState['trade']>> = {}): GameState => ({
  ...base,
  turn: BUBLYK,
  seats: base.seats.map((seat) => (seat.id === BUBLYK ? { ...seat, lastOffer: base.round } : seat)),
  trade: {
    from: BUBLYK,
    to: ME,
    give: { deeds: [], cash: 6_400_000 },
    take: { deeds: [PRIVAT], cash: 0 },
    ...trade,
  },
});

export interface Opening {
  away?: SeatId[];
  deadline?: Deadline;
  // Settings of the person, as the page keeps them.
  settings?: object;
}

export async function open(page: Page, start: GameState, { away = [], deadline, settings }: Opening = {}) {
  let state = start;
  let version = 1;
  let send = (_: object) => {};
  const acts: Action[] = [];
  const recent: GameEvent[] = [];
  let line: { close(): Promise<void> } | undefined;
  let up = true;
  await still(page);
  if (settings) await page.addInitScript((text) => localStorage.setItem('settings', text), JSON.stringify(settings));

  const seats = () => state.seats.map(({ id }) => ({ online: true, away: away.includes(id) }));
  function publish(events: GameEvent[], next: GameState) {
    const from = version;
    version += events.length;
    state = next;
    recent.push(...events);
    send({ type: 'events', from, version, events });
  }
  // One decision of a seat, and with `bots` what a bot that is asked says to it. `deadline`: of the decision after it.
  function decide(seat: SeatId, action: Action, deadline?: Deadline) {
    const step = apply(state, seat, action, CHANCE);
    const events = [...step.events];
    let next = step.state;
    while (next.trade && next.seats[next.trade.to]?.kind === 'bot') {
      const answer = apply(next, next.trade.to, botAction(next, CHANCE), CHANCE);
      events.push(...answer.events);
      next = answer.state;
    }
    publish(events, next);
    if (deadline) send({ type: 'table', seats: seats(), deadline });
  }

  await page.routeWebSocket(/\/socket$/, (ws) => {
    if (!up) return void ws.close();
    line = ws;
    send = (message) => ws.send(JSON.stringify(message));
    ws.onMessage((raw) => {
      if (String(raw) === 'ping') return ws.send('pong');
      const message = JSON.parse(String(raw));
      if (message.type === 'hello') {
        send({ type: 'snapshot', yourSeat: ME, host: ME, version, state, recent: recent.slice(-40) });
        send({ type: 'table', seats: seats(), deadline: deadline ?? null });
      } else if (message.type === 'act') {
        acts.push(message.action);
        decide(ME, message.action);
      }
    });
  });
  await page.goto('/g/00000000-0000-4000-8000-000000000000');
  await page.locator('.players').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return {
    acts,
    decide,
    tell: (message: object) => send(message),
    // The line drops and stays away until `mend`; `status` is the answer to a plain request meanwhile.
    async cut(status = 200) {
      up = false;
      await page.route(/\/socket$/, (route) => route.fulfill({ status }));
      await line?.close();
    },
    mend() {
      up = true;
    },
    state: () => state,
    may: () => canOffer(state, ME),
  };
}
