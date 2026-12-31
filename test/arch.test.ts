// Proof that the import rules fail: a copy of the workspace gets forbidden files and the tools must report them.
// A copy, so that a rule cannot pass only because the real tree has no such file yet.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const config = createRequire(import.meta.url)('../.dependency-cruiser.cjs') as { forbidden: { name: string }[] };

// [file, its source, the rule it breaks]
const forbidden: [string, string, string][] = [
  ['packages/rules/src/x1.ts', "import '../../protocol/src/index.js';", 'rules-pure'],
  ['packages/rules/src/x2.ts', "import 'node:fs';", 'rules-pure'],
  ['apps/web/src/x1.ts', "import '../../server/src/http.js';", 'no-app-to-app'],
  ['apps/server/src/x1.ts', "import '@game/web';", 'no-app-to-app'],
  ['packages/protocol/src/x1.ts', "import '../../../apps/server/src/http.js';", 'no-app-to-app'],
  ['apps/server/src/x2.ts', "import '../../../packages/rules/src/inner.js';", 'package-through-index'],
  ['packages/protocol/src/x2.ts', "import '@game/rules';", 'protocol-takes-types-only'],
  ['apps/server/src/room/x1.ts', "import '../shell/fake.js';", 'room-knows-no-shell'],
  ['apps/server/src/room/x2.ts', "import type { X } from '../shell/fake.js';", 'room-knows-no-shell'],
  ['apps/server/src/room/x3.ts', "import 'node:sqlite';", 'room-knows-no-shell'],
  ['apps/server/src/room/x4.ts', "import 'ws';", 'room-knows-no-shell'],
  ['apps/server/src/room/x5.ts', "import 'cloudflare:workers';", 'room-knows-no-shell'],
  ['apps/web/src/x2.ts', "import 'three';", 'three-only-in-scene'],
  [
    'apps/web/src/X3.svelte',
    `<script lang="ts">\n  import 'three/addons/controls/OrbitControls.js';\n</script>`,
    'three-only-in-scene',
  ],
  ['apps/web/src/scene/look/x1.js', "import '../../main.js';", 'scene-standalone'],
  ['apps/web/src/talk/x1.js', "import 'svelte';", 'scene-standalone'],
  ['apps/web/src/sound/x1.js', "import '../i18n/fake.js';", 'scene-standalone'],
  ['apps/web/src/scene/index.ts', "import '@game/rules';", 'scene-standalone'],
  ['apps/web/src/scene/x1.ts', "import '../i18n/fake.js';", 'scene-standalone'],
  ['apps/web/src/scene/x2.ts', "import '@game/rules';", 'scene-standalone'],
  ['apps/web/src/game/x1.ts', "import '../listen/fake.js';", 'playback-knows-no-listener'],
  ['apps/web/src/game/x2.svelte.ts', "import '../table/Fake.svelte';", 'playback-knows-no-listener'],
  ['apps/web/src/cycleA.ts', "import './cycleB.js';", 'no-circular'],
];

const targets: [string, string][] = [
  ['apps/web/src/cycleB.ts', "import './cycleA.js';"],
  ['packages/rules/src/inner.ts', 'export {};'],
  ['apps/server/src/shell/fake.ts', 'export type X = 1;'],
  ['apps/server/src/room/ports.ts', 'export {};'],
  ['apps/web/src/i18n/fake.ts', 'export {};'],
  ['apps/web/src/listen/fake.ts', 'export {};'],
  ['apps/web/src/table/Fake.svelte', '<p>x</p>'],
];

const allowed: [string, string][] = [
  ['apps/server/src/room/ok.ts', "import '@game/rules';\nimport '@game/protocol';\nimport './ports.js';"],
  ['packages/protocol/src/ok.ts', "import type {} from '@game/rules';"],
  ['apps/web/src/scene/ok.ts', "import 'three';"],
  ['apps/web/src/scene/look/ok.js', "import 'three';\nimport '../../talk/ok.js';"],
  ['apps/web/src/talk/ok.js', ''],
];

let copy: string;

function write(file: string, source: string) {
  mkdirSync(dirname(join(copy, file)), { recursive: true });
  writeFileSync(join(copy, file), `${source}\n`);
}

// A tool by the path of its script, run by this Node inside the copy.
function run(cwd: string, script: string, ...args: string[]) {
  const done = spawnSync(process.execPath, [join(root, script), ...args], { cwd: join(copy, cwd), encoding: 'utf8' });
  return { status: done.status, output: done.stdout + done.stderr };
}

beforeAll(() => {
  copy = realpathSync(mkdtempSync(join(tmpdir(), 'arch-')));
  for (const path of ['.dependency-cruiser.cjs', 'tsconfig.base.json', 'package.json', 'apps', 'packages']) {
    // Relative links between the packages must stay relative, so that they point into the copy.
    // A build and a running room write and delete files of their own next to the sources.
    const filter = (file: string) => !/[\\/](dist|\.wrangler)$/.test(file);
    cpSync(join(root, path), join(copy, path), { recursive: true, verbatimSymlinks: true, filter });
  }
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'));
  for (const [file, source] of [...forbidden, ...targets, ...allowed]) write(file, source);
});

afterAll(() => rmSync(copy, { recursive: true, force: true }));

describe('arch:check', () => {
  let found: string[];

  beforeAll(() => {
    const { output } = run(
      '.',
      'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs',
      ...['--config', '.dependency-cruiser.cjs', '--output-type', 'json', 'apps', 'packages'],
    );
    if (!output.startsWith('{')) throw new Error(output);
    const report = JSON.parse(output) as { summary: { violations: { from: string; rule: { name: string } }[] } };
    found = report.summary.violations.map((v) => `${v.from} ${v.rule.name}`);
  }, 60_000);

  it('has a proof for every rule', () => {
    expect(new Set(forbidden.map(([, , rule]) => rule))).toEqual(new Set(config.forbidden.map((rule) => rule.name)));
  });

  it.each(forbidden.filter(([, , rule]) => rule !== 'no-circular'))('rejects %s: %j', (file, _source, rule) => {
    expect(found).toContain(`${file} ${rule}`);
  });

  it('rejects a cycle', () => {
    expect(found.join('\n')).toMatch(/apps\/web\/src\/cycle[AB]\.ts no-circular/);
  });

  it.each(allowed)('allows %s', (file) => {
    expect(found.filter((line) => line.startsWith(`${file} `))).toEqual([]);
  });
});

describe('types', () => {
  it('packages/rules does not know the browser nor Node', () => {
    write('packages/rules/src/runtime.ts', 'export const a = document;\nexport const b = process;');
    const { status, output } = run('packages/rules', 'node_modules/typescript/bin/tsc', '-p', 'tsconfig.json');
    expect(status).not.toBe(0);
    expect(output).toMatch(/runtime\.ts.*'document'/);
    expect(output).toMatch(/runtime\.ts.*'process'/);
  }, 60_000);

  it('a package is imported only through its index.ts', () => {
    write('apps/server/src/deep.ts', "export * from '@game/rules/src/inner.js';");
    const { status, output } = run('apps/server', 'node_modules/typescript/bin/tsc', '-p', 'tsconfig.json');
    expect(status).not.toBe(0);
    expect(output).toMatch(/deep\.ts.*Cannot find module '@game\/rules\/src\/inner\.js'/);
  }, 60_000);

  // TypeScript 7 support of svelte-check is experimental: this is what says it still checks components.
  it('svelte-check finds a type error in a component', () => {
    write('apps/web/src/Bad.svelte', `<script lang="ts">\n  const n: number = 'no';\n</script>\n<p>{n}</p>`);
    const { status, output } = run(
      'apps/web',
      'apps/web/node_modules/svelte-check/bin/svelte-check',
      ...['--tsconfig', './tsconfig.json', '--output', 'machine'],
    );
    expect(status).not.toBe(0);
    expect(output).toMatch(/ERROR "src\/Bad\.svelte".*not assignable to type 'number'/);
  }, 60_000);
});
