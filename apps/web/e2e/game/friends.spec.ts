// Friends by a link in the published page against the real room, each in a browser of their own (docs/design/design-spec.md
// section 18). What the room can only be made to say by hand is in ../friends.spec.ts.
import { type Browser, type BrowserContext, expect, type Page, type WebSocket } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { PAUSE, press, result, rows, sameMoney } from './play.js';
import { SHELLS, type Shell, startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });

const gathering = (page: Page) => page.getByRole('dialog', { name: uk.friends.title });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

// The sockets on which the room has not answered yet.
const unanswered = new WeakMap<Page, Set<WebSocket>>();

// Lets the clock of a page run. It is faster than the real room, and the page drops a line that is silent for 10 s of
// that clock: so it goes no further before the room has answered.
async function pass(page: Page) {
  await page.clock.runFor(PAUSE);
  await expect.poll(() => unanswered.get(page)?.size, { intervals: [10] }).toBe(0);
}

async function opened(context: BrowserContext, url: string) {
  const page = await context.newPage();
  const sockets = new Set<WebSocket>();
  unanswered.set(page, sockets);
  page.on('websocket', (socket) => {
    // A page has one line: the one of an address that was left is never said to be closed.
    sockets.clear();
    sockets.add(socket);
    socket.on('framesent', () => sockets.add(socket));
    socket.on('framereceived', () => sockets.delete(socket));
    socket.on('close', () => sockets.delete(socket));
  });
  await page.clock.install();
  // As in a tab that has seen the flight over the country, like `start` of play.ts.
  await page.addInitScript(() => sessionStorage.setItem('flown', '1'));
  await page.goto(url);
  return page;
}

// Opens a table for friends in a browser of its own.
async function invite(browser: Browser, url: string, name: string) {
  const page = await opened(await browser.newContext(), url);
  await page.getByLabel(uk.start.nameLabel).fill(name);
  await button(page, uk.friends.call).click();
  await pass(page);
  await page.locator('.go[value="short"]').click();
  await expect(gathering(page)).toBeVisible();
  return page;
}

async function sit(browser: Browser, link: string, name: string) {
  const page = await opened(await browser.newContext(), link);
  await page.getByLabel(uk.start.nameLabel).fill(name);
  await pass(page);
  await button(page, uk.friends.sit).click();
  // Their own row: the room has given them the seat, and a start leaves it to no bot.
  await expect(gathering(page).locator('li.me')).toContainText(name);
  return page;
}

async function begin(host: Page) {
  await pass(host);
  await button(host, uk.friends.start).click();
  await expect(host.locator('.players')).toBeVisible();
}

const decides = (page: Page) =>
  page.evaluate(() => !!document.querySelector('.roll.move:enabled, .card .act button:enabled'));

// Lets a page show what has happened, and decides nothing.
async function follow(page: Page) {
  await pass(page);
  const back = button(page, uk.friends.imHere);
  if (await back.isVisible()) await back.click();
  else if (!(await decides(page))) await press(page);
}

// The game as a screen shows it: sums in full from the standings, where no number is on its way to another, without the
// gap that is told only to its own person.
const GAP = new RegExp(`, (${uk.standings.ahead('')}|${uk.standings.toLeader('')})[^.]+`);
const seen = async (page: Page) => ({
  round: await page.locator('.round').innerText(),
  rows: (await rows(page)).map((row) => row.replace(GAP, '')),
  board: await page.locator('.lab').allTextContents(),
});

for (const shell of Object.keys(SHELLS) as Shell[]) {
  test(`two friends play a short game to one result over ${shell}`, async ({ browser }, { project }) => {
    test.skip(project.name === '3d', 'the words and buttons are the same over the still board');
    const server = await startServer(shell, 'evening');
    try {
      const host = await invite(browser, server.url, 'Оля');
      const guest = await sit(browser, host.url(), 'Ігор');
      await expect(gathering(host)).toContainText('Ігор');
      const errors: string[] = [];
      for (const page of [host, guest]) page.on('pageerror', (error) => errors.push(String(error.stack)));
      await begin(host);

      const pages = [host, guest];
      let compared = 0;
      for (let step = 0; ; step++) {
        if (step > 1500) throw new Error('the game did not get to its result');
        await Promise.all(pages.map(pass));
        const over = await Promise.all(pages.map((page) => result(page).isVisible()));
        if (over.every(Boolean)) break;
        const asks = await Promise.all(pages.map(decides));
        expect(asks.filter(Boolean).length).toBeLessThan(2);
        const at = asks.indexOf(true);
        if (at < 0) {
          await Promise.all(pages.map(press));
          continue;
        }
        // The room waits for one: the other screen comes to the same state and asks for nothing.
        const [asked, other] = at === 0 ? [host, guest] : [guest, host];
        await expect(async () => {
          await follow(other);
          expect(await seen(other)).toEqual(await seen(asked));
        }).toPass({ intervals: [0], timeout: 15_000 });
        compared++;
        await press(asked);
      }
      expect(compared).toBeGreaterThan(40);
      expect((await sameMoney(host)).status).toBe('finished');
      await sameMoney(guest);
      expect(errors).toEqual([]);
    } finally {
      await server.stop();
    }
  });

  test(`a friend who leaves in their turn is played for and comes back over ${shell}`, async ({ browser }) => {
    const server = await startServer(shell, 'evening', true);
    try {
      const host = await invite(browser, server.url, 'Оля');
      const guest = await sit(browser, host.url(), 'Ігор');
      await begin(host);
      const row = host.locator('.players li', { hasText: 'Ігор' });
      const plays = async () => {
        await follow(host);
        if (await decides(host)) await press(host);
      };
      await expect(async () => {
        await Promise.all([plays(), follow(guest)]);
        expect(await decides(guest)).toBe(true);
      }).toPass({ intervals: [0], timeout: 30_000 });
      await guest.close();
      // The host stays at the table meanwhile: nobody is hurried while no person is there.
      await expect(async () => {
        await follow(host);
        expect(await row.innerText()).toContain(uk.standings.away);
      }).toPass({ intervals: [0], timeout: 15_000 });

      // The game goes on without them.
      const round = Number((await host.locator('.round').innerText()).match(/\d+/));
      await expect(async () => {
        await plays();
        expect(Number((await host.locator('.round').innerText()).match(/\d+/))).toBeGreaterThan(round);
      }).toPass({ intervals: [0], timeout: 30_000 });

      const again = await opened(guest.context(), host.url());
      await expect(again.locator('.seat.me')).toContainText('Ігор');
      await expect(row).not.toContainText(uk.standings.away);
      await expect(row).not.toContainText(uk.standings.offline);
      await expect(async () => {
        await Promise.all([plays(), follow(again)]);
        expect(await decides(again)).toBe(true);
      }).toPass({ intervals: [0], timeout: 30_000 });
    } finally {
      await server.stop();
    }
  });
}

test('four friends fill the table, the fifth and the late one watch', async ({ browser }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    const host = await invite(browser, server.url, 'Оля');
    const link = host.url();
    const friends = [host];
    for (const name of ['Ігор', 'Марта', 'Тарас']) friends.push(await sit(browser, link, name));
    const fifth = await opened(await browser.newContext(), link);
    await expect(fifth.getByText(uk.friends.full)).toBeVisible();
    await pass(fifth);
    await button(fifth, uk.friends.watch).click();
    await expect(fifth.getByText(uk.friends.waiting('Оля'))).toBeVisible();

    // A page loaded anew is the same person, at the table and in the game.
    const martha = friends[2] as Page;
    await martha.reload();
    await expect(martha.getByText(uk.friends.waiting('Оля'))).toBeVisible();
    await expect(gathering(host).locator('li')).toHaveCount(4);
    await begin(host);
    for (const [seat, page] of friends.entries()) {
      await expect(page.locator('.seat.me')).toContainText(['Оля', 'Ігор', 'Марта', 'Тарас'][seat] as string);
    }
    await martha.reload();
    await expect(martha.locator('.seat.me')).toContainText('Марта');

    const late = await opened(await browser.newContext(), link);
    for (const page of [fifth, late]) {
      await expect(page.getByText(uk.connection.viewer)).toBeVisible();
      await expect(page.locator('.seat.me')).toHaveCount(0);
      await expect(page.locator('.roll')).toHaveCount(0);
      expect(await rows(page)).toHaveLength(4);
    }
    // The address the friends were given is all there is to see of it: no token of anybody.
    const tokens = await Promise.all(
      friends.map((page) => page.evaluate(() => localStorage.getItem(`token:${location.pathname.split('/').at(-1)}`))),
    );
    expect(new Set(tokens).size).toBe(4);
    for (const page of [...friends, fifth, late]) {
      expect(page.url()).toBe(link);
      const content = await page.content();
      expect(tokens.filter((token) => !token || content.includes(token))).toEqual([]);
    }
  } finally {
    await server.stop();
  }
});

test('a browser that blocks storage plays its own game and sits down at a table', async ({ browser }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    const host = await invite(browser, server.url, 'Оля');
    const context = await browser.newContext();
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
    });
    const page = await opened(context, server.url);
    await pass(page);
    await page.locator('.go[value="long"]').click();
    await expect(page.locator('.roll.move')).toBeEnabled();
    // Nothing remembers that the tour was seen.
    await pass(page);
    await button(page, uk.tour.skip).click();
    await pass(page);
    await page.locator('.roll.move').click();
    await expect(page.locator('.roll.move:enabled')).toHaveCount(0);

    await page.goto(host.url());
    await page.getByLabel(uk.start.nameLabel).fill('Ігор');
    await pass(page);
    await button(page, uk.friends.sit).click();
    await expect(page.getByText(uk.friends.waiting('Оля'))).toBeVisible();
    await begin(host);
    await expect(page.locator('.seat.me')).toContainText('Ігор');
  } finally {
    await server.stop();
  }
});

test('two tabs of one person have one seat, and a wrong link leads home', async ({ browser }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    const host = await invite(browser, server.url, 'Оля');
    const context = await browser.newContext();
    const [first, second] = [await opened(context, host.url()), await opened(context, host.url())];
    await first.getByLabel(uk.start.nameLabel).fill('Ігор');
    await pass(first);
    await button(first, uk.friends.sit).click();
    for (const tab of [first, second]) await expect(tab.getByText(uk.friends.waiting('Оля'))).toBeVisible();
    await expect(gathering(host).getByText(uk.friends.free)).toHaveCount(2);
    await begin(host);
    for (const tab of [first, second]) await expect(tab.locator('.seat.me')).toContainText('Ігор');
    // One closed tab is not a person who has left.
    await first.close();
    await expect(host.locator('.players')).not.toContainText(uk.standings.offline);

    await second.goto(`${server.url}/g/00000000-0000-4000-8000-000000000000`);
    await expect(second.getByText(uk.connection.gone)).toBeVisible();
    await button(second, uk.connection.home).click();
    await expect(button(second, uk.friends.call)).toBeVisible();
  } finally {
    await server.stop();
  }
});
