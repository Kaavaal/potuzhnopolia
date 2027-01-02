// The words over the board as they lie on the screen, and whether one lies on another.
import type { Page } from '@playwright/test';

// The four corners, on the screen, of every name and sum, under the matrix of its label: of a filled tag its whole
// shape, else the text, without the clear padding around it.
export const words = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.over-labels .lab')].flatMap((lab) => {
      const m = new DOMMatrix(getComputedStyle(lab).transform);
      const [w, h] = [lab.offsetWidth, lab.offsetHeight];
      const at = (x: number, y: number): [number, number] => [
        m.e + m.a * (x - w / 2) + m.c * (y - h),
        m.f + m.b * (x - w / 2) + m.d * (y - h),
      ];
      return [...lab.querySelectorAll<HTMLElement>('b, .tag:not(.none)')].flatMap((node) => {
        if (getComputedStyle(node).display === 'none') return [];
        const k = node.tagName === 'B' ? Number(lab.style.getPropertyValue('--sx')) || 1 : 1;
        const middle = node.offsetLeft + node.offsetWidth / 2;
        const clear = node.classList.contains('own') ? 0 : Number.parseFloat(getComputedStyle(node).paddingLeft);
        const half = (node.offsetWidth * k) / 2 - clear;
        const [left, right] = [middle - half, middle + half];
        const [top, bottom] = [node.offsetTop, node.offsetTop + node.offsetHeight];
        return [
          {
            space: Number(lab.dataset.space),
            name: node.tagName === 'B',
            quad: [at(left, top), at(right, top), at(right, bottom), at(left, bottom)],
          },
        ];
      });
    }),
  );

export type Quad = [number, number][];

// How deep two convex quads lie in each other, in pixels: the smallest of the overlaps along their edges' normals.
export function depth(a: Quad, b: Quad) {
  let least = Number.POSITIVE_INFINITY;
  for (const quad of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = quad[i] as [number, number];
      const [x2, y2] = quad[(i + 1) % 4] as [number, number];
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      const along = ([x, y]: [number, number]) => (x * (y1 - y2) + y * (x2 - x1)) / length;
      const [p, q] = [a.map(along), b.map(along)];
      least = Math.min(least, Math.min(Math.max(...p), Math.max(...q)) - Math.max(Math.min(...p), Math.min(...q)));
    }
  }
  return least;
}

// A line box is a little taller than its letters: the mock-up itself has 1 px of one in another.
export const AIR = 1.5;

export async function covered(page: Page) {
  const list = await words(page);
  return list.flatMap((a, i) =>
    list
      .slice(i + 1)
      .filter((b) => a.space !== b.space && depth(a.quad, b.quad) > AIR)
      .map((b) => `${a.space}/${b.space}`),
  );
}
