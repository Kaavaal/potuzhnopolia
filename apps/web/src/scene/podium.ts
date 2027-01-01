// The party without WebGL: a flat podium over the still board, as the mock-up draws it. Its styles are in still.css.
import type { Pad, Party } from './types.js';

// The black and the dark blue seat get light sparks: they are seen in the evening sky.
export const SPARKS = ['#ff5b3a', '#5f93ff', '#ff62c6', '#ffe9b0'];
// The evening over the square on the picture to keep, from the sky down, and the soft light behind the piece.
export const EVENING = ['#4a5596', '#8d86b6', '#f0b48c'];
export const GLOW = ['rgb(255 236 170 / 85%)', 'rgb(255 236 170 / 0%)'] as const;
// Where the fireworks open, in per cent of the room that is left.
const SKY = [
  [14, 16],
  [78, 12],
  [40, 9],
  [62, 26],
  [24, 34],
  [88, 36],
  [50, 20],
  [8, 44],
] as const;
const HEIGHTS = [150, 104, 70];
// From the left to the right: the second, the first, the third, and the fourth beside them.
const ORDER = [1, 0, 2, 3];
const SEEN = 2800;

export function createPodium(root: HTMLElement, look: (seat: number) => { color: string; sign: Element }): Party {
  let shown: HTMLElement | null = null;
  let room: Partial<Pad> = {};
  let release = () => {};

  const made = (tag: string, parent: Element, text = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };

  return {
    get on() {
      return shown !== null;
    },
    get pad() {
      return room;
    },
    set pad(pad) {
      room = pad;
      const { left = 0, right = 0, top = 0, bottom = 0 } = pad;
      if (shown) shown.style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
    },
    start(order, places, cue) {
      this.stop();
      const party = made('div', root);
      shown = party;
      party.className = 'still-party';
      SKY.forEach(([x, y], k) => {
        const burst = made('s', party);
        burst.style.cssText = `left:${x}%;top:${y}%;color:${SPARKS[order[k % order.length] ?? 0]};animation-delay:${-k * 0.43}s`;
      });
      const steps = made('ol', party);
      for (const at of ORDER) {
        const seat = order[at];
        if (seat === undefined) continue;
        const { color, sign } = look(seat);
        const step = made('li', steps);
        const piece = made('b', step);
        piece.style.background = color;
        piece.append(sign);
        if (at === 3) continue;
        const place = places[at] ?? at + 1;
        const block = made('i', step, String(place));
        block.style.cssText = `--height:${HEIGHTS[place - 1]}px;border-top-color:${color}`;
      }
      cue?.('win');
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, SEEN);
        release = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    },
    fire() {},
    skip: () => release(),
    stop() {
      release();
      shown?.remove();
      shown = null;
    },
  };
}
