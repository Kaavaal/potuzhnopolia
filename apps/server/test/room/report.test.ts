// What a room tells the shared counter, and when (docs/data-model.md, "The counter").
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { REPORT_SECONDS } from '../../src/room/deadline.js';
import type { Report } from '../../src/room/ports.js';
import { batches, view } from '../helpers/client.js';
import { GAME_ID, makeTestRoom, type TestSocket } from '../helpers/room.js';

const HOUR = 3_600_000;
const roll = { type: 'roll' } as const;
type Room = ReturnType<typeof makeTestRoom>;

// Started and finished games of all kinds, as /metrics shows them.
function shown(t: Room) {
  const lines = t.counter.metrics(t.clock.time).split('\n');
  const count = (state: string) =>
    lines
      .filter((line) => line.startsWith('game_games') && line.includes(`state="${state}"`))
      .reduce((sum, line) => sum + Number(line.split(' ')[1]), 0);
  return [count('started'), count('finished')];
}

describe.each([
  ['one room', false],
  ['a room built anew for every message', true],
])('%s (AC-38)', (_, rebuild) => {
  // A game of one person, or of two who have both come.
  async function begun(mode: 'long' | 'short' = 'short', friends = false) {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create({ mode, friends });
    const people: TestSocket[] = [];
    if (friends) {
      const friend = await t.sit('Оля', 'mug');
      people.push(await t.hello(playerToken), await t.hello(friend.playerToken));
      await t.say(people[0] as TestSocket, { type: 'start' });
    } else people.push(await t.hello(playerToken));
    return { t, people, one: people[0] as TestSocket };
  }

  it.each([
    ['long', false],
    ['long', true],
    ['short', false],
    ['short', true],
  ] as const)('reports a %s game, with friends: %s, at its first action and at its end', async (mode, friends) => {
    const { t, people, one } = await begun(mode, friends);
    const reports: Report[] = [];
    t.count = (owed) => {
      reports.push(owed);
      t.counter.add(owed);
    };
    const startedAt = new Date(t.clock.time).toISOString();
    expect(shown(t)).toEqual([0, 0]);
    t.clock.time += 1000;
    await t.say(one, { type: 'act', version: 0, action: roll });
    expect(shown(t)).toEqual([1, 0]);
    t.clock.time += 599_000;
    await t.play(people);
    const finishedAt = new Date(t.clock.time).toISOString();
    const report = { gameId: GAME_ID, mode, people: friends ? 2 : 1, startedAt };
    expect(reports).toEqual([
      { ...report, finishedAt: null },
      { ...report, finishedAt },
    ]);
    t.pass(HOUR);
    const labels = `mode="${mode}",friends="${friends ? 'yes' : 'no'}"`;
    const text = t.counter.metrics(t.clock.time);
    expect(text).toContain(`game_games{${labels},state="started"} 1\ngame_games{${labels},state="finished"} 1`);
    expect(text).toContain(`game_completion_ratio{${labels}} 1\n`);
    expect(text).toContain(`game_length_median_seconds{${labels}} 600\n`);
    expect(text).not.toMatch(/Магнат|Оля|varenyk|mug|11111111/);
  });

  it('does not count a table that only gathers, nor one where only the stand-in has played', async () => {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create({ friends: true });
    const friend = await t.sit('Оля', 'mug');
    const one = await t.hello(playerToken);
    const two = await t.hello(friend.playerToken);
    t.pass(HOUR);
    expect([t.room.owed(), shown(t)]).toEqual([null, [0, 0]]);
    await t.say(one, { type: 'start' });
    t.pass(50_000);
    expect(batches(two.received).length).toBeGreaterThan(0);
    expect([t.room.owed(), shown(t)]).toEqual([null, [0, 0]]);
    // An action that is refused is none.
    await t.say(two, { type: 'act', version: 0, action: roll });
    expect(shown(t)).toEqual([0, 0]);
    const { version } = view(two.received);
    await t.say(two, { type: 'act', version, action: roll });
    expect(shown(t)).toEqual([1, 0]);
  });

  it('plays on while the counter throws, and sends the report again until it arrives', async () => {
    const { t, one } = await begun();
    const add = t.count;
    let tries = 0;
    t.count = () => {
      tries++;
      throw new Error('the counter is away');
    };
    await t.play([one]);
    expect(t.stored().status).toBe('finished');
    t.drop(one);
    const before = tries;
    t.pass(3 * REPORT_SECONDS * 1000);
    expect(tries).toBe(before + 3);
    expect(shown(t)).toEqual([0, 0]);
    t.count = add;
    t.pass(REPORT_SECONDS * 1000);
    expect(shown(t)).toEqual([1, 1]);
    expect(t.room.owed()).toBeNull();
    // It rings once more, finds nothing and is not set again.
    t.pass(REPORT_SECONDS * 1000);
    expect([t.alarms.at(-1), tries]).toEqual([null, before + 3]);
  });

  it.each(['the start', 'the end'])('reports %s after a crash, when nobody comes back', async (moment) => {
    const { t, one } = await begun();
    if (moment === 'the end') await t.say(one, { type: 'act', version: 0, action: roll });
    t.crashes = true;
    if (moment === 'the end') await t.play([one]);
    else await t.say(one, { type: 'act', version: 0, action: roll });
    const counted = moment === 'the end' ? [1, 1] : [1, 0];
    expect(shown(t)).not.toEqual(counted);
    t.restart();
    t.crashes = false;
    t.pass(REPORT_SECONDS * 1000);
    expect(shown(t)).toEqual(counted);
    expect(t.room.owed()).toBeNull();
  });

  it('keeps the time of the alarm when it is built again while a report is owed', async () => {
    const { t, one } = await begun();
    t.crashes = true;
    await t.say(one, { type: 'act', version: 0, action: roll });
    const due = t.clock.time + REPORT_SECONDS * 1000;
    expect(t.alarms.at(-1)).toBe(due);
    for (const time of [due - 1000, due]) {
      t.clock.time = time;
      t.restart();
      expect(t.room.owed()).not.toBeNull();
      expect(t.alarms.at(-1)).toBe(due);
    }
  });

  it('counts once a report whose answer was lost', async () => {
    const { t, one } = await begun();
    t.count = (owed) => {
      t.counter.add(owed);
      throw new Error('the line broke');
    };
    await t.play([one]);
    t.pass(REPORT_SECONDS * 1000);
    expect(shown(t)).toEqual([1, 1]);
    expect(t.room.owed()).not.toBeNull();
  });

  it('does not let a late answer about the start hide the end', async () => {
    const { t, one } = await begun();
    t.crashes = true;
    await t.say(one, { type: 'act', version: 0, action: roll });
    const start = t.room.owed() as Report;
    await t.play([one]);
    t.room.counted(start);
    const end = t.room.owed() as Report;
    expect([start.finishedAt, end.finishedAt]).toEqual([null, expect.any(String)]);
    t.room.counted(end);
    t.room.counted(start);
    expect(t.room.owed()).toBeNull();
  });

  it('rings for the deadline in time while a report is owed', async () => {
    const { t, people, one } = await begun('long', true);
    t.crashes = true;
    await t.say(one, { type: 'act', version: 0, action: roll });
    const until = t.db.prepare('SELECT deadline_at FROM room').get()?.deadline_at as number;
    expect(until - t.clock.time).toBeLessThan(REPORT_SECONDS * 1000);
    expect(t.alarms.at(-1)).toBe(until);
    // Alone at the table there is no deadline, and the report is still owed.
    t.drop(people[1] as TestSocket);
    expect(t.alarms.at(-1)).toBe(t.clock.time + REPORT_SECONDS * 1000);
  });

  it('counts a game that everybody lost as played to a winner', async () => {
    const { t, one } = await begun();
    const state = t.state();
    const seat = state.seats.findIndex((each) => each.kind === 'human');
    Object.assign(state.seats[seat] as object, { cash: 0, position: 0 });
    // The bots own all there is to land on, and the person has nothing to sell.
    state.deeds = {};
    for (let space = 1; space < 40; space++) state.deeds[space] = { owner: 1, floors: 0 };
    t.db.prepare('UPDATE room SET state = ?').run(JSON.stringify(state));
    const mine = await t.hello(null);
    await t.say(one, { type: 'act', version: 0, action: roll });
    const events = batches(mine.received).flatMap((batch) => batch.events);
    expect(events.some((event) => event.type === 'wentBankrupt' && event.seat === seat)).toBe(true);
    expect(t.stored().status).toBe('finished');
    expect(shown(t)).toEqual([1, 1]);
  });

  // The file was written by the code before the counter, with the first schema step alone.
  it('opens a stored room of the older version, counts its game and plays it on', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(readFileSync(new URL('../fixtures/room-step-0.sql', import.meta.url), 'utf8'));
    const rows = () => db.prepare('SELECT version, state, status, deadline_at, started_at FROM room').get();
    const before = [rows(), db.prepare('SELECT * FROM seats').all(), db.prepare('SELECT * FROM batches').all()];
    expect(db.prepare('SELECT step FROM schema_steps').all()).toEqual([{ step: 0 }]);
    const t = makeTestRoom({ rebuild, db });
    expect(db.prepare('SELECT step FROM schema_steps').all()).toEqual([{ step: 0 }, { step: 1 }]);
    expect([rows(), db.prepare('SELECT * FROM seats').all(), db.prepare('SELECT * FROM batches').all()]).toEqual(
      before,
    );
    expect(t.room.owed()).toMatchObject({ gameId: GAME_ID, people: 1, finishedAt: null });
    const mine = await t.hello('a'.repeat(43));
    expect(view(mine.received).seat).not.toBeNull();
    await t.play([mine]);
    expect(t.stored().status).toBe('finished');
    expect(shown(t)).toEqual([1, 1]);
  });
});
