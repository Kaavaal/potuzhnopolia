import type { Page } from '@playwright/test';

// What is cut, covered, out of the window or too small for a finger, in words.
export const faults = (page: Page, finger: boolean) =>
  page.evaluate((finger) => {
    const found: string[] = [];
    const scope = document.querySelector('dialog[open]') ?? document.querySelector('.table') ?? document.body;
    const name = (node: Element) => node.textContent?.trim().slice(0, 30) || node.tagName;
    const seen = (node: Element) =>
      !node.closest('.sr, [aria-hidden="true"]') && node.getBoundingClientRect().width > 0;
    for (const control of scope.querySelectorAll('button, input[name="name"], .link input, .face')) {
      if (!seen(control)) continue;
      const box = control.getBoundingClientRect();
      if (finger && (box.width < 43.5 || box.height < 43.5)) {
        found.push(`${name(control)} is ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      for (const [x, y] of [
        [box.left + box.width / 2, box.top + box.height / 2],
        [box.left + 8, box.top + 8],
        [box.right - 8, box.bottom - 8],
      ] as const) {
        const top = document.elementFromPoint(x, y);
        if (!top || !(control.contains(top) || top.contains(control))) found.push(`${name(control)} is covered`);
      }
    }
    // Every line of words stays in the box that holds it, and no two lie on each other.
    const words: { text: string; box: DOMRect }[] = [];
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement as Element;
      const text = node.textContent?.trim();
      if (!text || !seen(parent) || parent.closest('.stage, .show, .cash')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const holder = parent.closest('button, li, .face, .plate, dialog') as Element;
      const hold = holder?.getBoundingClientRect();
      const shortened = getComputedStyle(parent).textOverflow === 'ellipsis';
      const own = parent.getBoundingClientRect();
      // A row that a list has scrolled away is not on the screen.
      const list = parent.closest('.recap ul')?.getBoundingClientRect();
      for (const box of shortened ? [own] : range.getClientRects()) {
        if (list && (box.top >= list.bottom - 4 || box.bottom <= list.top + 4)) continue;
        if (hold && (box.left < hold.left - 1 || box.right > hold.right + 1 || box.bottom > hold.bottom + 1)) {
          found.push(`${text} leaves its box`);
        }
        if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
          found.push(`${text} leaves the window`);
        }
        words.push({ text, box });
      }
    }
    for (const [i, a] of words.entries()) {
      for (const b of words.slice(i + 1)) {
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (x > 1.5 && y > 4) found.push(`${a.text} lies on ${b.text}`);
      }
    }
    // A note lets a press through, and still hides what it lies on. It does not yet give way to the opened standings.
    for (const note of document.querySelectorAll('.over-note:not([hidden])')) {
      const a = note.getBoundingClientRect();
      for (const under of scope.querySelectorAll('button:not(.open *)')) {
        const b = under.getBoundingClientRect();
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        if (x > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
          found.push(`${name(under)} is under the note ${name(note)}`);
        }
      }
    }
    // The word «гроші» may wrap away, the sum may not.
    for (const row of scope.querySelectorAll('.low')) {
      const mark = row.firstElementChild;
      const sum = row.querySelector('.cash b');
      if (!mark || !sum || !seen(sum)) continue;
      if (mark.getBoundingClientRect().right > sum.getBoundingClientRect().left)
        found.push(`${name(mark)} runs into the cash`);
    }
    if ((document.scrollingElement?.scrollWidth ?? 0) > innerWidth) found.push('the page scrolls sideways');
    return [...new Set(found)];
  }, finger);
