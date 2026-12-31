// The rules of docs/architecture.md section 4 that are a matter of text, not of imports.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const checks = [
  {
    name: 'no HTML from a string',
    where: /^(apps|packages)\/[^/]+\/src\/(?!scene\/look\/)/,
    bad: /\{@html|innerHTML|outerHTML|insertAdjacentHTML/,
  },
  {
    name: 'no seat compared with 0',
    where: /^apps\/(web\/src|server\/src\/room)\/(?!(.*\/)?seating\.ts$)/,
    bad: /seat\s*[!=]==?\s*0(?![\w.])|(?<![\w.])0\s*[!=]==?\s*[\w.?]*seat\b|seats\s*(\?\.)?\[\s*0\s*\]/i,
  },
  {
    // One action, one synchronous call (ADR-0002): what must be waited for is done by the callers.
    name: 'a room that waits',
    where: /^apps\/server\/src\/room\/(room|store)\.ts$/,
    bad: /\b(async|await|Promise)\b/,
  },
  {
    // dependency-cruiser does not see `import type` inside a component, the compiler drops it first.
    name: 'no three nor server in a component outside scene/',
    where: /^apps\/web\/src\/(?!scene\/).*\.svelte$/,
    bad: /(from\s*|import\(\s*)['"](three(\/[^'"]*)?|@game\/server[^'"]*|[./]+\/server\/[^'"]*)['"]/,
  },
];

function findViolations(root: string): string[] {
  const files = ['apps', 'packages'].flatMap((top) =>
    readdirSync(join(root, top), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)))
      .filter((file) => !/node_modules|[\\/](dist|\.wrangler)[\\/]/.test(file)),
  );
  return files.flatMap((file) => {
    const source = readFileSync(join(root, file), 'utf8');
    return checks.filter((c) => c.where.test(file) && c.bad.test(source)).map((c) => `${file}: ${c.name}`);
  });
}

const fixture = mkdtempSync(join(tmpdir(), 'sources-'));
afterAll(() => rmSync(fixture, { recursive: true, force: true }));

function violationsOf(file: string, source: string): string[] {
  rmSync(fixture, { recursive: true, force: true });
  for (const dir of ['apps', 'packages']) mkdirSync(join(fixture, dir), { recursive: true });
  mkdirSync(dirname(join(fixture, file)), { recursive: true });
  writeFileSync(join(fixture, file), source);
  return findViolations(fixture);
}

describe('sources', () => {
  it('are clean', () => {
    expect(findViolations(fileURLToPath(new URL('..', import.meta.url)))).toEqual([]);
  });

  it.each([
    ['apps/web/src/table/A.svelte', '{@html name}'],
    ['apps/web/src/over/a.ts', 'el.innerHTML = name;'],
    ['apps/web/src/over/a.ts', 'el.outerHTML = name;'],
    ['apps/server/src/http.ts', "el.insertAdjacentHTML('beforeend', name);"],
    ['apps/web/src/game/a.ts', 'if (seat === 0) {}'],
    ['apps/web/src/game/a.ts', 'if (view.yourSeat !== 0) {}'],
    ['apps/web/src/game/a.ts', 'if (0 === state.seat) {}'],
    ['apps/server/src/room/room.ts', 'const host = state.seats[0];'],
    ['apps/web/src/table/A.svelte', '<script lang="ts">import type { Mesh } from \'three\';</script>'],
    [
      'apps/web/src/table/A.svelte',
      '<script lang="ts">import type { X } from \'../../../server/src/http.js\';</script>',
    ],
    ['apps/server/src/room/room.ts', 'const later = async () => {};'],
    ['apps/server/src/room/room.ts', 'const hash = await digest;'],
    ['apps/server/src/room/store.ts', 'read(): Promise<number> {}'],
  ])('rejects %s with %j', (file, source) => {
    expect(violationsOf(file, source)).toHaveLength(1);
  });

  it.each([
    ['apps/web/src/scene/look/a.js', 'el.innerHTML = svg;'],
    ['apps/server/src/room/incoming.ts', 'export async function incoming() {}'],
    ['apps/server/src/room/seating.ts', 'if (seat === 0) {}'],
    ['apps/web/src/game/a.ts', 'if (version === 0 || seat === 10) {}'],
    ['apps/web/src/scene/A.svelte', '<script lang="ts">import type { Mesh } from \'three\';</script>'],
  ])('allows %s with %j', (file, source) => {
    expect(violationsOf(file, source)).toEqual([]);
  });
});
