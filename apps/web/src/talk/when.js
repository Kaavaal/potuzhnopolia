// When the bots speak. No DOM and no timers: hear() says what to show and for how long, the scene shows it.
// The rule in words is in README.md.
import { BOTS, REPLIES, TALK } from './talk.js';

export const WHEN = {
  // how often an event is spoken about when nobody else is speaking
  chance: {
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
  },
  now: ['group', 'bankrupt', 'win'], // these do not wait for the pause and replace the bubble on the table
  reply: 0.3, // chance that another bot answers
  gap: 6000, // silence after a bubble, ms
  replyGap: 400, // between a line and the answer to it
  thinkAfter: 15000, // the person has an open purchase window this long: youThink, once a turn
  lowBelow: 1_000_000, // cash falls below: low, once until it is above lowReset again
  lowReset: 3_000_000,
  boldLeft: 1_000_000, // the person buys or builds and keeps less than this: youBold
};
export const showFor = (text) => Math.min(3500, Math.max(1800, 1000 + 50 * [...text].length));

// money(n) gives the short form for the bubble, money(n, true) the full one for the screen reader.
export function createTalk({ money, random = Math.random, now = () => performance.now() }) {
  const decks = new Map();
  let quiet = false,
    freeAt = -Infinity;
  // Every line of a list is said once before any is said again, and never the same one twice in a row.
  function draw(key, lines) {
    let d = decks.get(key);
    if (!d) {
      d = { left: [], last: null };
      decks.set(key, d);
    }
    if (!d.left.length) {
      d.left = [...lines];
      for (let i = d.left.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [d.left[i], d.left[j]] = [d.left[j], d.left[i]];
      }
      if (d.left.length > 1 && d.left.at(-1) === d.last) d.left.reverse();
    }
    d.last = d.left.pop();
    return d.last;
  }
  function bubble(bot, line, at, { place = '', sum = 0, player = '' }) {
    const fill = (m) =>
      line
        .replace('{place}', () => place)
        .replace('{sum}', () => m)
        .replace('{player}', () => player);
    const text = fill(money(sum));
    return { bot, text, at, ms: showFor(text), sr: `${BOTS[bot].name}: ${fill(money(sum, true))}` };
  }

  return {
    // `bot` speaks, `others` are the bots still in the game that may answer. Returns [] or 1 to 2 bubbles:
    // show each one `at` ms from now for `ms`. A new non-empty answer replaces everything planned before.
    hear({ bot, event, place, sum, others = [] }) {
      const t = now(),
        urgent = WHEN.now.includes(event);
      if (quiet || (!urgent && t < freeAt) || random() >= WHEN.chance[event]) return [];
      const out = [bubble(bot, draw(`${bot} ${event}`, TALK[bot][event]), 0, { place, sum })];
      const able = others.filter((b) => b !== bot && REPLIES[b][event]);
      if (able.length && random() < WHEN.reply) {
        const b = able[Math.floor(random() * able.length)];
        out.push(
          bubble(b, draw(`${b} re ${event}`, REPLIES[b][event]), out[0].ms + WHEN.replyGap, { player: BOTS[bot].voc }),
        );
      }
      const last = out.at(-1);
      freeAt = t + last.at + last.ms + WHEN.gap;
      return out;
    },
    // The scene also removes the bubble on the table when this is switched on, and remembers the choice.
    setQuiet(on) {
      quiet = on;
    },
  };
}
