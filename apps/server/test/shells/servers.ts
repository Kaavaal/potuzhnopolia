// How a test starts each shell.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Running, SEED, server, started } from './list.js';

// `entry`: another Worker than the published one, and more options of wrangler.
export async function startWorker(data: string, ...entry: string[]): Promise<Running> {
  // wrangler wants the folder of the built page, built or not.
  mkdirSync(join(server, '../web/dist'), { recursive: true });
  // Port 0: other copies of the repository run their own servers.
  const { line, pid, kill } = await started(
    [
      'node_modules/wrangler/bin/wrangler.js',
      'dev',
      ...entry,
      ...['--ip', '127.0.0.1', '--port', '0', '--inspector-port', '0'],
      ...['--persist-to', data, '--var', `CHANCE_SEED:${SEED}`],
    ],
    { X_LOCAL_EXPLORER: 'false' },
    /Ready on (http:\/\/127\.0\.0\.1:\d+)/,
  );
  return { url: line[1] as string, pid, kill };
}

export async function startSpare(
  data: string,
  home = server,
  entry = 'src/shell/node.ts',
  env: Record<string, string> = {},
): Promise<Running> {
  const { line, pid, kill } = await started(
    ['--import', join(home, 'ts-hooks.js'), join(home, entry)],
    { PORT: '0', DATA_DIR: data, CHANCE_SEED: SEED, ...env },
    /listening on (http:\S+)/,
  );
  return { url: line[1] as string, pid, kill };
}
