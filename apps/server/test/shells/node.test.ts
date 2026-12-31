import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { chances } from '../../src/room/chance.js';
import { Room } from '../../src/room/room.js';
import { nodeSql } from '../../src/shell/sqlite.js';
import { PERSON } from '../helpers/room.js';
import { alarmSuite, type Running, SEED, server, shellSuite, started } from './list.js';

const start = async (data: string, home = server, entry = 'src/shell/node.ts'): Promise<Running> => {
  const { line, pid, kill } = await started(
    ['--import', join(home, 'ts-hooks.js'), join(home, entry)],
    { PORT: '0', DATA_DIR: data, CHANCE_SEED: SEED },
    /listening on (http:\S+)/,
  );
  return { url: line[1] as string, pid, kill };
};

shellSuite('the Node spare', (data) => start(data));
alarmSuite(
  'the Node spare',
  (data) => start(data, server, 'test/shells/shortNode.ts'),
  async (_, data, gameId, people) => {
    const db = new DatabaseSync(join(data, `${gameId}.db`));
    new Room({
      sql: nodeSql(db),
      clock: { now: Date.now },
      alarm: { set() {} },
      sockets: { open: () => [] },
      chances: chances(SEED),
    }).begin(gameId, 'long', people);
    db.close();
  },
);

// The names of the files the process has open.
const opened = ({ pid }: Running) => spawnSync('lsof', ['-p', String(pid), '-Fn'], { encoding: 'utf8' }).stdout;

it('holds the database of a game open only while it has sockets', async () => {
  const data = mkdtempSync(join(tmpdir(), 'open-'));
  const running = await start(data);
  const open = () => opened(running);
  try {
    const response = await fetch(`${running.url}/api/games`, { method: 'POST', body: JSON.stringify(PERSON) });
    const { gameId } = (await response.json()) as { gameId: string };
    expect(open()).not.toContain(`${gameId}.db`);
    const socket = new WebSocket(`${running.url.replace('http', 'ws')}/api/games/${gameId}/socket`);
    await once(socket, 'open');
    expect(open()).toContain(`${gameId}.db`);
    socket.close();
    await vi.waitFor(() => expect(open()).not.toContain(`${gameId}.db`));
  } finally {
    await running.kill();
    rmSync(data, { recursive: true, force: true });
  }
}, 30_000);

it('answers 503 when the database cannot be read (AC-37)', async () => {
  const data = mkdtempSync(join(tmpdir(), 'broken-'));
  writeFileSync(join(data, 'health.db'), 'this is not a database, however long one reads it'.repeat(20));
  const running = await start(data);
  try {
    const response = await fetch(`${running.url}/health`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'unavailable', message: expect.any(String) } });
  } finally {
    await running.kill();
    rmSync(data, { recursive: true, force: true });
  }
}, 30_000);

it('outlives a bad range, a rebuilt page, a file it cannot read, an address full of dots and a cut download', async () => {
  // A copy of the server: the page beside the real one belongs to whoever built it.
  const root = mkdtempSync(join(tmpdir(), 'page-'));
  const home = join(root, 'apps/server');
  const page = join(root, 'apps/web/dist');
  for (const part of ['src', 'package.json', 'ts-hooks.js']) {
    cpSync(join(server, part), join(home, part), { recursive: true });
  }
  symlinkSync(join(server, 'node_modules'), join(home, 'node_modules'));
  mkdirSync(page, { recursive: true });
  writeFileSync(join(page, 'index.html'), 'the first page');
  writeFileSync(join(page, 'old.js'), 'old');
  writeFileSync(join(page, 'locked.js'), 'locked');
  chmodSync(join(page, 'locked.js'), 0);
  writeFileSync(join(page, 'big.js'), Buffer.alloc(20_000_000));
  const running = await start(join(root, 'data'), home);
  const get = (path: string, headers = {}) => fetch(running.url + path, { headers });
  try {
    const whole = await get('/', { range: 'bytes=5-2' });
    expect([whole.status, await whole.text()]).toEqual([200, 'the first page']);
    await get('/locked.js').catch(() => {});
    expect((await get('/health')).status).toBe(200);
    const dots = await fetch(`${running.url}/${'aaa.'.repeat(30)}a!`, { signal: AbortSignal.timeout(5_000) });
    expect([dots.status, await dots.text()]).toEqual([200, 'the first page']);

    expect((await (await get('/big.js')).arrayBuffer()).byteLength).toBe(20_000_000);
    const { hostname, port } = new URL(running.url);
    const line = connect(Number(port), hostname);
    // The second answer waits in the queue behind the first.
    line.write('GET /big.js HTTP/1.1\r\nHost: game\r\n\r\n'.repeat(2));
    await once(line, 'readable');
    await vi.waitFor(() => expect(opened(running).match(/big\.js/g)).toHaveLength(2));
    line.destroy();
    await vi.waitFor(() => expect(opened(running)).not.toContain('big.js'));

    rmSync(join(page, 'old.js'));
    writeFileSync(join(page, 'index.html'), 'the page after a rebuild');
    writeFileSync(join(page, 'new.js'), 'new');
    expect((await get('/old.js')).status).toBe(404);
    expect(await (await get('/new.js')).text()).toBe('new');
    expect(await (await get('/game/1')).text()).toBe('the page after a rebuild');

    rmSync(page, { recursive: true });
    expect((await get('/')).status).toBe(404);
    expect((await get('/health')).status).toBe(200);
  } finally {
    await running.kill();
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
