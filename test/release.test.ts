// `pnpm run release` in a repository of its own, with a pnpm that only notes how it was called.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let template: string;
let dir: string;
let repo: string;
let calls: string;

// Nothing of this machine's git: no hooks, no signing, and no GIT_DIR of a hook that runs the tests.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test',
};

const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' }).trim();

function commit(text: string) {
  writeFileSync(join(repo, 'file'), text);
  git('add', '-A');
  git('commit', '-qm', text);
}

// Built once and copied for each test: git is a process a call, and the other tests need the processor.
beforeAll(() => {
  template = mkdtempSync(join(tmpdir(), 'release-'));
  repo = join(template, 'repo');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  copyFileSync(fileURLToPath(new URL('../scripts/release.mjs', import.meta.url)), join(repo, 'scripts/release.mjs'));
  execFileSync('git', ['init', '-q', '--bare', join(template, 'origin.git')], { env });
  git('init', '-q', '-b', 'main');
  // Relative, so that a copy pushes to its own origin.
  git('remote', 'add', 'origin', '../origin.git');
  commit('first');
  git('push', '-q', 'origin', 'main');
});

afterAll(() => rmSync(template, { recursive: true, force: true }));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'release-'));
  cpSync(template, dir, { recursive: true });
  repo = join(dir, 'repo');
  calls = join(dir, 'calls');
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin/pnpm'), `#!/bin/sh\necho "$*" >> '${calls}'\n`, { mode: 0o755 });
  writeFileSync(calls, '');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function release(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/release.mjs', ...args], {
    cwd: repo,
    env: { ...env, PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}` },
    encoding: 'utf8',
  });
  return { status, stdout, stderr, calls: readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) };
}

describe('release', () => {
  it.each([
    ['publishes', [], ''],
    ['only tries with --dry-run', ['--dry-run'], ' --dry-run'],
  ])('%s the head of main and names it', (_, args, flag) => {
    const head = git('rev-parse', 'HEAD');
    const done = release(...args);
    expect(done.status).toBe(0);
    expect(done.stdout).toContain(`${head}: first`);
    expect(done.calls).toEqual([
      '--filter @game/web build',
      `--filter @game/server exec wrangler deploy --message commit ${head}${flag}`,
    ]);
  });

  it.each([
    ['a changed file', () => writeFileSync(join(repo, 'file'), 'changed'), 'not clean'],
    ['a new file', () => writeFileSync(join(repo, 'new'), ''), 'not clean'],
    [
      'a new file that git is told to hide',
      () => {
        git('config', 'status.showUntrackedFiles', 'no');
        writeFileSync(join(repo, 'new'), '');
      },
      'not clean',
    ],
    ['a commit that main has not', () => commit('second'), 'head of main'],
    [
      'a commit behind main',
      () => {
        commit('second');
        git('push', '-q', 'origin', 'main');
        git('reset', '-q', '--hard', 'HEAD~1');
      },
      'head of main',
    ],
    ['an origin that does not answer', () => git('remote', 'set-url', 'origin', join(dir, 'gone')), 'ls-remote failed'],
  ])('refuses %s', (_, spoil, why) => {
    spoil();
    const done = release('--dry-run');
    expect(done.status).toBe(1);
    expect(done.stderr).toContain('release refused');
    expect(done.stderr).toContain(why);
    expect(done.calls).toEqual([]);
  });

  it('refuses a mistyped flag rather than publish', () => {
    const done = release('--dryrun');
    expect(done.status).toBe(1);
    expect(done.stderr).toContain('unknown argument --dryrun');
    expect(done.calls).toEqual([]);
  });
});
