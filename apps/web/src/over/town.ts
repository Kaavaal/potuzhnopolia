// A line of the town: a dark pill over the thing that says it (design-spec.md section 4). It is the least of what stands
// over the board: on a word, the dice, a piece or any plate it is not shown, and it goes when one of them comes there.
import { type Around, boxOf } from './notes.js';
import { type Box, isFree } from './spot.js';

export interface TownLine {
  text: string;
  // Where the thing is now: over its head, and its foot.
  at(): { x: number; y: number; foot: number };
  ms: number;
  // Nobody asked for it: it gives way to the line of a bot.
  news: boolean;
}

// Where the tail may be on the pill, as a share of its width.
const TAILS = [0.5, 0.35, 0.65, 0.2, 0.8];
// Among words and notes only a narrow one finds room.
const NARROW = ['', '172px', '128px'];

export function createTown(page: Element, around: () => Around | null) {
  const pill = document.createElement('div');
  pill.className = 'over-town';
  pill.hidden = true;
  pill.setAttribute('aria-hidden', 'true');
  page.append(pill);
  let frame = 0;
  // How it stands now: kept while that is free, so that it does not jump while things walk.
  let last = '';

  function hush() {
    cancelAnimationFrame(frame);
    pill.hidden = true;
  }

  // False when there is no place for it.
  function place({ at }: TownLine, sizes: { most: string; width: number; height: number }[], scale: number) {
    const near = around();
    if (!near || document.querySelector('dialog:modal')) return false;
    // First: asking for the pieces brings the camera up to date.
    const pieces = near.pieces();
    const card = near.card();
    const others = [...document.querySelectorAll('.over-note, .over-say, button')]
      .map(boxOf)
      .filter((box) => box !== null);
    const taken: Box[] = [
      near.dice(),
      ...pieces,
      ...near.words(),
      ...near.plates(),
      ...(card ? [card] : []),
      ...others,
    ];
    const room = near.room();
    const { x: tip, y: head, foot } = at();
    const ways = sizes.flatMap(({ most, width, height }) =>
      [false, true].flatMap((below) =>
        TAILS.map((tail) => ({
          key: `${most} ${below} ${tail}`,
          most,
          tail,
          x: tip - width * tail,
          y: below ? foot + 22 : head - height - 9,
          width,
          height,
          ty: below ? 0 : height,
        })),
      ),
    );
    const free = ({ x, y, width, height }: (typeof ways)[number]) => isFree(x, y, width, height, room, taken);
    const way = ways.find((way) => way.key === last && free(way)) ?? ways.find(free);
    if (!way) return false;
    last = way.key;
    pill.style.maxWidth = way.most;
    pill.style.translate = `${Math.round(way.x)}px ${Math.round(way.y)}px`;
    pill.style.setProperty('--tx', `${(way.width * way.tail) / scale}px`);
    pill.style.setProperty('--ty', `${way.ty / scale}px`);
    return true;
  }

  return {
    say(line: TownLine) {
      hush();
      if (line.news && document.querySelector('.over-say:not([hidden])')) return;
      last = '';
      pill.textContent = line.text;
      pill.hidden = false;
      const scale = Number(getComputedStyle(pill).getPropertyValue('--z')) || 1;
      const sizes = NARROW.map((most) => {
        pill.style.maxWidth = most;
        return { most, width: pill.offsetWidth * scale, height: pill.offsetHeight * scale };
      });
      const until = performance.now() + line.ms;
      // The camera moves and things walk while it is read.
      const follow = () => {
        if (performance.now() > until || !place(line, sizes, scale)) return hush();
        frame = requestAnimationFrame(follow);
      };
      follow();
    },
    hush,
    dispose() {
      hush();
      pill.remove();
    },
  };
}
