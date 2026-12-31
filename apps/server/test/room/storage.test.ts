import { describe, expect, it } from 'vitest';
import { batches, view } from '../helpers/client.js';
import { makeTestRoom } from '../helpers/room.js';

const tables = (t: ReturnType<typeof makeTestRoom>) =>
  t.db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => row.name);

describe.each([
  ['one room', false],
  ['a room built anew for every message', true],
])('%s', (_, rebuild) => {
  it('writes nothing for a room nobody created', async () => {
    const t = makeTestRoom({ rebuild });
    const socket = await t.hello('x'.repeat(43));
    await t.say(socket, { type: 'act', version: 0, action: { type: 'roll' } });
    t.drop(socket);
    expect(t.room.takeSeat()).toBe('not_found');
    expect(t.room.exists()).toBe(false);
    t.room.health();
    expect(tables(t)).toEqual([]);
  });

  it('applies each schema step once', async () => {
    const t = makeTestRoom({ rebuild });
    await t.create();
    expect(t.room.exists()).toBe(true);
    expect(tables(t)).toEqual(['batches', 'room', 'schema_steps', 'seats']);
    expect(t.db.prepare('SELECT step FROM schema_steps').all()).toEqual([{ step: 0 }]);
  });

  // Written, then sent: a batch that was not stored reaches nobody.
  it.each(['BEFORE INSERT ON batches', 'BEFORE UPDATE ON room'])(
    'sends nothing and changes nothing when the write fails %s',
    async (when) => {
      const t = makeTestRoom({ rebuild });
      const { playerToken } = await t.create();
      const mine = await t.hello(playerToken);
      t.db.exec(`CREATE TRIGGER full ${when} BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
      const before = t.stored();
      await expect(t.say(mine, { type: 'act', version: 0, action: { type: 'roll' } })).rejects.toThrow('disk full');
      expect(batches(mine.received)).toEqual([]);
      expect(t.stored()).toEqual(before);
      expect(t.db.prepare('SELECT COUNT(*) AS n FROM batches').get()).toEqual({ n: 0 });
      t.db.exec('DROP TRIGGER full');
      await t.say(mine, { type: 'act', version: 0, action: { type: 'roll' } });
      expect(view(mine.received).state).toEqual(t.state());
    },
  );

  it('sets its alarm again from the stored deadline', async () => {
    const t = makeTestRoom({ rebuild: true });
    await t.create();
    t.room.exists();
    expect(t.alarms).toEqual([]);
    t.db.exec('UPDATE room SET deadline_at = 1234');
    t.room.exists();
    expect(t.alarms).toEqual([1234]);
  });
});
