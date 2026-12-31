import { expect, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/scene.js';

declare const dev: typeof Dev;

async function open(page: Page, query = '') {
  await page.goto(`/dev/scene.html${query}`);
  await page.waitForSelector('body[data-ready]');
}

const kind = (page: Page) => page.evaluate(() => dev.scene?.kind);

test('mounts the 3D scene with the fixed state', async ({ page }) => {
  await open(page);
  expect(await kind(page)).toBe('3d');
  await expect(page.locator('#stage canvas')).toHaveCount(1);
  expect(await page.evaluate(() => [0, 1, 2, 3].map((seat) => dev.scene?.tileOf(seat)))).toEqual([11, 22, 34, 1]);
});

test('without WebGL the same commands drive the still board', async ({ page }) => {
  await open(page, '?still');
  expect(await kind(page)).toBe('still');
  const piece = page.locator('.still-piece').first();
  const before = await piece.getAttribute('style');
  await page.evaluate(() => dev.scene?.move(0, [12, 13], 1));
  expect(await piece.getAttribute('style')).not.toBe(before);
  expect(await page.evaluate(() => dev.scene?.tileOf(0))).toBe(13);
  await expect(page.locator('.still-die i.on')).toHaveCount(7);
});

test('a lost context hands the same handle over to the still board', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    await dev.scene?.move(0, [12, 13]);
    document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect.poll(() => kind(page)).toBe('still');
  await expect(page.locator('#stage canvas')).toHaveCount(0);
  await expect(page.locator('.still-piece')).toHaveCount(4);
  expect(await page.evaluate(() => dev.scene?.tileOf(0))).toBe(13);
});

// AC-60. One scene that stays behind holds about 220 MB, so a few megabytes of warm-up are no leak.
test('a scene that is left gives its memory back', async ({ page }) => {
  await open(page, '?empty');
  const cdp = await page.context().newCDPSession(page);
  const heaps: number[] = [];
  for (let mount = 1; mount <= 5; mount++) {
    await page.evaluate(async () => {
      const scene = await dev.mount();
      await new Promise((drawn) => setTimeout(drawn, 500));
      scene.dispose();
    });
    for (let pass = 0; pass < 3; pass++) await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    heaps.push((heap.usedSize + heap.backingStorageSize) / 2 ** 20);
  }
  const [, second = 0, third = 0, , fifth = 0] = heaps;
  expect(third - second, heaps.join(' ')).toBeLessThan(2);
  expect(fifth - third, heaps.join(' ')).toBeLessThan(4);
});

const camera = (page: Page) => page.evaluate(() => dev.scene?.camera() ?? { tx: 0, tz: 0 });

test('the camera follows the piece of `me`, the walk included', async ({ page }) => {
  await open(page, '?view=follow&me=2');
  const start = await camera(page); // seat 2 stands on 34, the left side; seat 0 on 11, the right one
  expect(start.tx).toBeLessThan(0);

  await page.evaluate(() => dev.scene?.move(0, [12, 13, 14]));
  expect(await camera(page)).toEqual(start); // somebody else's ride leaves the person's view alone

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => void dev.scene?.move(2, [35, 36, 37, 38, 39]));
  await page.waitForTimeout(900);
  expect((await camera(page)).tx).toBeLessThan(0); // on the way it looks after its own piece
  await expect.poll(async () => (await camera(page)).tz ?? 0).toBeGreaterThan((start.tz ?? 0) + 1);
});

// With reduced motion nothing in the picture moves by itself, so two ways to one state must give the same pixels.
async function picture(page: Page) {
  await page.waitForTimeout(400);
  return (await page.screenshot()).toString('base64');
}

// Seat 1 stands beside seat 0, so that its leaving also gives seat 0 its full size back.
const crowded = (page: Page, gone: number[], query = '') =>
  open(page, `?empty${query}`).then(() =>
    page.evaluate(async (gone) => {
      const seats = dev.state.seats.map((s, seat) => ({
        ...s,
        position: seat === 1 ? 11 : s.position,
        bankrupt: gone.includes(seat),
      }));
      dev.scene = await dev.mount({ ...dev.state, seats });
    }, gone),
  );

for (const [name, query] of [
  ['the 3D board', ''],
  ['the still board', '&still'],
] as const) {
  test(`the piece of a bankrupt seat leaves ${name}`, async ({ page }) => {
    await crowded(page, [], query);
    const full = await picture(page);
    await crowded(page, [1], query);
    const without = await picture(page);
    expect(without).not.toBe(full);

    await crowded(page, [], query);
    await page.evaluate(() =>
      dev.scene?.sync({ ...dev.state, seats: dev.state.seats.map((s, seat) => ({ ...s, bankrupt: seat === 1 })) }),
    );
    expect(await picture(page)).toBe(without);
  });
}

test('the camera stays where it was when its own piece has left', async ({ page }) => {
  await open(page, '?view=follow');
  const before = await camera(page);
  await page.evaluate(async () => {
    dev.scene?.sync({ ...dev.state, seats: dev.state.seats.map((s, seat) => ({ ...s, bankrupt: seat === 0 })) });
    await dev.scene?.setMode('follow');
  });
  expect(await camera(page)).toEqual(before);
});

// A snapshot: pieces stand on their new spaces at once, the way to the pound included (from 30 it would be a tow).
for (const [name, from, to] of [
  ['another space', 11, 26],
  ['the pound', 30, 10],
] as const) {
  test(`after a snapshot a piece stands on ${name} without a ride`, async ({ page }) => {
    const at = (position: number) =>
      open(page, '?empty').then(() =>
        page.evaluate(async (position) => {
          const seats = dev.state.seats.map((s, seat) => (seat === 2 ? { ...s, position } : s));
          dev.scene = await dev.mount({ ...dev.state, seats });
        }, position),
      );
    await at(to);
    const there = await picture(page);
    await at(from);
    await page.evaluate((to) => {
      dev.reduced = false; // now a ride would be seen
      dev.scene?.reset({ ...dev.state, seats: dev.state.seats.map((s, k) => (k === 2 ? { ...s, position: to } : s)) });
      dev.reduced = true;
    }, to);
    expect(await page.evaluate(() => dev.scene?.tileOf(2))).toBe(to);
    expect(await picture(page)).toBe(there);
  });
}

// Owner, floors and the thick bar of a whole district.
test('a place that goes back to the bank is bare again', async ({ page }) => {
  const mount = (deeds: 'all' | 'none') =>
    open(page, '?empty').then(() =>
      page.evaluate(async (deeds) => {
        dev.scene = await dev.mount({ ...dev.state, deeds: deeds === 'all' ? dev.state.deeds : {} });
      }, deeds),
    );
  await mount('none');
  const bare = await picture(page);
  await mount('all');
  expect(await picture(page)).not.toBe(bare);
  await page.evaluate(() => dev.scene?.sync({ ...dev.state, deeds: {} }));
  expect(await picture(page)).toBe(bare);
});
