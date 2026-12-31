import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { PERSON } from '../helpers/room.js';
import { SEED, type Start, shellSuite, started } from './list.js';

const start: Start = async (data) => {
  const { line, pid, kill } = await started(
    ['--import', './ts-hooks.js', 'src/shell/node.ts'],
    { PORT: '0', DATA_DIR: data, CHANCE_SEED: SEED },
    /listening on (http:\S+)/,
  );
  return { url: line[1] as string, pid, kill };
};

shellSuite('the Node spare', start);

it('holds the database of a game open only while it has sockets', async () => {
  const data = mkdtempSync(join(tmpdir(), 'open-'));
  const running = await start(data);
  // The names of the files the process has open.
  const open = () => spawnSync('lsof', ['-p', String(running.pid), '-Fn'], { encoding: 'utf8' }).stdout;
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
