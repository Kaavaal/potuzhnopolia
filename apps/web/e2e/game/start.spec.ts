// The start screen of a phone, upright and on its side: all in sight, nothing over anything (design-spec.md section 7).
// And what a browser loads for it, by the budget of docs/PRD.md section 6.
import { gzipSync } from 'node:zlib';
import { expect } from '@playwright/test';
import { test } from '../engine.js';
import { startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [667, 375],
] as const) {
  test(`the start screen of a phone, ${width}x${height}`, async ({ page }) => {
    const server = await startServer('the Node spare', 'evening');
    try {
      await page.setViewportSize({ width, height });
      await page.goto(server.url);
      await page.evaluate(() => document.fonts.ready);
      const wrong = await page.locator('.start').evaluate((form) => {
        const parts = ['h1', '.subtitle', '.nick', 'fieldset', '.modes', '.more'].map((name) => {
          const box = (form.querySelector(name) as Element).getBoundingClientRect();
          return { name, box };
        });
        const over = parts.flatMap((a, i) =>
          parts
            .slice(i + 1)
            .filter(
              ({ box }) =>
                a.box.left < box.right - 1 &&
                box.left < a.box.right - 1 &&
                a.box.top < box.bottom - 1 &&
                box.top < a.box.bottom - 1,
            )
            .map((b) => `${a.name} lies over ${b.name}`),
        );
        const out = parts
          .filter(({ box }) => box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth)
          .map(({ name }) => `${name} is out of the window`);
        const small = [...form.querySelectorAll('button, .face, input[name="name"]')]
          .map((control) => control.getBoundingClientRect())
          .filter((box) => box.width < 44 || box.height < 44)
          .map((box) => `a control of ${box.width}x${box.height}`);
        return [...over, ...out, ...small];
      });
      expect(wrong).toEqual([]);
    } finally {
      await server.stop();
    }
  });
}

test('the start screen loads at most 700 KB compressed', async ({ page }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    // By the name of the file: the icon of the tab is a piece of the screen once more, out of the cache.
    const answers = new Map<string, Promise<number>>();
    page.on('response', (answer) => {
      const name = new URL(answer.url()).pathname;
      // Pictures and fonts are compressed already and go as they are.
      const packed = /\.(webp|woff2)$/.test(name);
      answers.set(
        name,
        answer.body().then((body) => (packed ? body : gzipSync(body)).length / 1000),
      );
    });
    await page.goto(server.url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const sizes = await Promise.all(answers.values());
    // The still board lies behind the window: without it the page was weighed too early.
    expect([...answers.keys()]).toContain('/img/board.webp');
    expect(sizes.reduce((all, one) => all + one, 0)).toBeLessThanOrEqual(700);
  } finally {
    await server.stop();
  }
});
