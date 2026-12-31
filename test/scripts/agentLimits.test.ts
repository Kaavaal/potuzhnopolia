import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const HOOK = fileURLToPath(new URL('../../.claude/hooks/agent-limits.sh', import.meta.url));

function run(agent_type: string | undefined, tool_name: string, tool_input: object) {
  return spawnSync(HOOK, { input: JSON.stringify({ agent_type, tool_name, tool_input }), encoding: 'utf8' }).status;
}

it.each([
  'git diff origin/main...HEAD',
  'git diff --stat HEAD~2 -- packages/rules',
  'git log --oneline -5',
  'git show HEAD:apps/web/src/main.ts',
  'git status',
  'git grep -n evolve -- packages',
])('reviewer may run %s', (command) => {
  expect(run('reviewer', 'Bash', { command })).toBe(0);
});

it.each([
  'echo x > apps/web/src/main.ts',
  'sed -i "" s/a/b/ apps/web/src/main.ts',
  'git checkout -- .',
  'git commit -am x',
  'git diff > out.txt',
  'git diff --output=apps/web/src/main.ts',
  'git diff "--out"put=apps/web/src/main.ts',
  'git status && rm -rf apps',
  'git status\nrm -rf apps',
  'git log $(touch x)',
  'git -c core.pager=touch log',
  'git difftool',
  'git grep -Otouch x',
  'git grep -nOtouch x',
  'git grep --open-files-in-pager=touch x',
  '',
])('reviewer may not run %j', (command) => {
  expect(run('reviewer', 'Bash', { command })).toBe(2);
});

it.each([undefined, 'bug-hunter'])('leaves %s alone', (agent) => {
  expect(run(agent, 'Bash', { command: 'echo x > y' })).toBe(0);
  expect(run(agent, 'Write', { file_path: '/repo/apps/web/src/main.ts' })).toBe(0);
});
