// The person's card and the pound on the screen (AC-08, AC-09, design-spec.md section 11). The room behind the fake
// socket is the real engine: every press of the person is applied by it, with the dice and the card the test gives.
import {
  type Action,
  apply,
  type CardId,
  createGame,
  type Die,
  type GameState,
  type Seat,
  type SeatId,
  START_CASH,
} from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/scene.js';
import { inFull } from '../src/i18n/money.js';
import { uk } from '../src/i18n/uk.js';
import { CARD_TEXT } from '../src/talk/places.js';
import { AIR } from './engine.js';

declare const dev: typeof Dev;

test.describe.configure({ mode: 'parallel' });

const GAME = '00000000-0000-4000-8000-000000000000';
// 12 letters, the name the screens are checked with.
const fresh = createGame({
  mode: 'long',
  deal: null,
  seats: [
    { kind: 'human', name: 'Олександрина', piece: 'varenyk' },
    { kind: 'bot', bot: 'cautious', name: 'Пампушка', piece: 'melon' },
    { kind: 'bot', bot: 'steady', name: 'Борщик', piece: 'mug' },
    { kind: 'bot', bot: 'bold', name: 'Деруник', piece: 'corn' },
  ],
});
// The person's turn, from the space 3: a throw of 1 and 3 ends on the card space 7.
const game = (me: Partial<Seat> = {}, deeds: GameState['deeds'] = {}): GameState => ({
  ...fresh,
  deeds,
  seats: fresh.seats.map((seat) => (seat.id === 0 ? { ...seat, position: 3, ...me } : seat)),
});

interface Opening {
  card?: CardId;
  dice?: [Die, Die];
  // The 3D board: slow to load, so only where the ride is what is looked at.
  three?: boolean;
  // The seats that throw in the same batch after each press of the person, as the room plays its bots.
  after?: SeatId[];
}

async function open(
  page: Page,
  start: GameState,
  { card = 'grandma', dice = [1, 3], three = false, after = [] }: Opening = {},
) {
  let state = start;
  let version = 0;
  if (!three) {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind === 'webgl2' ? null : real.call(this, kind as '2d', ...(rest as []));
      } as typeof real;
    });
  }
  let send = (_: string) => {};
  // What seats do, one after another: the room applies it and tells the page in one message.
  const play = (...moves: [SeatId, Action][]) => {
    const events = moves.flatMap(([seat, action]) => {
      const done = apply(state, seat, action, { dice, card, nerve: 100 });
      state = done.state;
      return done.events;
    });
    const from = version;
    version += events.length;
    send(JSON.stringify({ type: 'events', from, version, events }));
  };
  await page.routeWebSocket(/\/socket$/, (ws) => {
    send = (text) => ws.send(text);
    ws.onMessage((raw) => {
      const text = String(raw);
      if (text === 'ping') return ws.send('pong');
      const message = JSON.parse(text) as { type: string; action: Action };
      if (message.type === 'hello') {
        ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version, state, recent: [] }));
      } else if (message.type === 'act') {
        play([0, message.action], ...after.map((seat): [SeatId, Action] => [seat, { type: 'roll' }]));
      }
    });
  });
  if (!three) await page.clock.install();
  await page.goto(`/g/${GAME}`);
  await expect(page.locator('.players')).toBeVisible();
  return play;
}

// A button takes a press half a second after it has come.
async function press(page: Page, name: string | RegExp) {
  const button = page.getByRole('button', { name });
  await expect(button).toBeEnabled();
  await page.clock.runFor(600);
  await button.click();
  await page.clock.runFor(100);
}
const pass = (page: Page) => page.clock.runFor(15_000);

const own = (page: Page) => page.locator('li[data-seat="0"] button');
const cashIs = (page: Page, cash: number) =>
  expect(own(page)).toHaveAttribute('aria-label', new RegExp(uk.standings.cashIs(inFull(cash))));
const window_ = (page: Page) => page.getByRole('dialog', { name: 'Сповіщення' });
const jailed = (page: Page) => expect(own(page)).toHaveAttribute('aria-label', new RegExp(uk.standings.inJail));

// AC-08: the 8 rows of rules.md. `cash` is what the card brings, the way to Start and past it included.
const streets = { 1: { owner: 0, floors: 2 }, 3: { owner: 0, floors: 1 } } as const;
const CARDS: [CardId, string, number][] = [
  ['grandma', '+1 млн ₴', 1_000_000],
  ['water-refund', '+800 тис ₴', 800_000],
  ['cat-vase', '−600 тис ₴', -600_000],
  ['colleague-gift', '−400 тис ₴', -400_000],
  ['repairs', '−250 тис ₴ за кожен поверх', -750_000],
  ['to-start', 'Ідемо на Старт', 2_000_000],
  ['to-post', 'Ідемо на Укрпошту', 2_000_000],
  ['to-pound', 'На штрафмайданчик, без зарплати', 0],
];

for (const [card, effect, cash] of CARDS) {
  test(`the card ${card} holds the game until it is read, then does what it says`, async ({ page }) => {
    await open(page, game({}, card === 'repairs' ? streets : {}), { card });
    await press(page, uk.button.roll);
    await pass(page);
    const shown = window_(page);
    await expect(shown).toContainText(CARD_TEXT[card]);
    await expect(shown.locator('.effect')).toHaveText(effect);
    // Nothing of it has happened, however long the card is read, and there is no other button.
    await cashIs(page, START_CASH);
    await expect(page.locator('.roll')).toHaveCount(0);
    await expect(page.locator('.toast')).toHaveCount(0);
    // By the keyboard: the button has the focus.
    await expect(shown.getByRole('button', { name: uk.sale.ok })).toBeFocused();
    await page.keyboard.press('Enter');
    await pass(page);
    await expect(shown).toHaveCount(0);
    await cashIs(page, START_CASH + cash);
    if (card === 'to-pound') await jailed(page);
    if (card === 'to-post') await expect(page.getByRole('button', { name: /^Купити/ })).toBeVisible();
  });
}

// The settings of section 3 beside the cards. The bots' throws come from the room, as a press of a person does.
const chosen = (page: Page, settings: object) =>
  page.addInitScript((text) => localStorage.setItem('settings', text), JSON.stringify(settings));
const bot = (page: Page, seat: number) => page.locator(`li[data-seat="${seat}"] button`);
const has = (page: Page, seat: number, cash: number) =>
  expect(bot(page, seat)).toHaveAttribute('aria-label', new RegExp(uk.standings.cashIs(inFull(cash))));
// The seats 1 and 2 stand where the person does, so the same throw brings each to the card space.
const cardSpace = (turn: SeatId): GameState => ({
  ...fresh,
  turn,
  seats: fresh.seats.map((seat) => (seat.id < 3 ? { ...seat, position: 3 } : seat)),
});

test('after a card of a bot «Чекати на мене» still stops at «Далі»', async ({ page }) => {
  await chosen(page, { wait: true });
  const play = await open(page, cardSpace(1));
  play([1, { type: 'roll' }], [2, { type: 'roll' }]);
  await pass(page);
  await has(page, 1, START_CASH + 1_000_000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.roll')).toHaveText('Далі');
  // The next bot's throw waits for the press.
  await pass(page);
  await has(page, 2, START_CASH);
  await press(page, 'Далі');
  await pass(page);
  await has(page, 2, START_CASH + 1_000_000);
});

test('the window of the card holds the playback at «Миттєво» too', async ({ page }) => {
  await chosen(page, { speed: 3 });
  await open(page, cardSpace(0), { after: [1] });
  await press(page, uk.button.roll);
  // Longer than playback waits for anything else. Much longer would end the connection of the fake room.
  await pass(page);
  await expect(window_(page)).toBeVisible();
  await cashIs(page, START_CASH);
  await has(page, 1, START_CASH);
  await press(page, uk.sale.ok);
  await pass(page);
  await cashIs(page, START_CASH + 1_000_000);
  await has(page, 1, START_CASH + 1_000_000);
});

test('a card that takes a forced sale shows first, the sale after it', async ({ page }) => {
  await open(page, game({ cash: 100_000 }, streets), { card: 'cat-vase' });
  await press(page, uk.button.roll);
  await pass(page);
  await expect(window_(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await press(page, uk.sale.ok);
  await pass(page);
  await expect(page.getByRole('dialog', { name: uk.sale.title })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('the space «Евакуатор» sends to the pound with no window', async ({ page }) => {
  await open(page, game({ position: 26 }));
  await press(page, uk.button.roll);
  await pass(page);
  await jailed(page);
  await cashIs(page, START_CASH);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

const pound = (me: Partial<Seat> = {}) => game({ position: 10, inJail: true, ...me });

test('in the pound the person pays and throws', async ({ page }) => {
  await open(page, pound());
  await expect(page.locator('.pound')).toHaveText(uk.cards.waitFree);
  await expect(page.getByRole('button', { name: uk.button.wait })).toBeEnabled();
  await press(page, /^Сплатити 600\s000 ₴ і кинути$/);
  await pass(page);
  await cashIs(page, START_CASH - 600_000);
  await expect(page.locator('.roll')).toHaveText(uk.button.roll);
  await expect(page.locator('.pound')).toHaveCount(0);
});

test('in the pound the person waits, and the turn goes on', async ({ page }) => {
  await open(page, pound());
  await press(page, uk.button.wait);
  await pass(page);
  await cashIs(page, START_CASH);
  await expect(own(page)).not.toHaveAttribute('aria-label', new RegExp(uk.standings.inJail));
  await expect(page.locator('.pound')).toHaveCount(0);
});

test('with less than the fine the only way is to wait, and the line says why', async ({ page }) => {
  await open(page, pound({ cash: 590_000 }));
  await expect(page.locator('.pound')).toHaveText('Щоб кинути зараз, потрібно 600 тис ₴, а у вас 590 тис ₴');
  await expect(page.locator('.roll')).toHaveText(uk.button.wait);
  await expect(page.locator('.controls button')).toHaveCount(1);
});

// Nothing is cut, nothing lies over a button, a price or the standings, and on a phone every control is 44 px.
async function misfits(page: Page, phone: boolean) {
  return page.evaluate(
    ([phone, air]) => {
      const found: string[] = [];
      const window_ = document.querySelector('dialog');
      const parts = window_
        ? [window_]
        : [...document.querySelectorAll<HTMLElement>('.controls .pound, .controls button')];
      const inside = window_ ? [window_, ...window_.querySelectorAll<HTMLElement>('h2, p, button')] : parts;
      for (const part of inside) {
        const box = part.getBoundingClientRect();
        const name = `${part.tagName} ${part.textContent?.trim().slice(0, 30)}`;
        if (part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + air)
          found.push(`cut ${name}`);
        if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
          found.push(`out ${name}`);
        if (part.tagName !== 'BUTTON') continue;
        // Centred words that are too wide run over both borders before the button itself counts as cut.
        const words = document.createRange();
        words.selectNodeContents(part);
        const text = words.getBoundingClientRect();
        const border = Number.parseFloat(getComputedStyle(part).borderLeftWidth);
        if (text.left < box.left + border + 1 || text.right > box.right - border - 1)
          found.push(`on the border ${name}`);
        const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (!part.contains(at)) found.push(`covered ${name}`);
        if (phone && (box.width < 44 || box.height < 44)) found.push(`small ${name}`);
      }
      if (window_) return found;
      const kept = [...document.querySelectorAll('.players, .lab .tag')];
      for (const part of parts) {
        const a = part.getBoundingClientRect();
        for (const other of kept) {
          const b = other.getBoundingClientRect();
          if (b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
            found.push(`${part.textContent?.trim().slice(0, 20)} over ${other.textContent?.trim().slice(0, 20)}`);
          }
        }
      }
      return found;
    },
    [phone, AIR] as const,
  );
}

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
] as const) {
  const phone = width === 390 || height === 390;
  test(`at ${width}x${height} the card and the pound fit`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // The longest words of a card, and a purse as full as a game can make it.
    await open(page, game({ cash: 999_990_000 }), { card: 'to-post' });
    await press(page, uk.button.roll);
    await pass(page);
    await expect(window_(page)).toBeVisible();
    await page.waitForTimeout(400); // the window comes by a CSS animation, which the clock of the page does not drive
    expect(await misfits(page, phone), 'the card').toEqual([]);

    for (const cash of [999_990_000, 590_000]) {
      await page.unrouteAll();
      const next = await page.context().newPage();
      await next.setViewportSize({ width, height });
      await open(next, pound({ cash }));
      await expect(next.locator('.pound')).toBeVisible();
      expect(await misfits(next, phone), `the pound with ${cash}`).toEqual([]);
      await next.close();
    }
  });
}

test('outside the pound the main button stands in the middle beside the rail', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, game());
  await expect(page.locator('.roll')).toHaveText(uk.button.roll);
  const middle = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    return box ? box.x + box.width / 2 : Number.NaN;
  };
  expect(await middle('.roll')).toBeCloseTo(await middle('.controls'), 0);
});

// The 3D board draws the building in its own canvas, which at density 1 is narrower than the picture of the window.
test('on a phone the picture of the card is whole when the board is drawn at density 1', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, game(), { three: true });
  await expect(page.locator('.stage.ready')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: uk.button.roll }).click();
  const picture = window_(page).locator('canvas');
  await expect(picture).toBeVisible({ timeout: 30_000 });
  const corners = () =>
    picture.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      // Above 0 is drawn: a stretched picture may have a soft edge.
      const drawn = (x: number, y: number) => (canvas.getContext('2d')?.getImageData(x, y, 1, 1).data[3] ?? 0) > 0;
      return [drawn(0, 0), drawn(width - 1, 0), drawn(0, height - 1), drawn(width - 1, height - 1)];
    });
  await expect.poll(corners).toEqual([true, true, true, true]);
});

// The ride itself is drawn only by the 3D board. From «Евакуатор» and from a card space of the near row.
for (const from of [30, 7]) {
  test(`the ride from space ${from} ends with the piece in the pound`, async ({ page }) => {
    await page.goto('/dev/scene.html?empty');
    await page.waitForSelector('body[data-ready]');
    const { there, onTheWay, after, tile } = await page.evaluate(async (from) => {
      const seats = (position: number) => dev.state.seats.map((s, seat) => (seat === 2 ? { ...s, position } : s));
      const scene = await dev.mount({ ...dev.state, seats: seats(10) });
      const there = scene.head(2);
      scene.reset({ ...dev.state, seats: seats(from) });
      dev.reduced = false;
      const ride = scene.tow(2);
      await new Promise((done) => setTimeout(done, 700));
      const onTheWay = scene.head(2);
      await ride;
      return { there, onTheWay, after: scene.head(2), tile: scene.tileOf(2) };
    }, from);
    expect(Math.hypot(onTheWay.x - there.x, onTheWay.foot - there.foot)).toBeGreaterThan(50);
    expect(tile).toBe(10);
    expect(after.x).toBeCloseTo(there.x, 0);
    expect(after.foot).toBeCloseTo(there.foot, 0);
  });
}

test('a game left in the middle of the ride to the pound leaves nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  page.on('console', (said) => said.type() === 'error' && errors.push(said.text()));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, game({ position: 26 }), { three: true });
  await expect(page.locator('.stage.ready')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: uk.button.roll }).click();
  // The toast of the tow truck comes with the ride.
  await expect(page.locator('.over-toast')).toContainText('Евакуатор!');
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    history.pushState(null, '', '/');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.locator('.go[value="long"]')).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
});
