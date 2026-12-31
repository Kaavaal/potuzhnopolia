// What flies over the page: coins from who pays to who is paid, the sum beside a row of the standings, the stamp
// «Продано!». The motion and its numbers are the look's.
import type { SeatId } from '@game/rules';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';

/** A seat, which stands at its row of the standings, or a point of the window: a space of the board. */
export type End = SeatId | { x: number; y: number };

// shortcut: one speed on every turn, Pace gives no factor for movements; use it when the speed settings come.
const FLY = 520;
const GAP = 55;
const LAND = FLY - 80;
const CHIP = 1250;
const PHONE = '(max-width:599.98px),(max-width:760px) and (min-height:500.02px)';

export function createValues(page: Element, row: (seat: SeatId) => Element | null) {
  const layer = document.createElement('div');
  layer.className = 'over-values';
  layer.setAttribute('aria-hidden', 'true');
  page.append(layer);
  let stamp: HTMLElement | null = null;
  const busy = new Map<SeatId, number>();

  function fly(node: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) {
    layer.append(node);
    const animation = node.animate(frames, { fill: 'both', ...timing });
    animation.onfinish = animation.oncancel = () => node.remove();
  }

  function chip(className: string, text: string) {
    const made = document.createElement('span');
    made.className = className;
    made.textContent = text;
    return made;
  }

  function point(end: End | null) {
    if (typeof end !== 'number') return end;
    const box = row(end)?.getBoundingClientRect();
    return box?.width ? { x: box.left + box.width / 2, y: box.bottom - 4 } : null;
  }

  function coins(from: { x: number; y: number }, to: { x: number; y: number }, amount: number, delay: number) {
    const count = Math.max(3, Math.min(matchMedia(PHONE).matches ? 5 : 8, Math.round(amount / 400_000) + 2));
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    // Between two rows side by side they swing under them.
    const flat = Math.abs(dy) < 60;
    for (let k = 0; k < count; k++) {
      const aside = ((k % 3) - 1) * 9;
      const frames = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
        const arc = Math.sin(Math.PI * t);
        const x = from.x + dx * t + (flat ? 0 : arc * 34) + aside * arc;
        const y = from.y + dy * t + arc * (flat ? 76 : 0) + aside * 0.6;
        const size = t === 0 ? 0.4 : t === 1 ? 0.6 : 1;
        return { transform: `translate(${x}px,${y}px) scale(${size})`, opacity: t || !delay ? 1 : 0 };
      });
      const timing = { duration: FLY, delay: delay + k * GAP, easing: 'cubic-bezier(.45,.05,.4,1)' };
      fly(chip('over-coin', '₴'), frames, timing);
    }
  }

  // `column`: the standings stand in a rail beside the board, else in a row above it.
  function delta(seat: SeatId, amount: number, column: boolean, delay: number) {
    const node = row(seat);
    const box = node?.getBoundingClientRect();
    if (!box?.width) return;
    busy.set(seat, performance.now() + delay + CHIP);
    const x = Math.max(6, Math.min(innerWidth - 90, column ? box.right + 10 : box.left + box.width / 2 - 34));
    const y = column ? box.top + box.height / 2 - 14 : box.bottom + 8;
    const at = (lift: number, more = '') => `translate(${x}px,${y + lift}px)${more}`;
    fly(
      chip(amount < 0 ? 'over-delta minus' : 'over-delta', `${amount < 0 ? '−' : '+'}${money(Math.abs(amount))}`),
      [
        { transform: at(-14, ' scale(.6)'), opacity: 0 },
        { transform: at(2, ' scale(1.06)'), opacity: 1, offset: 0.14 },
        { transform: at(0), opacity: 1, offset: 0.8 },
        { transform: at(-6), opacity: 0 },
      ],
      { duration: CHIP, delay, easing: 'ease-out' },
    );
    if (amount > 0) node?.animate([{ scale: 1 }, { scale: 1.05 }, { scale: 1 }], { duration: 260, delay });
  }

  return {
    // Without a place for one of the ends no coins fly. A row has one sum at a time, the next waits for it.
    pay(from: End | null, to: End | null, amount: number, column: boolean) {
      if (!amount) return;
      const left = (end: End | null) => (typeof end === 'number' ? (busy.get(end) ?? 0) - performance.now() : 0);
      const delay = Math.max(0, left(from), left(to) - LAND);
      const [a, b] = [point(from), point(to)];
      if (a && b) coins(a, b, amount, delay);
      if (typeof from === 'number') delta(from, -amount, column, delay);
      if (typeof to === 'number') delta(to, amount, column, delay + LAND);
    },
    stamp(card: Element, seat: SeatId) {
      const box = card.getBoundingClientRect();
      if (!box.width) return;
      stamp?.remove();
      stamp = chip('over-stamp', uk.toast.stamp);
      stamp.dataset.seat = String(seat);
      layer.append(stamp);
      // In the card's upper right corner.
      stamp.style.translate = `${box.right - 14 - stamp.offsetWidth}px ${box.top + 20}px`;
    },
    // The card it fell on is about to close.
    lift() {
      stamp?.remove();
      stamp = null;
    },
    clear() {
      for (const animation of layer.getAnimations({ subtree: true })) animation.cancel();
      layer.replaceChildren();
      busy.clear();
      stamp = null;
    },
    dispose() {
      this.clear();
      layer.remove();
    },
  };
}
