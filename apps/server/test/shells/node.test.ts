import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SEED, type Start, shellSuite, started } from './list.js';

const start: Start = async (data) => {
  const { line, kill } = await started(
    ['--import', './ts-hooks.js', 'src/shell/node.ts'],
    { PORT: '0', DATA_DIR: data, CHANCE_SEED: SEED },
    /listening on (http:\S+)/,
  );
  return { url: line[1] as string, kill };
};

shellSuite('the Node spare', start);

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
