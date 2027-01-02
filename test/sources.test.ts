// The rules of docs/architecture.md section 4 that are a matter of text, not of imports.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

// A web file of text that is not one of these folders or files.
const webOutside = (but: string) => new RegExp(`^apps/web/src/(?!${but}).*\\.(ts|js|svelte|css|html|json|svg)$`);

// Comments out, strings kept; `//` after a colon or a backslash is a URL or a regex and starts no comment.
// shortcut: no parser, a regex literal with a quote or `/*` in it can hide what follows; take a tokenizer when one does.
const withoutComments = (source: string) =>
  source.replace(
    /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(?<![:\\])\/\/.*/g,
    '$1',
  );

// A hex or a colour function anywhere; a colour by name, or a hex that reads as a word (`#deed`), only in the value of
// a property that takes one. A link to a fragment is no hex.
const hex = /(?<!href=["']|url\(|[\w&#.])#([\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/.source;
const colour = new RegExp(
  [
    `(?=#\\w*(\\d|(?<same>[a-f])\\k<same>{2}))${hex}`,
    /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\bcolor\(\s*(srgb|display-p3|rec2020|xyz)/.source,
    /(color|background|border|outline|fill|stroke|shadow|gradient)[\w-]*\s*[:=(]\s*["'`]?[^;{}\n"'`<>]*/.source +
      `(${hex}|${/(?<![\w.-])(white|black|red|green|blue|gr[ae]y|yellow|orange|purple|gold|silver)(?![\w(.-])/.source})`,
  ].join('|'),
  'i',
);

// `code`: the comments of a file do not count for this check.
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
  {
    name: 'no Math.random, Date nor performance in the rules: take chance and time as arguments',
    where: /^packages\/rules\/src\//,
    bad: /Math\.random|\b(Date|performance)\b/,
    code: true,
  },
  {
    name: 'no Cyrillic in the code outside i18n/, talk/ and scene/: move the text to i18n/uk.ts',
    where: webOutside('(i18n|talk|scene)/'),
    bad: /\p{Script=Cyrillic}/u,
    code: true,
  },
  {
    name: 'no colour outside tokens.css and scene/: add a token to tokens.css and use it',
    where: webOutside('tokens\\.css$|scene/'),
    bad: colour,
    code: true,
  },
  {
    name: 'no sum written by hand: use money(), inFull() or bare() of i18n/money.ts',
    where: webOutside('i18n/money\\.ts$|scene/'),
    bad: /toLocaleString|Intl\.NumberFormat|(\}|(\+=?|concat\()\s*['"`]|(?<!\\u00a)\d)(\s|\\u00a0|&nbsp;)*(₴|млн|тис(?!\p{L}))/u,
    code: true,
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
    const code = withoutComments(source);
    return checks
      .filter((c) => c.where.test(file) && c.bad.test(c.code ? code : source))
      .map((c) => `${file}: ${c.name}`);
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
    ['packages/rules/src/a.ts', 'const r = Math.random();'],
    ['packages/rules/src/a.ts', 'const at = new Date();'],
    ['packages/rules/src/a.ts', 'const t = performance.now();'],
    ['packages/rules/src/a.ts', "const url = 'http://a'; const at = Date.now();"],
    ['packages/rules/src/a.ts', '/* a */ const at = Date.now(); /* b */'],
    ['apps/web/src/table/A.svelte', '<button>Кинути</button>'],
    ['apps/web/src/game/a.ts', "toast('Ваш хід'); // the toast"],
    ['apps/web/src/main.ts', 'const title = `Коло`;'],
    ['apps/web/src/table/A.svelte', '<a href=https://a.example>Правила</a>'],
    ['apps/web/src/table/A.svelte', '<style>p { color: #1747d1; }</style>'],
    ['apps/web/src/table/A.svelte', '<i style="background: rgba(0, 0, 0, 0.5)"></i>'],
    ['apps/web/src/table/A.svelte', '<style>p { border: 1px solid white; }</style>'],
    ['apps/web/src/over/a.ts', "el.style.color = 'red';"],
    ['apps/web/src/app.css', ':root { --shadow: 0 4px 0 #000; }'],
    ['apps/web/src/app.css', ':root { --paper: #fff; }'],
    ['apps/web/src/table/A.svelte', '<style>p { border: 1px solid #face; }</style>'],
    ['apps/web/src/table/A.svelte', '<svg class="card" fill="red"></svg>'],
    ['apps/web/src/i18n/uk.ts', 'const fine = (n) => `$' + '{n / 1000} тис ₴`;'],
    ['apps/web/src/i18n/uk.ts', "const fine = 'штраф 600 тис ₴';"],
    ['apps/web/src/table/A.svelte', '<b>{cash} ₴</b>'],
    ['apps/web/src/table/a.ts', "cash.toLocaleString('uk')"],
    ['apps/web/src/i18n/uk.ts', "const sum = (cash) => cash + ' ₴';"],
    ['apps/web/src/i18n/uk.ts', "const fine = (n) => String(n / 1000) + ' тис ₴';"],
    ['apps/web/src/i18n/uk.ts', "const worth = (n) => n.toFixed(1).concat(' млн ₴');"],
  ])('rejects %s with %j', (file, source) => {
    expect(violationsOf(file, source)).toHaveLength(1);
  });

  it.each([
    ['apps/web/src/scene/look/a.js', 'el.innerHTML = svg;'],
    ['apps/server/src/room/incoming.ts', 'export async function incoming() {}'],
    ['apps/server/src/room/seating.ts', 'if (seat === 0) {}'],
    ['apps/web/src/game/a.ts', 'if (version === 0 || seat === 10) {}'],
    ['apps/web/src/scene/A.svelte', '<script lang="ts">import type { Mesh } from \'three\';</script>'],
    ['packages/rules/src/a.ts', '// Date and Math.random stay outside\n/* so does performance */'],
    ['packages/rules/src/a.ts', 'const updatedDate = 1;'],
    ['apps/server/src/room/clock.ts', 'const at = Date.now();'],
    ['apps/web/src/i18n/uk.ts', "export const roll = 'Кинути';"],
    ['apps/web/src/talk/talk.js', "say('Привіт');"],
    ['apps/web/src/scene/still.ts', "const start = 'Старт';"],
    ['apps/web/src/table/A.svelte', '<!-- Кнопка -->\n<button>{t.roll}</button> <!-- ще -->'],
    ['apps/web/src/game/a.ts', '/** Хід бота. */\nconst a = 1; // чекаємо'],
    ['apps/web/src/tokens.css', ':root { --c-sun: #ffc400; }'],
    ['apps/web/src/scene/still.css', 'p { color: #ffc400; }'],
    ['apps/web/src/table/A.svelte', '{#each seats as seat}<i style:color="var(--c-seat-0)">&#8212;</i>{/each}'],
    ['apps/web/src/table/A.svelte', '<style>p { border: 1px solid var(--c-red); background: transparent; }</style>'],
    ['apps/web/src/game/a.ts', 'class A { #deed = null; }'],
    ['apps/web/src/table/A.svelte', '<a href="#deed">{t.deed}</a><a href="#2026">{t.year}</a>'],
    ['apps/web/src/table/A.svelte', '<svg fill="none" class="red"></svg>'],
    ['apps/web/src/table/A.svelte', '<svg fill="url(#fade)"></svg>'],
    ['apps/web/src/table/A.svelte', '<h3>{title}, ₴</h3>'],
    ['apps/web/src/i18n/uk.ts', "const less = 'Менше на 100 тисяч гривень';"],
  ])('allows %s with %j', (file, source) => {
    expect(violationsOf(file, source)).toEqual([]);
  });
});
