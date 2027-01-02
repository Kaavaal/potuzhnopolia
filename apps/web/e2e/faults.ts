import type { Page } from '@playwright/test';

// What is cut, lies over something else or is too small for a finger, in words.
export const faults = (page: Page, root: string, apart: string[] = []) =>
  page.evaluate(
    ([root, apart]) => {
      const found: string[] = [];
      const name = (e: Element) => e.getAttribute('aria-label') ?? (e.textContent?.trim() || e.className);
      const inside = [...document.querySelectorAll(root)].flatMap((top) => [top, ...top.querySelectorAll('*')]);
      for (const e of inside) {
        const box = e.getBoundingClientRect();
        if (box.width === 0 || e.closest('svg') || e.closest('.sr')) continue;
        if (box.left < 0 || box.right > innerWidth) found.push(`out of the window: ${name(e)}`);
        if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.matches('.who')) found.push(`cut: ${name(e)}`);
        if (e.matches('button, input') && (box.width < 43.5 || box.height < 43.5)) {
          found.push(`small: ${name(e)} ${Math.round(box.width)}x${Math.round(box.height)}`);
        }
      }
      const boxes = apart.map((part) => ({ part, box: document.querySelector(part)?.getBoundingClientRect() }));
      for (const [i, a] of boxes.entries()) {
        if (!a.box?.width) found.push(`${a.part} is not there`);
        for (const b of boxes.slice(i + 1)) {
          if (!a.box || !b.box) continue;
          const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          if (x > 1 && y > 1) found.push(`${a.part} lies over ${b.part}`);
        }
      }
      return found;
    },
    [root, apart] as const,
  );
