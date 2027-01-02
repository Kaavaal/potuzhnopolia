// Trades against the real room: alone with the bots, and two people in a browser of their own each (AC-22, AC-48, AC-54).
// The table of friends is gathered over HTTP and the socket, its windows have tests of their own.
import { type GameState, RULES_VERSION, type SeatId } from '@game/rules';
import { type Browser, expect, type Page } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { asked, myThrow, play, sameMoney, start } from './play.js';
import { startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });
test.use({ actionTimeout: 10_000 });
// biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures a hook asks for from this pattern.
test.beforeEach(({}, { project }) => {
  test.skip(project.name === '3d', 'the board has no part in it');
});

const mine = (page: Page) => page.getByRole('dialog', { name: uk.trade.title, exact: true });
const offer = (page: Page) => page.getByRole('dialog', { name: /пропонує обмін$/ });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const total = ({ seats }: GameState) => seats.reduce((sum, seat) => sum + seat.cash, 0);
const owner = (state: GameState, space: number) => state.deeds[space]?.owner;

async function openTrade(page: Page) {
  await page.keyboard.press('m');
  await page.getByRole('menuitem', { name: new RegExp(`^${uk.trade.title}`) }).click();
  await expect(mine(page)).toBeVisible();
}
// The buttons that send and answer take a press half a second after they have come.
// With friends the seconds follow the name.
async function press(page: Page, name: string) {
  await page.clock.runFor(700);
  await page.getByRole('button', { name: new RegExp(`^${name}( \\d:\\d\\d)?$`) }).click();
}
// Lets a page show what has happened.
const shows = (page: Page, seen: () => Promise<unknown>) =>
  expect(async () => {
    await page.clock.runFor(400);
    await seen();
  }).toPass({ intervals: [0], timeout: 15_000 });

test('a deal with a bot, then an offer of a bot after a reload', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url, 'short');
    // The first round where somebody holds a place the person can have for money.
    const wish = mine(page).locator('section').first().locator('.tile:has(.key)').first();
    const deal = async () => {
      if (!(await myThrow(page))) return false;
      await openTrade(page);
      if (await wish.isVisible()) {
        await wish.click();
        await page.clock.runFor(700);
        const help = mine(page).locator('footer button').first();
        if (await help.isEnabled()) await help.click();
        if (/погодиться/.test(await mine(page).locator('.answer b').innerText())) return true;
      }
      await page.clock.runFor(700);
      await page.keyboard.press('Escape');
      return false;
    };
    await play(page, deal);
    const space = Number(await wish.getAttribute('data-space'));
    const before = await asked(page);
    await press(page, uk.trade.send);
    await shows(page, () => expect(page.locator('.over-toast')).toContainText('по руках!'));
    const after = await asked(page);
    expect(total(after)).toBe(total(before));
    expect([owner(before, space) === 0, owner(after, space)]).toEqual([false, 0]);
    await play(page, () => myThrow(page));

    await play(page, () => offer(page).isVisible());
    const said = await offer(page).innerText();
    await page.reload();
    await expect(offer(page)).toBeVisible();
    expect(await offer(page).innerText()).toBe(said);
    const open = await asked(page);
    const { trade } = open;
    await press(page, uk.trade.accept);
    await shows(page, () => expect(offer(page)).toHaveCount(0));
    await play(page, () => myThrow(page));
    const state = await sameMoney(page);
    for (const gone of trade?.take.deeds ?? []) expect(owner(state, gone)).not.toBe(0);
    expect(trade?.take.deeds.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
  }
});

// Two people at a short game, which has given each two places of one district.
async function table(browser: Browser, url: string) {
  const post = async (path: string, body: object) => {
    const answer = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(answer.status).toBe(201);
    return (await answer.json()) as { gameId: string; seat: SeatId; playerToken: string };
  };
  const host = await post('/api/games', { mode: 'short', name: 'Оля', piece: 'varenyk', friends: true });
  const guest = await post(`/api/games/${host.gameId}/seats`, { name: 'Ігор', piece: 'mug' });
  const socket = new WebSocket(`${url.replace('http', 'ws')}/api/games/${host.gameId}/socket`);
  await new Promise<void>((started, failed) => {
    socket.onerror = () => failed(new Error('the room does not answer'));
    socket.onopen = () =>
      socket.send(JSON.stringify({ type: 'hello', token: host.playerToken, after: null, rules: RULES_VERSION }));
    socket.onmessage = ({ data }) => {
      const { type } = JSON.parse(String(data));
      if (type === 'gathering') socket.send(JSON.stringify({ type: 'start' }));
      if (type === 'snapshot') started();
    };
  });
  socket.close();
  // `sit` holds the way of a page to the room, so that its loading takes no time from a decision.
  const enter = async ({ gameId, playerToken }: typeof host, sit?: Promise<void>) => {
    const page = await (await browser.newContext()).newPage();
    if (sit)
      await page.routeWebSocket(/\/socket$/, async (ws) => {
        await sit;
        ws.connectToServer();
      });
    await page.addInitScript(
      ([id, token]) => localStorage.setItem(`token:${id}`, token as string),
      [gameId, playerToken],
    );
    await page.clock.install();
    await page.goto(`${url}/g/${gameId}`);
    return page;
  };
  const begin = async (page: Page) => {
    await expect(page.locator('.players')).toBeVisible();
    await page.clock.runFor(700);
    const gift = button(page, uk.gift.go);
    if (await gift.isVisible()) await gift.click();
  };
  return { enter, begin, host, guest };
}

// The first place of the friend for the first own one. Gives back the two.
async function swap(page: Page, friend: string) {
  await openTrade(page);
  await mine(page)
    .getByRole('button', { name: new RegExp(`^${friend},`) })
    .click();
  const [theirs, own] = ['take', 'give'].map((_, i) =>
    mine(page).locator('section').nth(i).locator('.tile[aria-pressed]').first(),
  );
  const spaces: number[] = [];
  for (const tile of [theirs, own]) {
    await tile?.click();
    spaces.push(Number(await tile?.getAttribute('data-space')));
  }
  await expect(mine(page).locator('.answer b')).toHaveText(`${friend} побачить пропозицію й відповість`);
  await press(page, uk.trade.send);
  return spaces as [number, number];
}

test('two people trade: one offer is accepted, the next is declined', async ({ browser }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    const { enter, begin, host, guest } = await table(browser, server.url);
    const [olia, ihor] = [await enter(host), await enter(guest)];
    for (const page of [olia, ihor]) await begin(page);
    const [theirs, own] = await swap(olia, 'Ігор');
    await expect(olia.locator('.roll')).toContainText(uk.button.awaiting);
    await shows(ihor, () => expect(offer(ihor)).toBeVisible());
    await press(ihor, uk.trade.accept);
    for (const [page, name] of [
      [olia, 'Ігор'],
      [ihor, 'Оля'],
    ] as const) {
      await shows(page, () => expect(page.locator('.over-toast')).toContainText(`${name}: по руках!`));
    }
    const state = await asked(olia);
    expect([owner(state, theirs), owner(state, own)]).toEqual([host.seat, guest.seat]);

    // On to the friend's own turn, who offers back and hears a no.
    const turn = async (page: Page) => (await myThrow(page)) && (await asked(page)).turn === guest.seat;
    for (let step = 0; step < 60 && !(await turn(ihor)); step++) {
      for (const page of [olia, ihor]) {
        await page.clock.runFor(700);
        const no = page.getByRole('button', { name: /^(Не сьогодні|Пас|До гри|Зрозуміло)$/ });
        const main = page === olia ? [no, page.locator('.roll')] : [no];
        for (const target of main) {
          const next = target.and(page.locator(':enabled'));
          if (await next.isVisible()) await next.click({ timeout: 2000 }).catch(() => {});
        }
      }
    }
    await swap(ihor, 'Оля');
    await shows(olia, () => expect(offer(olia)).toBeVisible());
    await olia.clock.runFor(700);
    await olia.keyboard.press('Escape');
    await shows(ihor, () => expect(ihor.locator('.over-toast')).toContainText('Оля відмовляється'));
    expect((await asked(ihor)).trade).toBeNull();
    for (const page of [olia, ihor]) await shows(page, () => sameMoney(page));
  } finally {
    await server.stop();
  }
});

test('an offer without an answer ends with the time of the friend', async ({ browser }) => {
  // A person is waited for 2 s here; nobody is hurried while the other one is not at the table.
  const server = await startServer('the Node spare', 'evening', true);
  try {
    const { enter, begin, host, guest } = await table(browser, server.url);
    let sit = () => {};
    const [olia, ihor] = [await enter(host), await enter(guest, new Promise((go) => (sit = go)))];
    await begin(olia);
    await swap(olia, 'Ігор');
    sit();
    await begin(ihor);
    await expect(offer(ihor)).toBeVisible();
    await expect(async () => expect((await asked(olia)).trade).toBeNull()).toPass({ timeout: 10_000 });
    // That a bot plays for the friend stands before the toast of the refusal, which the journal keeps.
    await shows(olia, () => expect(olia.locator('.over-toast')).toContainText(uk.friends.left('Ігор')));
    await shows(ihor, () => expect(offer(ihor)).toHaveCount(0));
    // Who has gone is not asked again: the way is closed till the next round, and then says so.
    await olia.keyboard.press('m');
    await expect(olia.getByRole('menuitem', { name: new RegExp(`^${uk.trade.title}`) })).toContainText(
      uk.trade.nextRound,
    );
    await olia.getByRole('menuitem', { name: new RegExp(`^${uk.menu.journal}`) }).click();
    await expect(olia.getByRole('dialog', { name: uk.menu.journal })).toContainText('Ігор відмовляється від обміну');
  } finally {
    await server.stop();
  }
});
