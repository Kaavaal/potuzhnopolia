// The board without WebGL, behind the same commands as the 3D scene. Owners, floors and the marked space are said by the
// words over the board, which are not the scene's; here only the pieces and the dice move.
import './still.css';
import type { Piece } from '@game/rules';
import { createPodium } from './podium.js';
import { LABELS, PTS } from './stillPlaces.js';
import type { Look, Model, SceneEvents } from './types.js';

/** The signs of the pieces on a 24 x 24 field. `line` is drawn as a stroke, the others are filled. */
export const PIECE_SIGNS: Record<Piece, readonly { d: string; line?: boolean }[]> = {
  varenyk: [
    {
      d: 'M2 16.500c0-1 .3-2 .8-2.900a1.900 1.900 0 0 1 1.500-3.200 2 2 0 0 1 2.300-2.700 2.100 2.100 0 0 1 3-1.800 2.200 2.200 0 0 1 4.800 0 2.100 2.100 0 0 1 3 1.800 2 2 0 0 1 2.300 2.700 1.900 1.900 0 0 1 1.500 3.200c.5.900.8 1.900.8 2.900 0 2-1.500 3-3.500 3h-13C3.500 19.500 2 18.500 2 16.500ZM12 9.300c-3.300 0-6 2.300-6.700 5.500l1.500.3c.6-2.500 2.700-4.300 5.200-4.300Z',
    },
  ],
  melon: [
    { d: 'M12 5.500a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm-5.300 8c.4 3 2.500 5.300 5.300 5.300s4.900-2.300 5.300-5.300Z' },
    { d: 'M12 6c-.3-2 .7-3.300 3-3.800', line: true },
  ],
  mug: [
    {
      d: 'M4 9.500h13v1.300h1.300a3.700 3.700 0 0 1 0 7.400h-1.700C16 20 14.500 21 12.700 21H8.300C5.800 21 4 19.200 4 16.700Zm13 3.200v3.600h1.200a1.800 1.800 0 0 0 0-3.600Z',
    },
    { d: 'M8 7.300c-1.200-1.400 1.200-2.400 0-4.300M12.700 7.300c-1.200-1.400 1.200-2.400 0-4.300', line: true },
  ],
  corn: [
    { d: 'M12 1.500c2.800 0 4 2.600 4 6.500v3l-4 7.500L8 11V8c0-3.900 1.200-6.500 4-6.500Z' },
    {
      d: 'M5 8.500c3.500 2.500 6 7 6.300 13.500C6.500 21 4 17 5 8.500ZM19 8.500c1 8.500-1.500 12.500-6.300 13.500.3-6.500 2.800-11 6.300-13.500Z',
    },
  ],
};

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// a cell of public/img/spaces.webp, 8 in a row
const CELL_W = 360;
const CELL_H = 270;

// The space under a point of the board's square, both in per cent. The picture is taken from the front: rows are level,
// columns lean inwards. A corner is 1.68 columns wide, the near and the far row are 2.5 side spaces deep.
function spaceAt(x: number, y: number) {
  const point = (space: number) => PTS[space] ?? [0, 0];
  const between = (a: number, b: number, axis: 0 | 1) => Math.abs(point(a)[axis] - point(b)[axis]);
  const [far, near] = [between(24, 25, 0), between(5, 6, 0)];
  const lean = (y - point(25)[1]) / between(5, 25, 1);
  const column = (x - 50) / (far + (near - far) * lean);
  const [low, high] = [between(11, 12, 1), between(18, 19, 1)];
  const below = (y - point(11)[1]) / low - 0.5;
  const above = (point(19)[1] - y) / high - 0.5;
  if (Math.abs(column) > 6.18 || below > 2.5 || above > 2.5) return undefined;
  const across = Math.abs(column) < 4.5 ? Math.round(column) + 5 : column < 0 ? 0 : 10;
  if (below > 0) return across;
  if (above > 0) return 30 - across;
  if (across > 0 && across < 10) return undefined;
  const up = PTS.slice(11, 20).filter((_, k) => k > 0 && y < (point(10 + k)[1] + point(11 + k)[1]) / 2).length;
  return across ? 11 + up : 39 - up;
}

export function sign(piece: Piece) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  for (const part of PIECE_SIGNS[piece]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', part.d);
    if (part.line) {
      for (const [name, value] of [
        ['fill', 'none'],
        ['stroke', 'currentColor'],
        ['stroke-width', '1.7'],
        ['stroke-linecap', 'round'],
      ] as const)
        path.setAttribute(name, value);
    } else path.setAttribute('fill-rule', 'evenodd');
    svg.append(path);
  }
  return svg;
}

function element(className: string, parent: Element) {
  const made = document.createElement('div');
  made.className = className;
  parent.append(made);
  return made;
}

export function createStill(
  stage: HTMLElement,
  model: Model,
  colors: readonly string[],
  events: SceneEvents,
  reduced: () => boolean,
): Look {
  const root = element('still', stage);
  const board = element('still-board', root);
  const pieces = model.seats.map((_, seat) => {
    const piece = element('still-piece', board);
    piece.style.background = colors[seat] ?? '';
    return piece;
  });
  const dice = [0, 1].map(() => {
    const die = element('still-die', board);
    for (let n = 0; n < 9; n++) die.append(document.createElement('i'));
    die.addEventListener('click', () => {
      if (look.armed) events.onDice?.();
    });
    return die;
  });

  let press: { x: number; y: number; slop: number } | null = null;
  root.addEventListener('pointerdown', (event) => {
    press = { x: event.clientX, y: event.clientY, slop: event.pointerType === 'touch' ? 10 : 4 };
  });
  root.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > press.slop) press = null;
  });
  root.addEventListener('click', (event) => {
    if (!press) return;
    const f = board.getBoundingClientRect();
    const space = spaceAt(((event.clientX - f.left) / f.width) * 100, ((event.clientY - f.top) / f.height) * 100);
    if (space !== undefined) events.onTile?.(space);
  });

  let fast = false;
  const draw = () => {
    model.seats.forEach(({ piece, position, bankrupt }, seat) => {
      const token = pieces[seat] as HTMLElement;
      token.style.visibility = bankrupt ? 'hidden' : '';
      if (token.dataset.piece !== piece) {
        token.dataset.piece = piece;
        token.replaceChildren(sign(piece));
      }
      const here = model.seats.flatMap((s, k) => ((k === seat || !s.bankrupt) && s.position === position ? [k] : []));
      const [x, y] = PTS[position] ?? [0, 0];
      // A side has its words outwards of the pieces, and they begin beside the ends of the far row: there a row of pieces
      // grows inwards.
      const right = position > 10 && position < 22 && position !== 20;
      const left = position > 28 && position !== 30;
      const middle = right ? here.length - 1 : left ? 0 : (here.length - 1) / 2;
      token.style.left = `calc(${x}% + ${here.indexOf(seat) - middle} * var(--step))`;
      // Below the far corners begin the words of the sides.
      token.style.top = position === 20 || position === 30 ? `calc(${y}% - var(--lift))` : `${y}%`;
    });
    if (fast || reduced()) for (const slide of board.getAnimations({ subtree: true })) slide.finish();
    model.dice.forEach((value, k) => {
      [...(dice[k] as HTMLElement).children].forEach((pip, n) => {
        pip.classList.toggle('on', !!PIPS[value]?.includes(n));
      });
    });
  };

  // a box of the board as the stage sees it
  const within = (node: Element) => {
    const a = node.getBoundingClientRect();
    const b = stage.getBoundingClientRect();
    return { left: a.left - b.left, top: a.top - b.top, width: a.width, height: a.height };
  };
  const place = () => {
    for (const [side, value] of Object.entries(model.pad)) root.style.setProperty(`--${side}`, `${value}px`);
    const f = within(board);
    events.onView?.(
      LABELS.map(([x, y, unit, tall]) => ({
        x: f.left + (x / 100) * f.width,
        y: f.top + (y / 100) * f.height,
        ux: 1,
        uy: 0,
        vx: 0,
        vy: 1,
        unit: (unit / 100) * f.width,
        tall: (tall / 100) * f.width,
        open: 1,
      })),
    );
  };
  const resized = new ResizeObserver(place);
  resized.observe(stage);

  let sprite: HTMLImageElement | undefined;
  let shown: HTMLCanvasElement | null = null;
  const none = () => {};
  const done = () => Promise.resolve();
  const redraw = () => {
    draw();
    return Promise.resolve();
  };
  const middle = () => {
    const boxes = dice.map(within);
    return [
      Math.min(...boxes.map((b) => b.left)),
      Math.min(...boxes.map((b) => b.top)),
      Math.max(...boxes.map((b) => b.left + b.width)),
      Math.max(...boxes.map((b) => b.top + b.height)),
    ];
  };

  const party = createPodium(root, (seat) => {
    const { piece } = model.seats[seat] as Model['seats'][number];
    return { color: colors[seat] ?? '', sign: sign(piece) };
  });

  const look: Look = {
    party,
    armed: false,
    rare: null,
    space: false,
    roll: redraw,
    move: redraw,
    jump: redraw,
    tow: redraw,
    hop: done,
    pay: done,
    raiseFlag: done,
    intro: done,
    showDice: draw,
    setFast(on) {
      fast = on;
      if (on) draw();
    },
    recast: draw,
    leaveBoard: draw,
    sync: draw,
    highlight: none,
    turn: none,
    setMode: none,
    usualView: none,
    zoomBy: none,
    holdZoom: none,
    pan: none,
    camera: () => ({ mode: 'all', zoom: 1, visit: false }),
    setPad(pad) {
      Object.assign(model.pad, pad);
      place();
    },
    reveal: none,
    leave: none,
    skipIntro: none,
    day: none,
    worldEvent: none,
    tileOf(seat) {
      const here = model.seats[seat];
      return here && !here.bankrupt ? here.position : -1;
    },
    head(seat) {
      const f = within(pieces[seat] as HTMLElement);
      return { x: f.left + f.width / 2, y: f.top, foot: f.top + f.height };
    },
    boxes: () => [],
    diceBox: middle,
    dicePoint() {
      const [left = 0, top = 0, right = 0, bottom = 0] = middle();
      return { x: (left + right) / 2, y: (top + bottom) / 2 };
    },
    show(canvas, space) {
      shown = canvas;
      if (!canvas || space === undefined) return;
      const image = sprite ?? new Image();
      const paint = () => {
        if (shown !== canvas) return;
        const k = Math.min(canvas.width / CELL_W, canvas.height / CELL_H);
        const [w, h] = [CELL_W * k, CELL_H * k];
        const context = canvas.getContext('2d');
        context?.clearRect(0, 0, canvas.width, canvas.height);
        context?.drawImage(
          image,
          (space % 8) * CELL_W,
          Math.floor(space / 8) * CELL_H,
          CELL_W,
          CELL_H,
          (canvas.width - w) / 2,
          (canvas.height - h) / 2,
          w,
          h,
        );
      };
      if (!sprite) {
        sprite = image;
        image.addEventListener('error', () => {
          sprite = undefined;
        });
        image.src = '/img/spaces.webp';
      }
      if (image.complete && image.naturalWidth > 0) paint();
      else image.addEventListener('load', paint, { once: true });
    },
    stats: () => ({}),
    dispose() {
      shown = null;
      resized.disconnect();
      party.stop();
      root.remove();
    },
  };

  draw();
  place();
  return look;
}
