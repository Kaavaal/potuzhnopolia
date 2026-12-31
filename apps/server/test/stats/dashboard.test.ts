// monitoring/ is not compiled with the game: a renamed metric would leave a panel empty without a word.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { nodeSql } from '../../src/shell/sqlite.js';
import { Counter } from '../../src/stats/counter.js';

it('has three panels, each over metrics the game has', () => {
  const file = new URL('../../../../monitoring/grafana/games.json', import.meta.url);
  const { panels } = JSON.parse(readFileSync(file, 'utf8')) as { panels: { targets: { expr: string }[] }[] };
  const text = new Counter(nodeSql(new DatabaseSync(':memory:'))).metrics(0);
  const known = [...text.matchAll(/^# TYPE (\S+)/gm)].map(([, name]) => name);
  const shown = panels.flatMap(({ targets }) => targets.flatMap(({ expr }) => expr.match(/\bgame_\w+/g) ?? []));
  expect([...new Set(shown)].sort()).toEqual(known.sort());
  expect(panels).toHaveLength(3);
});

// Prometheus answers a range on the marks of its step: a step above the minute between two readings holds new values back.
it('asks for a point a minute over the range it opens with', () => {
  const file = new URL('../../../../monitoring/grafana/games.json', import.meta.url);
  const { time, panels } = JSON.parse(readFileSync(file, 'utf8')) as {
    time: { from: string };
    panels: { maxDataPoints?: number }[];
  };
  const minutes = Number(/^now-(\d+)h$/.exec(time.from)?.[1]) * 60;
  for (const { maxDataPoints = 0 } of panels) expect(minutes / maxDataPoints).toBeLessThanOrEqual(1);
});
