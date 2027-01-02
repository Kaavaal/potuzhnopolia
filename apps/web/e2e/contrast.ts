// The contrast of every word in sight against what is really drawn under it: the page is taken once more with its words
// made clear, so the light of the evening, the pictures and the plates count as the eye sees them (WCAG 2).
import type { Page } from '@playwright/test';

interface Word {
  text: string;
  color: string;
  large: boolean;
  box: [x: number, y: number, width: number, height: number];
}

// What a person sees of the words: not under a window, not under a plate, not out of the screen.
const wordsOf = (page: Page, root: string) =>
  page.evaluate((root) => {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    const found: Word[] = [];
    for (const part of document.querySelectorAll(root)) {
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement as HTMLElement;
        const text = node.textContent?.trim();
        if (!text || (top && !top.contains(parent)) || parent.closest('.sr, style, .over-heard')) continue;
        if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const style = getComputedStyle(parent);
        const range = document.createRange();
        range.selectNodeContents(node);
        // The layer over the board lets a press through: what lies over it is looked for among the plates.
        const layer = parent.closest('.over-labels, .over-note');
        const grown = range.getBoundingClientRect().height / (range.getClientRects().length || 1);
        const size = layer ? grown / 1.3 : Number.parseFloat(style.fontSize);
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
          const seen = layer
            ? layer.matches('.over-note') || [y - 12, y + height / 2, y + height + 12].every(clear)
            : !!at && !at.matches('dialog') && (parent.contains(at) || at.contains(parent)) && !foot(y + height + 12);
          if (!seen) continue;
          found.push({
            text: text.slice(0, 40),
            color: style.color,
            large: size >= 24 || (size >= 19 && Number(style.fontWeight) >= 700),
            // The box of a line is taller than its letters, and taller than a tag.
            box: [x, y + height * 0.22, width, height * 0.56],
          });
        }
      }
    }
    return found;
  }, root);

// The words that read worse than 4.5:1, large ones than 3:1, with what was measured. A tenth of the ground may be
// darker or lighter than that: the edge of a plate, a line of the drawing.
export async function pale(page: Page, root = 'body') {
  const words = await wordsOf(page, root);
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
      const measured = words.map(({ text, color, large, box }) => {
        // Any notation of a colour, as the canvas paints it.
        x.clearRect(0, 0, 1, 1);
        x.fillStyle = color;
        x.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0] = x.getImageData(0, 0, 1, 1).data;
        const ink = light(r, g, b);
        x.drawImage(image, 0, 0);
        const { data } = x.getImageData(...(box.map(Math.round) as [number, number, number, number]));
        const ratios: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const under = light(data[i] as number, data[i + 1] as number, data[i + 2] as number);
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
