// The road of the tow truck from «Евакуатор» and from every card space: along the inner walk, never across the town.
import { BOARD } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { towRoute } from '../src/scene/look/pieces/route.js';

// Half of the inside of the ring, as the scene has it. A space of a side, by its number: near the row it stands in.
const [X, Z] = [5.49, 5.4];
function lane(i: number) {
  const along = ((i % 10) - 5) * 1.05;
  const side = Math.floor(i / 10);
  const [x, z] = [
    [along, Z - 0.3],
    [X - 0.3, -along],
    [-along, -Z + 0.3],
    [-X + 0.3, along],
  ][side] as [number, number];
  return { x, z };
}
const pound = { x: X + 0.6, z: Z + 0.6 };
const starts = BOARD.flatMap(({ type }, i) => (['gojail', 'cashback', 'notice'].includes(type) ? [i] : []));

describe('the road of the tow truck', () => {
  it.each(starts)('from space %i keeps to the ring and ends in the pound', (start) => {
    const road: { x: number; z: number }[] = towRoute(lane(start), pound, start);
    expect(road.at(-1)).toMatchObject(pound);
    for (let leg = 1; leg < road.length; leg++) {
      const [a, b] = [road[leg - 1], road[leg]] as [{ x: number; z: number }, { x: number; z: number }];
      for (let k = 0; k <= 20; k++) {
        const [x, z] = [a.x + ((b.x - a.x) * k) / 20, a.z + ((b.z - a.z) * k) / 20];
        expect(Math.max(Math.abs(x) / X, Math.abs(z) / Z), `leg ${leg}`).toBeGreaterThan(0.75);
      }
    }
  });
});
