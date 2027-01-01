// The toast of an event, the sign «ваш хід!» and the live region of the news (design-spec.md sections 3 and 14).

import type { Toast } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import type { Pad } from '../scene/index.js';
import { type Box, isFree, type Spot, spotFor } from './spot.js';

// What a note must not cover, on a stage that fills the window.
export interface Around {
  // What the page leaves to the board.
  room(): Box;
  dice(): Box;
  pieces(): Box[];
  words(): Box[];
  buildings(): Box[];
  // The card open over the board, and the other plates of the page there.
  card(): Box | null;
  plates(): Box[];
}

const EVERYWHERE: Box = [-Infinity, -Infinity, Infinity, Infinity];

export function boxOf(node: Element): Box | null {
  const { left, top, right, bottom, width } = node.getBoundingClientRect();
  return width ? [left, top, right, bottom] : null;
}

function element(tag: string, className: string, parent: Element) {
  const made = document.createElement(tag);
  made.className = className;
  parent.append(made);
  return made;
}

export function createNotes(page: Element, around: () => Around | null, plates: () => Box[]) {
  const toast = element('div', 'over-note over-toast', page);
  const hint = element('div', 'over-note over-hint', page);
  const live = element('div', 'over-heard', page);
  toast.hidden = hint.hidden = true;
  // What is seen is said by the live region, with the sums in full.
  toast.setAttribute('aria-hidden', 'true');
  hint.setAttribute('aria-hidden', 'true');
  live.setAttribute('aria-live', 'polite');

  const spots = new Map<HTMLElement, Spot>();
  let pad: Pad = { left: 0, right: 0, top: 0, bottom: 0 };
  let scale = 1;
  let name: string | null = null;

  // It goes away and comes again, so its way in is played again.
  function renew(note: HTMLElement) {
    note.hidden = true;
    void note.offsetWidth;
    note.hidden = false;
    spots.delete(note);
  }

  function place() {
    if (toast.hidden && hint.hidden) return;
    const near = around();
    if (!near) {
      // Before the scene is there: in the middle, at the top and above the button.
      for (const note of [toast, hint]) {
        const width = note.offsetWidth * scale;
        const x = (innerWidth - width) / 2;
        const y = note === toast ? pad.top + 6 : innerHeight - pad.bottom - note.offsetHeight - 10;
        const clear = note === toast || isFree(x, y, width, note.offsetHeight * scale, EVERYWHERE, plates());
        note.style.visibility = clear ? '' : 'hidden';
        note.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
      }
      return;
    }
    const room: Box = [pad.left, pad.top, innerWidth - pad.right, innerHeight - pad.bottom - 10];
    // First: asking for the pieces brings the camera up to date, and the words with it.
    const pieces = near.pieces();
    const dice = near.dice();
    const words = near.words();
    const card = near.card();
    const open = [...plates(), ...(card ? [card] : [])];
    const buildings = near.buildings();
    for (const note of [toast, hint]) {
      if (note.hidden) continue;
      const other = boxOf(note === toast ? hint : toast);
      const taken = [...words, dice, ...open, ...(other ? [other] : [])];
      // When buildings are everywhere they may be covered, words and pieces not; then the note gets smaller: among the
      // words of a phone only a narrow one finds room. A long one on a low phone may still have no such place: then it
      // covers a piece, and no word.
      const none: Box[] = [];
      for (const [most, spared] of [
        ['', [...pieces, ...buildings]],
        ['', pieces],
        ['172px', [...pieces, ...buildings]],
        ['172px', pieces],
        ['160px', [...pieces, ...buildings]],
        ['160px', pieces],
        ['160px', none],
      ] as const) {
        note.classList.toggle('mini', most !== '');
        note.style.maxWidth = most;
        const width = note.offsetWidth * scale;
        const height = note.offsetHeight * scale;
        const spot = spotFor({
          width,
          height,
          room,
          dice,
          taken: [...taken, ...spared],
          nearDice: note === toast,
          last: spots.get(note),
        });
        if (!spot && spared !== none) continue;
        const x = spot?.x ?? (room[0] + room[2] - width) / 2;
        const y = spot?.y ?? (note === toast ? room[1] + 6 : room[3] - height);
        if (spot) spots.set(note, spot);
        // The sign of the turn is not worth a plate with buttons: on a phone among words the open menu leaves it no place.
        const clear = spot || isFree(x, y, width, height, EVERYWHERE, open);
        note.style.visibility = note === toast || clear ? '' : 'hidden';
        note.classList.toggle('dice', !!spot?.overDice);
        note.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
        break;
      }
    }
  }

  function showHint() {
    const near = around();
    const on = name !== null && !near?.card() && !document.querySelector('dialog[open]');
    if (on === !hint.hidden) return false;
    if (!on) {
      hint.hidden = true;
      return false;
    }
    const how = matchMedia('(pointer: coarse)').matches ? uk.hint.touch : uk.hint.how;
    const small = document.createElement('small');
    small.textContent = how;
    hint.replaceChildren(uk.hint.turn(name as string), small);
    hint.classList.remove('again');
    renew(hint);
    return true;
  }

  return {
    toast(said: Toast | null) {
      if (!said) {
        toast.hidden = true;
      } else {
        toast.replaceChildren(said.title);
        if (said.note) {
          const note = document.createElement('small');
          note.textContent = said.note;
          toast.append(note);
        }
        if (said.seat === undefined) delete toast.dataset.seat;
        else toast.dataset.seat = String(said.seat);
        renew(toast);
      }
      place();
    },
    heard(text: string) {
      live.textContent = text;
    },
    turn(next: string | null) {
      if (next === name) return;
      name = next;
      // A new name is a new sign.
      hint.hidden = true;
      showHint();
      place();
    },
    // Now and then: a card or a window may have opened or closed.
    look() {
      showHint();
      place();
    },
    // True when the sign of the turn has stood long enough to be shown again.
    nudge() {
      if (hint.hidden) return false;
      hint.classList.remove('again');
      void hint.offsetWidth;
      hint.classList.add('again');
      return true;
    },
    setPad(next: Partial<Pad>) {
      pad = { ...pad, ...next };
      scale = Number(getComputedStyle(toast).getPropertyValue('--z')) || 1;
      place();
    },
    pad: () => pad,
    place,
    dispose() {
      name = null;
      toast.hidden = hint.hidden = true;
      toast.remove();
      hint.remove();
      live.remove();
    },
  };
}
