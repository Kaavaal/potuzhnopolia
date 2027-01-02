// Ten games opened and left in one page leave nothing behind (AC-60).
import { expect, type Page } from '@playwright/test';
import { engine, test } from '../engine.js';
import { startServer } from './server.js';

interface Left {
  sockets: number;
  contexts: number;
  audio: number;
  timers: number;
}

// Counts what the page has opened and not closed; the page itself is as published.
function count() {
  // Held weakly: the count must not be what keeps a game alive.
  const sockets: WeakRef<WebSocket>[] = [];
  const contexts: WeakRef<WebGL2RenderingContext>[] = [];
  const audio: WeakRef<AudioContext>[] = [];
  const timers = new Set<number>();
  const { WebSocket: Socket, AudioContext: Audio, setTimeout: later, setInterval: every } = window;
  const { clearTimeout: drop, clearInterval: stop } = window;
  window.WebSocket = class extends Socket {
    constructor(url: string | URL) {
      super(url);
      sockets.push(new WeakRef(this as WebSocket));
    }
  };
  window.AudioContext = class extends Audio {
    constructor() {
      super();
      audio.push(new WeakRef(this as AudioContext));
    }
  };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: [string]) {
    const context = getContext.apply(this, args);
    if (context instanceof WebGL2RenderingContext) contexts.push(new WeakRef(context));
    return context;
  } as typeof getContext;
  window.setTimeout = ((act: () => void, ms?: number) => {
    const id = later(() => {
      timers.delete(id);
      act();
    }, ms);
    timers.add(id);
    return id;
  }) as typeof setTimeout;
  window.setInterval = ((act: () => void, ms?: number) => {
    const id = every(act, ms);
    timers.add(id);
    return id;
  }) as typeof setInterval;
  window.clearTimeout = window.clearInterval = ((id?: number) => {
    timers.delete(id as number);
    drop(id);
    stop(id);
  }) as typeof clearTimeout;
  Object.assign(window, {
    left: (): Left => ({
      sockets: sockets.filter((ref) => (ref.deref()?.readyState ?? WebSocket.CLOSED) < WebSocket.CLOSING).length,
      contexts: new Set(contexts.map((ref) => ref.deref()).filter((context) => context && !context.isContextLost()))
        .size,
      audio: audio.filter((ref) => (ref.deref()?.state ?? 'closed') !== 'closed').length,
      timers: timers.size,
    }),
  });
}

async function game(page: Page, leaving = () => {}) {
  await page.locator('.go[value="long"]').click();
  await expect(page.locator('.stage.ready')).toBeVisible({ timeout: 30_000 });
  // In the middle of a throw, with everything moving.
  await page.waitForTimeout(500);
  await page.locator('.roll').click();
  await page.waitForTimeout(700);
  leaving();
  await page.goBack();
  await expect(page.locator('.go[value="long"]')).toBeVisible();
}

test('ten games opened and left leave nothing behind', async ({ page }, { project }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    await page.addInitScript(count);
    await page.addInitScript(() => localStorage.setItem('toured', '1'));
    await page.goto(server.url);
    // The heap, the nodes and the listeners are told by Chromium alone, what the page has open by every engine.
    const cdp = engine === 'chromium' ? await page.context().newCDPSession(page) : null;
    await cdp?.send('Performance.enable');
    const measure = async () => {
      await page.waitForTimeout(500);
      await cdp?.send('HeapProfiler.collectGarbage');
      const metrics = (await cdp?.send('Performance.getMetrics'))?.metrics;
      const of = (name: string) => metrics?.find((metric) => metric.name === name)?.value ?? 0;
      const left = await page.evaluate(() => (window as unknown as { left(): Left }).left());
      return { ...left, listeners: of('JSEventListeners'), nodes: of('Nodes'), megabytes: of('JSHeapUsedSize') / 1e6 };
    };
    // The first ones load what stays for all: the script of the scene, the fonts, the pictures.
    await game(page);
    await game(page);
    const before = await measure();
    for (let n = 0; n < 9; n++) await game(page);
    // The last one over a dead line: its socket stays in closing, and must not keep the game.
    await game(page, server.freeze);
    const after = await measure();
    console.log(project.name, JSON.stringify({ before, after }));
    expect(after).toMatchObject({ sockets: 0, contexts: 0, audio: 0, timers: 0 });
    expect(after.listeners).toBeLessThanOrEqual(before.listeners);
    expect(after.nodes).toBeLessThanOrEqual(before.nodes * 1.1);
    // One scene is more than 100 MB.
    expect(after.megabytes - before.megabytes).toBeLessThan(5);
  } finally {
    await server.stop();
  }
});
