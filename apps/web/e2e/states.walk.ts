// Every state of the table in design-spec.md section 13, every state of the auction (section 8) and the moments of a
// game with friends, drawn at three sizes into docs/design/screens/states/<screen>-<state>-<size>.webp. Every state is
// also measured: what is cut, covered, out of the window, too small for a finger or too pale is a failure.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { ServerMessage } from '@game/protocol';
import { apply, type GameState, type SeatId } from '@game/rules';
import { type CDPSession, expect, type Page, test } from '@playwright/test';
import { uk } from '../src/i18n/uk.js';
import { STATES as AUCTION, GAME, ENDS as LOTS, open as openLot, type Shown, still } from './auctions.js';
import { pale } from './contrast.js';
import { ENDS, finished } from './finales.js';
import { events, gathering, MOMENTS, NAMES, snapshot, TABLES, table } from './friends.states.js';
import { misfits } from './misfits.js';
import { BUBLYK, offered, open as openTrade, ROZETKA, table as trading } from './trades.js';
import { moment } from './windows.helpers.js';

// What a check may read of the 3D board: the pieces are parts of it with the kind and the space they stand on.
interface Part {
  visible: boolean;
  userData: { token?: string; tile?: number };
}
declare const opened: {
  scene?: { world?: { root: { parent: { traverse(look: (part: Part) => void): void } } } };
  view: { shown: GameState | null };
};

const FOLDER = fileURLToPath(new URL('../../../docs/design/screens/states/', import.meta.url));
// The larger windows are drawn smaller: a picture is to be looked at, not measured.
const SIZES = [
  [1440, 900, 0.6],
  [868, 1070, 0.75],
  [390, 844, 1],
] as const;

// The places of each seat in turn.
const dealt = (...seats: number[][]) =>
  Object.fromEntries(seats.flatMap((spaces, owner) => spaces.map((i) => [i, { owner: owner as SeatId, floors: 0 }])));
// A state comes after another one: for six seconds the row of the person shows the difference of the two as paid.
const SETTLED = 6500;

// They have no piece to stand beside: each opens the page anew and begins with the whole board.
const WATCHING = ['viewer', 'bankrupt-watches'];

test.use({ actionTimeout: 5000 });
// The states go on after a fault: one run says them all.
test.describe.configure({ timeout: 170_000 });

for (const [width, height, scale] of SIZES) {
  const phone = width === 390;
  const size = `${width}x${height}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height } });
    let cdp: CDPSession | undefined;

    // The seats in the game whose piece is not in sight on its space.
    const astray = (page: Page) =>
      page.evaluate(() => {
        const { scene, view } = 'opened' in window ? opened : {};
        if (!scene?.world || !view?.shown) return [];
        const standing = new Set<string>();
        scene.world.root.parent.traverse(({ visible, userData: { token, tile } }) => {
          if (visible && token) standing.add(`${token} ${tile}`);
        });
        return view.shown.seats
          .filter(({ bankrupt, piece, position }) => !bankrupt && !standing.has(`${piece} ${position}`))
          .map(({ id }) => id);
      });

    async function keep(page: Page, name: string) {
      expect.soft(await astray(page), `${name}: the pieces`).toEqual([]);
      cdp ??= await page.context().newCDPSession(page);
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'webp',
        quality: 45,
        clip: { x: 0, y: 0, width, height, scale },
      });
      await writeFile(`${FOLDER}${name}-${size}.webp`, Buffer.from(data, 'base64'));
      // One state after another on one page may leave the camera aside, where nobody who opens the game would find it.
      if (name !== 'game-bankrupt') await expect.soft(page.locator('.camera .home'), name).toHaveCount(0);
      expect.soft(await misfits(page, phone), name).toEqual([]);
      expect.soft((await pale(page)).pale, `${name}: pale`).toEqual([]);
    }
    test.beforeEach(() => {
      cdp = undefined;
    });

    // A room that says `first` to a hello, and what else it is told to say.
    async function room(page: Page, ...first: ServerMessage[]) {
      let say = (..._: object[]) => {};
      let drop = async () => {};
      let up = true;
      const answers = { now: first as object[] };
      await page.routeWebSocket(/\/socket$/, (ws) => {
        if (!up) return void ws.close();
        say = (...messages) => {
          for (const message of messages) ws.send(JSON.stringify(message));
        };
        drop = async () => {
          up = false;
          await ws.close();
        };
        ws.onMessage((text) => {
          if (String(text) === 'ping') return ws.send('pong');
          if (String(text).includes('"hello"')) say(...answers.now);
        });
      });
      await page.clock.install();
      await page.goto(`/g/${GAME}`);
      // Asked again after a reload: a page older than the game reloads once by itself.
      await page.waitForFunction(() => document.querySelector('.table') && document.fonts.status === 'loaded');
      return {
        answers,
        say: (...messages: object[]) => say(...messages),
        drop: () => drop(),
      };
    }
    const ready = (page: Page) => expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 40_000 });

    // The person comes to a rent that takes more than their cash.
    async function short(page: Page, say: (...messages: object[]) => void, deeds: GameState['deeds'], cash: number) {
      const poor = moment({ deeds }, true);
      for (const space of [37, 39]) poor.deeds[space] = { owner: 1, floors: 5 };
      poor.seats = poor.seats.map((seat) => (seat.id === 0 ? { ...seat, position: 36, cash } : seat));
      say(snapshot(poor), table(null));
      await ready(page);
      await page.clock.runFor(SETTLED);
      say(events(1, ...apply(poor, 0, { type: 'roll' }, { dice: [1, 2], card: 'grandma', nerve: 100 }).events));
      await page.clock.runFor(15_000);
      await expect(page.locator('#sale-title')).toBeVisible();
    }

    test('the start screen', async ({ page }) => {
      let answer = (_status: number) => {};
      await page.route('**/api/games', async (route) => {
        const status = await new Promise<number>((resolve) => {
          answer = resolve;
        });
        await route.fulfill({ status, json: { error: { code: 'internal' } } });
      });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      await keep(page, 'start-default');
      const name = page.getByLabel(uk.start.nameLabel);
      await name.fill('  ');
      await expect(page.getByText(uk.start.nameless)).toBeVisible();
      await keep(page, 'start-no-name');
      await name.fill(NAMES[1]);
      const short = page.locator('.go[value="short"]');
      for (const [status, state, said] of [
        [500, 'failed', uk.start.failed],
        [429, 'too-many', uk.start.tooMany],
      ] as const) {
        await short.click();
        await expect(short).toContainText(uk.start.creating);
        if (status === 500) await keep(page, 'start-creating');
        answer(status);
        await expect(page.getByRole('alert')).toHaveText(said);
        await keep(page, `start-${state}`);
      }
      await page.getByRole('button', { name: uk.friends.call }).click();
      await keep(page, 'start-friends');
    });

    test('the gathering table', async ({ page }) => {
      await page.addInitScript(() => Object.assign(navigator, { share: async () => {} }));
      const replies: [number, string][] = [
        [409, 'name_taken'],
        [409, 'piece_taken'],
        [500, 'internal'],
        [429, 'too_many_requests'],
      ];
      let hold: Promise<void> | undefined;
      await page.route('**/seats', async (route) => {
        await hold;
        const [status, code] = replies.shift() ?? [500, 'internal'];
        await route.fulfill({ status, json: { error: { code, message: '' } } });
      });
      const { say, answers, drop } = await room(page, TABLES['host-alone'] as ServerMessage);
      for (const [name, message] of Object.entries(TABLES)) {
        answers.now = [message];
        await page.reload();
        await expect(page.locator('.gathering')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await keep(page, `gathering-${name}`);
      }
      answers.now = [gathering(null, 1)];
      await page.reload();
      const sit = page.getByRole('button', { name: uk.friends.sit });
      const name = page.getByLabel(uk.start.nameLabel);
      await name.fill('Ю'.repeat(12));
      await sit.click();
      await expect(page.getByText(uk.friends.nameTaken('Ю'.repeat(12)))).toBeVisible();
      await keep(page, 'gathering-name-taken');
      await name.fill(NAMES[1]);
      let go = () => {};
      hold = new Promise((resolve) => {
        go = resolve;
      });
      await sit.click();
      await expect(page.getByRole('button', { name: uk.friends.sitting })).toBeVisible();
      await keep(page, 'gathering-sitting');
      go();
      await expect(page.getByText(uk.friends.pieceTaken)).toBeVisible();
      await keep(page, 'gathering-piece-taken');
      for (const [state, said] of [
        ['failed', uk.friends.failed],
        ['too-many', uk.friends.tooMany],
      ] as const) {
        await sit.click();
        await expect(page.getByRole('alert')).toHaveText(said);
        await keep(page, `gathering-${state}`);
      }
      say(gathering(0, 2));
      await drop();
      await page.clock.runFor(3000);
      await expect(page.locator('.lost')).toBeVisible();
      await keep(page, 'gathering-lost');
    });

    test('the game', async ({ page }) => {
      const { say, answers, drop } = await room(page);
      const menu = async (item: string) => {
        await page.keyboard.press('m');
        await page.getByRole('menuitem', { name: new RegExp(`^${item}`) }).click();
        await expect(page.locator('dialog[open]')).toBeVisible();
        await page.clock.runFor(700);
      };
      const esc = async () => {
        await page.keyboard.press('Escape');
        await expect(page.locator('dialog[open]')).toHaveCount(0);
      };
      const draw = async (state: GameState, yourSeat: SeatId | null = 0) => {
        say(snapshot(state, yourSeat), table(null));
        await page.clock.runFor(SETTLED);
      };
      await expect(page.getByText(uk.connection.loading)).toBeVisible();
      await keep(page, 'game-loading');

      await draw(moment());
      await ready(page);
      await expect(page.locator('.over-hint')).toBeVisible();
      await keep(page, 'game-own-turn');
      await page.keyboard.press('m');
      await page.clock.runFor(700);
      await keep(page, 'game-menu');
      await page.keyboard.press('Escape');
      for (const [state, item] of [
        ['places', uk.menu.places],
        ['settings', uk.settings.title],
        ['rules', uk.rules.title],
      ] as const) {
        await menu(item);
        await keep(page, `game-${state}`);
        await esc();
      }
      if (phone) await page.locator('.line').click();
      await page.locator('li[data-seat="2"] .seat').click();
      await page.clock.runFor(700);
      await keep(page, 'game-places-of-a-player');
      await page.locator('dialog [data-space="31"]').click();
      await expect(page.locator('.card')).toBeVisible();
      await page.clock.runFor(700);
      await keep(page, 'game-card');
      await page.keyboard.press('Escape');
      await page.clock.runFor(700);
      await esc();

      await draw(moment({ deeds: {} }));
      await menu(uk.menu.places);
      await page.getByRole('button', { name: /^Мої/ }).click();
      await expect(page.getByText(uk.list.empty)).toBeVisible();
      await keep(page, 'game-places-empty');
      await esc();
      await menu(uk.menu.journal);
      await keep(page, 'game-journal-empty');
      await esc();

      // What the others did, then the turn of the person: a toast, the journal, the recap.
      await draw(moment({ turn: 3 }));
      say(
        events(
          1,
          { type: 'rolled', seat: 3, dice: [2, 3] },
          { type: 'moved', seat: 3, from: 1, to: 6 },
          { type: 'rentPaid', seat: 3, to: 1, space: 6, amount: 300_000 },
        ),
      );
      await expect(async () => {
        await page.clock.runFor(200);
        await expect(page.locator('.over-toast')).toBeVisible({ timeout: 100 });
      }).toPass();
      await keep(page, 'game-toast');
      say(
        events(
          4,
          { type: 'deedBought', seat: 3, space: 3, price: 800_000 },
          { type: 'rentPaid', seat: 1, to: 0, space: 19, amount: 170_000 },
          { type: 'turnStarted', seat: 0, round: 8 },
        ),
      );
      await page.clock.runFor(20_000);
      await expect(page.locator('.recap')).toBeVisible();
      await keep(page, 'game-recap');
      await menu(uk.menu.journal);
      await keep(page, 'game-journal');
      await esc();

      // «Продано!»
      const buying = moment({ phase: 'buy' });
      buying.seats = buying.seats.map((seat) => (seat.id === 0 ? { ...seat, position: 39 } : seat));
      buying.deeds = Object.fromEntries(Object.entries(buying.deeds).filter(([space]) => space !== '39'));
      await draw(buying);
      await expect(page.locator('.card.buying, .card')).toBeVisible();
      await keep(page, 'game-purchase');
      await page.getByRole('button', { name: /^Купити/ }).click();
      say(events(1, { type: 'deedBought', seat: 0, space: 39, price: 4_200_000 }));
      await expect(async () => {
        await page.clock.runFor(50);
        await expect(page.locator('.over-stamp')).toBeVisible({ timeout: 50 });
      }).toPass();
      await keep(page, 'game-sold');
      await page.clock.runFor(6000);

      await draw(moment());
      await page.locator('.roll').click();
      say({ type: 'refused', code: 'conflict', message: '' });
      await page.clock.runFor(300);
      await expect(page.locator('.over-toast')).toHaveText(uk.toast.conflict);
      await keep(page, 'game-conflict');
      await page.clock.runFor(6000);

      // The gift, the floors, and what the bank took.
      const fresh = moment({ mode: 'short', round: 1, deeds: dealt([6, 8], [11, 13], [26, 27], [31, 32]) }, true);
      fresh.seats = fresh.seats.map((seat) => ({ ...seat, position: 0 }));
      await draw(fresh);
      await keep(page, 'game-gift');
      await page.getByRole('button', { name: uk.gift.go }).click();
      await draw(moment({ phase: 'build', deeds: dealt([6, 8, 9, 31, 32, 34]) }, true));
      await expect(page.locator('.build')).toBeVisible();
      await keep(page, 'game-build');
      await short(page, say, dealt([6, 8, 9, 5, 15], [37, 39]), 17_000_000);
      await keep(page, 'game-sale');
      await page.locator('dialog .primary').click();

      // With friends.
      for (const [name, { say: messages, text }] of Object.entries(MOMENTS)) {
        if (WATCHING.includes(name)) continue;
        say(...messages);
        await page.clock.runFor(SETTLED);
        say(...messages);
        await expect(page.locator('body'), name).toContainText(text);
        const listed = phone && name.startsWith('friend-');
        if (listed) await page.locator('.line').click();
        await page.clock.runFor(600);
        await keep(page, `friends-${name}`);
        if (listed) await page.locator('.line').click();
        say(table(null));
        await page.clock.runFor(3500);
      }

      await draw(moment());
      answers.now = [];
      await drop();
      await page.clock.runFor(3000);
      await expect(page.locator('.bar')).toContainText(uk.connection.lost);
      await keep(page, 'game-lost');
      await page.clock.runFor(60_000);
      await expect(page.getByRole('button', { name: uk.connection.reload })).toBeVisible();
      await keep(page, 'game-lost-for-a-minute');
      await page.route(/\/socket$/, (route) => route.fulfill({ status: 404 }));
      await page.clock.runFor(10_000);
      await expect(page.getByText(uk.connection.gone)).toBeVisible();
      await keep(page, 'game-gone');
    });

    // On a page of its own: a piece that has left the board does not come back.
    test('the person goes bankrupt', async ({ page }) => {
      const { say } = await room(page);
      await short(page, say, dealt([5], [37, 39]), 100_000);
      await keep(page, 'game-bankrupt');
    });

    for (const name of WATCHING) {
      test(`one who only watches: ${name}`, async ({ page }) => {
        const { say: messages, text } = MOMENTS[name] as (typeof MOMENTS)[string];
        await room(page, ...(messages as ServerMessage[]));
        await ready(page);
        await page.clock.runFor(SETTLED);
        await expect(page.locator('body')).toContainText(text);
        await keep(page, `friends-${name}`);
      });
    }

    test('one who only watches an auction', async ({ page }) => {
      await page.clock.install();
      await openLot(page, AUCTION.viewer as Shown);
      await ready(page);
      await page.clock.runFor(SETTLED);
      await expect(page.locator('.card .say')).toBeVisible();
      await keep(page, 'auction-viewer');
    });

    test('the page is older than the game', async ({ page }) => {
      await room(page, { type: 'refused', code: 'outdated', message: '' } as ServerMessage);
      await expect(page.getByText(uk.connection.outdated)).toBeVisible();
      await keep(page, 'game-outdated');
    });

    test('the auction', async ({ page }) => {
      await page.clock.install();
      const lots = Object.entries(AUCTION) as [string, Shown][];
      const lot = await openLot(page, lots[0]?.[1] as Shown);
      await ready(page);
      for (const [name, shown] of lots) {
        if (name === 'viewer') continue;
        lot.draw(shown);
        await page.clock.runFor(SETTLED);
        lot.draw(shown);
        await page.clock.runFor(700);
        await expect(page.locator('.card .say')).toBeVisible();
        await keep(page, `auction-${name}`);
      }
      for (const [name, { from, events, said }] of Object.entries(LOTS)) {
        lot.draw({ state: from });
        await page.clock.runFor(SETTLED);
        lot.after(events);
        await page.clock.runFor(1000);
        await expect(page.locator('.result')).toHaveText(said);
        await keep(page, `auction-${name}`);
        await page.clock.runFor(6000);
      }
    });

    test('a trade', async ({ page }) => {
      const dialog = page.getByRole('dialog', { name: uk.trade.title, exact: true });
      const fill = async (cash: string) => {
        await page.keyboard.press('m');
        await page.getByRole('menuitem', { name: new RegExp(`^${uk.trade.title}`) }).click();
        await dialog.locator(`.tile[data-space="${ROZETKA}"]`).click();
        const give = dialog.locator('.sides button', { hasText: 'Я даю' });
        if (await give.isVisible()) await give.click();
        await dialog.getByRole('region', { name: 'Я даю' }).getByRole('slider').focus();
        await page.keyboard.press(cash);
        await page.waitForTimeout(500);
      };
      const long = trading({ long: true, friends: [BUBLYK] });
      await openTrade(page, long);
      await fill('End');
      await keep(page, 'trade-default');
      await page.unrouteAll();
      await openTrade(page, offered(long, { give: { deeds: [], cash: 112_300_000 } }), {
        deadline: { seat: 0, leftMs: 45_000 },
      });
      await expect(page.getByRole('dialog', { name: /пропонує обмін$/ })).toBeVisible();
      await page.waitForTimeout(500);
      await keep(page, 'trade-offer');
      for (const [name, cash, said] of [
        ['agreed', 'End', /по руках!/],
        ['refused', 'ArrowRight', /відмовляється/],
      ] as const) {
        await page.unrouteAll();
        await openTrade(page, trading({ long: false }));
        await fill(cash);
        await dialog.locator('footer button').last().click();
        await expect(page.locator('.over-toast')).toContainText(said);
        await keep(page, `trade-${name}`);
      }
      await page.unrouteAll();
      await openTrade(page, trading({ long: true, owners: {}, friends: [BUBLYK] }));
      await page.keyboard.press('m');
      await page.getByRole('menuitem', { name: new RegExp(`^${uk.trade.title}`) }).click();
      await page.waitForTimeout(500);
      await keep(page, 'trade-nothing-to-swap');
    });

    test('the finale and the result', async ({ page }) => {
      await page.clock.install();
      const end = await openLot(page, ENDS.wins);
      await ready(page);
      await page.clock.runFor(SETTLED);
      end.after([ENDS.wins.last]);
      const skip = page.getByRole('button', { name: uk.result.skipLabel });
      await expect(skip).toBeVisible();
      // With reduced motion the podium goes on by itself after a moment.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 300));
      await keep(page, 'finale-default');
      await page.clock.resume();
      await skip.click();
      await expect(page.locator('#result-title')).toBeVisible();
      // The podium makes room for the window.
      await page.waitForTimeout(1000);
      await keep(page, 'result-default');
    });

    test('the picture to keep', async ({ page }) => {
      await still(page);
      await openLot(page, finished(ENDS.wins));
      await page.waitForTimeout(500);
      // The picture is made when `make` says so: into a file, or not at all.
      await page.evaluate(() => {
        const { toBlob } = HTMLCanvasElement.prototype;
        HTMLCanvasElement.prototype.toBlob = function (done, ...rest) {
          Object.assign(window, { make: (well: boolean) => (well ? toBlob.call(this, done, ...rest) : done(null)) });
        };
      });
      const make = async (well: boolean) => {
        await page.waitForFunction(() => 'make' in window);
        await page.evaluate((well) => (window as unknown as { make(well: boolean): void }).make(well), well);
      };
      const button = page.locator('.keep button').first();
      await button.click();
      await expect(button).toContainText(uk.result.making);
      await keep(page, 'result-making');
      await make(false);
      await expect(button).toHaveText(uk.result.notSaved);
      await keep(page, 'result-failed');
      await page.evaluate(() => Reflect.deleteProperty(window, 'make'));
      await button.click();
      await make(true);
      await expect(button).toContainText(uk.result.saved);
      await keep(page, 'result-saved');
    });
  });
}
