import { describe, expect, it } from 'vitest';
import { type Ask, type Box, spotFor } from '../src/over/spot.js';

describe('where a note stands', () => {
  const dice: Box = [480, 300, 520, 340];
  const ask: Ask = { width: 200, height: 60, room: [0, 0, 1000, 700], dice, taken: [dice], nearDice: true };
  const meets = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const boxAt = ({ x, y }: { x: number; y: number }): Box => [x, y, x + ask.width, y + ask.height];

  it('over the dice while that is free', () => {
    expect(spotFor(ask)).toEqual({ x: 400, y: 224, overDice: true });
  });

  it('on the nearest free place by the dice when a word lies there', () => {
    const word: Box = [450, 230, 550, 260];
    const spot = spotFor({ ...ask, taken: [dice, word] });
    expect(spot?.overDice).toBe(false);
    expect(meets(boxAt(spot as { x: number; y: number }), word)).toBe(false);
    expect(meets(boxAt(spot as { x: number; y: number }), dice)).toBe(false);
    expect(Math.hypot((spot?.x ?? 0) - 400, (spot?.y ?? 0) - 290)).toBeLessThan(150);
  });

  it('the sign of the turn goes down to the main button, not to the dice', () => {
    const spot = spotFor({ ...ask, nearDice: false, taken: [dice, [450, 230, 550, 260]] });
    expect(spot?.y).toBe(640);
  });

  it('keeps its place while it is free', () => {
    const last = { x: 10, y: 10, overDice: false };
    expect(spotFor({ ...ask, taken: [dice, [450, 230, 550, 260]], last })).toBe(last);
  });

  it('finds none where everything is taken', () => {
    expect(spotFor({ ...ask, taken: [[0, 0, 1000, 700]] })).toBeNull();
  });
});
