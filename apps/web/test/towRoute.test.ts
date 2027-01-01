// The road of the tow truck from «Евакуатор» and from every card space: along the inner walk, never across the town, and in
// the near row in front of the buildings.
import { BOARD } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { towRoute } from '../src/scene/look/pieces/route.js';

// Half of the inside of the ring, and the lane the pieces stand on, as table-scene.js has them (`ZONES`, `CORNER`): in the
// near row the lane is in front of the buildings, elsewhere it is the inner walk.
const [X, Z] = [5.49, 5.4];
function lane(i: number) {
  const side = Math.floor(i / 10);
  const along = ((i % 10) - 5) * (side % 2 ? 1.2 : 1.22);
  const [x, z] = [
    [along, Z + 1.08],
    [X - 0.53, -along],
    [-along, -Z + 0.54],
    [-X + 0.53, along],
  ][side] as [number, number];
  return { x, z };
}
const pound = { x: X + 1.025, z: Z + 1.98 };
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

  it.each(starts.filter((start) => start < 10))('from space %i never turns in to the buildings', (start) => {
    const road: { z: number }[] = towRoute(lane(start), pound, start);
    expect(Math.min(...road.map(({ z }) => z))).toBe(lane(start).z);
  });
});
