// The words of the 40 spaces, laid into the plane of the board: one matrix a space, from the look. A press on a word
// goes through it, to the canvas or the still board underneath, so it is a press on its space.
import { BOARD, type GameState, type Space } from '@game/rules';
import { money } from '../i18n/money.js';
import type { LabelPlace } from '../scene/index.js';
import { PIECE_SIGNS } from '../scene/still.js';
import type { Box } from './spot.js';
import { linesOf, type Tag, tagOf } from './tag.js';

// A long word is set up to 18 % narrower before it makes its whole side smaller.
const NARROW = 0.82;
// Left free on both sides together, a share of the space: for a row, for a side with its bar, for a corner.
const AIR = [0.115, 0.16, 0.115, 0.16];
const CORNER_AIR = 0.1;
// What is written for one space: the matrix, the size of the tag, the width of the name, the opacity.
const WRITTEN = 9;
// The share of the words no building may hide before they are not shown.
const OPEN = 0.55;

const NBSP = '\u00a0';
const ramp = (value: number, from: number, to: number) => Math.max(0, Math.min(1, (value - from) / (to - from)));
const round = (value: number, k: number) => Math.round(value * k) / k;

export function sign(piece: keyof typeof PIECE_SIGNS) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  for (const part of PIECE_SIGNS[piece]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', part.d);
    if (part.line) path.setAttribute('class', 'line');
    else path.setAttribute('fill-rule', 'evenodd');
    svg.append(path);
  }
  return svg;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const made = document.createElement(tag);
  made.className = className;
  made.textContent = text;
  return made;
}

export function createLabels(stage: Element) {
  const root = element('div', 'over-labels');
  root.setAttribute('aria-hidden', 'true');
  const labs = BOARD.map(({ i }) => {
    const lab = element('div', i % 10 ? 'lab' : 'lab corner');
    lab.dataset.space = String(i);
    const name = element('b');
    linesOf(i).forEach((line, n) => {
      if (n) name.append(element('br'));
      name.append(line);
    });
    lab.append(name, element('span', 'tag none', '0'));
    root.append(lab);
    return lab;
  });
  stage.append(root);

  const lines = BOARD.map(({ i }) => linesOf(i).length);
  const named = (space: Space) => !!(space.price || space.fee);
  const sums: (Tag | null)[] = BOARD.map(() => null);
  const keys: string[] = BOARD.map(() => '');
  // In em: the widest line of a name; of a tag its number and word, its ₴, its sign with the star.
  const widths = new Float64Array(40).fill(1);
  const bare = new Float64Array(40).fill(1);
  const currency = new Float64Array(40);
  const signs = new Float64Array(40);
  let wide = 1;
  const ruler = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  const em = (text: string) => ruler.measureText(text).width / 100;

  // Kept between frames so that a frame makes nothing but the strings it writes.
  const first = new Float64Array(4);
  const rows = new Float64Array(4);
  const big = new Float64Array(4);
  const written = new Float64Array(40 * WRITTEN).fill(Number.NaN);
  let shownQc = -1;
  let shownQi = -1;
  let last: LabelPlace[] | null = null;

  function size(i: number) {
    const tag = sums[i];
    // The salary and a space without a sum take no part in the sizes.
    if (!tag || tag.pay) return;
    const { sum, owner } = tag;
    bare[i] = em(sum.replace(/\u00a0[₴×]/, '')) + (owner === undefined ? 0.15 : 1.1) + (tag.die ? 1.5 : 0);
    currency[i] = sum.endsWith('₴') ? 0.62 : 0;
    signs[i] = owner === undefined ? 0 : 1 + (tag.whole ? 0.75 : 0);
  }

  // A tall name with its sum, in lines of the name. A corner is one line.
  function high(i: number) {
    if (!(i % 10)) return 1.4;
    const side = Math.floor(i / 10);
    return (lines[i] as number) * 1.04 + (named(BOARD[i] as Space) ? 1.3 * (big[side] as number) : 0);
  }

  // One size for the names of a side: the far row is further away, so its words are a little smaller. All of it is a
  // smooth function of the size of the spaces, so no distance has a step of its own.
  function place(at: LabelPlace[]) {
    last = at;
    const corner = at[5] as LabelPlace;
    for (let n = 0; n < 4; n++) {
      let fit = Math.max(22, Math.min(38, corner.unit * 0.15));
      for (let i = n * 10 + 1; i < n * 10 + 10; i++) {
        fit = Math.min(fit, ((at[i] as LabelPlace).unit * (1 - (AIR[n] as number))) / (widths[i] as number) / NARROW);
      }
      first[n] = fit;
      // On small spaces the amount may be larger than the name: it is what one looks for from afar.
      big[n] = 1.1 + 0.4 * ramp(fit, 13, 8);
      // Seen from low the lines are pressed together before they get smaller.
      let row = fit;
      for (let i = n * 10 + 1; i < n * 10 + 10; i++) {
        row = Math.min(row, Math.max((at[i] as LabelPlace).tall / high(i), fit * 0.8));
      }
      rows[n] = row;
    }
    let room = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 40; i++) {
      if ((BOARD[i] as Space).price) room = Math.min(room, (at[i] as LabelPlace).unit * 0.95);
    }
    // The ₴ and the owner's sign grow in when there is room: nothing is switched on or off while the camera moves.
    const qc = round(ramp(room / (wide + 1.42), 12.4, 13.4), 1000);
    const largest = Math.max(rows[0] as number, rows[1] as number, rows[2] as number, rows[3] as number);
    const qi = round(ramp(room / (wide + 3.2) / largest, 0.93, 1), 1000);
    if (qc !== shownQc) {
      shownQc = qc;
      root.style.setProperty('--qc', String(qc));
    }
    if (qi !== shownQi) {
      shownQi = qi;
      root.style.setProperty('--qi', String(qi));
    }

    for (let i = 0; i < 40; i++) {
      const { x, y, ux, uy, vx, vy, unit, tall, open } = at[i] as LabelPlace;
      const n = i % 10 ? Math.floor(i / 10) : i > 10 ? 2 : 0;
      const px =
        i % 10
          ? (rows[n] as number)
          : Math.min(rows[n] as number, (unit * (1 - CORNER_AIR)) / (widths[i] as number) / 1.12 / (i ? 1 : 2.1));
      const fit = (bare[i] as number) + (currency[i] as number) * qc + (signs[i] as number) * qi;
      const tag = Math.min(px * (i ? (big[n] as number) : 1.1), (unit * (i % 10 && n % 2 ? 0.93 : 0.96)) / fit);
      const sx = i % 10 ? Math.min(1, (unit * (1 - (AIR[n] as number))) / ((widths[i] as number) * px)) : 1;
      const flat = Math.min(1, tall / (px * high(i)));
      const k = px / 20;

      const a = round(ux * k, 1e5);
      const b = round(uy * k, 1e5);
      const c = round(vx * k * flat, 1e5);
      const d = round(vy * k * flat, 1e5);
      const e = round(x, 100);
      const f = round(y, 100);
      const t = round(tag / px, 1000);
      const s = round(sx, 1000);
      const o = open < OPEN ? 0 : 1;

      const was = i * WRITTEN;
      const { style } = labs[i] as HTMLElement;
      if (
        written[was] !== a ||
        written[was + 1] !== b ||
        written[was + 2] !== c ||
        written[was + 3] !== d ||
        written[was + 4] !== e ||
        written[was + 5] !== f
      ) {
        written[was] = a;
        written[was + 1] = b;
        written[was + 2] = c;
        written[was + 3] = d;
        written[was + 4] = e;
        written[was + 5] = f;
        style.transform = `matrix(${a},${b},${c},${d},${e},${f})`;
      }
      if (written[was + 6] !== t) {
        written[was + 6] = t;
        style.setProperty('--t', `${t}em`);
      }
      if (written[was + 7] !== s) {
        written[was + 7] = s;
        style.setProperty('--sx', String(s));
      }
      if (written[was + 8] !== o) {
        written[was + 8] = o;
        style.opacity = String(o);
      }
    }
  }

  // The fonts come with the page, maybe after the first frame.
  function measure() {
    ruler.font = `600 100px ${getComputedStyle(root).fontFamily || 'sans-serif'}`;
    for (let i = 0; i < 40; i++) {
      // The names are set 0.02em tighter than the ruler counts.
      widths[i] = Math.max(...linesOf(i).map((line) => em(line) - 0.02 * line.length));
      size(i);
    }
    wide = em(money(1_260_000).replace(/\u00a0₴$/, ''));
    written.fill(Number.NaN);
    if (last) place(last);
  }
  measure();
  document.fonts.addEventListener('loadingdone', measure);

  function write(i: number, state: GameState) {
    const tag = tagOf(state, i);
    const piece = tag?.owner === undefined ? undefined : state.seats[tag.owner]?.piece;
    const key = tag ? `${tag.sum}|${tag.owner}|${tag.whole}|${piece}` : '';
    if (keys[i] === key) return false;
    keys[i] = key;
    sums[i] = tag;
    const span = labs[i]?.lastElementChild as HTMLElement;
    if (!tag) return true;
    span.className = tag.pay ? 'tag pay' : tag.owner === undefined ? 'tag' : 'tag own';
    if (tag.owner === undefined) delete span.dataset.seat;
    else span.dataset.seat = String(tag.owner);
    const [number = '', word = '', unit = ''] = tag.sum.split(NBSP);
    span.replaceChildren(
      ...(piece ? [sign(piece)] : []),
      element('span', '', number),
      element('span', '', unit === '×' ? `${word}\u202f×` : word),
      ...(unit === '₴' ? [element('span', 'cur', unit)] : []),
      ...(tag.die ? [element('i')] : []),
      ...(tag.whole ? [element('em', '', '★')] : []),
    );
    return true;
  }

  return {
    draw(state: GameState) {
      let changed = false;
      for (let i = 0; i < 40; i++) {
        if (!write(i, state)) continue;
        size(i);
        changed = true;
      }
      if (changed && last) place(last);
    },
    place,
    select(space: number | null) {
      labs.forEach((lab, i) => {
        lab.classList.toggle('sel', i === space);
      });
    },
    // The boxes the words take on the stage, for what must not cover them.
    boxes(): Box[] {
      return (last ?? []).map(({ x, y, unit, tall }) => [x - unit / 2, y - tall, x + unit / 2, y]);
    },
    point(space: number) {
      return last?.[space] ?? null;
    },
    placed: () => last !== null,
    dispose() {
      document.fonts.removeEventListener('loadingdone', measure);
      root.remove();
      last = null;
    },
  };
}
