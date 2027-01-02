// A person who plays with the keyboard alone: keys are pressed one by one, nothing is focused or clicked by code. After
// every key and every pause it is looked at where the focus is, what a screen reader gets and what moves.
import type { Page } from '@playwright/test';
import { TAB } from '../engine.js';
import { answered, watchLine } from './play.js';

// Longer than a button waits after it has come (table/press.ts).
const SETTLED = 500;
const PAUSE = 1000;

type Asks = 'offer' | 'window' | 'auction' | 'purchase' | 'build' | 'turn' | 'result' | '';

interface Look {
  // The window that has the keyboard, by its title; '' for the page itself.
  window: string;
  // What has the focus; '' for nothing.
  focus: string;
  asks: Asks;
  // The round line; '' before the game is open.
  round: string;
  wrong: string[];
  moving: number;
}

// Runs in the page, so it is whole.
function look(): Look {
  const at = document.activeElement as HTMLElement;
  const on = (what: string) => document.querySelector(what) !== null;
  const open = [...document.querySelectorAll('dialog[open]')].at(-1);
  const answers = on('.card .act button:enabled');
  const window = open ?? (answers ? document.querySelector('.card') : null);
  const textOf = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (e: Element) => (e.getAttribute('aria-label') ?? textOf(e)).slice(0, 60);
  const none = at === document.body;

  const wrong: string[] = [];
  // The last step of the tour gives the person the main button.
  const given = document.body.classList.contains('touring') && at.matches('.roll');
  if (window && !window.contains(at) && !given)
    wrong.push(`the focus is not in the window: ${none ? 'nowhere' : nameOf(at)}`);
  if (!none) {
    // A radio is not seen, its picture is; a button over the whole page has the ring on its words.
    const ringed = [at, at.closest('label'), at.querySelector(':scope > .plate')].some((e) => {
      const { outlineStyle = 'none', outlineWidth = '0' } = e ? getComputedStyle(e) : {};
      return outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2;
    });
    if (!ringed) wrong.push(`no ring: ${nameOf(at)}`);
    const box = at.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + Math.min(box.height / 2, 20)];
    const top = document.elementFromPoint(x, y);
    // Rows of the standings go over each other for a moment while they change places.
    if (!top) wrong.push(`out of sight: ${nameOf(at)}`);
    else if (!at.contains(top) && !top.contains(at) && !at.closest('.players')) wrong.push(`covered: ${nameOf(at)}`);
  }

  let asks: Asks = '';
  if (on('#result-title')) asks = 'result';
  else if (on('#offer-title')) asks = 'offer';
  else if (open) asks = 'window';
  else if (answers) asks = on('.card.lot') ? 'auction' : 'purchase';
  else if (on('.build .floor[aria-disabled="false"]')) asks = 'build';
  else if (on('.roll:enabled:not([aria-disabled])')) asks = 'turn';
  return {
    window: textOf(window?.querySelector('h2')),
    focus: none ? '' : `${at.tagName.toLowerCase()} ${nameOf(at)}`,
    asks,
    round: textOf(document.querySelector('.round')),
    wrong,
    moving: document.getAnimations().length,
  };
}

interface Said {
  at: number;
  text: string;
  // How many keys were pressed before it.
  keys: number;
}

export async function keyboard(page: Page) {
  watchLine(page);
  const wrong: string[] = [];
  // The windows a screen reader has been through, by their titles.
  const trees = new Set<string>();
  let moving = 0;
  // Who has not used Tab at the table has no focus to lose (design-spec.md section 14): Enter closes the gift, and the
  // tour that takes the focus comes only with the 3D board.
  let tabbed = false;
  let now: Look = { window: '', focus: '', asks: '', round: '', wrong: [], moving: 0 };

  await page.addInitScript(() => {
    const news: Said[] = [];
    Object.assign(globalThis, { news });
    let keys = 0;
    addEventListener('keydown', () => keys++, true);
    new MutationObserver((changes) => {
      if (!changes.some(({ target }) => target instanceof Element && target.matches('.over-heard'))) return;
      const text = document.querySelector('.over-heard')?.textContent;
      if (text) news.push({ at: performance.now(), text, keys });
    }).observe(document, { subtree: true, childList: true });
  });

  async function see(after: string) {
    const before = now;
    now = await page.evaluate(look);
    moving = Math.max(moving, now.moving);
    // Behind the last thing of a modal window are the buttons of the browser, then the first thing again.
    if (after === TAB && !now.focus) return now;
    const lost =
      tabbed && before.round && before.focus && !now.focus ? [`the focus is lost, it was on: ${before.focus}`] : [];
    wrong.push(...[...now.wrong, ...lost].map((what) => `${what} («${now.window || now.round}», after ${after})`));
    return now;
  }
  async function key(name: string) {
    if (name === TAB && now.round) tabbed = true;
    await page.keyboard.press(name);
    return see(name);
  }
  async function wait(ms = PAUSE) {
    await page.clock.runFor(ms);
    await answered(page);
    return see('a pause');
  }
  // Tab as far as it takes.
  async function to(what: RegExp) {
    for (let tabs = 0; !what.test(now.focus); tabs++) {
      if (tabs > 60) throw new Error(`Tab does not lead to ${what}, it is on «${now.focus}» in «${now.window}»`);
      await key(TAB);
    }
  }
  async function press(what: RegExp) {
    await to(what);
    // It may be gone when it takes a press.
    if (what.test((await wait(SETTLED)).focus)) await key('Enter');
  }
  // Once round a window, back to where it began.
  async function round(name: string) {
    const way = [now.focus];
    while ((await key(TAB)).focus !== way[0]) {
      way.push(now.focus);
      if (way.length > 80) throw new Error(`Tab does not come back in «${name}»: ${way.join(', ')}`);
    }
  }
  // What a screen reader finds: no sum is short, and nothing that is pressed or moved is without a name.
  async function read(name: string) {
    if (trees.has(name)) return;
    const tree = await page.locator('body').ariaSnapshot();
    trees.add(name);
    let control = Number.POSITIVE_INFINITY;
    for (const line of tree.split('\n')) {
      const depth = line.search(/\S/);
      // A control is heard by its name, whatever it is made of.
      if (depth > control) continue;
      const named = /^\s*- '?(?:button|slider|textbox|radio|switch|menuitem)\b(?: "(.*)")?/.exec(line);
      control = named ? depth : Number.POSITIVE_INFINITY;
      if (named && !named[1]) wrong.push(`no name («${name}»): ${line.trim()}`);
      if (/\d\s(млн|тис)(?!\p{L})/u.test(named ? (named[1] ?? '') : line))
        wrong.push(`a short sum («${name}»): ${line.trim()}`);
    }
  }

  return {
    wrong,
    see,
    key,
    wait,
    to,
    press,
    round,
    read,
    now: () => now,
    // The most that moved at once.
    moving: () => moving,
    // What the live region has said, by the clock of the page.
    news: () => page.evaluate(() => (globalThis as unknown as { news: Said[] }).news),
  };
}
export type Keyboard = Awaited<ReturnType<typeof keyboard>>;

// Plays what the game asks for until `there` says to stop. Gives back what has asked on the way.
export async function playByKeys(keys: Keyboard, there: (now: Look) => boolean) {
  const asked = new Set<string>();
  let asks = 0;
  for (let step = 0; step < 1500; step++) {
    const now = await keys.wait();
    if (now.asks) {
      const name = now.asks === 'window' ? now.window : now.asks;
      asked.add(name);
      await keys.read(name);
    }
    if (there(now)) return asked;
    switch (now.asks) {
      case 'offer':
        await keys.press(/Погодитись/);
        break;
      case 'auction':
        // By turns, so that the same seed is the same game.
        await keys.press(asks++ % 2 ? /Пас/ : /Підняти|Поставити/);
        break;
      // The button to press has the focus there.
      case 'window':
      case 'purchase':
        await keys.key('Enter');
        break;
      case 'build':
        await keys.press(/, поверх \d/);
        break;
      case 'turn':
        await keys.press(/Кинути кубики|Сплатити|Перечекати|Завершити|До мого ходу/);
    }
  }
  throw new Error(`the game does not go on: ${JSON.stringify(keys.now())}`);
}
