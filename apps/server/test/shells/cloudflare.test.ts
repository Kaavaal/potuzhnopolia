import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { alarmSuite, SEED, server, shellSuite, started } from './list.js';

// `entry`: another Worker than the published one.
const start = async (data: string, ...entry: string[]) => {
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
};

shellSuite('the local engine of Durable Objects', (data) => start(data));
alarmSuite(
  'the local engine of Durable Objects',
  (data) => start(data, 'test/shells/shortWorker.ts'),
  async ({ url }, _, gameId, people) => {
    const response = await fetch(`${url}/api/begin`, { method: 'POST', body: JSON.stringify({ gameId, people }) });
    expect(response.status).toBe(200);
  },
);
