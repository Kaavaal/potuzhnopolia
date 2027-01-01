// The road of the tow truck from «Евакуатор» and from every card space: along the inner walk, never across the town, and in
// the near row in front of the buildings.
import { BOARD } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { towRoute } from '../src/scene/look/pieces/route.js';
import { lane, X, Z } from './helpers/lane.js';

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
