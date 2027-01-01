// What a browser has to load, by the budget of docs/PRD.md section 6: the built page, not written to the disk.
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
const heavy = (id: string) => /node_modules\/three\/|\/scene\/look\//.test(id);

test('the page begins without three and the scene', () => {
  expect(page.size).toBeGreaterThan(0);
  expect(modules(page).filter(heavy)).toEqual([]);
  expect(modules(late).some(heavy)).toBe(true);
});

test('the recorded game of the tests is not published', () => {
  expect(modules(new Set(chunks.keys())).filter((id) => id.includes('/apps/web/test/'))).toEqual([]);
});

// 258 KB on 2027-01-01.
test('the scene that comes later is at most 300 KB compressed', () => {
  const bytes = [...late].reduce((sum, name) => sum + gzipSync(chunks.get(name)?.code ?? '').length, 0);
  expect(bytes / 1000).toBeLessThanOrEqual(300);
});
