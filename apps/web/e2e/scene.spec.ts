import { expect, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/scene.js';
import { asksChromium } from './engine.js';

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

test('dice armed before the context was lost can still be thrown', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    if (dev.scene) dev.scene.armed = true;
    document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  await expect.poll(() => kind(page)).toBe('still');
  await page.locator('.still-die').first().click();
  expect(await page.evaluate(() => dev.presses)).toBe(1);
});

test('before the first throw the dice of the still board lie in its middle and can be pressed', async ({ page }) => {
  await open(page, '?empty&still');
  const point = await page.evaluate(async () => {
    dev.scene = await dev.mount({ ...dev.state, dice: null });
    dev.scene.armed = true;
    return dev.scene.dicePoint();
  });
  const box = await page.locator('.still-board').boundingBox();
  if (!box) throw new Error('no board');
  expect(Math.abs((point.x - box.x) / box.width - 0.5)).toBeLessThan(0.05);
  expect(Math.abs((point.y - box.y) / box.height - 0.5)).toBeLessThan(0.05);
  await page.locator('.still-die').first().click({ timeout: 2000 });
  expect(await page.evaluate(() => dev.presses)).toBe(1);
});

test('a font that does not load leaves the 3D scene', async ({ page }) => {
  await page.route('**/*.woff2', (route) => route.abort());
  await open(page);
  expect(await kind(page)).toBe('3d');
});

test('a place card on the still board gets its picture after a request that failed', async ({ page }) => {
  await open(page, '?still');
  const card = (space: number) =>
    page.evaluate(async (space) => {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 270;
      dev.scene?.show(canvas, space);
      await new Promise((loaded) => setTimeout(loaded, 500));
      return !!canvas
        .getContext('2d')
        ?.getImageData(0, 0, 360, 270)
        .data.some((v) => v > 0);
    }, space);
  await page.route('**/img/spaces.webp', (route) => route.abort());
  expect(await card(11)).toBe(false);
  expect(await card(12)).toBe(false);
  await page.unroute('**/img/spaces.webp');
  expect(await card(13)).toBe(true);
});

test('pieces of the still board slide only where motion is wanted and never after a snapshot', async ({ page }) => {
  await open(page, '?still');
  const sliding = await page.evaluate(() => {
    const seats = dev.state.seats.map((s) => ({ ...s, position: 26 }));
    const count = () => document.getAnimations().length;
    dev.scene?.move(0, [12, 13]);
    const reduced = count();
    dev.reduced = false;
    dev.scene?.move(0, [14, 15]);
    const wanted = count();
    dev.scene?.reset({ ...dev.state, seats });
    return { reduced, wanted: wanted > 0, snapshot: count() };
  });
  expect(sliding).toEqual({ reduced: 0, wanted: true, snapshot: 0 });
});

// Points read off public/img/board.webp by eye: the board's square is its 1000 pixels from (400, 450).
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`a press on the still board names its space at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, '?still');
    const box = await page.locator('.still-board').boundingBox();
    if (!box) throw new Error('no board');
    const at = (x: number, y: number) =>
      [box.x + ((x - 400) / 1000) * box.width, box.y + ((y - 450) / 1000) * box.height] as const;
    const pressed = async (x: number, y: number) => {
      await page.mouse.click(...at(x, y));
      return page.evaluate(() => dev.tiles.splice(0));
    };
    expect(await pressed(510, 1300), 'start').toEqual([0]);
    expect(await pressed(560, 1290), 'start, beside the first street').toEqual([0]);
    expect(await pressed(590, 1290), 'the first street, beside the start').toEqual([1]);
    expect(await pressed(900, 1290), 'the middle of the near row').toEqual([5]);
    expect(await pressed(1290, 1300), 'the pound').toEqual([10]);
    expect(await pressed(1262, 1160), 'the lowest on the right').toEqual([11]);
    expect(await pressed(1262, 935), 'the middle of the right side').toEqual([15]);
    expect(await pressed(1262, 710), 'the highest on the right').toEqual([19]);
    expect(await pressed(1290, 590), 'the parking').toEqual([20]);
    expect(await pressed(900, 650), 'the middle of the far row').toEqual([25]);
    expect(await pressed(520, 660), 'the tow truck').toEqual([30]);
    expect(await pressed(535, 880), 'the fourth on the left').toEqual([34]);
    expect(await pressed(535, 1160), 'the lowest on the left').toEqual([39]);

    expect(await pressed(1117, 925), 'the fountain').toEqual([]);
    expect(await pressed(900, 1350), 'the frame of the board').toEqual([]);
    expect(await pressed(900, 520), 'the railway').toEqual([]);

    await page.mouse.move(...at(900, 1290));
    await page.mouse.down();
    await page.mouse.move(...at(1000, 1290));
    await page.mouse.move(...at(900, 1290));
    await page.mouse.up();
    expect(await page.evaluate(() => dev.tiles)).toEqual([]);
  });
}

// AC-60. One scene that stays behind holds about 220 MB, so a few megabytes of warm-up are no leak.
test('a scene that is left gives its memory back', async ({ page }) => {
  test.skip(...asksChromium);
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

test('a snapshot in the middle of a ride keeps the camera on the new space', async ({ page }) => {
  await open(page, '?empty&view=follow');
  const mount = (position: number) =>
    page.evaluate(async (position) => {
      dev.scene?.dispose();
      const seats = dev.state.seats.map((s, seat) => (seat === 0 ? { ...s, position } : s));
      dev.scene = await dev.mount({ ...dev.state, seats });
    }, position);
  await mount(26);
  const there = await camera(page);
  await mount(11);
  await page.evaluate(async () => {
    dev.reduced = false;
    const ride = dev.scene?.move(0, [12, 13]);
    await new Promise((riding) => setTimeout(riding, 200));
    const seats = dev.state.seats.map((s, seat) => (seat === 0 ? { ...s, position: 26 } : s));
    dev.scene?.reset({ ...dev.state, seats });
    await ride;
  });
  await page.waitForTimeout(1500);
  const after = await camera(page);
  expect(after.tx).toBeCloseTo(there.tx ?? 0, 1);
  expect(after.tz).toBeCloseTo(there.tz ?? 0, 1);
});

for (const [name, act] of [
  ['a ride', () => dev.scene?.move(0, [12])],
  ['a tow', () => dev.scene?.tow(0)],
] as const) {
  test(`${name} of the own piece brings the camera back from a visit`, async ({ page }) => {
    await open(page, '?view=all');
    await page.evaluate(() => dev.scene?.zoomBy(2));
    const before = await camera(page);
    await page.evaluate(() => dev.scene?.reveal(25));
    expect(await camera(page)).toMatchObject({ visit: true });
    await page.evaluate(act);
    const after = await camera(page);
    expect(after).toMatchObject({ visit: false });
    expect(after.tx).toBeCloseTo(before.tx ?? 0, 3);
    expect(after.tz).toBeCloseTo(before.tz ?? 0, 3);
  });
}

test('a snapshot with the own piece where it stands leaves the camera to the person', async ({ page }) => {
  await open(page, '?view=follow');
  await page.evaluate(() => dev.scene?.pan(1, 1));
  const moved = await camera(page);
  await page.evaluate(() => dev.scene?.reset(dev.state));
  expect(await camera(page)).toEqual(moved);
  await page.evaluate(() => dev.scene?.reveal(30));
  const visit = await camera(page);
  expect(visit).toMatchObject({ visit: true });
  await page.evaluate(() => dev.scene?.reset(dev.state));
  expect(await camera(page)).toEqual(visit);
});

test('in fast mode a tow is over at once', async ({ page }) => {
  await open(page, '?empty');
  const mount = (position: number) =>
    page.evaluate(async (position) => {
      dev.scene?.dispose();
      const seats = dev.state.seats.map((s, seat) => (seat === 2 ? { ...s, position } : s));
      dev.scene = await dev.mount({ ...dev.state, seats });
      return dev.scene.head(2);
    }, position);
  const pound = await mount(10);
  await mount(30);
  const towed = await page.evaluate(async () => {
    dev.reduced = false;
    dev.scene?.setFast(true);
    const late = new Promise((done) => setTimeout(done, 300, 'late'));
    const first = await Promise.race([dev.scene?.tow(2).then(() => 'over'), late]);
    return { first, head: dev.scene?.head(2) };
  });
  expect(towed.first).toBe('over');
  expect(towed.head?.x).toBeCloseTo(pound.x, 1);
  expect(towed.head?.foot).toBeCloseTo(pound.foot, 1);
});

test('a viewer has a camera that follows nobody', async ({ page }) => {
  await open(page, '?empty&view=follow');
  await page.evaluate(async () => {
    dev.scene = await dev.mount(dev.state, null);
  });
  const start = await camera(page);
  await page.evaluate(async () => {
    await dev.scene?.move(0, [12, 13, 14]);
    await dev.scene?.usualView();
  });
  expect(await camera(page)).toEqual(start);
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

for (const [name, query] of [
  ['the 3D board', ''],
  ['the still board', '&still'],
] as const) {
  test(`a bankrupt seat of ${name} stands on no space, its last place stays known`, async ({ page }) => {
    await crowded(page, [], query);
    const [before, after, tile] = await page.evaluate(() => {
      const before = dev.scene?.head(1);
      dev.scene?.sync({ ...dev.state, seats: dev.state.seats.map((s, seat) => ({ ...s, bankrupt: seat === 1 })) });
      return [before, dev.scene?.head(1), dev.scene?.tileOf(1)] as const;
    });
    expect(tile).toBe(-1);
    expect(before?.x).toBeGreaterThan(100);
    expect(after?.x).toBeCloseTo(before?.x ?? 0, 0);
    expect(after?.foot).toBeCloseTo(before?.foot ?? 0, 0);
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
