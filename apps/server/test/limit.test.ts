import { expect, it } from 'vitest';
import { limiter, REQUESTS_A_MINUTE } from '../src/limit.js';

it('refuses the request after the last allowed one, to that address alone, until the next minute', () => {
  let time = Date.UTC(2027, 0, 1);
  const allowed = limiter(() => time);
  const ask = (address: string, times: number) => Array.from({ length: times }, () => allowed(address));
  expect(ask('192.0.2.1', REQUESTS_A_MINUTE)).not.toContain(false);
  time += 59_999;
  expect(ask('192.0.2.1', 2)).toEqual([false, false]);
  expect(ask('192.0.2.2', 1)).toEqual([true]);
  time += 1;
  expect(ask('192.0.2.1', REQUESTS_A_MINUTE + 1).indexOf(false)).toBe(REQUESTS_A_MINUTE);
});

it('never meets four friends behind one router at their worst minute', () => {
  const allowed = limiter(() => 0);
  // Each opens a table of their own, then all sit down at one, and each guest finds a name and a piece taken twice.
  const requests = 4 + 3 * (1 + 2 + 2);
  expect(Array.from({ length: requests }, () => allowed('192.0.2.1'))).not.toContain(false);
});
