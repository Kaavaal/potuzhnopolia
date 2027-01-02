// `pnpm run release`: publishes the head of main, built from a clean tree (docs/release.md). With `--dry-run` it does
// everything but the upload and needs no account.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function refuse(why) {
  console.error(`release refused: ${why}`);
  process.exit(1);
}

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    // git has said why on stderr.
    refuse(`git ${args[0]} failed`);
  }
}

function pnpm(...args) {
  const { status } = spawnSync('pnpm', args, { cwd: root, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

const args = process.argv.slice(2);
// A mistyped `--dry-run` must not publish.
const unknown = args.find((arg) => arg !== '--dry-run');
if (unknown !== undefined) refuse(`unknown argument ${unknown}, the only one is --dry-run`);
const dryRun = args.length > 0;

if (git('status', '--porcelain', '--untracked-files=normal')) {
  refuse('the tree is not clean, see `git status`');
}
const commit = git('rev-parse', 'HEAD');
// Asked of origin, not of the local branch: that one may be behind.
const [main] = git('ls-remote', 'origin', 'refs/heads/main').split('\t');
if (commit !== main) refuse(`HEAD is ${commit}, the head of main on origin is ${main || 'missing'}`);

console.log(`${dryRun ? 'Dry run of' : 'Publishing'} ${commit}: ${git('log', '-1', '--format=%s')}`);
pnpm('--filter', '@game/web', 'build');
// The message is how `wrangler deployments list` tells which commit to roll back to.
pnpm('--filter', '@game/server', 'exec', 'wrangler', 'deploy', '--message', `commit ${commit}`, ...args);
