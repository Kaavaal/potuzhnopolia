// The real server of the game in a process of its own, either shell, over the built page. It can be killed and started
// again on the same address with the same data.
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const home = fileURLToPath(new URL('../../../server/', import.meta.url));

export const SHELLS = {
  'the local engine of Durable Objects': (port: number, data: string, seed: string, short: boolean) => ({
    args: [
      ...['node_modules/wrangler/bin/wrangler.js', 'dev', ...(short ? ['test/shells/shortWorker.ts'] : [])],
      ...['--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'],
      ...['--persist-to', data, '--var', `CHANCE_SEED:${seed}`],
    ],
    env: { X_LOCAL_EXPLORER: 'false' },
  }),
  'the Node spare': (port: number, data: string, seed: string, short: boolean) => ({
    args: ['--import', './ts-hooks.js', short ? 'test/shells/shortNode.ts' : 'src/shell/node.ts'],
    env: { PORT: String(port), DATA_DIR: data, CHANCE_SEED: seed },
  }),
};
export type Shell = keyof typeof SHELLS;

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as { port: number };
  probe.close();
  await once(probe, 'close');
  return port;
}

// `short`: a person is waited for 2 s, by the servers that the tests of the shells start too.
export async function startServer(shell: Shell, seed: string, short = false) {
  const data = mkdtempSync(join(tmpdir(), 'game-'));
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  let child: ChildProcess;

  async function start() {
    const { args, env } = SHELLS[shell](port, data, seed, short);
    // A process group of its own, so that the children of wrangler go with it.
    child = spawn(process.execPath, args, {
      cwd: home,
      env: { ...process.env, ...env },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream?.on('data', (chunk) => {
        said += chunk;
      });
    }
    for (const until = Date.now() + 30_000; ; ) {
      if (
        await fetch(`${url}/health`).then(
          (answer) => answer.ok,
          () => false,
        )
      )
        return;
      if (child.exitCode !== null || Date.now() > until) throw new Error(`the server did not start:\n${said}`);
      await new Promise((again) => setTimeout(again, 100));
    }
  }

  async function kill() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const gone = once(child, 'exit');
    process.kill(-(child.pid as number), 'SIGKILL');
    await gone;
  }

  await start();
  return {
    url,
    async restart(meanwhile: () => Promise<unknown> = async () => {}) {
      await kill();
      await meanwhile();
      await start();
    },
    // Alive but silent: nothing is answered any more, not even the closing of a socket.
    freeze() {
      process.kill(-(child.pid as number), 'SIGSTOP');
    },
    thaw() {
      process.kill(-(child.pid as number), 'SIGCONT');
    },
    async stop() {
      await kill();
      rmSync(data, { recursive: true, force: true });
    },
  };
}
