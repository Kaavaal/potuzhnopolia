// Where a note stands over the board: over the dice, or else on a free place without words, pieces and, while there is
// room, buildings. From the look.

/** left, top, right, bottom in pixels of the window. */
export type Box = readonly [number, number, number, number];

/** The box around all of them, null when there are none. */
export function union(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  return [
    Math.min(...boxes.map((box) => box[0])),
    Math.min(...boxes.map((box) => box[1])),
    Math.max(...boxes.map((box) => box[2])),
    Math.max(...boxes.map((box) => box[3])),
  ];
}

export interface Spot {
  x: number;
  y: number;
  // Right over the dice, where it points at them.
  overDice: boolean;
}

export interface Ask {
  width: number;
  height: number;
  // What the page leaves to the board.
  room: Box;
  dice: Box;
  taken: readonly Box[];
  // A message goes near the dice, the sign of the turn near the main button, which is under the board.
  nearDice: boolean;
  // Where the note stands now: it keeps a place while that is free, so that it does not jump while the camera moves.
  last?: Spot | null;
}

const SHARES = [0.5, 0, 1, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875];
const STEP = 13;
const GAP = 4;

// Inside the room and, with a little air, on none of the boxes.
export function isFree(x: number, y: number, width: number, height: number, room: Box, taken: readonly Box[]) {
  const [left, top, right, end] = room;
  return (
    x >= left + GAP &&
    x + width <= right - GAP &&
    y >= top + GAP &&
    y + height <= end &&
    !taken.some(([a, b, c, d]) => x < c + GAP && x + width > a - GAP && y < d + GAP && y + height > b - GAP)
  );
}

export function spotFor({ width, height, room, dice, taken, nearDice, last }: Ask): Spot | null {
  const [left, top, right, end] = room;
  const free = (x: number, y: number) => isFree(x, y, width, height, room, taken);

  const mx = (dice[0] + dice[2]) / 2;
  const my = (dice[1] + dice[3]) / 2;
  const above = { x: mx - width / 2, y: dice[1] - height - 16 };
  if (free(above.x, above.y)) return { ...above, overDice: true };
  if (last && !last.overDice && free(last.x, last.y)) return last;

  const [from, to] = [left + 6, right - width - 6];
  const places: [number, number][] = [];
  for (let y = end - height; y > top; y -= STEP) {
    for (const share of SHARES) places.push([from + (to - from) * share, y]);
  }
  const far = ([x, y]: [number, number]) => Math.hypot(x + width / 2 - mx, y + height / 2 - my);
  if (nearDice) places.sort((a, b) => far(a) - far(b));
  const found = places.find(([x, y]) => free(x, y));
  return found ? { x: found[0], y: found[1], overDice: false } : null;
}
