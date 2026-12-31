#!/bin/sh
# Run inside a new worktree: gives it its own port in .env, then installs dependencies.
set -e
cd "$(git rev-parse --show-toplevel)"
if [ "$(git rev-parse --git-dir)" = "$(git rev-parse --git-common-dir)" ]; then
  echo "worktree-env: this is the main checkout, its .env stays as it is" >&2
  exit 1
fi

port=$(node -e 'const s = require("node:net").createServer().listen(0, () => { console.log(s.address().port); s.close(); })')
touch .env
{
  grep -v '^PORT=' .env || true
  echo "PORT=$port"
} > .env.tmp
mv .env.tmp .env

pnpm install --frozen-lockfile
echo "ready: PORT=$port"
