// What a browser has to load, by the budget of docs/PRD.md section 6: the built page, not written to the disk.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite';
import { expect, test, vi } from 'vitest';

vi.stubEnv('NODE_ENV', 'production');
const { output } = (await build({
  root: fileURLToPath(new URL('..', import.meta.url)),
  logLevel: 'silent',
  build: { write: false },
})) as Rolldown.RolldownOutput;
vi.unstubAllEnvs();
const chunks = new Map(output.flatMap((file) => (file.type === 'chunk' ? [[file.fileName, file] as const] : [])));

// The chunk and everything that comes with it at once.
function together(name: string, found = new Set<string>()) {
  if (found.has(name)) return found;
  found.add(name);
  for (const other of chunks.get(name)?.imports ?? []) together(other, found);
  return found;
}
const page = together([...chunks.values()].find((chunk) => chunk.isEntry)?.fileName ?? '');
const late = new Set([...chunks.keys()].filter((name) => !page.has(name)));
const modules = (names: Set<string>) => [...names].flatMap((name) => chunks.get(name)?.moduleIds ?? []);
const size = (content: string | Uint8Array) => gzipSync(content).length / 1000;
const sum = (sizes: number[]) => sizes.reduce((all, one) => all + one, 0);
const heavy = (id: string) => /node_modules\/three\/|\/scene\/look\//.test(id);

test('the page begins without three and the scene', () => {
  expect(page.size).toBeGreaterThan(0);
  expect(modules(page).filter(heavy)).toEqual([]);
  expect(modules(late).some(heavy)).toBe(true);
});

test('the recorded game of the tests is not published', () => {
  expect(modules(new Set(chunks.keys())).filter((id) => id.includes('/apps/web/test/'))).toEqual([]);
});

const scene = sum([...late].map((name) => size(chunks.get(name)?.code ?? '')));

// 260 KB on 2027-01-02.
test('the scene that comes later is at most 300 KB compressed', () => {
  expect(scene).toBeLessThanOrEqual(300);
});

// Everything that is published, so no page can load more: pictures and fonts are compressed already and go as they are.
const files = new URL('../public/', import.meta.url);
const published = readdirSync(files, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(webp|woff2)$/.test(name))
  .map((name) => ({ name, kb: readFileSync(new URL(name, files)).length / 1000 }));
const code = sum(output.map((file) => size(file.type === 'chunk' ? file.code : file.source))) - scene;
// The start screen has the four pieces and no board.
const board = /^img\/(board|spaces|piece-\w+-\d)\.webp$/;

test('the start screen is at most 700 KB compressed', () => {
  expect(published.length).toBeGreaterThan(20);
  expect(code + sum(published.filter(({ name }) => !board.test(name)).map(({ kb }) => kb))).toBeLessThanOrEqual(700);
});

test('the game screen is at most 2 MB compressed', () => {
  expect(code + scene + sum(published.map(({ kb }) => kb))).toBeLessThanOrEqual(2000);
});
