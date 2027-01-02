// @ts-check
// When the bots speak. No DOM and no timers: hear() says what to show and for how long, the caller shows it.
// The rule in words is in README.md.
import { PIECE_TALK, REPLIES, TALK } from './talk.js';

/** @typedef {import('@game/rules').BotProfile} BotProfile */
/** @typedef {import('@game/rules').Piece} Piece */
/** @typedef {import('./talk.js').TalkEvent} TalkEvent */
/** @typedef {'payYou' | 'rentYou' | 'start' | 'cardPlus' | 'cardMinus'} SumEvent */
/**
 * What happened: `bot` speaks, `others` are the bots still in the game that may answer. `sum` is whole hryvnias.
 * @typedef {{ bot: BotProfile, others?: readonly BotProfile[] } & (
 *   | { event: 'buy', place: string }
 *   | { event: SumEvent, sum: number }
 *   | { event: Exclude<TalkEvent, 'buy' | SumEvent> }
 * )} Heard
 */
/** @typedef {{ bot: BotProfile, text: string, at: number, ms: number, sr: string }} Bubble */

export const WHEN = {
  // how often an event is spoken about when nobody else is speaking
  chance: /** @type {Record<TalkEvent, number>} */ ({
    buy: 0.4,
    refuse: 0.3,
    start: 0.25,
    build: 0.35,
    payYou: 0.6,
    rentYou: 0.6,
    cardPlus: 0.4,
    cardMinus: 0.4,
    park: 0.6,
    low: 0.8,
    youThink: 1,
    youBold: 0.7,
    tow: 0.8,
    group: 1,
    bankrupt: 1,
    win: 1,
    deal: 1,
    noDeal: 1,
    turnedDown: 1,
  }),
  now: /** @type {TalkEvent[]} */ (['group', 'bankrupt', 'win', 'deal', 'noDeal', 'turnedDown']), // these do not wait for the pause and replace the bubble on the table
  reply: 0.3, // chance that another bot answers
  gap: 6000, // silence after a bubble, ms
  replyGap: 400, // between a line and the answer to it
  thinkAfter: 15000, // the person has an open purchase window this long: youThink, once a turn
  lowBelow: 1_000_000, // cash falls below: low, once until it is above lowReset again
  lowReset: 3_000_000,
  boldLeft: 1_000_000, // the person buys or builds and keeps less than this: youBold
};
/** @param {string} text */
export const showFor = (text) => Math.min(3500, Math.max(1800, 1000 + 50 * [...text].length));

// The caller gives the clock in ms, the randomness, the money format (short for the bubble, `full` for the screen reader),
// the names of this game's bots, the pieces they got and the piece of the person at this screen.
/**
 * @param {{
 *   money: (sum: number, full?: boolean) => string,
 *   now: () => number,
 *   random: () => number,
 *   names: Partial<Record<BotProfile, { name: string, voc: string }>>,
 *   pieces?: Partial<Record<BotProfile, Piece>>,
 *   own?: Piece,
 * }} game
 */
export function createTalk({ money, now, random, names, pieces = {}, own }) {
  /** @type {Map<string, { left: string[], last: string }>} */
  const decks = new Map();
  let quiet = false,
    freeAt = -Infinity;
  // Every line of a list is said once before any is said again, and never the same one twice in a row.
  /** @param {string} key @param {readonly string[]} lines */
  function draw(key, lines) {
    let d = decks.get(key);
    if (!d) {
      d = { left: [], last: '' };
      decks.set(key, d);
    }
    if (!d.left.length) {
      d.left = [...lines];
      for (let i = d.left.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [d.left[i], d.left[j]] = [/** @type {string} */ (d.left[j]), /** @type {string} */ (d.left[i])];
      }
      if (d.left.length > 1 && d.left.at(-1) === d.last) d.left.reverse();
    }
    d.last = /** @type {string} */ (d.left.pop());
    return d.last;
  }
  // A voice has its own lines, the jokes about its piece and, while the person thinks, the call to their piece.
  /** @param {BotProfile} bot @param {TalkEvent} event */
  function linesOf(bot, event) {
    const piece = pieces[bot];
    const lines = [...TALK[bot][event], ...((piece && PIECE_TALK[piece][event]) ?? [])];
    if (event === 'youThink' && own) lines.push(PIECE_TALK[own].call);
    return lines;
  }
  /**
   * @param {BotProfile} bot @param {string} line @param {number} at
   * @param {{ place?: string, sum?: number, player?: string }} parts
   * @returns {Bubble}
   */
  function bubble(bot, line, at, { place = '', sum = 0, player = '' }) {
    /** @param {string} m */
    const fill = (m) =>
      line
        .replace('{place}', () => place)
        .replace('{sum}', () => m)
        .replace('{player}', () => player);
    const text = fill(money(sum));
    return { bot, text, at, ms: showFor(text), sr: `${names[bot]?.name}: ${fill(money(sum, true))}` };
  }

  return {
    // Returns [] or 1 to 2 bubbles: show each one `at` ms from now for `ms`. A new non-empty answer replaces
    // everything planned before.
    /** @param {Heard} heard @returns {Bubble[]} */
    hear(heard) {
      const { bot, event, others = [] } = heard;
      const t = now(),
        urgent = WHEN.now.includes(event);
      if (quiet || (!urgent && t < freeAt) || random() >= WHEN.chance[event]) return [];
      const parts = { place: 'place' in heard ? heard.place : '', sum: 'sum' in heard ? heard.sum : 0 };
      const first = bubble(bot, draw(`${bot} ${event}`, linesOf(bot, event)), 0, parts);
      const out = [first];
      const able = others.filter((b) => b !== bot && REPLIES[b][event]);
      if (able.length && random() < WHEN.reply) {
        const b = /** @type {BotProfile} */ (able[Math.floor(random() * able.length)]);
        const line = draw(`${b} re ${event}`, REPLIES[b][event] ?? []);
        out.push(bubble(b, line, first.ms + WHEN.replyGap, { player: names[bot]?.voc }));
      }
      const last = /** @type {Bubble} */ (out.at(-1));
      freeAt = t + last.at + last.ms + WHEN.gap;
      return out;
    },
    // The caller also removes the bubble on the table when this is switched on, and remembers the choice.
    /** @param {boolean} on */
    setQuiet(on) {
      quiet = on;
    },
  };
}
