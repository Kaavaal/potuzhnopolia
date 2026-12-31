// The layer over the scene (docs/architecture.md section 8): the one door. It reads what it is given and keeps nothing
// in the store. Whoever puts the page together calls it: `places` from the scene's `onView`, the rest when the view
// changes, and lists it among the session's subscribers for what only an event tells.
import './over.css';
import { type GameEvent, type GameState, JAIL_SPACE, type SeatId } from '@game/rules';
import type { Pace } from '../game/playback.js';
import type { Subscriber } from '../game/subscribers.js';
import type { Toast } from '../game/view.js';
import type { LabelPlace, Pad, Scene } from '../scene/index.js';
import { createLabels } from './labels.js';
import { type Around, boxOf, createNotes } from './notes.js';
import type { Box } from './spot.js';
import { createValues, type End } from './values.js';

export interface OverOptions {
  // The stage of the scene. It fills the window, so its pixels are the window's.
  stage: HTMLElement;
  // Where the notes and the coins go: above the page's own plates.
  page?: HTMLElement;
  pace: Pick<Pace, 'hurried'>;
  // Asked each time: the scene loads after this layer is made.
  scene(): Scene | undefined;
  // The row of a seat in the standings.
  row?(seat: SeatId): Element | null;
  // The card open over the board: the sign of the turn gives way to it, the stamp falls on it.
  card?(): Element | null;
  // Other plates over the board that a note must not cover: the recap.
  plates?(): Element[];
}

// After this long without a press the sign of the turn and the dice hop.
const IDLE = 9000;
const LOOK = 500;

export function mountOver({ stage, page = document.body, pace, scene, row, card, plates }: OverOptions) {
  const labels = createLabels(stage);
  let state: GameState | null = null;
  let you: SeatId | null = null;

  const around = (): Around | null => {
    const table = scene();
    if (!table || !labels.placed()) return null;
    return {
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
      plates: () => (plates?.() ?? []).map(boxOf).filter((box) => box !== null),
    };
  };

  const notes = createNotes(page, around);
  const values = createValues(page, (seat) => row?.(seat) ?? null);

  let touched = performance.now();
  const touch = () => {
    touched = performance.now();
  };
  addEventListener('pointerdown', touch, true);
  addEventListener('keydown', touch, true);
  const timer = setInterval(() => {
    if (document.hidden) return;
    notes.look();
    if (performance.now() - touched < IDLE) return;
    touch();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && notes.nudge()) void scene()?.hop();
  }, LOOK);

  // The middle of the words of a space, kept inside what the page leaves to the board.
  function spaceAt(space: number): End {
    const at = labels.point(space);
    const { left, right, top, bottom } = notes.pad();
    return {
      x: Math.max(left + 20, Math.min(innerWidth - right - 20, at?.x ?? 0)),
      y: Math.max(top + 20, Math.min(innerHeight - bottom - 20, at?.y ?? 0)),
    };
  }

  function pay(from: End, to: End, amount: number) {
    if (pace.hurried || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // In a rail the board begins beside the standings, not under them.
    values.pay(from, to, amount, notes.pad().top < 40);
  }

  function stamp(seat: SeatId) {
    const open = card?.();
    if (open && !pace.hurried && !document.hidden) values.stamp(open, seat);
  }

  const over = {
    name: 'over',
    hear(event: GameEvent, shown: GameState) {
      const standsOn = (seat: SeatId) => spaceAt(shown.seats[seat]?.position ?? 0);
      switch (event.type) {
        case 'deedBought':
          if (event.seat === you) stamp(event.seat);
          return pay(event.seat, spaceAt(event.space), event.price);
        case 'auctionWon':
          stamp(event.seat);
          return pay(event.seat, spaceAt(event.space), event.amount);
        case 'salaryPaid':
          return pay(spaceAt(0), event.seat, event.amount);
        case 'rentPaid':
          return pay(event.seat, event.to, event.amount);
        case 'taxPaid':
          return pay(event.seat, spaceAt(event.space), event.amount);
        case 'finePaid':
          return pay(event.seat, spaceAt(JAIL_SPACE), event.amount);
        case 'cardPaid':
          return pay(event.seat, standsOn(event.seat), event.amount);
        case 'cardCollected':
          return pay(standsOn(event.seat), event.seat, event.amount);
        case 'deedSold':
        case 'floorSold':
          return pay(spaceAt(event.space), event.seat, event.amount);
      }
    },
    // Playback is in a hurry: nothing stays in the air.
    hurry: () => values.clear(),
    snapshot: () => values.clear(),
    // The `onView` of the scene, every frame the camera moves.
    places(places: LabelPlace[]) {
      labels.place(places);
      notes.place();
    },
    // Whenever the state on the screen changes.
    show(next: GameState, yourSeat: SeatId | null) {
      state = next;
      you = yourSeat;
      values.lift();
      labels.draw(next);
      notes.place();
    },
    toast: (toast: Toast | null) => notes.toast(toast),
    heard: (text: string) => notes.heard(text),
    // The name of the person while they may throw, else null.
    turn: (name: string | null) => notes.turn(name),
    // The room the page keeps for itself, the same that the scene is told.
    setPad: (pad: Partial<Pad>) => notes.setPad(pad),
    // The space whose card is open.
    select: (space: number | null) => labels.select(space),
    dispose() {
      clearInterval(timer);
      removeEventListener('pointerdown', touch, true);
      removeEventListener('keydown', touch, true);
      values.dispose();
      notes.dispose();
      labels.dispose();
    },
  };
  return over satisfies Subscriber;
}

export type Over = ReturnType<typeof mountOver>;
