import { describe, expect, it } from 'vitest';
import { MAX_MESSAGE, parseClientMessage } from '../src/index.js';

const parse = (value: unknown) => parseClientMessage(JSON.stringify(value));
const act = (action: unknown, version: unknown = 0) => ({ type: 'act', version, action });
const side = { deeds: [1, 3], cash: 100_000 };

describe('parseClientMessage', () => {
  it.each([
    { type: 'hello', token: null, after: null, rules: 1 },
    { type: 'hello', token: 'abc', after: 0, rules: 2 },
    { type: 'start' },
    { type: 'back' },
    act({ type: 'roll' }, 41),
    act({ type: 'payFine' }),
    act({ type: 'wait' }),
    act({ type: 'buy' }),
    act({ type: 'decline' }),
    act({ type: 'bid' }),
    act({ type: 'pass' }),
    act({ type: 'build', space: 39 }),
    act({ type: 'endTurn' }),
    act({ type: 'proposeTrade', to: 3, give: side, take: { deeds: [], cash: 0 } }),
    act({ type: 'acceptTrade' }),
    act({ type: 'declineTrade' }),
  ])('takes %j', (value) => {
    expect(parse(value)).toEqual(value);
  });

  it.each([
    null,
    'hello',
    [],
    {},
    { type: 'nothing' },
    { type: 'toString' },
    { type: 'start', seat: 1 },
    { type: 'hello', token: null, rules: 1 },
    { type: 'hello', token: null, after: null },
    { type: 'hello', token: 1, after: null, rules: 1 },
    { type: 'hello', token: null, after: -1, rules: 1 },
    { type: 'hello', token: null, after: 1.5, rules: 1 },
    { type: 'hello', token: null, after: null, rules: '1' },
    { type: 'hello', token: null, after: null, rules: 1, seat: 0 },
    { type: 'act', version: 0 },
    { ...act({ type: 'roll' }), seat: 0 },
    act({ type: 'roll' }, '0'),
    act({ type: 'roll' }, -1),
    act({ type: 'roll', seat: 0 }),
    act({ type: 'fly' }),
    act({ type: 'build' }),
    act({ type: 'build', space: 40 }),
    act({ type: 'proposeTrade', to: 4, give: side, take: side }),
    act({ type: 'proposeTrade', to: 1, give: { deeds: [1.5], cash: 0 }, take: side }),
    act({ type: 'proposeTrade', to: 1, give: { ...side, floors: 1 }, take: side }),
  ])('refuses %j', (value) => {
    expect(parse(value)).toBeNull();
  });

  it('refuses text that is not JSON, a __proto__ field and a message over the limit', () => {
    expect(parseClientMessage('{')).toBeNull();
    expect(parseClientMessage('{"type":"start","__proto__":1}')).toBeNull();
    const long = JSON.stringify({ type: 'hello', token: 'a'.repeat(MAX_MESSAGE), after: null, rules: 1 });
    expect(parseClientMessage(long)).toBeNull();
  });
});
