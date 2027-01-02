// What the scene does with each event (the table of docs/architecture.md section 8). Every event has its row, so a new
// one does not compile without a decision. What a space on sale needs from the camera is drawn from the state on the
// screen, like a window, so it is not here.
import { BOARD, type GameEvent, type GameState, ROUND_LIMIT } from '@game/rules';
import type { Pace } from '../game/playback.js';
import type { Subscriber } from '../game/subscribers.js';
import type { Scene } from '../scene/index.js';

type Row<T extends GameEvent['type']> = (
  scene: Scene,
  event: Extract<GameEvent, { type: T }>,
  after: GameState,
  walk: number,
  quick: boolean,
) => unknown;

const nothing = () => {};

// The least speed for each space of a walk: a long one goes faster, so that the slowest piece comes in about 9 s and is
// not given up as too slow (subscribers.ts).
const HASTE = 1 / 20;

const ROWS: { [T in GameEvent['type']]: Row<T> } = {
  rolled: (scene, { dice }, _after, _walk, quick) => scene.roll(dice, quick),
  moved(scene, { seat, from, to }, _, walk) {
    const steps = (to - from + BOARD.length) % BOARD.length;
    const path = Array.from({ length: steps }, (_, k) => (from + k + 1) % BOARD.length);
    return scene.move(seat, path, Math.max(walk, steps * HASTE));
  },
  // Money that comes flies in the layer over the board; the scene has the gesture of the piece that pays.
  salaryPaid: nothing,
  cardCollected: nothing,
  rentPaid: (scene, { seat, to }) => scene.pay(seat, to),
  taxPaid: (scene, { seat }) => scene.pay(seat, null),
  cardPaid: (scene, { seat }) => scene.pay(seat, null),
  finePaid: (scene, { seat }) => scene.pay(seat, null),
  purchaseOffered: nothing,
  cannotAfford: nothing,
  purchaseDeclined: nothing,
  deedBought: (scene, { space }, after) => scene.raiseFlag(space, after),
  auctionStarted: nothing,
  bidAsked: nothing,
  bidPlaced: nothing,
  bidPassed: nothing,
  auctionWon: (scene, { space }, after) => scene.raiseFlag(space, after),
  auctionUnsold: nothing,
  cardDrawn: nothing,
  // The tow truck, from the space «Евакуатор» and from wherever the card was drawn.
  sentToJail: (scene, { seat }, _, walk) => scene.tow(seat, walk),
  jailWaited: nothing,
  buildStarted: nothing,
  floorBuilt: (scene, _, after) => scene.sync(after),
  floorSold: (scene, _, after) => scene.sync(after),
  deedSold: (scene, _, after) => scene.sync(after),
  wentBankrupt: (scene, _, after) => scene.sync(after),
  tradeProposed: nothing,
  tradeAccepted(scene, { trade: { from, to, give, take } }, after) {
    scene.sync(after);
    return Promise.all([give.cash && scene.pay(from, to), take.cash && scene.pay(to, from)]);
  },
  tradeDeclined: nothing,
  turnStarted: (scene, { seat }) => scene.turn(seat),
  gameFinished: (scene) => scene.turn(-1),
};

const act = (scene: Scene, event: GameEvent, after: GameState, { walk, quick }: Pace) =>
  (ROWS[event.type] as Row<GameEvent['type']>)(scene, event as never, after, walk, quick);

// 0 in the morning of the first round, 1 in the evening of the last one.
const timeOf = ({ round, mode }: GameState) => Math.min(1, (round - 1) / (ROUND_LIMIT[mode] - 1));
const DAWN = 3960;
const FIXED = { day: 0.35, evening: 1 };
// The light the person has just chosen comes faster.
const CHOSEN = 1600;
// Where nothing moves a throw and a walk need their own time on the screen: on a bot's turn and on a person's.
const STILL: Partial<Record<GameEvent['type'], [number, number]>> = { rolled: [400, 900], moved: [250, 500] };

export interface SceneOptions {
  // Asked each time: the scene loads after the game has begun, and a page may never have one.
  scene(): Scene | undefined;
  // The pieces walk on the screen: not on the still board, nor with reduced motion.
  walks(): boolean;
  // «Час доби»: with the rounds, or always one.
  light?(): 'game' | 'day' | 'evening';
  // The time of day, for the sounds of the town.
  dusk?(time: number): void;
}

export function sceneMoves(pace: Pace, { scene, walks, light = () => 'game', dusk }: SceneOptions) {
  const time = (state: GameState) => {
    const chosen = light();
    return chosen === 'game' ? timeOf(state) : FIXED[chosen];
  };
  // The call that is still running: one that was given up as too slow stays here until the next event.
  let running: object | null = null;
  // What the board has to show when everything heard is over.
  let last: GameState | null = null;
  let thrown: Promise<unknown> = Promise.resolve();

  function put(state: GameState) {
    const board = scene();
    if (!board) return;
    running = null;
    board.reset(state);
    board.setFast(false);
    board.turn(state.status === 'active' ? state.turn : -1);
    void board.day(time(state));
  }

  async function move(board: Scene, event: GameEvent, shown: GameState, after: GameState) {
    // The last call never ended: its piece may stand anywhere.
    if (running) put(shown);
    const mine = {};
    running = mine;
    try {
      board.setFast(pace.hurried);
      if (event.type === 'turnStarted' && event.round !== shown.round) {
        if (light() === 'game') void board.day(time(after), DAWN);
        if (event.round === ROUND_LIMIT[after.mode]) board.worldEvent('last');
      }
      await act(board, event, after, pace);
    } catch (error) {
      // The rules are already applied: every piece goes where they have put it.
      if (running === mine) put(after);
      throw error;
    } finally {
      if (running === mine) {
        running = null;
        board.setFast(false);
      }
    }
  }

  return {
    name: 'scene',
    hear(event, shown, after) {
      last = after;
      dusk?.(time(after));
      const board = scene();
      const moved = board && move(board, event, shown, after);
      if (event.type === 'rolled') thrown = Promise.resolve(moved).catch(nothing);
      const still = STILL[event.type];
      if (!still || walks()) return moved;
      return Promise.all([moved, pace.sleep(still[pace.botsTurn ? 0 : 1])]);
    },
    snapshot(state) {
      last = state;
      dusk?.(time(state));
      put(state);
    },
    hurry() {
      if (running) scene()?.setFast(true);
    },
    // The person has chosen another light.
    relight() {
      if (!last) return;
      dusk?.(time(last));
      void scene()?.day(time(last), CHOSEN);
    },
    // The scene has loaded, maybe in the middle of an event: it shows how that one ends.
    arrived() {
      if (last) put(last);
    },
    // The dice lie: what they show may be said.
    settled: () => thrown,
  } satisfies Subscriber & Record<string, unknown>;
}
