// The tour (design-spec.md section 19): which steps there are now, and where the card stands beside what is lit.
import type { Box } from '../over/spot.js';

// 'throw' is the person's own throw, 'dice' the same button while the bots play.
export type Step = 'board' | 'players' | 'camera' | 'menu' | 'throw' | 'dice';

export const stepsOf = (now: { camera: boolean; last: 'throw' | 'dice' | null }): Step[] => [
  'board',
  'players',
  ...(now.camera ? (['camera'] as const) : []),
  'menu',
  ...(now.last ? [now.last] : []),
];

const ORDER: readonly Step[] = ['board', 'players', 'camera', 'menu', 'throw', 'dice'];

// The same step while it is there, else the one that has come into its place, else the last.
export const nearest = (steps: readonly Step[], at: Step) =>
  (steps.find((step) => ORDER.indexOf(step) >= ORDER.indexOf(at)) ?? steps.at(-1)) as Step;

const SIDES = ['below', 'above', 'right', 'left'] as const;
export type Side = (typeof SIDES)[number];

// Between the lit thing and the card, for the arrow.
export const GAP = 20;
const EDGE = 8;

export interface Spot {
  side: Side;
  x: number;
  y: number;
  // False when there is no room on any side: the card then lies over what is lit.
  clear: boolean;
}

const fit = (value: number, from: number, to: number) => Math.max(from, Math.min(to, value));

// On the first of the wished sides with room for the card, else on any other.
export function beside(
  [left, top, right, bottom]: Box,
  [width, height]: [number, number],
  [far, down]: [number, number],
  wished: readonly Side[],
): Spot {
  const x = fit((left + right - width) / 2, EDGE, far - width - EDGE);
  const y = fit((top + bottom - height) / 2, EDGE, down - height - EDGE);
  const spots: Record<Side, [number, number]> = {
    below: [x, bottom + GAP],
    above: [x, top - GAP - height],
    right: [right + GAP, y],
    left: [left - GAP - width, y],
  };
  const side = [...wished, ...SIDES].find((side) => {
    const [x, y] = spots[side];
    return x >= EDGE && y >= EDGE && x + width <= far - EDGE && y + height <= down - EDGE;
  });
  const [a, b] = spots[side ?? (wished[0] as Side)];
  return {
    side: side ?? (wished[0] as Side),
    x: fit(a, EDGE, far - width - EDGE),
    y: fit(b, EDGE, down - height - EDGE),
    clear: side !== undefined,
  };
}

const KEY = 'toured';
// Without storage it lasts as long as the page.
let shown = false;

export function toured(): boolean {
  try {
    return shown || localStorage.getItem(KEY) !== null;
  } catch {
    return shown;
  }
}

export function markToured() {
  shown = true;
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Not remembered.
  }
}
