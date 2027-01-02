// node dev/pictures.mjs: draws the still board, the pictures of the 40 spaces and of the pieces again from the look's
// models, into public/img and src/scene/stillPlaces.ts. Needed after a change of the world, the buildings or the pieces.
// Takes the place of the mock-up's icons/build.mjs and icons/poster.mjs.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const web = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root: web, server: { port: 5198 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  await page.goto(`${server.resolvedUrls.local[0]}dev/scene.html?empty`);
  await page.waitForSelector('body[data-ready]');

  const drawn = await page.evaluate(async () => {
    await Promise.all(['700 40px oswald', '800 40px unbounded'].map((f) => document.fonts.load(f, 'АбAb₴')));
    await import('/src/scene/look/icons/icons.js');
    const { create } = await import('/src/scene/look/src/table-scene.js');
    const { lookTiles } = await import('/src/scene/lookInput.ts');
    const { SEAT_COLORS } = await import('/src/scene/index.ts');
    const canvas = document.createElement('canvas');
    const [W, H] = [1800, 1900];
    canvas.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
    document.body.append(canvas);
    const tiles = lookTiles(window.dev.board);
    const scene = create(canvas, { tiles, players: [], colors: SEAT_COLORS, phone: false, reduced: () => true });
    scene.setPad({ top: 460, bottom: 460, left: 410, right: 410 });
    await new Promise((r) => setTimeout(r, 300));
    // the table is the square of 1000 in the middle, the places are in per cent of it
    const q = scene.project();
    const at = ([x, y]) => [+(((x * W) / 100 - 400) / 10).toFixed(2), +(((y * H) / 100 - 450) / 10).toFixed(2)];
    const labels = q.labels.map(([x, y, u, v]) => [
      ...at([x, y]),
      +((u * W) / 1000).toFixed(3),
      +((v * W) / 1000).toFixed(3),
    ]);
    const board = scene.shot('image/webp', 0.72, true);
    scene.dispose();
    canvas.remove();
    const spaces = await window.icons();
    Math.random = () => 0.5; // a piece starts its idle movement at a random moment: one pose, eyes open, every run
    const faces = [];
    for (const color of SEAT_COLORS) faces.push(await window.faces(color));
    return { pts: q.pts.map(at), labels, board, spaces, faces };
  });

  const save = (name, url) => {
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    if (bytes.length < 5000) throw new Error(`${name} is empty`);
    writeFileSync(`${web}public/img/${name}.webp`, bytes);
    console.log(name, Math.round(bytes.length / 1024), 'KB');
  };
  save('board', drawn.board);
  save('spaces', drawn.spaces);
  drawn.faces.forEach((faces, seat) => {
    ['varenyk', 'melon', 'mug', 'corn'].forEach((piece, k) => {
      // The first seat's has no number: the start screen and the icon of the tab show it.
      save(seat ? `piece-${piece}-${seat}` : `piece-${piece}`, faces[k]);
    });
  });
  const rows = (list) => list.map((r) => `  [${r.join(', ')}],`).join('\n');
  writeFileSync(
    `${web}src/scene/stillPlaces.ts`,
    `// Made with public/img/board.webp by dev/pictures.mjs: where each space lies on that picture, in per cent of the board's square.
// PTS: where a piece stands. LABELS: x, y of the lower edge of the words, their width and height.
export const PTS: readonly (readonly [number, number])[] = [
${rows(drawn.pts)}
];

export const LABELS: readonly (readonly [number, number, number, number])[] = [
${rows(drawn.labels)}
];
`,
  );
} finally {
  await browser.close();
  await server.close();
}
