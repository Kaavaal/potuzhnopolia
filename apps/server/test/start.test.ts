// `pnpm start` with a .env of its own and a wrangler that only says how it was called.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { server } from './shells/list.js';

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'start-'));
  const bin = join(root, 'apps/server/node_modules/.bin');
  mkdirSync(bin, { recursive: true });
  copyFileSync(join(server, 'package.json'), join(root, 'apps/server/package.json'));
  writeFileSync(join(bin, 'wrangler'), '#!/bin/sh\necho "explorer=$X_LOCAL_EXPLORER $*"\n', { mode: 0o755 });
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

function start(file: string, caller: Record<string, string>) {
  writeFileSync(join(root, '.env'), file);
  const { PORT: _port, CHANCE_SEED: _seed, ...env } = process.env;
  const { stdout } = spawnSync(process.execPath, ['--run', 'start'], {
    cwd: join(root, 'apps/server'),
    env: { ...env, ...caller },
    encoding: 'utf8',
  });
  return stdout.trim();
}

const FILE = 'PORT=5001\nCHANCE_SEED=file\n';
const called = (rest: string) => `explorer=false dev --ip 0.0.0.0 --port ${rest}`;

it.each([
  ['takes the port and the seed from .env', FILE, {}, '5001 --var CHANCE_SEED:file'],
  ['prefers those of the caller', FILE, { PORT: '9000', CHANCE_SEED: 'mine' }, '9000 --var CHANCE_SEED:mine'],
  ['lets the caller switch the seed off', FILE, { CHANCE_SEED: '' }, '5001'],
  ['listens on 8787 when nobody names a port', '', {}, '8787'],
])('%s', (_, file, caller, rest) => {
  expect(start(file, caller)).toBe(called(rest));
});
