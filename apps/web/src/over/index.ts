// The layer over the scene (docs/architecture.md section 8): the one door. It reads what it is given and keeps nothing
// in the store. Whoever puts the page together calls it: `places` from the scene's `onView`, the rest when the view
// changes, and lists it among the session's subscribers for what only an event tells.
import './over.css';
import { type GameEvent, type GameState, JAIL_SPACE, type SeatId } from '@game/rules';
import type { Pace } from '../game/playback.js';
import type { Subscriber } from '../game/subscribers.js';
import type { Toast } from '../game/view.js';
import type { LabelPlace, Pad, Scene } from '../scene/index.js';
import { createBubble } from './bubble.js';
import { createLabels } from './labels.js';
import { type Around, boxOf, createNotes } from './notes.js';
import type { Box } from './spot.js';
import { createTown } from './town.js';
import { createValues, type End } from './values.js';

export interface OverOptions {
  // The stage of the scene. It fills the window, so its pixels are the window's.
  stage: HTMLElement;
  pace: Pick<Pace, 'hurried'>;
  // Asked each time: the scene loads after this layer is made.
  scene(): Scene | undefined;
  // The row of a seat in the standings.
  row?(seat: SeatId): Element | null;
  // The card open over the board: the sign of the turn gives way to it, the stamp falls on it.
  card?(): Element | null;
  // Other plates over the board that a note must not cover: the recap, the open menu, the standings opened on a phone.
  plates?(): Element[];
}

// After this long without a press the sign of the turn and the dice hop.
const IDLE = 9000;
const LOOK = 500;

export function mountOver({ stage, pace, scene, row, card, plates }: OverOptions) {
  const labels = createLabels(stage);
  let state: GameState | null = null;
  let you: SeatId | null = null;
  let stamped: GameState | null = null;
  let sold: { space: number; amount: number } | null = null;

  const platesNow = () => (plates?.() ?? []).map(boxOf).filter((box) => box !== null);
  const around = (): Around | null => {
    const table = scene();
    if (!table || !labels.placed()) return null;
    return {
      room: () => {
        const { left, top, right, bottom } = notes.pad();
        return [left, top, innerWidth - right, innerHeight - bottom];
      },
      dice: () => table.diceBox() as unknown as Box,
      pieces: () =>
        (state?.seats ?? []).flatMap((seat): Box[] => {
          if (seat.bankrupt) return [];
          const { x, y, foot } = table.head(seat.id);
          const half = (foot - y) * 0.75;
          return [[x - half, y - half / 2, x + half, foot]];
        }),
      words: labels.boxes,
      buildings: () => table.boxes() as unknown as Box[],
      card: () => {
        const open = card?.();
        return open ? boxOf(open) : null;
      },
      plates: platesNow,
    };
  };

  const notes = createNotes(document.body, around, platesNow);
  const values = createValues(document.body, (seat) => row?.(seat) ?? null);
  // After the notes: the bubble gives way to them.
  const bubble = createBubble(document.body, {
    around,
    head: (seat) => (labels.placed() && !state?.seats[seat]?.bankrupt ? (scene()?.head(seat) ?? null) : null),
    row: (seat) => row?.(seat) ?? null,
  });

  const town = createTown(document.body, around);

  let touched = performance.now();
  const touch = () => {
    touched = performance.now();
  };
  addEventListener('pointerdown', touch, true);
  addEventListener('keydown', touch, true);
  // A press or a key may have opened the menu: a note gives way at once, not at the next look.
  const pressed = () => void requestAnimationFrame(notes.look);
  addEventListener('click', pressed, true);
  addEventListener('keydown', pressed, true);
  const timer = setInterval(() => {
    if (document.hidden) return;
    notes.look();
    if (performance.now() - touched < IDLE) return;
    touch();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && notes.nudge()) void scene()?.hop();
  }, LOOK);

  // The middle of the words of a space, kept inside what the page leaves to the board. Null until the scene is there.
  function spaceAt(space: number): End | null {
    const at = labels.point(space);
    if (!at) return null;
    const { left, right, top, bottom } = notes.pad();
    return {
      x: Math.max(left + 20, Math.min(innerWidth - right - 20, at.x)),
      y: Math.max(top + 20, Math.min(innerHeight - bottom - 20, at.y)),
    };
  }

  function pay(from: End | null, to: End | null, amount: number) {
    if (pace.hurried || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // In a rail the board begins beside the standings, not under them.
    values.pay(from, to, amount, notes.pad().top < 40);
  }

  function paySold(seat: SeatId) {
    if (sold) pay(spaceAt(sold.space), seat, sold.amount);
    sold = null;
  }

  function stamp(seat: SeatId, shown: GameState) {
    const open = card?.();
    if (!open || pace.hurried || document.hidden) return;
    values.stamp(open, seat);
    stamped = shown;
  }

  const over = {
    name: 'over',
    hear(event: GameEvent, shown: GameState) {
      const standsOn = (seat: SeatId) => spaceAt(shown.seats[seat]?.position ?? 0);
      switch (event.type) {
        case 'deedBought':
          if (event.seat === you) stamp(event.seat, shown);
          return pay(event.seat, spaceAt(event.space), event.price);
        case 'auctionWon':
          stamp(event.seat, shown);
          return pay(event.seat, spaceAt(event.space), event.amount);
        case 'salaryPaid':
          return pay(spaceAt(0), event.seat, event.amount);
        case 'rentPaid':
          paySold(event.seat);
          return pay(event.seat, event.to, event.amount);
        case 'taxPaid':
          paySold(event.seat);
          return pay(event.seat, spaceAt(event.space), event.amount);
        case 'finePaid':
          return pay(event.seat, spaceAt(JAIL_SPACE), event.amount);
        case 'cardPaid':
          paySold(event.seat);
          return pay(event.seat, standsOn(event.seat), event.amount);
        case 'cardCollected':
          return pay(standsOn(event.seat), event.seat, event.amount);
        case 'tradeAccepted': {
          const { from, to, give, take } = event.trade;
          const net = give.cash - take.cash;
          return net < 0 ? pay(to, from, -net) : pay(from, to, net);
        }
        case 'deedSold':
        case 'floorSold':
          sold ??= { space: event.space, amount: 0 };
          sold.amount += event.amount;
      }
    },
    // Playback is in a hurry: nothing stays in the air.
    hurry: () => values.clear(),
    snapshot() {
      sold = null;
      values.clear();
    },
    // The `onView` of the scene, every frame the camera moves.
    places(places: LabelPlace[]) {
      labels.place(places);
      notes.place();
      bubble.place();
    },
    // Whenever the state on the screen changes.
    show(next: GameState, yourSeat: SeatId | null) {
      state = next;
      you = yourSeat;
      if (next !== stamped) values.lift();
      labels.draw(next);
      notes.place();
    },
    toast: (toast: Toast | null) => notes.toast(toast),
    // A bot's line: listen/talk.ts says when, and when it is over.
    say: bubble.say,
    hush: bubble.hush,
    // A thing of the town speaks: listen/town.ts says what.
    tell: town.say,
    heard: (text: string) => notes.heard(text),
    // The name of the person while they may throw, else null.
    turn: (name: string | null) => notes.turn(name),
    // The room the page keeps for itself, the same that the scene is told.
    setPad: (pad: Partial<Pad>) => notes.setPad(pad),
    // The buildings and the words of the board together, for the tour.
    board(): Box | null {
      const all = [...((scene()?.boxes() ?? []) as unknown as Box[]), ...labels.boxes()];
      if (!labels.placed()) return null;
      return [
        Math.min(...all.map((box) => box[0])),
        Math.min(...all.map((box) => box[1])),
        Math.max(...all.map((box) => box[2])),
        Math.max(...all.map((box) => box[3])),
      ];
    },
    // The space whose card is open.
    select: (space: number | null) => labels.select(space),
    dispose() {
      clearInterval(timer);
      removeEventListener('pointerdown', touch, true);
      removeEventListener('keydown', touch, true);
      removeEventListener('click', pressed, true);
      removeEventListener('keydown', pressed, true);
      values.dispose();
      town.dispose();
      bubble.dispose();
      notes.dispose();
      labels.dispose();
    },
  };
  return over satisfies Subscriber;
}

export type Over = ReturnType<typeof mountOver>;
