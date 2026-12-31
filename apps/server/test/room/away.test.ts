// The deadline, the stand-in and coming back, in a room (docs/protocol.md section 5).
import { actor, evolve, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { REPORT_SECONDS } from '../../src/room/deadline.js';
import { batches, choose, view } from '../helpers/client.js';
import { GAME_ID, makeTestRoom, peopleAt, rigged, type TestSocket } from '../helpers/room.js';

const DAY = 86_400_000;
const roll = { type: 'roll' } as const;
const tokens = ['a'.repeat(43), 'b'.repeat(43), 'c'.repeat(43)];
const table = (socket: TestSocket) => {
  const last = socket.received.findLast((message) => message.type === 'table');
  if (last?.type !== 'table') throw new Error('no table yet');
  return last;
};
const awayIn = (socket: TestSocket) => table(socket).seats.flatMap(({ away }, seat) => (away ? [seat] : []));
const refusals = (socket: TestSocket) =>
  socket.received.flatMap((message) => (message.type === 'refused' ? [message.code] : []));

// What the bank gave out in these events; between two seats money only changes hands.
function fromBank(events: readonly GameEvent[]) {
  let sum = 0;
  for (const event of events) {
    if (event.type === 'salaryPaid' || event.type === 'cardCollected') sum += event.amount;
    else if (event.type === 'floorSold' || event.type === 'deedSold') sum += event.amount;
    else if (event.type === 'taxPaid' || event.type === 'cardPaid' || event.type === 'finePaid') sum -= event.amount;
    else if (event.type === 'auctionWon') sum -= event.amount;
    else if (event.type === 'deedBought') sum -= event.price;
    else if (event.type === 'floorBuilt') sum -= event.cost;
  }
  return sum;
}
const cashOf = (state: GameState) => state.seats.reduce((sum, seat) => sum + seat.cash, 0);

describe.each([
  ['one room', false],
  ['a room built anew for every message', true],
])('%s', (_, rebuild) => {
  // People in these seats, bots in the rest. Seat 0 begins.
  async function seated(seats: readonly SeatId[] = [0, 2]) {
    const { source, rig } = rigged([1, 2]);
    const t = makeTestRoom({ rebuild, source });
    t.room.begin(GAME_ID, 'long', await peopleAt(seats, tokens));
    const first = t.state();
    const deadline = () => t.db.prepare('SELECT deadline_at FROM room').get()?.deadline_at;
    const act = async (socket: TestSocket) => {
      const { state, version } = view(socket.received);
      await t.say(socket, { type: 'act', version, action: choose(state) });
      if (view(socket.received).version === version) throw new Error('the action was refused');
    };
    // Everything that happened, folded: the state of the room, and not a coin more or less.
    const addsUp = () => {
      const events = t.db
        .prepare('SELECT events FROM batches ORDER BY version')
        .all()
        .flatMap((row) => JSON.parse(row.events as string) as GameEvent[]);
      expect(t.stored().version).toBe(events.length);
      expect(events.reduce(evolve, first)).toEqual(t.state());
      expect(cashOf(t.state())).toBe(cashOf(first) + fromBank(events));
      for (const seat of t.state().seats) expect(seat.cash >= 0 && Number.isInteger(seat.cash)).toBe(true);
    };
    const edit = (change: (state: GameState) => void) => {
      const state = t.state();
      change(state);
      t.db.prepare('UPDATE room SET state = ?').run(JSON.stringify(state));
    };
    // Seat 2 rolls and cannot pay the rent of the bot in seat 1.
    const ruin = async (socket: TestSocket) => {
      edit((state) => {
        Object.assign(state, { turn: 2, phase: 'roll', trade: null, auction: null });
        Object.assign(state.seats[2] as object, { cash: 0, position: 0, inJail: false });
        state.deeds = { 3: { owner: 1, floors: 0 } };
      });
      rig();
      await t.say(socket, { type: 'act', version: t.stored().version, action: roll });
      const events = batches(socket.received).at(-1)?.events;
      expect(events).toContainEqual({ type: 'wentBankrupt', seat: 2, creditor: 1, place: 4 });
    };
    return { t, deadline, act, addsUp, edit, ruin };
  }

  it('gives 45 s, 8 more for a bot before it, and says so to everybody (AC-52)', async () => {
    const { t, deadline, act } = await seated();
    const one = await t.hello(tokens[0]);
    expect(table(one).deadline).toBeNull();
    const two = await t.hello(tokens[1]);
    for (const each of [one, two]) expect(table(each).deadline).toEqual({ seat: 0, leftMs: 45_000 });
    t.pass(10_000);
    const viewer = await t.hello();
    expect(table(viewer).deadline).toEqual({ seat: 0, leftMs: 35_000 });
    // Each decision has a time of its own: buying is another one than the throw.
    let turns = 0;
    while (actor(view(one.received).state) === 0) {
      await act(one);
      turns =
        batches(one.received)
          .at(-1)
          ?.events.filter((event) => event.type === 'turnStarted').length ?? 0;
    }
    // The bot in seat 1 has played, and seat 2 begins.
    expect(turns).toBe(2);
    expect(table(viewer).deadline).toEqual({ seat: 2, leftMs: 53_000 });
    expect([deadline(), t.alarms.at(-1)]).toEqual([t.clock.time + 53_000, t.clock.time + 53_000]);
  });

  it('gives 20 s for a bid (AC-52)', async () => {
    const { t } = await seated();
    const auction = { space: 1, price: 0, leader: null, seat: 0, in: [0, 1, 2, 3] };
    const state = { ...t.state(), phase: 'auction', auction };
    t.db.prepare('UPDATE room SET state = ?').run(JSON.stringify(state));
    await t.hello(tokens[1]);
    expect(table(await t.hello(tokens[0])).deadline).toEqual({ seat: 0, leftMs: 20_000 });
  });

  it('lets the stand-in decide when the time is up, and at once from then on (AC-52)', async () => {
    const { t, deadline, act, addsUp } = await seated();
    const one = await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    t.pass(44_999);
    expect([t.stored().version, awayIn(two)]).toEqual([0, []]);
    t.pass(1);
    const [batch] = batches(two.received);
    expect(batch?.events[0]).toMatchObject({ type: 'rolled', seat: 0 });
    expect(batches(one.received)).toEqual([batch]);
    expect([awayIn(one), awayIn(two)]).toEqual([[0], [0]]);
    expect(two.received.at(-1)?.type).toBe('table');
    // One person is left who answers: nobody is hurried.
    expect(actor(t.state())).toBe(2);
    expect([deadline(), table(two).deadline]).toEqual([null, null]);
    // Round after round goes by without a wait for seat 0, and the table stays as it is.
    const told = two.received.filter((message) => message.type === 'table').length;
    const waited = t.clock.time;
    await t.play([two], (state) => state.round > 5);
    await act(two);
    expect(t.clock.time).toBe(waited);
    expect(two.received.filter((message) => message.type === 'table')).toHaveLength(told);
    // The last one was set for the report of the start, and finds nothing to do.
    expect(t.alarms.at(-1)).toBe(waited + REPORT_SECONDS * 1000);
    const { version } = t.stored();
    t.pass(DAY);
    expect([t.stored().version, t.alarms.at(-1)]).toEqual([version, null]);
    addsUp();
  });

  it.each([
    ['back', (t: ReturnType<typeof makeTestRoom>, socket: TestSocket) => t.say(socket, { type: 'back' })],
    ['a new hello', (t: ReturnType<typeof makeTestRoom>) => t.hello(tokens[0])],
  ])('gives the seat back from its next decision with %s (AC-52)', async (_, comeBack) => {
    const { t, deadline, act } = await seated();
    const one = await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    t.pass(45_000);
    const { version } = t.stored();
    await comeBack(t, one);
    expect(t.stored().version).toBe(version);
    expect([awayIn(one), awayIn(two)]).toEqual([[], []]);
    // Now seat 2 is not alone, and has its whole time.
    expect(table(two).deadline).toEqual({ seat: 2, leftMs: 45_000 });
    while (actor(t.state()) === 2) await act(two);
    expect(actor(t.state())).toBe(0);
    expect(table(two).deadline?.seat).toBe(0);
    expect(deadline()).toBe(t.clock.time + (table(one).deadline?.leftMs ?? 0));
    await act(one);
    expect(refusals(one)).toEqual([]);
    // Who is not away has nothing to come back from.
    await t.say(one, { type: 'back' });
    expect(refusals(one)).toEqual(['conflict']);
  });

  it('changes nothing twice when the alarm rings early, twice or late', async () => {
    const { t, deadline, act } = await seated([0, 1, 2]);
    const [one, two] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    await t.hello(tokens[2]);
    t.clock.time += 44_999;
    // The alarm that rings has gone, so it is set again.
    t.alarms.push(null);
    t.room.alarm();
    expect(t.stored().version).toBe(0);
    expect(t.alarms.at(-1)).toBe(deadline());
    // Late, after a sleep.
    t.clock.time += DAY;
    t.room.alarm();
    const after = [t.stored(), deadline(), two.received.length];
    expect(awayIn(two)).toEqual([0]);
    expect(actor(t.state())).toBe(1);
    t.room.alarm();
    expect([t.stored(), deadline(), two.received.length]).toEqual(after);
    // The next one still has all the time there is.
    expect(table(two).deadline).toEqual({ seat: 1, leftMs: 45_000 });
    await act(two);
    expect(awayIn(one)).toEqual([0]);
  });

  it.each([
    ['the action first', true],
    ['the alarm first', false],
  ])('takes one of the action and the alarm of the same moment: %s', async (_, actionFirst) => {
    const { t, addsUp } = await seated();
    const [one, two] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    t.clock.time += 45_000;
    const act = () => t.say(one, { type: 'act', version: 0, action: roll });
    if (actionFirst) await act();
    t.room.alarm();
    if (!actionFirst) await act();
    expect(batches(two.received)).toHaveLength(1);
    expect(refusals(one)).toEqual(actionFirst ? [] : ['conflict']);
    expect(awayIn(two)).toEqual(actionFirst ? [] : [0]);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM batches').get()).toEqual({ n: 1 });
    addsUp();
  });

  it('never hurries a person who plays alone, however long the room sleeps (AC-53)', async () => {
    const { t, deadline } = await seated([0]);
    const [mine, viewer] = [await t.hello(tokens[0]), await t.hello()];
    for (let round = 2; round < 6; round++) {
      await t.play([mine], (state) => state.round >= round);
      const { version } = t.stored();
      t.pass(400 * DAY);
      t.room.alarm();
      expect([t.stored().version, deadline()]).toEqual([version, null]);
    }
    // Only that for the report of the start, which rang once.
    expect(t.alarms).toEqual([expect.any(Number), null]);
    // The table has not changed, so nobody is told.
    expect(viewer.received.filter((message) => message.type === 'table')).toHaveLength(1);
    t.drop(mine);
    t.pass(DAY);
    expect(table(await t.hello(tokens[0])).deadline).toBeNull();
    expect(t.alarms).toHaveLength(2);
  });

  it('drops the deadline when nobody else is present, and sets it anew in full (AC-53)', async () => {
    const { t, deadline } = await seated();
    const one = await t.hello(tokens[0]);
    let two = await t.hello(tokens[1]);
    t.pass(30_000);
    // The line of the one who must decide changes nothing, and neither does a second tab.
    const tab = await t.hello(tokens[0]);
    t.drop(tab);
    expect(table(two).deadline).toEqual({ seat: 0, leftMs: 45_000 });
    expect(deadline()).toBe(t.clock.time + 15_000);
    t.drop(two);
    expect([deadline(), table(one).deadline, t.alarms.at(-1)]).toEqual([null, null, null]);
    t.pass(DAY);
    expect(t.stored().version).toBe(0);
    two = await t.hello(tokens[1]);
    expect([table(one).deadline, table(two).deadline]).toEqual(Array(2).fill({ seat: 0, leftMs: 45_000 }));
    t.drop(one);
    expect(table(two)).toMatchObject({ deadline: { seat: 0, leftMs: 45_000 } });
    expect(table(two).seats[0]).toEqual({ online: false, away: false });
  });

  it('leaves the game where it stands, and the first who comes back goes on (AC-53)', async () => {
    const { t, deadline, act } = await seated();
    const one = await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    t.pass(45_000);
    t.drop(one);
    // Seat 2 ends its turn: seat 0 is played for at once, until seat 2 decides again.
    while (view(two.received).state.round === 1) await act(two);
    expect(actor(t.state())).toBe(2);
    // Now nobody is left who answers.
    t.drop(two);
    t.pass(DAY);
    const { version } = t.stored();
    // Seat 0 is away no more, and waits for seat 2, which is not away, only not here.
    const again = await t.hello(tokens[0]);
    expect([t.stored().version, awayIn(again)]).toEqual([version, []]);
    expect(table(again).deadline).toEqual({ seat: 2, leftMs: 45_000 });
    t.pass(45_000);
    expect(awayIn(again)).toEqual([2]);
    expect(actor(t.state())).toBe(0);
    expect(deadline()).toBeNull();
  });

  it('waits for the last person still in the game while a bankrupt one watches (AC-53)', async () => {
    const { t, deadline, act, edit } = await seated();
    edit((state) => Object.assign(state.seats[2] as object, { bankrupt: true, place: 4 }));
    const one = await t.hello(tokens[0]);
    let watcher = await t.hello(tokens[1]);
    const waiting = () => {
      expect([deadline(), table(watcher).deadline]).toEqual([null, null]);
      t.pass(DAY);
      expect([t.stored().version, awayIn(watcher)]).toEqual([0, []]);
      expect(table(watcher).seats[2]).toEqual({ online: true, away: false });
    };
    waiting();
    t.drop(one);
    waiting();
    t.drop(watcher);
    watcher = await t.hello(tokens[1]);
    waiting();
    const again = await t.hello(tokens[0]);
    await act(again);
    expect(batches(watcher.received)).toEqual(batches(again.received));
    expect(batches(watcher.received)).toHaveLength(1);
  });

  it('drops a deadline when the only other person is bankrupt by the time it rings (AC-53)', async () => {
    const { t, deadline, edit } = await seated();
    await t.hello(tokens[0]);
    const watcher = await t.hello(tokens[1]);
    expect(deadline()).toBe(t.clock.time + 45_000);
    edit((state) => Object.assign(state.seats[2] as object, { bankrupt: true, place: 4 }));
    t.pass(45_000);
    expect([t.stored().version, deadline(), awayIn(watcher)]).toEqual([0, null, []]);
  });

  it('stops for the one who is away when the other goes bankrupt (AC-52, AC-53)', async () => {
    const { t, deadline, act, ruin } = await seated();
    const one = await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    t.pass(45_000);
    expect(awayIn(two)).toEqual([0]);
    await ruin(two);
    const { version } = t.stored();
    expect([t.stored().status, actor(t.state()), deadline()]).toEqual(['active', 0, null]);
    expect(table(two).seats[2]).toEqual({ online: true, away: false });
    // The watcher reloads the page: still nobody plays for seat 0.
    t.drop(two);
    const watcher = await t.hello(tokens[1]);
    t.pass(DAY);
    expect([t.stored().version, awayIn(watcher)]).toEqual([version, [0]]);
    await t.say(one, { type: 'back' });
    expect([t.stored().version, awayIn(watcher), deadline()]).toEqual([version, [], null]);
    await act(await t.hello(tokens[0]));
    expect(batches(watcher.received)).toHaveLength(1);
  });

  it('stops when everybody still in the game is away, and goes on with the first of them (AC-53)', async () => {
    const { t, deadline, act, ruin } = await seated([0, 2, 3]);
    await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    await t.hello(tokens[2]);
    t.pass(45_000);
    while (actor(t.state()) === 2) await act(two);
    expect(actor(t.state())).toBe(3);
    t.pass(70_000);
    expect(awayIn(two)).toEqual([0, 3]);
    await ruin(two);
    const { version } = t.stored();
    t.pass(DAY);
    expect(t.stored()).toMatchObject({ version, status: 'active' });
    expect([actor(t.state()), deadline(), awayIn(two)]).toEqual([3, null, [0, 3]]);
    const three = await t.hello(tokens[2]);
    expect([t.stored().version, awayIn(two), deadline()]).toEqual([version, [0], null]);
    // Seat 0 is played for again: seat 3 is there to see it.
    const waited = t.clock.time;
    const { round } = t.state();
    await t.play([three], (state) => state.round > round + 1);
    expect([t.stored().status, t.clock.time]).toEqual(['active', waited]);
  });

  it('gives the seat back with an accepted action, not with a refused one (AC-52)', async () => {
    const { t, deadline, act, ruin } = await seated([0, 2, 3]);
    const one = await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    const three = await t.hello(tokens[2]);
    t.pass(45_000);
    while (actor(t.state()) === 2) await act(two);
    t.pass(70_000);
    t.drop(one);
    await ruin(two);
    expect([actor(t.state()), awayIn(two)]).toEqual([3, [0, 3]]);

    const before = [t.stored(), deadline(), two.received.length];
    const version = Number(t.stored().version);
    await t.say(three, { type: 'act', version: version - 1, action: roll });
    await t.say(three, { type: 'act', version, action: { type: 'bid' } });
    expect(refusals(three)).toEqual(['conflict', 'conflict']);
    expect([t.stored(), deadline(), two.received.length]).toEqual(before);
    expect(t.db.prepare('SELECT seat FROM seats WHERE away = 1 ORDER BY seat').all()).toEqual([
      { seat: 0 },
      { seat: 3 },
    ]);

    await t.say(three, { type: 'act', version, action: choose(t.state()) });
    expect([awayIn(two), awayIn(three)]).toEqual([[0], [0]]);
    // Seat 0 is played for again, round after round, and nobody has said `back`.
    const waited = t.clock.time;
    const { round } = t.state();
    while (t.state().round < round + 2) {
      expect(actor(t.state())).toBe(3);
      await t.say(three, { type: 'act', version: t.stored().version, action: choose(t.state()) });
    }
    expect([t.stored().status, t.clock.time, refusals(three).length]).toEqual(['active', waited, 2]);
  });

  it('hurries an absent person again once the one who was away has acted (AC-52)', async () => {
    const { t, deadline, act, ruin } = await seated([0, 2, 3]);
    const one = await t.hello(tokens[0]);
    const two = await t.hello(tokens[1]);
    const three = await t.hello(tokens[2]);
    while (actor(t.state()) === 0) await act(one);
    while (actor(t.state()) === 2) await act(two);
    t.pass(70_000);
    expect([actor(t.state()), awayIn(two)]).toEqual([0, [3]]);
    t.drop(one);
    await ruin(two);
    expect([actor(t.state()), awayIn(two), deadline()]).toEqual([3, [3], null]);

    while (actor(t.state()) === 3) {
      await t.say(three, { type: 'act', version: t.stored().version, action: choose(t.state()) });
    }
    expect(refusals(three)).toEqual([]);
    expect(awayIn(two)).toEqual([]);
    expect(table(three).deadline).toEqual({ seat: 0, leftMs: 45_000 });
    expect(deadline()).toBe(t.clock.time + 45_000);
    t.pass(45_000);
    expect(awayIn(three)).toEqual([0]);
  });

  it('plays for the one who is away as soon as another comes back', async () => {
    const { t } = await seated();
    const one = await t.hello(tokens[0]);
    // No game stops here by itself: whoever is away has been played for while the last person was present.
    t.db.exec('UPDATE seats SET away = 1 WHERE seat = 0');
    const two = await t.hello(tokens[1], 0);
    const [batch] = batches(two.received);
    expect(batch?.events[0]).toMatchObject({ type: 'rolled', seat: 0 });
    // The missed batches, then the table.
    expect(two.received.map((message) => message.type)).toEqual(['events', 'table']);
    expect(batches(one.received)).toEqual([batch]);
    expect(view(one.received).state).toEqual(t.state());
    expect(actor(t.state())).toBe(2);
    expect([awayIn(one), awayIn(two)]).toEqual([[0], [0]]);
  });

  it('forgets a deadline a restart has left behind, and waits anew', async () => {
    const { t, deadline } = await seated();
    await t.hello(tokens[0]);
    await t.hello(tokens[1]);
    t.restart();
    // The alarm rings in a room where nobody is.
    t.pass(DAY);
    expect([t.stored().version, deadline()]).toEqual([0, null]);
    const two = await t.hello(tokens[1]);
    expect(table(two).deadline).toEqual({ seat: 0, leftMs: 45_000 });
    // The same when somebody is back before it rings.
    t.restart();
    t.clock.time += DAY;
    expect(table(await t.hello(tokens[1])).deadline).toEqual({ seat: 0, leftMs: 45_000 });
    expect(t.alarms.at(-1)).toBe(deadline());
  });

  it('writes nothing when nothing changes, and tells nobody', async () => {
    const { t } = await seated();
    const [one, two] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    const written = () => t.db.prepare('SELECT total_changes() AS n').get()?.n;
    const before = written();
    const heard = two.received.length;
    const tab = await t.hello(tokens[0]);
    t.drop(tab);
    t.drop(await t.hello());
    await t.say(one, { type: 'back' });
    await t.say(two, { type: 'act', version: 0, action: roll });
    t.room.alarm();
    expect(written()).toBe(before);
    expect(two.received.slice(heard).map((message) => message.type)).toEqual(['refused']);
    // An action with its deadline: the row of the game and the batch. The alarm is a third one on the host.
    // After the first one the room also notes that the counter has it.
    await t.say(one, { type: 'act', version: 0, action: roll });
    expect(written()).toBe(Number(before) + 3);
    const { state, version } = view(one.received);
    await t.say(actor(state) === 0 ? one : two, { type: 'act', version, action: choose(state) });
    expect(written()).toBe(Number(before) + 5);
  });

  it('keeps the seat, the deadline and the state together when the write fails', async () => {
    const { t, deadline } = await seated();
    const two = [await t.hello(tokens[0]), await t.hello(tokens[1])][1] as TestSocket;
    const before = [t.stored(), deadline(), two.received.length];
    for (const when of ['BEFORE INSERT ON batches', 'BEFORE UPDATE ON seats']) {
      t.db.exec(`CREATE TRIGGER full ${when} BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
      t.clock.time = Number(before[1]);
      expect(() => t.room.alarm()).toThrow('disk full');
      expect([t.stored(), deadline(), two.received.length]).toEqual(before);
      expect(t.db.prepare('SELECT SUM(away) AS n FROM seats').get()).toEqual({ n: 0 });
      t.db.exec('DROP TRIGGER full');
    }
    t.room.alarm();
    expect(awayIn(two)).toEqual([0]);
  });

  it('plays to the end when one of two closes the browser for good', async () => {
    const { t, addsUp } = await seated();
    const [one, two] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    await t.play([one, two], (state) => state.round > 3);
    t.drop(one);
    await t.play([two]);
    expect(t.stored().status).toBe('finished');
    expect(view(two.received).state).toEqual(t.state());
    addsUp();
    // Nobody is played for any more: the one who comes to see the result finds the seat their own.
    expect([awayIn(two), table(two).deadline]).toEqual([[], null]);
    t.pass(DAY);
    expect(t.alarms.at(-1)).toBeNull();
    const written = t.db.prepare('SELECT total_changes() AS n').get();
    expect(table(await t.hello(tokens[0])).seats[0]).toEqual({ online: true, away: false });
    expect(t.db.prepare('SELECT total_changes() AS n').get()).toEqual(written);
  });

  it('waits when both leave, and is played to the end by the one who comes back after a day', async () => {
    const { t, deadline, addsUp } = await seated();
    const [one, two] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    await t.play([one, two], (state) => state.round > 3);
    t.drop(two);
    t.drop(one);
    const { version } = t.stored();
    t.pass(DAY);
    expect([t.stored().version, deadline()]).toEqual([version, null]);
    const back = await t.hello(tokens[1], version as number);
    expect(back.received.map((message) => message.type)).toEqual(['table']);
    const seen = await t.hello(tokens[1]);
    await t.play([seen]);
    expect(t.stored().status).toBe('finished');
    expect(view(seen.received).state).toEqual(t.state());
    addsUp();
  });
});
