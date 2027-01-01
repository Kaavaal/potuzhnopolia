// Which sound each event makes (the column "Sound" of docs/architecture.md section 8), how loud, and how the others'
// sounds thin out and do not pile up (design-spec.md section 20). The numbers are the look's. Nobody waits for a sound.
import {
  BOARD,
  type GameEvent,
  type GameState,
  holdsDistrict,
  type Piece,
  ROUND_LIMIT,
  type SeatId,
} from '@game/rules';
import { firstSeats } from '../finale/result.js';
import type { Pace } from '../game/playback.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import type { PartyCue } from '../scene/index.js';
import type { SoundName, SoundOptions } from '../sound/kit.js';
import type { PageSound } from '../sound/page.js';

export interface Cue {
  name: SoundName;
  // The person's own sound is whole, the others' are softer and thin out.
  own: boolean;
  options?: SoundOptions[SoundName] & { v?: number };
  // Milliseconds after the event.
  after?: number;
  // A sound of the town: its loudness goes with the camera.
  city?: true;
  // The end of the game waits for the winner to stand on the podium: `cheer` plays it, after a hurried play-out too.
  end?: true;
  // The steps of a walk, for a page whose pieces do not tell their own.
  steps?: number;
}

type Choice = {
  [T in GameEvent['type']]: (
    event: Extract<GameEvent, { type: T }>,
    shown: GameState,
    after: GameState,
    me: SeatId | null,
  ) => Cue[];
};

const one = (name: SoundName, own: boolean, options?: Cue['options']): Cue[] => [
  { name, own, ...(options && { options }) },
];
const none = () => [];
const district = (after: GameState, seat: SeatId, space: number, me: SeatId | null): Cue[] =>
  holdsDistrict(after, seat, space) ? [{ name: 'district', own: seat === me, after: 420 }] : [];

const CHOICE: Choice = {
  rolled: ({ seat }, _, __, me) => one('dice', seat === me),
  moved: ({ seat, from, to }, _, after, me) => [
    {
      name: 'step',
      own: seat === me,
      options: { kind: after.seats[seat]?.piece as Piece },
      steps: Math.min((to - from + BOARD.length) % BOARD.length, 6),
    },
  ],
  salaryPaid: ({ seat }, _, __, me) => one('coinsIn', seat === me, { n: 7 }),
  purchaseOffered: ({ seat }, _, __, me) => (seat === me ? one('open', true) : []),
  cannotAfford: none,
  deedBought: ({ seat, space }, _, after, me) => [...one('buy', seat === me), ...district(after, seat, space, me)],
  purchaseDeclined: none,
  auctionStarted: (event, _, __, me) => one('open', me !== null && event.in.includes(me)),
  bidAsked: ({ seat }, _, __, me) => (seat === me ? one('turn', true) : []),
  bidPlaced: ({ seat }, _, __, me) => one('tap', seat === me),
  bidPassed: ({ seat }, _, __, me) => one('tap', seat === me),
  auctionWon: ({ seat, space }, _, after, me) => [...one('buy', seat === me), ...district(after, seat, space, me)],
  auctionUnsold: none,
  rentPaid: ({ seat, to }, _, __, me) => {
    if (seat === me) return one('rentOut', true);
    return to === me ? one('rentIn', true) : one('coinsOut', false, { n: 3 });
  },
  taxPaid: ({ seat }, _, __, me) => one('coinsOut', seat === me),
  // The card itself is silent: what it does comes as the next event.
  cardDrawn: none,
  cardCollected: ({ seat }, _, __, me) => one('good', seat === me),
  cardPaid: ({ seat }, _, __, me) => one('coinsOut', seat === me),
  sentToJail: ({ seat }, _, __, me) => one('tow', seat === me),
  finePaid: ({ seat }, _, __, me) => one('coinsOut', seat === me),
  jailWaited: none,
  buildStarted: none,
  floorBuilt: ({ seat }, _, __, me) => one('buy', seat === me),
  floorSold: ({ seat }, _, __, me) => one('coinsIn', seat === me),
  deedSold: ({ seat }, _, __, me) => one('coinsIn', seat === me),
  wentBankrupt: ({ seat }, _, __, me) => one('bad', seat === me),
  tradeProposed: ({ trade }, _, __, me) => one('proposal', trade.from === me || trade.to === me),
  tradeAccepted: ({ trade }, shown, after, me) => {
    const own = trade.from === me || trade.to === me;
    // What the deal did to the person's cash: coins in, coins out, or none.
    const coins = own && me !== null ? Math.sign((after.seats[me]?.cash ?? 0) - (shown.seats[me]?.cash ?? 0)) : 0;
    const gained = (seat: SeatId, spaces: number[]) =>
      spaces.some((space) => !holdsDistrict(shown, seat, space) && holdsDistrict(after, seat, space));
    const whole = [
      ...(gained(trade.to, trade.give.deeds) ? [trade.to] : []),
      ...(gained(trade.from, trade.take.deeds) ? [trade.from] : []),
    ];
    return [
      ...one('agreed', own, { coins }),
      ...(whole.length ? [{ name: 'district' as const, own: me !== null && whole.includes(me), after: 420 }] : []),
    ];
  },
  // A no to the person's own offer is loud; the person's own no is softer.
  tradeDeclined: ({ trade }, _, __, me) =>
    one('refused', trade.from === me || trade.to === me, trade.to === me ? { v: 0.6 } : undefined),
  turnStarted: ({ seat, round }, shown, after, me) => [
    ...(seat === me ? one('turn', true) : []),
    // Three strokes of the bell when the last round begins.
    ...(round > shown.round && round === ROUND_LIMIT[after.mode]
      ? [0, 700, 1400].map((ms): Cue => ({ name: 'bell', own: true, city: true, after: ms }))
      : []),
  ],
  // A bot's win is the same tune, calmer. Applause and the tune are whole for everybody.
  gameFinished: (_, __, after, me) => [
    { name: firstSeats(after).some((seat) => seat === me) ? 'win' : 'winBot', own: true, end: true },
    { name: 'clap', own: true, end: true, after: 700 },
  ],
};

export function soundsOf(event: GameEvent, shown: GameState, after: GameState, me: SeatId | null): Cue[] {
  return (CHOICE[event.type] as Choice['rolled'])(event as never, shown, after, me);
}

export interface Showing {
  // The pieces walk on the screen and tell each step themselves, through `step`.
  walks: boolean;
  // «Швидко» or «Миттєво».
  quick: boolean;
}

export function sound(
  store: Store,
  pace: Pace,
  out: Pick<PageSound, 'play' | 'pass' | 'busy'>,
  showing: () => Showing = () => ({ walks: false, quick: false }),
) {
  const lastAt = new Map<SoundName, number>();
  let lastOther = Number.NEGATIVE_INFINITY;
  let steps = 0;
  let ending: Cue[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function play({ name, own, options, city }: Cue) {
    if (city) return out.pass(name, options?.v);
    const { quick } = showing();
    const now = performance.now();
    const gap = own ? 45 : quick ? 190 : 60;
    if (now - (lastAt.get(name) ?? Number.NEGATIVE_INFINITY) < gap) return;
    if ((!own && quick && now - lastOther < 150) || out.busy() > 26) return;
    lastAt.set(name, now);
    if (!own) lastOther = now;
    out.play(name, { ...options, v: (options?.v ?? 1) * (own ? 1 : 0.42) });
  }

  function later(cue: Cue, ms: number, act: (cue: Cue) => void = play) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      act(cue);
    }, ms);
    timers.add(timer);
  }

  function stride(cue: Cue) {
    steps++;
    if (!cue.own && showing().quick && steps % 2) return;
    play({ ...cue, options: { ...cue.options, n: steps } });
  }

  // What still waits for its time is dropped.
  function drop() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  return {
    name: 'sound',
    hear(event, shown, after) {
      for (const cue of soundsOf(event, shown, after, store.yourSeat)) {
        if (cue.end) {
          ending.push(cue);
          continue;
        }
        // Nothing is heard of a turn that is played in a hurry.
        if (pace.hurried) continue;
        const { walks, quick } = showing();
        if (cue.steps !== undefined) {
          if (!walks) for (let k = 0; k < cue.steps; k++) later(cue, k * 75, stride);
        } else if (cue.name === 'dice') {
          play({ ...cue, options: { ms: !cue.own && quick ? 480 : walks ? 950 : 300 } });
        } else if (cue.after === undefined) play(cue);
        else later(cue, cue.after);
      }
    },
    // For the scene's `onStep`: the piece has come to the next space, in the time of its own walk.
    step(seat: number) {
      if (pace.hurried) return;
      const piece = store.board?.seats[seat]?.piece;
      if (piece) stride({ name: 'step', own: seat === store.yourSeat, options: { kind: piece } });
    },
    // For the finale: what the podium tells, softer behind the result. The win is heard once.
    cheer(cue: PartyCue, soft: boolean) {
      if (cue === 'boom') return play({ name: 'boom', own: true, options: { v: soft ? 0.3 : 0.8 } });
      if (cue === 'land') return play({ name: 'step', own: true, options: { kind: 'melon', v: 0.8 } });
      for (const one of ending.splice(0)) later(one, one.after ?? 0);
    },
    hurry: drop,
    snapshot() {
      drop();
      ending = [];
    },
    stop: drop,
  } satisfies Subscriber & Record<string, unknown>;
}
