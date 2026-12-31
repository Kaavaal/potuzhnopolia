import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { SEED, server, shellSuite, started } from './list.js';

// A port nobody holds: other worktrees run their own servers.
function freePort() {
  return new Promise<number>((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

shellSuite('the local engine of Durable Objects', async (data) => {
  // wrangler wants the folder of the built page, built or not.
  mkdirSync(join(server, '../web/dist'), { recursive: true });
  const port = await freePort();
  const { kill } = await started(
    [
      'node_modules/wrangler/bin/wrangler.js',
      'dev',
      ...['--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'],
      ...['--persist-to', data, '--var', `CHANCE_SEED:${SEED}`],
    ],
    { X_LOCAL_EXPLORER: 'false' },
    /Ready on/,
  );
  return { url: `http://127.0.0.1:${port}`, kill };
});
