import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { Report } from '../../src/room/ports.js';
import { nodeSql } from '../../src/shell/sqlite.js';
import { Counter } from '../../src/stats/counter.js';

const NOW = Date.UTC(2027, 0, 1, 12);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function make() {
  const db = new DatabaseSync(':memory:');
  const counter = new Counter(nodeSql(db));
  let games = 0;
  // A game started so long ago, and finished after so many minutes or not at all.
  const game = (ago: number, minutes: number | null, other: Partial<Report> = {}): Report => ({
    gameId: `game-${games++}`,
    mode: 'long',
    people: 1,
    startedAt: new Date(NOW - ago).toISOString(),
    finishedAt: minutes === null ? null : new Date(NOW - ago + minutes * MINUTE).toISOString(),
    ...other,
  });
  const lines = (now = NOW) =>
    counter
      .metrics(now)
      .split('\n')
      .filter((line) => line && !line.startsWith('#'));
  return { db, counter, game, lines };
}

describe('the counter (AC-38)', () => {
  it('shows 0 games and neither a ratio nor a length where nobody has played', () => {
    const { counter, lines } = make();
    expect(lines()).toEqual(
      ['game_games', 'game_hour_old_games'].flatMap((name) =>
        ['long', 'short'].flatMap((mode) =>
          ['no', 'yes'].flatMap((friends) =>
            ['started', 'finished'].map((state) => `${name}{mode="${mode}",friends="${friends}",state="${state}"} 0`),
          ),
        ),
      ),
    );
    expect(counter.metrics(NOW)).toMatch(/^# HELP .*\n# TYPE game_games gauge\n[\s\S]*[^\n]\n$/);
  });

  it('keeps both modes, alone and with friends, apart', () => {
    const { counter, game, lines } = make();
    const kinds = [
      { mode: 'long', people: 1 },
      { mode: 'long', people: 2 },
      { mode: 'short', people: 1 },
      { mode: 'short', people: 4 },
    ] as const;
    // One finished game of each kind, and 0, 1, 2 and 3 that were left.
    kinds.forEach((kind, left) => {
      counter.add(game(2 * HOUR, 10 + left, kind));
      for (let i = 0; i < left; i++) counter.add(game(2 * HOUR, null, kind));
    });
    const labels = ['long",friends="no', 'long",friends="yes', 'short",friends="no', 'short",friends="yes'];
    expect(lines()).toEqual([
      ...['game_games', 'game_hour_old_games'].flatMap((name) =>
        labels.flatMap((each, left) => [
          `${name}{mode="${each}",state="started"} ${left + 1}`,
          `${name}{mode="${each}",state="finished"} 1`,
        ]),
      ),
      ...labels.map((each, left) => `game_completion_ratio{mode="${each}"} ${1 / (left + 1)}`),
      ...labels.map((each, left) => `game_length_median_seconds{mode="${each}"} ${600 + 60 * left}`),
    ]);
  });

  it('takes into the ratio only games started more than an hour ago', () => {
    const { counter, game, lines } = make();
    const ratio = (now: number) => lines(now).find((line) => line.startsWith('game_completion_ratio'));
    counter.add(game(HOUR, null));
    counter.add(game(HOUR - 1, 20));
    expect(ratio(NOW)).toBeUndefined();
    expect(ratio(NOW + 1)).toBe('game_completion_ratio{mode="long",friends="no"} 0');
    expect(ratio(NOW + 2)).toBe('game_completion_ratio{mode="long",friends="no"} 0.5');
  });

  it('gives the counts behind the ratio: 1 of 1 long and 0 of 9 short games are 10% together', () => {
    const { counter, game, lines } = make();
    counter.add(game(2 * HOUR, 20));
    for (let i = 0; i < 9; i++) counter.add(game(2 * HOUR, null, { mode: 'short' }));
    // Too young to count, finished or not.
    counter.add(game(HOUR, 20));
    counter.add(game(HOUR, null, { mode: 'short' }));
    const sum = (state: string) =>
      lines()
        .filter((line) => line.startsWith('game_hour_old_games{') && line.includes(`state="${state}"`))
        .reduce((total, line) => total + Number(line.split(' ')[1]), 0);
    expect([sum('finished'), sum('started')]).toEqual([1, 10]);
    expect(sum('finished') / sum('started')).toBe(0.1);
    expect(lines().filter((line) => line.startsWith('game_completion_ratio'))).toEqual([
      'game_completion_ratio{mode="long",friends="no"} 1',
      'game_completion_ratio{mode="short",friends="no"} 0',
    ]);
  });

  it('counts a repeated report once, and a late start does not open a finished game', () => {
    const { db, counter, game, lines } = make();
    const start = game(2 * HOUR, null);
    const end = { ...start, finishedAt: new Date(NOW - HOUR).toISOString() };
    const changes = () => db.prepare('SELECT total_changes() AS n').get()?.n;
    for (const report of [start, start, end]) counter.add(report);
    const before = [changes(), lines()];
    counter.add(start);
    counter.add({ ...end, finishedAt: new Date(NOW).toISOString() });
    expect([changes(), lines()]).toEqual(before);
    expect(changes()).toBe(2);
    expect(lines().slice(0, 2)).toEqual([
      'game_games{mode="long",friends="no",state="started"} 1',
      'game_games{mode="long",friends="no",state="finished"} 1',
    ]);
  });

  it('takes the middle length, or the mean of the two in the middle', () => {
    const { counter, game, lines } = make();
    const length = () => lines().find((line) => line.startsWith('game_length_median_seconds'));
    for (const minutes of [100, 9, 20]) counter.add(game(3 * HOUR, minutes));
    counter.add(game(3 * HOUR, null));
    expect(length()).toBe('game_length_median_seconds{mode="long",friends="no"} 1200');
    counter.add(game(3 * HOUR, 21));
    expect(length()).toBe('game_length_median_seconds{mode="long",friends="no"} 1230');
  });
});
