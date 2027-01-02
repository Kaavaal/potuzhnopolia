// The page's sound in a real Chromium: it waits for a press, is silent on a hidden page and leaves nothing behind.
import { expect, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/sound.js';
import { asksChromium } from './engine.js';

declare const dev: typeof Dev;
declare const seen: { contexts: AudioContext[]; sources: number; timers: Set<unknown> };

async function open(page: Page) {
  // Counts every audio context, every source that starts and every timer that is still to come.
  await page.addInitScript(() => {
    const seen = { contexts: [] as AudioContext[], sources: 0, timers: new Set<unknown>() };
    Object.assign(window, { seen });
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        seen.contexts.push(this);
      }
    };
    for (const kind of [OscillatorNode, AudioBufferSourceNode]) {
      const { start } = kind.prototype;
      kind.prototype.start = function (this: AudioScheduledSourceNode, ...args: number[]) {
        seen.sources++;
        return start.apply(this, args as []);
      };
    }
    const { setTimeout: later, clearTimeout: cancel } = window;
    window.setTimeout = ((act: () => void, ms?: number) => {
      const id = later(() => {
        seen.timers.delete(id);
        act();
      }, ms);
      seen.timers.add(id);
      return id;
    }) as typeof window.setTimeout;
    window.clearTimeout = (id) => {
      seen.timers.delete(id);
      cancel(id);
    };
  });
  await page.goto('/dev/sound.html');
  await page.waitForSelector('body[data-ready]');
}

const mount = (page: Page) =>
  page.evaluate(() => {
    dev.sound = dev.pageSound();
  });
const states = (page: Page) => page.evaluate(() => seen.contexts.map((ac) => ac.state));
const sources = (page: Page) => page.evaluate(() => seen.sources);
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('nothing sounds before the first press', async ({ page }) => {
  await open(page);
  await mount(page);
  await page.evaluate(() => {
    dev.sound?.set({ on: true, fx: 100 });
    dev.sound?.play('buy');
    dev.sound?.pass('bell');
    // A press made by code is not one.
    window.dispatchEvent(new PointerEvent('pointerdown'));
  });
  expect(await states(page)).toEqual([]);
  await page.mouse.click(5, 5);
  await expect.poll(() => states(page)).toEqual(['running']);
  const before = await sources(page);
  await page.evaluate(() => dev.sound?.play('buy'));
  expect(await sources(page)).toBeGreaterThan(before);
});

test('a hidden page is silent and sounds again when seen', async ({ page }) => {
  await open(page);
  await mount(page);
  await page.keyboard.press('a');
  await expect.poll(() => states(page)).toEqual(['running']);
  await hide(page, true);
  await expect.poll(() => states(page)).toEqual(['suspended']);
  const before = await sources(page);
  await page.evaluate(() => {
    dev.sound?.play('buy');
    dev.sound?.pass('bell');
  });
  await page.mouse.click(5, 5);
  expect(await sources(page)).toBe(before);
  expect(await states(page)).toEqual(['suspended']);
  expect(await page.evaluate(() => seen.timers.size)).toBe(0);
  await hide(page, false);
  await expect.poll(() => states(page)).toEqual(['running']);
});

test('moving a volume adds no sound, and the sea comes back with its volume', async ({ page }) => {
  await open(page);
  await mount(page);
  await page.mouse.click(5, 5);
  await expect.poll(() => states(page)).toEqual(['running']);
  const [moved, silent, back] = await page.evaluate(() => {
    const started = (act: () => void) => {
      const before = seen.sources;
      act();
      return seen.sources - before;
    };
    return [
      started(() => {
        for (let v = 1; v <= 100; v++) dev.sound?.set({ fx: v, city: v });
      }),
      started(() => dev.sound?.set({ city: 0 })),
      started(() => dev.sound?.set({ city: 50 })),
    ];
  });
  expect(moved).toBe(0);
  expect(silent).toBe(0);
  expect(back).toBeGreaterThan(0);
});

test('ten mounts and stops leave no audio context, timer or listener behind', async ({ page }) => {
  test.skip(...asksChromium);
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  const listeners = async () => {
    const counts: number[] = [];
    for (const expression of ['window', 'document']) {
      const { result } = await cdp.send('Runtime.evaluate', { expression });
      const found = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId as string });
      counts.push(found.listeners.length);
    }
    return counts;
  };
  const before = { listeners: await listeners(), timers: await page.evaluate(() => seen.timers.size) };
  for (let i = 0; i < 10; i++) {
    await mount(page);
    await page.mouse.click(5, 5);
    await expect.poll(async () => (await states(page)).at(-1)).toBe('running');
    await page.evaluate(() => {
      dev.sound?.play('dice', { ms: 950 });
      dev.sound?.stop();
    });
  }
  await expect.poll(() => states(page)).toEqual(Array(10).fill('closed'));
  expect(await listeners()).toEqual(before.listeners);
  expect(await page.evaluate(() => seen.timers.size)).toBe(before.timers);
});

test('without Web Audio the page goes on and says so once', async ({ page }) => {
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  page.on('pageerror', (error) => said.push(`error: ${error.message}`));
  await open(page);
  await page.evaluate(() => {
    window.AudioContext = class {
      constructor() {
        throw new Error('no audio here');
      }
    } as unknown as typeof AudioContext;
  });
  await mount(page);
  await page.mouse.click(5, 5);
  await page.mouse.click(5, 5);
  await page.evaluate(() => dev.sound?.play('buy'));
  expect(said.filter((line) => !line.includes('[vite]'))).toEqual([expect.stringContaining('without sound')]);
});
