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
