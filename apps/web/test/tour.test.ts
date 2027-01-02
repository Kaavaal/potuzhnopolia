import { describe, expect, it } from 'vitest';
import { beside, GAP, nearest, stepsOf } from '../src/table/tour.js';

describe('the steps of the tour', () => {
  it('are five over the 3D board at the throw', () => {
    expect(stepsOf({ camera: true, last: 'throw' })).toEqual(['board', 'players', 'camera', 'menu', 'throw']);
  });

  it('leave out what is not there', () => {
    expect(stepsOf({ camera: false, last: 'dice' })).toEqual(['board', 'players', 'menu', 'dice']);
    expect(stepsOf({ camera: false, last: null })).toEqual(['board', 'players', 'menu']);
  });

  it('keep the person where they are while others come and go', () => {
    for (const at of ['board', 'players', 'menu', 'throw'] as const) {
      for (const camera of [true, false]) expect(nearest(stepsOf({ camera, last: 'throw' }), at)).toBe(at);
    }
  });

  it('give way to the nearest one when theirs is gone', () => {
    expect(nearest(stepsOf({ camera: false, last: 'throw' }), 'camera')).toBe('menu');
    expect(nearest(stepsOf({ camera: true, last: 'dice' }), 'throw')).toBe('dice');
    expect(nearest(stepsOf({ camera: true, last: 'throw' }), 'dice')).toBe('throw');
    expect(nearest(stepsOf({ camera: true, last: null }), 'throw')).toBe('menu');
  });
});

describe('the card of the tour', () => {
  const window: [number, number] = [1000, 800];
  const card: [number, number] = [300, 200];

  it('stands in the middle of the wished side', () => {
    expect(beside([400, 100, 600, 200], card, window, ['below'])).toEqual({
      side: 'below',
      x: 350,
      y: 200 + GAP,
      clear: true,
    });
  });

  it('stays in the window beside a thing in the corner', () => {
    expect(beside([0, 740, 60, 800], card, window, ['above'])).toMatchObject({ side: 'above', x: 8, clear: true });
  });

  it('takes the next side, wished or not, when there is no room', () => {
    expect(beside([10, 10, 60, 790], card, window, ['above', 'right'])).toMatchObject({ side: 'right', clear: true });
    expect(beside([700, 300, 990, 790], card, window, ['below'])).toMatchObject({ side: 'above', clear: true });
  });

  it('says when it has to lie over the thing, and still stays in the window', () => {
    const { clear, x, y } = beside([50, 50, 950, 750], card, window, ['below']);
    expect(clear).toBe(false);
    expect(x).toBeGreaterThanOrEqual(8);
    expect(y + card[1]).toBeLessThanOrEqual(792);
  });
});
