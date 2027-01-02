// The contrast of every word in sight against what is really drawn under it: the page is taken once more with its words
// made clear, so the light of the evening, the pictures and the plates count as the eye sees them (WCAG 2).
import type { Page } from '@playwright/test';

interface Word {
  text: string;
  color: string;
  // Its own and that of all it lies in.
  opacity: number;
  large: boolean;
  box: [x: number, y: number, width: number, height: number];
}

// What a person sees of the words: not under a window, not under a plate, not out of the screen. The words of a disabled
// control are left out: WCAG 1.4.3 asks no contrast of them.
const wordsOf = (page: Page) =>
  page.evaluate(() => {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    const found: Word[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement as HTMLElement;
      const text = node.textContent?.trim();
      if (!text || (top && !top.contains(parent)) || parent.closest('.sr, style, .over-heard')) continue;
      if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const control = parent.closest('label')?.control;
      if (parent.closest(':disabled, [aria-disabled="true"]') || control?.matches(':disabled')) continue;
      const style = getComputedStyle(parent);
      let opacity = 1;
      for (let part: Element | null = parent; part; part = part.parentElement) {
        opacity *= Number(getComputedStyle(part).opacity);
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      // The words of the board let a press through: what lies over them is looked for among the plates.
      const board = parent.closest('.over-labels');
      const grown = range.getBoundingClientRect().height / (range.getClientRects().length || 1);
      const size = board ? grown / 1.3 : Number.parseFloat(style.fontSize);
      for (const { x, y, width, height } of range.getClientRects()) {
        if (width < 2 || height < 2 || x < 0 || y < 0 || x + width > innerWidth || y + height > innerHeight) continue;
        // The next row of a list that scrolls is cut, not pale.
        const list = parent.closest('.build ul')?.getBoundingClientRect();
        if (list && y + height > list.bottom) continue;
        const under = (top: number) => document.elementFromPoint(x + width / 2, top);
        const at = under(y + height / 2);
        // A word half under a plate, its hard shadow or the foot of a window is covered, not pale.
        const foot = (top: number) => !parent.closest('footer') && !!under(top)?.closest('footer');
        const clear = (top: number) => !under(top) || !!under(top)?.closest('.stage');
        const seen = board
          ? [y - 12, y + height / 2, y + height + 12].every(clear)
          : // A note, a line of a bot, the stamp or a tip lets a press through too, and lies over all the rest.
            style.pointerEvents === 'none' ||
            (!!at &&
              !at.matches('dialog') &&
              // A clear control over its own label does not cover it.
              (parent.contains(at) || at.contains(parent) || at === control) &&
              !foot(y + height + 12));
        if (!seen) continue;
        found.push({
          text: text.slice(0, 40),
          color: style.color,
          opacity,
          large: size >= 24 || (size >= 19 && Number(style.fontWeight) >= 700),
          // The box of a line is taller than its letters, and taller than a tag.
          box: [x, y + height * 0.22, width, height * 0.56],
        });
      }
    }
    return found;
  });

// The words that read worse than 4.5:1, large ones than 3:1, with what was measured. A tenth of the ground may be
// darker or lighter than that: the edge of a plate, a line of the drawing.
export async function pale(page: Page) {
  const words = await wordsOf(page);
  const clear = await page.addStyleTag({
    content: '*, *::before, *::after { color: transparent !important; caret-color: transparent !important; }',
  });
  const ground = await page.screenshot();
  await clear.evaluate((style) => (style as HTMLStyleElement).remove());
  const found = await page.evaluate(
    async ({ words, src }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      const x = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      const light = (r: number, g: number, b: number) => {
        const [red, green, blue] = [r, g, b].map((v) =>
          v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
        ) as [number, number, number];
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      const measured = words.map(({ text, color, opacity, large, box }) => {
        // Any notation of a colour, as the canvas paints it.
        x.clearRect(0, 0, 1, 1);
        x.fillStyle = color;
        x.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0, a = 0] = x.getImageData(0, 0, 1, 1).data;
        const share = (a / 255) * opacity;
        x.drawImage(image, 0, 0);
        const { data } = x.getImageData(...(box.map(Math.round) as [number, number, number, number]));
        const ratios: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const ground = [data[i], data[i + 1], data[i + 2]] as [number, number, number];
          const under = light(...ground);
          const mixed = [r, g, b].map((v, k) => v * share + (ground[k] as number) * (1 - share));
          const ink = light(...(mixed as [number, number, number]));
          ratios.push((Math.max(ink, under) + 0.05) / (Math.min(ink, under) + 0.05));
        }
        ratios.sort((a, b) => a - b);
        return { text, least: large ? 3 : 4.5, ratio: ratios[Math.floor(ratios.length / 10)] ?? 0 };
      });
      return measured;
    },
    { words, src: `data:image/png;base64,${ground.toString('base64')}` },
  );
  return {
    words: found.length,
    worst: Math.min(...found.map(({ ratio }) => ratio)),
    pale: [
      ...new Set(
        found.filter(({ ratio, least }) => ratio < least).map(({ text, ratio }) => `${text}: ${ratio.toFixed(2)}`),
      ),
    ],
  };
}
