// What a thing of the town says when it is pressed, and by itself.
import { describe, expect, it } from 'vitest';
import { town } from '../src/listen/town.js';
import type { TownLine } from '../src/over/town.js';
import { TOWN } from '../src/talk/town.js';

describe('the town', () => {
  const at = () => ({ x: 1, y: 2, foot: 3 });

  it('goes through the lines of a thing in turn and begins again', () => {
    const said: TownLine[] = [];
    const press = town((line) => said.push(line), { random: () => 0.5 });
    for (let n = 0; n < TOWN.tram.length + 1; n++) press({ id: 'tram', at });
    expect(new Set(said.map(({ text }) => text))).toEqual(new Set(TOWN.tram));
    expect(said.at(-1)?.text).toBe(said[0]?.text);
  });

  it('tells a press from news, and has nothing to say for what it does not know', () => {
    const said: TownLine[] = [];
    const press = town((line) => said.push(line));
    for (const id of ['cat', 'floor', 'towJob', 'end', 'nobody']) press({ id, at });
    expect(said.map(({ news }) => news)).toEqual([false, true, true, true]);
  });
});
