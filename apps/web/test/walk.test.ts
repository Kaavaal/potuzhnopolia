// The time a piece walks. Playback drops an event after 10 s (`LONGEST` in subscribers.ts), and the piece would jump the rest
// of the way, so the longest way a card can send it, almost a whole lap, has to end well before that.
import { PIECES } from '@game/protocol';
import { BOARD } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { Pace } from '../src/game/playback.js';
import { boardRoute, createTroupe, paceOf } from '../src/scene/look/pieces/pieces.js';
import { lane } from './helpers/lane.js';

const cards = BOARD.flatMap(({ type }, i) => (type === 'cashback' || type === 'notice' ? [i] : []));
// The cards «Ідемо на Старт» and «Ідемо на Укрпошту».
const ways = cards.flatMap((from) => [0, 5].map((to) => ({ from, steps: (to - from + 40) % 40 })));

function seconds(kind: string, from: number, steps: number) {
  const troupe = createTroupe({ add() {} });
  // `size` is set through `Object.assign`, which the types do not see.
  const piece = troupe.add(kind, '#dc321a') as ReturnType<typeof troupe.add> & { size: number };
  piece.object.scale.setScalar(piece.size);
  const { x, z } = lane(from);
  piece.place({ x, y: 0, z });
  const path = Array.from({ length: steps }, (_, n) => (from + n + 1) % 40);
  const { points } = boardRoute({ from: { x, z }, start: from, path, slot: lane });
  void piece.move(points, { pace: paceOf(steps) * new Pace().walk });
  let frames = 0;
  while (piece.run && frames < 3600) {
    troupe.update(1 / 60);
    frames++;
  }
  const { x: atX, z: atZ } = piece.object.position;
  const end = lane(path.at(-1) as number);
  expect(Math.hypot(atX - end.x, atZ - end.z)).toBeLessThan(0.01);
  return frames / 60;
}

describe('the walk a card sends a piece on', () => {
  it.each(PIECES)('%s ends the longest one in time on the turn of a person', (kind) => {
    const times = ways.map(({ from, steps }) => seconds(kind, from, steps));
    expect(Math.max(...times)).toBeLessThan(8);
  });
});
