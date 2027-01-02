// Of the topmost window, or of the whole table when none is open.
import type { Page } from '@playwright/test';

// What the person could not read or press, in words.
export const misfits = (page: Page, phone: boolean) =>
  page.evaluate((phone) => {
    const found: string[] = [];
    const scope = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    const name = (node: Element) =>
      (node.getAttribute('aria-label') ?? node.textContent?.trim().replace(/\s+/g, ' ') ?? '').slice(0, 30);
    if ((document.scrollingElement?.scrollWidth ?? 0) > innerWidth) found.push('the page scrolls sideways');
    for (const part of scope.querySelectorAll<HTMLElement>('button, input, .card, .plate, [role="alert"]')) {
      const box = part.getBoundingClientRect();
      if (!box.width || !part.checkVisibility({ visibilityProperty: true })) continue;
      const scrolls = part.closest('.pane, .goods, .build ul, dialog, main');
      const low = scrolls ? scrolls.scrollHeight > scrolls.clientHeight + 1 : false;
      if (box.left < -0.5 || box.right > innerWidth + 0.5) found.push(`out at the side: ${name(part)}`);
      if (!low && (box.top < -0.5 || box.bottom > innerHeight + 0.5)) found.push(`out of the window: ${name(part)}`);
      if (!part.matches('button, input')) continue;
      if (phone && (box.width < 43.5 || box.height < 43.5)) {
        found.push(`small: ${name(part)} ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!low && at && !part.contains(at)) found.push(`covered: ${name(part)} by ${at.className || at.tagName}`);
    }
    // Beside a rail and over two rows the whole board is in sight, so what stands under it lies on no word of it.
    const words =
      phone || scope !== document.body ? [] : document.querySelectorAll('.over-labels :is(b, .tag:not(.none))');
    for (const plate of document.querySelectorAll('.controls > div > *')) {
      const a = plate.getBoundingClientRect();
      for (const word of words) {
        const b = word.getBoundingClientRect();
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        if (across > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2)
          found.push(`${name(plate)} lies on ${name(word)}`);
      }
    }
    return [...new Set(found)];
  }, phone);
