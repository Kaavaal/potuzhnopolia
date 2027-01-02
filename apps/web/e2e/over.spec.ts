// The layer over the board in a real Chromium: `pnpm --filter @game/web test:browser`. Not a part of `pnpm check`.
import type { BotProfile } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/over.js';
import { money } from '../src/i18n/money.js';
import { uk } from '../src/i18n/uk.js';
import { PIECE_TALK, REPLIES, TALK } from '../src/talk/talk.js';
import { asksChromium, engine } from './engine.js';
import { AIR, covered, depth, type Quad, words } from './words.js';

declare const dev: typeof Dev;

const SIZES = [
  [1440, 900],
  [868, 1070],
  [390, 844],
] as const;
const ALL = Array.from({ length: 40 }, (_, space) => space);

async function open(page: Page, query = '', [width, height]: readonly [number, number] = SIZES[1]) {
  await page.setViewportSize({ width, height });
  await page.goto(`/dev/over.html${query}`);
  await page.waitForSelector('body[data-ready]');
  await page.evaluate(() => document.fonts.ready);
}

const settle = (page: Page) => page.waitForTimeout(400);

// The words under the toast and the sign of the turn, those of the two that are shown.
async function underNotes(page: Page) {
  const all = await words(page);
  const under: string[] = [];
  let shown = 0;
  for (const note of ['.over-toast', '.over-hint']) {
    const box = await page.locator(note).boundingBox();
    if (!box) continue;
    shown++;
    const quad: Quad = [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x + box.width, box.y + box.height],
      [box.x, box.y + box.height],
    ];
    for (const word of all) if (depth(word.quad, quad) > AIR) under.push(`${note} on ${word.space}`);
  }
  expect(shown).toBeGreaterThan(0);
  return under;
}

// A press in the middle of every name on the screen: the spaces the scene answers with, by the space of the name.
async function press(page: Page) {
  const { width, height } = page.viewportSize() as { width: number; height: number };
  const wrong: string[] = [];
  let pressed = 0;
  for (const { space, name, quad } of await words(page)) {
    const x = quad.reduce((sum, [px]) => sum + px, 0) / 4;
    const y = quad.reduce((sum, [, py]) => sum + py, 0) / 4;
    if (!name || x < 0 || y < 0 || x >= width || y >= height) continue;
    await page.evaluate(() => dev.tiles.splice(0));
    // Firefox and WebKit cut a press to whole pixels, and from afar that is enough to be on the space above: the nearest
    // one.
    await page.mouse.click(...(engine === 'chromium' ? ([x, y] as const) : ([Math.round(x), Math.round(y)] as const)));
    const got = await page.evaluate(() => dev.tiles[0]);
    if (got !== space) wrong.push(`${space} gave ${got}`);
    pressed++;
  }
  return { wrong, pressed };
}

// Every label lies where the scene says its space is.
const astray = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.over-labels .lab')].flatMap((lab, i) => {
      const m = new DOMMatrix(getComputedStyle(lab).transform);
      const at = dev.places[i];
      return at && Math.hypot(m.e - at.x, m.f - at.y) < 0.02 ? [] : [i];
    }),
  );

test('the measure of covering sees a covered word', () => {
  const box = (x: number): Quad => [
    [x, 0],
    [x + 10, 0],
    [x + 10, 10],
    [x, 10],
  ];
  expect(depth(box(0), box(4))).toBe(6);
  expect(depth(box(0), box(20))).toBeLessThan(0);
});

for (const size of SIZES) {
  test(`at ${size.join('x')} the words stay on their spaces, uncovered, and a press on one is a press on it`, async ({
    page,
  }) => {
    await open(page, '', size);
    await page.evaluate(() => dev.over.turn(null));
    for (const mode of ['all', 'follow', 'far'] as const) {
      await page.evaluate((mode) => dev.scene?.setMode(mode), mode);
      await settle(page);
      for (const moved of [false, true]) {
        if (moved) {
          await page.evaluate(() => {
            dev.scene?.zoomBy(1.2);
            dev.scene?.pan(1, 1);
          });
          await settle(page);
        }
        const where = `${mode}${moved ? ', moved' : ''}`;
        expect(await astray(page), where).toEqual([]);
        expect(await covered(page), where).toEqual([]);
        const { wrong, pressed } = await press(page);
        expect(wrong, where).toEqual([]);
        expect(pressed, where).toBeGreaterThan(3);
      }
    }
  });

  test(`at ${size.join('x')} the still board has the same words, and a press on each is a press on its space`, async ({
    page,
  }) => {
    await open(page, '?still', size);
    await page.evaluate(() => dev.over.turn(null));
    await settle(page);
    expect(await astray(page)).toEqual([]);
    expect(await covered(page)).toEqual([]);
    const { wrong, pressed } = await press(page);
    expect(wrong).toEqual([]);
    expect(pressed).toBe(ALL.length);
  });

  test(`at ${size.join('x')} the toast and the sign of the turn lie on no word`, async ({ page }) => {
    await open(page, '', size);
    await page.evaluate(() =>
      dev.over.toast({ title: 'Бублик платить 250 тис ₴', note: 'Оренда за Rozetka, отримуєте ви', at: 'board' }),
    );
    await settle(page);
    expect(await underNotes(page)).toEqual([]);
  });
}

// The words of a place without an owner lie higher than those of an owned one.
for (const size of [...SIZES, [360, 640]] as const) {
  test(`at ${size.join('x')} four pieces on one space of the still board lie on no word`, async ({ page }) => {
    await open(page, `?still&floors=5${size[0] < 390 ? '&pad=0,0,94,82' : ''}`, size);
    const wrong: string[] = [];
    for (const owned of ['five floors', 'no owner']) {
      if (owned === 'no owner') await page.evaluate(() => dev.over.show({ ...dev.state, deeds: {} }, 0));
      for (const space of ALL) {
        await page.evaluate(
          (position) =>
            dev.scene?.reset({ ...dev.state, seats: dev.state.seats.map((seat) => ({ ...seat, position })) }),
          space,
        );
        const pieces = await page.locator('.still-piece').evaluateAll((nodes) =>
          nodes.map((node) => {
            const { left, top, right, bottom } = node.getBoundingClientRect();
            return [
              [left, top],
              [right, top],
              [right, bottom],
              [left, bottom],
            ] as [number, number][];
          }),
        );
        expect(new Set(pieces.map(String)).size).toBe(4);
        for (const word of await words(page)) {
          const deep = Math.max(...pieces.map((piece) => depth(word.quad, piece)));
          const under = `${word.name ? 'name' : 'sum'} ${word.space}`;
          if (deep > AIR) wrong.push(`${owned}: ${space} on ${under}: ${deep.toFixed(1)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
}

type Point = [number, number];
// What the scene can draw and do for checks.
type Look = { shot(type: string): string; aim(az: number, zoom: number): void };

// The spaces whose name or sum has a building under it: words lie on cream, so there less than a quarter of it is left.
// It is read off the picture, because the scene itself looks for such words only when the camera is turned.
const hidden = async (page: Page) =>
  page.evaluate(
    async (words) => {
      const image = new Image();
      image.src = (dev.scene as unknown as Look).shot('image/png');
      await image.decode();
      const { innerWidth: width, innerHeight: height } = window;
      const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(image, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      const cream = (x: number, y: number) => {
        const at = (Math.round(y) * width + Math.round(x)) * 4;
        const [r = 0, g = 0, b = 0] = data.subarray(at, at + 3);
        return r > 150 && r >= g && g > b && r - g < 32 && r - b > 8 && r - b < 75;
      };
      return words.flatMap(({ space, quad }) => {
        const [[x, y], [right, along], , [down, bottom]] = quad as [Point, Point, Point, Point];
        const points = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((v) =>
          [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map(
            (u): Point => [x + (right - x) * u + (down - x) * v, y + (along - y) * u + (bottom - y) * v],
          ),
        );
        if (points.some(([px, py]) => px < 0 || py < 0 || px > width - 1 || py > height - 1)) return [];
        return points.filter((point) => cream(...point)).length < points.length / 4 ? [space] : [];
      });
    },
    await words(page),
  );

// Floors stand behind the words, never on them: with five everywhere every space still shows its name and sum.
for (const size of SIZES) {
  test(`at ${size.join('x')} five floors everywhere hide no word and push none onto another`, async ({ page }) => {
    await open(page, '?floors=5', size);
    await page.evaluate(() => dev.over.turn(null));
    const behind = page.locator('.over-labels .behind');
    for (const mode of ['all', 'follow', 'far'] as const) {
      await page.evaluate((mode) => dev.scene?.setMode(mode), mode);
      await settle(page);
      expect(await hidden(page), mode).toEqual([]);
      await expect(behind, mode).toHaveCount(0);
      expect(await astray(page), mode).toEqual([]);
      expect(await covered(page), mode).toEqual([]);
    }
    // From the other side of the land the buildings stand before the words.
    await page.evaluate(() => (dev.scene as unknown as Look).aim(2.5, 1));
    await settle(page);
    expect(await hidden(page)).not.toEqual([]);
    await expect(behind).not.toHaveCount(0);
  });
}

// The phones narrower than the mock-up's too: the room that the page keeps there is the same.
for (const size of [...SIZES, [360, 800], [375, 667], [375, 812]] as const) {
  test(`at ${size.join('x')} a note lies on no word wherever the camera follows the piece`, async ({ page }) => {
    await open(page, size[0] < 390 ? '?pad=0,0,94,82' : '', size);
    await page.evaluate(() => dev.scene?.setMode('follow'));
    await settle(page);
    const wrong: string[] = [];
    const notes = {
      hint: null,
      rent: { title: 'Володимирчик платить 250 тис ₴', note: 'Оренда за Львівські круасани, отримує Пампушка' },
      card: { title: 'Прийшла посилка. Паспорт узяли, номер забули. Ідемо на пошту.', note: 'Володимирчик' },
    };
    for (const [note, said] of Object.entries(notes)) {
      await page.evaluate((said) => {
        dev.over.turn(said ? null : 'Магнат');
        dev.over.toast(said && { ...said, at: 'board' });
      }, said);
      for (const space of ALL) {
        // The camera has jumped and drawn nothing yet when the page shows the state.
        await page.evaluate((space) => {
          void dev.scene?.jump(0, space);
          dev.over.show(dev.state, 0);
        }, space);
        for (const word of await underNotes(page)) wrong.push(`${note} at ${space}: ${word}`);
      }
    }
    expect(wrong).toEqual([]);
  });
}

test('a name with a tag and an emoji is text everywhere', async ({ page }) => {
  const name = '<b id=x>🙂ЩЩЩ';
  await open(page, `?name=${encodeURIComponent(name)}`);
  await page.evaluate((name) => {
    dev.over.toast({ title: name, note: name, at: 'board' });
    dev.over.heard(name);
  }, name);
  await expect(page.locator('.over-hint')).toContainText(`${name}, ваш хід!`);
  await expect(page.locator('.over-toast')).toHaveText(`${name}${name}`);
  await expect(page.locator('.over-heard')).toHaveText(name);
  await expect(page.locator('#x')).toHaveCount(0);
});

for (const event of [
  { type: 'deedBought', seat: 0, space: 11, price: 1_500_000 },
  { type: 'auctionWon', seat: 2, space: 11, amount: 900_000 },
] as const) {
  test(`${event.type}: the stamp falls on the open card and stays until the state after it`, async ({ page }) => {
    await open(page);
    await expect(page.locator('.over-hint')).toBeVisible();
    await page.evaluate((event) => {
      dev.card.hidden = false;
      dev.over.hear(event, dev.state);
      // The page draws the state before the event only now.
      dev.over.show(dev.state, 0);
    }, event);
    await expect(page.locator('.over-stamp')).toHaveText('Продано!');
    await expect(page.locator('.over-hint')).toBeHidden();
    // Reduced motion, as these tests run: nothing of the layer moves.
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    // The state after the event: the card is about to close.
    await page.evaluate(() => dev.over.show({ ...dev.state }, 0));
    await expect(page.locator('.over-stamp')).toHaveCount(0);
  });
}

test('after a long wait without a press the sign of the turn comes again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await open(page, '?still');
  const hint = page.locator('.over-hint');
  await page.clock.runFor(8000);
  await expect(hint).not.toHaveClass(/again/);
  await page.clock.runFor(2000);
  await expect(hint).toHaveClass(/again/);
});

test('money flies between the rows, and a hurry takes it away', async ({ page }) => {
  await open(page, '?rows');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => dev.over.hear({ type: 'rentPaid', seat: 2, to: 0, space: 29, amount: 250_000 }, dev.state));
  await expect(page.locator('.over-coin')).toHaveCount(3);
  await expect(page.locator('.over-delta')).toHaveText(['−250 тис ₴', '+250 тис ₴']);
  await page.evaluate(() => dev.over.hurry());
  await expect(page.locator('.over-values > *')).toHaveCount(0);
});

test('the forced sales of one payment are one sum, and no sum of a row covers another', async ({ page }) => {
  await open(page, '?rows');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { coins, sums, covered } = await page.evaluate(() => {
    dev.over.hear({ type: 'salaryPaid', seat: 2, amount: 2_000_000 }, dev.state);
    dev.over.hear({ type: 'floorSold', seat: 2, space: 29, amount: 100_000 }, dev.state);
    dev.over.hear({ type: 'floorSold', seat: 2, space: 28, amount: 100_000 }, dev.state);
    dev.over.hear({ type: 'deedSold', seat: 2, space: 5, amount: 300_000 }, dev.state);
    dev.over.hear({ type: 'rentPaid', seat: 2, to: 0, space: 11, amount: 250_000 }, dev.state);
    const flying = document.querySelector('.over-values')?.getAnimations({ subtree: true }) ?? [];
    for (const animation of flying) animation.pause();
    const chips = [...document.querySelectorAll<HTMLElement>('.over-delta')];
    const covered: string[] = [];
    for (let at = 0; at < 8000; at += 20) {
      for (const animation of flying) animation.currentTime = at;
      const seen = chips.filter((chip) => Number(getComputedStyle(chip).opacity) > 0);
      seen.forEach((a, i) => {
        const p = a.getBoundingClientRect();
        for (const b of seen.slice(i + 1)) {
          const q = b.getBoundingClientRect();
          if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) {
            covered.push(`${at}: ${a.textContent} / ${b.textContent}`);
          }
        }
      });
    }
    return {
      coins: document.querySelectorAll('.over-coin').length,
      sums: chips.map((chip) => chip.textContent.replace(/\u00a0/g, ' ')),
      covered,
    };
  });
  expect(sums).toEqual(['+2 млн ₴', '+500 тис ₴', '−250 тис ₴', '+250 тис ₴']);
  expect(coins).toBe(7 + 3 + 3);
  expect(covered).toEqual([]);
});

test('a snapshot drops the sales that wait for their payment', async ({ page }) => {
  await open(page, '?rows');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    dev.over.hear({ type: 'deedSold', seat: 2, space: 5, amount: 300_000 }, dev.state);
    dev.over.snapshot();
    dev.over.hear({ type: 'taxPaid', seat: 2, space: 4, amount: 200_000 }, dev.state);
  });
  await expect(page.locator('.over-delta')).toHaveText(['−200 тис ₴']);
});

test('until the scene has said where the spaces are, no word is shown and no coin flies, only the sum at the row', async ({
  page,
}) => {
  await open(page, '?rows');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const pay = (placed: boolean) =>
    page.evaluate((placed) => {
      dev.remount(placed);
      dev.over.snapshot();
      dev.over.hear({ type: 'taxPaid', seat: 2, space: 4, amount: 200_000 }, dev.state);
      const texts = (what: string) =>
        [...document.querySelectorAll(what)].map((node) => node.textContent.replace(/\u00a0/g, ' '));
      return { coins: texts('.over-coin').length, sums: texts('.over-delta') };
    }, placed);
  expect(await pay(false)).toEqual({ coins: 0, sums: ['−200 тис ₴'] });
  await expect(page.locator('.over-labels')).toBeHidden();
  expect(await pay(true)).toEqual({ coins: 3, sums: ['−200 тис ₴'] });
  await expect(page.locator('.over-labels')).toBeVisible();
});

test('a recorded game is played with its toasts, and the page stays quiet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.route('**/favicon.ico', (route) => route.fulfill({ body: '' }));
  await open(page, '?recorded');
  await expect(page.locator('.over-toast')).toBeVisible();
  // The bots before the person play first.
  await expect(page.locator('.over-hint')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => dev.act());
  await expect(page.locator('.over-toast')).toBeVisible();
  expect(errors).toEqual([]);
});

test('ten mounts leave no nodes, listeners or timers behind', async ({ page }) => {
  test.skip(...asksChromium);
  await page.addInitScript(() => {
    const running = new Set<unknown>();
    const [start, stop] = [window.setInterval, window.clearInterval];
    window.setInterval = ((...args: Parameters<typeof start>) => {
      const id = start(...args);
      running.add(id);
      return id;
    }) as typeof start;
    window.clearInterval = (id) => {
      running.delete(id);
      stop(id);
    };
    Object.assign(window, { intervals: () => running.size });
  });
  await open(page);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Performance.enable');
  const count = async () => {
    await devtools.send('HeapProfiler.collectGarbage');
    const { metrics } = await devtools.send('Performance.getMetrics');
    const listeners = metrics.find(({ name }) => name === 'JSEventListeners')?.value;
    return page.evaluate(
      (listeners) => ({
        listeners,
        elements: document.querySelectorAll('*').length,
        intervals: (window as unknown as { intervals(): number }).intervals(),
      }),
      listeners,
    );
  };
  await page.evaluate(() => dev.remount());
  const once = await count();
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) dev.remount();
  });
  expect(await count()).toEqual(once);
});

// The longest line a voice can say, with the longest name of a place and a long sum in it.
function longest(bot: BotProfile) {
  const places = Object.keys(uk.spaces).map((id) => uk.spaceShort(id));
  const place = places.sort((a, b) => b.length - a.length)[0] as string;
  const jokes = Object.values(PIECE_TALK).flatMap((piece) => Object.values(piece).flat());
  const lines = [...Object.values(TALK[bot]).flat(), ...Object.values(REPLIES[bot]).flat(), ...jokes].map((line) =>
    line.replace('{place}', place).replace('{sum}', money(12_340_000)).replace('{player}', 'Пампушко'),
  );
  return lines.sort((a, b) => b.length - a.length)[0] as string;
}

const VOICES = [
  [1, 'cautious'],
  [2, 'steady'],
  [3, 'bold'],
] as const;

// What the bubble on the screen lies on, if it is seen: prices, buttons, the card, rows of the standings.
async function underBubble(page: Page) {
  const said = await page.locator('.over-say').evaluate((node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect();
    const hit = (selector: string) =>
      [...document.querySelectorAll(selector)].some((other) => {
        const box = other.getBoundingClientRect();
        return box.width > 0 && left < box.right && box.left < right && top < box.bottom && box.top < bottom;
      });
    const quad: [number, number][] = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ];
    return {
      seen: getComputedStyle(node).visibility === 'visible',
      tail: !node.classList.contains('loose'),
      quad,
      on: [
        ...(hit('button') ? ['a button'] : []),
        ...(hit('.table .card') ? ['the card'] : []),
        ...(hit('.table li[data-seat], .table .order [data-seat]') ? ['a row'] : []),
        ...(left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight ? [] : ['the edge']),
      ],
    };
  });
  if (!said.seen) return { ...said, on: [] };
  const prices = (await words(page)).filter((word) => depth(word.quad, said.quad) > AIR);
  return { ...said, on: [...said.on, ...prices.map((word) => `space ${word.space}`)] };
}

for (const size of SIZES) {
  for (const query of ['?page', '?page=buy']) {
    test(`at ${size.join('x')} ${query}: a bot's longest line lies on no price, button or card`, async ({ page }) => {
      await open(page, query, size);
      await expect(page.locator('.table .card')).toHaveCount(query === '?page' ? 0 : 1);
      const wrong: string[] = [];
      const silent: string[] = [];
      for (const [seat, bot] of VOICES) {
        for (const space of ALL) {
          await page.evaluate(
            ([seat, space, text]) => {
              void dev.scene?.jump(seat, space);
              dev.over.show(dev.state, 0);
              dev.say(seat, text);
            },
            [seat, space, longest(bot)] as const,
          );
          const { seen, on } = await underBubble(page);
          if (!seen) silent.push(`${bot} at ${space}`);
          for (const what of on) wrong.push(`${bot} at ${space} on ${what}`);
        }
      }
      expect(wrong).toEqual([]);
      expect(silent).toEqual([]);
    });
  }
}

test('one bubble at a time, no press is caught, and hush takes it away', async ({ page }) => {
  await open(page, '?page');
  await page.evaluate(() => {
    dev.say(1, 'Перший.');
    dev.say(2, 'Другий.');
  });
  const bubble = page.locator('.over-say');
  await expect(bubble).toHaveCount(1);
  await expect(bubble).toHaveText('БорщикДругий.');
  await expect(bubble).toHaveAttribute('aria-hidden', 'true');
  await expect(bubble).toHaveCSS('pointer-events', 'none');
  // Reduced motion, as these tests run.
  await expect(bubble).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.over-said')).toHaveText('Борщик: Другий.');
  await page.evaluate(() => dev.over.hush());
  await expect(bubble).toBeHidden();
});

test('the line of a bot that went bankrupt goes from its piece to its row', async ({ page }) => {
  await open(page, '?page', SIZES[0]);
  await page.evaluate(() => dev.say(1, 'Перший.'));
  const fromRow = () =>
    page.evaluate(() => {
      const bubble = document.querySelector('.over-say')?.getBoundingClientRect() as DOMRect;
      const row = document.querySelector('.table li[data-seat="1"]')?.getBoundingClientRect() as DOMRect;
      const across = Math.max(bubble.left - row.right, row.left - bubble.right, 0);
      const down = Math.max(bubble.top - row.bottom, row.top - bubble.bottom, 0);
      return Math.hypot(across, down);
    });
  expect(await fromRow()).toBeGreaterThan(40);
  await page.evaluate(() => {
    const seats = dev.state.seats.map((seat) => (seat.id === 1 ? { ...seat, bankrupt: true } : seat));
    const after = { ...dev.state, seats };
    dev.scene?.sync(after);
    dev.over.show(after, 0);
  });
  await expect.poll(fromRow).toBeLessThan(40);
  await expect(page.locator('.over-say')).toBeVisible();
});

test('under a modal window a line is neither shown nor in the accessibility tree', async ({ page }) => {
  test.skip(...asksChromium);
  await open(page, '?page');
  const cdp = await page.context().newCDPSession(page);
  const readable = async () => {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes.some((node) => !node.ignored && node.name?.value === 'Пампушка: Перший.');
  };
  await page.evaluate(() => {
    const asking = document.createElement('dialog');
    document.body.append(asking);
    asking.showModal();
    dev.say(1, 'Перший.');
  });
  await expect(page.locator('.over-say')).toBeHidden();
  expect(await readable()).toBe(false);
  await page.evaluate(() => document.querySelector('dialog')?.close());
  await expect(page.locator('.over-say')).toBeVisible();
  await expect.poll(readable).toBe(true);
});

test('what comes to stand on the bubble moves it, and with no place left it is not seen', async ({ page }) => {
  await open(page, '?page', SIZES[2]);
  await page.evaluate(() => dev.say(1, 'Перший.'));
  const bubble = page.locator('.over-say');
  const before = (await bubble.boundingBox()) as { x: number; y: number; width: number; height: number };
  // A button where the bubble stands, then one over the whole page.
  const put = (box: { x: number; y: number; width: number; height: number }) =>
    page.evaluate(({ x, y, width, height }) => {
      const button = document.createElement('button');
      button.className = 'put';
      button.style.cssText = `position:fixed;opacity:0;left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
      document.body.append(button);
    }, box);
  await put(before);
  await expect.poll(async () => JSON.stringify(await bubble.boundingBox())).not.toBe(JSON.stringify(before));
  await expect(bubble).toBeVisible();
  await put({ x: 0, y: 0, width: 390, height: 844 });
  await expect(bubble).toBeHidden();
  await page.evaluate(() => {
    for (const button of document.querySelectorAll('.put')) button.remove();
  });
  await expect(bubble).toBeVisible();
});

test('the name of a speaker with a tag is text', async ({ page }) => {
  await open(page);
  await page.evaluate(() => dev.say(1, 'Перший.', '<b id=x>'));
  await expect(page.locator('.over-say')).toHaveText('<b id=x>Перший.');
  await expect(page.locator('.over-said')).toHaveText('<b id=x>: Перший.');
  await expect(page.locator('#x')).toHaveCount(0);
});
