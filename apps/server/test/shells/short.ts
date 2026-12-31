// What the servers of the alarm tests have: short times, and a counter that is away at first.
import type { Seconds } from '../../src/room/deadline.js';
import { Counter } from '../../src/stats/counter.js';

export const SHORT: Seconds = { decision: 2, bid: 2, watch: 0, report: 1 };
// Longer than an object of the local engine stays in memory without events, about 10 s.
export const ASLEEP = 14;
export const shortWith = (report?: string): Seconds => ({ ...SHORT, report: Number(report ?? SHORT.report) });
// How many reports in a row are lost after every start of the server.
const LOST = 2;

export function loseReports() {
  const { add } = Counter.prototype;
  let left = LOST;
  Counter.prototype.add = function (report) {
    if (left-- > 0) throw new Error('the counter is away');
    add.call(this, report);
  };
}
