// A bot's line over the board, and its own live region (design-spec.md sections 6 and 14). It stands at the piece of the
// bot, or at its row in the standings when the piece is out of sight or a price would be covered. It never lies on a
// price, a button or a card: without such a place it is only said to the screen reader, and under a modal window
// neither shown nor announced (talk/README.md).
import type { Piece, SeatId } from '@game/rules';
import { sign } from '../scene/still.js';
import { type Around, boxOf } from './notes.js';
import { type Box, isFree } from './spot.js';

export interface Line {
  seat: SeatId;
  name: string;
  piece: Piece;
  text: string;
  // Name, line and the sum in full.
  sr: string;
}

export interface BubbleOptions {
  // Null until the scene says where things are.
  around(): Around | null;
  head(seat: SeatId): { x: number; y: number; foot: number } | null;
  row(seat: SeatId): Element | null;
}

// Where the bubble stands and where its tail is: x, y and the turn of a small square. Without a tail it has none.
interface Spot {
  x: number;
  y: number;
  tail?: [number, number, number];
}
interface Size {
  // The max-width that makes it, '' for the widest.
  most: string;
  width: number;
  height: number;
}
interface Place {
  size: Size;
  spot: Spot;
}

const SEATS: readonly SeatId[] = [0, 1, 2, 3];
// Among the words of a phone only a narrow one finds room.
// With the small padding the narrowest still holds the longest name of a bot in one line.
const NARROW = ['', '172px', '128px'];
const DOWN = 13;
// The search for a place at the row goes over the whole page: it is made this often at most, not every frame.
const SEARCH_EVERY = 250;

const clamp = (value: number, from: number, to: number) => Math.max(from, Math.min(Math.max(from, to), value));

// Above the head, beside it, under the feet.
function atPiece({ width, height }: Size, room: Box, head: { x: number; y: number; foot: number }): Spot[] {
  const { x: cx, y, foot } = head;
  if (cx < room[0] || cx > room[2] || y < room[1] || foot > room[3]) return [];
  // The box of the piece, as around().pieces() draws it.
  const half = (foot - y) * 0.75;
  const top = y - half / 2;
  const across = [cx - width / 2, cx - 30, cx - width + 30].map((x) => clamp(x, room[0] + 4, room[2] - width - 4));
  const tx = (x: number) => clamp(cx - x, 18, width - 18);
  const middle = (top + foot) / 2;
  // Beside it: level with its middle, or hanging from there, or standing on it.
  const levels = [middle - height / 2, middle - 18, middle - height + 18];
  const ty = (y: number) => clamp(middle - y, 18, height - 18);
  const left = cx - half - width - 10;
  const right = cx + half + 10;
  return [
    ...across.map((x): Spot => ({ x, y: top - height - 10, tail: [tx(x), height, 45] })),
    ...levels.map((y): Spot => ({ x: left, y, tail: [width, ty(y), -45] })),
    ...levels.map((y): Spot => ({ x: right, y, tail: [0, ty(y), 135] })),
    ...across.map((x): Spot => ({ x, y: foot + 12, tail: [tx(x), 0, 225] })),
  ];
}

// Beside the row or under it.
function atRow({ width, height }: Size, [left, top, right, bottom]: Box): Spot[] {
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const spots: Spot[] = [];
  const beside = right + 12;
  for (let y = top; y < innerHeight - height; y += DOWN) {
    const near = y <= cy && cy <= y + height;
    spots.push({ x: beside, y, ...(near && { tail: [0, clamp(cy - y, 18, height - 18), 135] }) });
  }
  const xs = [left, cx - width / 2, right - width, 8, (innerWidth - width) / 2, innerWidth - width - 8];
  for (let y = bottom + 12; y < innerHeight - height; y += DOWN) {
    for (const x of new Set(xs.map((x) => clamp(x, 8, innerWidth - width - 8)))) {
      // Further down the tail would point at nothing.
      const near = y < bottom + 40 && x < cx && cx < x + width;
      spots.push({ x, y, ...(near && { tail: [clamp(cx - x, 18, width - 18), 0, 225] }) });
    }
  }
  return spots;
}

// At the row: first where the tail reaches it, wide before narrow, then the nearest place of any width.
function byRow(sizes: Size[], row: Box) {
  const cx = (row[0] + row[2]) / 2;
  const cy = (row[1] + row[3]) / 2;
  const far = ({ size, spot: { x, y } }: Place) =>
    Math.hypot(clamp(cx, x, x + size.width) - cx, clamp(cy, y, y + size.height) - cy);
  const rank = ({ size, spot }: Place) => (spot.tail ? sizes.indexOf(size) : sizes.length);
  return sizes
    .flatMap((size) => atRow(size, row).map((spot): Place => ({ size, spot })))
    .sort((a, b) => rank(a) - rank(b) || far(a) - far(b));
}

const boxesOf = (nodes: Iterable<Element | null>): Box[] =>
  [...nodes].flatMap((node) => {
    const box = node && boxOf(node);
    return box ? [box] : [];
  });

export function createBubble(page: Element, { around, head, row }: BubbleOptions) {
  const bubble = document.createElement('div');
  bubble.className = 'over-say';
  bubble.hidden = true;
  // What is seen is said by the live region, with the sums in full.
  bubble.setAttribute('aria-hidden', 'true');
  const live = document.createElement('div');
  live.className = 'over-said';
  live.setAttribute('aria-live', 'polite');
  page.append(bubble, live);

  let speaker: SeatId | null = null;
  let sizes: Size[] = [];
  let scale = 1;
  let frame = 0;
  // Where it stands: it stays while that is free. At the piece it is one of the few places, at the row a fixed one.
  let atHead = -1;
  let atTable: { place: Place; row: string } | null = null;
  let searched = Number.NEGATIVE_INFINITY;
  // The places at the row are many: made once for a line, a row and a window.
  let rows: { key: string; places: Place[] } | null = null;
  // The camera has moved and the bubble with it, in this frame or the one before.
  let placed = false;

  function narrow(most: string) {
    bubble.classList.toggle('mini', most !== '');
    bubble.style.maxWidth = most;
  }

  function measure() {
    bubble.hidden = false;
    bubble.style.visibility = 'hidden';
    scale = Number(getComputedStyle(bubble).getPropertyValue('--z')) || 1;
    sizes = NARROW.map((most) => {
      narrow(most);
      return { most, width: bubble.offsetWidth * scale, height: bubble.offsetHeight * scale };
    });
  }

  // The first free place, in the order of what is asked for: at the piece before at the row, on no other piece before
  // on one, wide before narrow.
  function find(seat: SeatId): Place | null {
    const near = around();
    // A modal window takes the whole page.
    if (document.querySelector('dialog:modal')) return null;
    const whole: Box = [0, 0, innerWidth, innerHeight];
    const table = row(seat);
    const own = table && boxOf(table);
    const at = near && head(seat);
    // First: asking for the pieces brings the camera up to date, and the words with it.
    const pieces = near?.pieces() ?? [];
    const card = near?.card();
    const taken: Box[] = [
      ...(near?.words() ?? []),
      ...(near?.plates() ?? []),
      ...(card ? [card] : []),
      ...boxesOf(document.querySelectorAll('.over-note, button, dialog[open]')),
      ...boxesOf(SEATS.map(row)),
    ];
    const spared = near ? [...pieces, near.dice()] : [];
    const pad = near?.room() ?? whole;
    const clearOf = (more: Box[]) => {
      const all = [...taken, ...more];
      return (place?: Place) =>
        !!place && isFree(place.spot.x, place.spot.y, place.size.width, place.size.height, whole, all);
    };
    if (at) {
      const places = sizes.flatMap((size) => atPiece(size, pad, at).map((spot): Place => ({ size, spot })));
      for (const more of [spared, []]) {
        const free = clearOf(more);
        const found = free(places[atHead]) ? places[atHead] : places.find(free);
        if (!found) continue;
        atHead = places.indexOf(found);
        return found;
      }
    }
    if (!own) return null;
    const key = `${own.join()} ${innerWidth} ${innerHeight}`;
    if (atTable?.row === key && clearOf([])(atTable.place)) return atTable.place;
    // Until the next search it is not seen: it never lies on what it must not.
    if (performance.now() - searched < SEARCH_EVERY) return null;
    searched = performance.now();
    if (rows?.key !== key) rows = { key, places: byRow(sizes, own) };
    const { places } = rows;
    // With no place at all one pass says so.
    const first = places.find(clearOf([]));
    const found = first && (places.find(clearOf(spared)) ?? first);
    atTable = found ? { place: found, row: key } : null;
    return found ?? null;
  }

  function place() {
    if (speaker === null) return;
    const found = find(speaker);
    bubble.style.visibility = found ? '' : 'hidden';
    if (!found) return;
    const { size, spot } = found;
    narrow(size.most);
    bubble.style.translate = `${Math.round(spot.x)}px ${Math.round(spot.y)}px`;
    bubble.classList.toggle('loose', !spot.tail);
    if (!spot.tail) return;
    const [x, y, turn] = spot.tail;
    bubble.style.setProperty('--tx', `${x / scale}px`);
    bubble.style.setProperty('--ty', `${y / scale}px`);
    bubble.style.setProperty('--ta', `${turn}deg`);
  }

  // The piece walks and a window may open while the line is read.
  function follow() {
    frame = requestAnimationFrame(follow);
    if (!placed) place();
    placed = false;
  }

  function hush() {
    cancelAnimationFrame(frame);
    speaker = null;
    bubble.hidden = true;
  }

  return {
    say({ seat, name, piece, text, sr }: Line) {
      hush();
      const who = document.createElement('b');
      who.className = 'over-name';
      who.append(sign(piece), name);
      bubble.replaceChildren(who, text);
      bubble.dataset.seat = String(seat);
      live.textContent = sr;
      measure();
      speaker = seat;
      atHead = -1;
      atTable = null;
      searched = Number.NEGATIVE_INFINITY;
      rows = null;
      placed = false;
      follow();
    },
    hush,
    // The camera has moved: at once, after the words, and the frame loop has nothing to add.
    place() {
      placed = true;
      place();
    },
    dispose() {
      hush();
      bubble.remove();
      live.remove();
    },
  };
}
