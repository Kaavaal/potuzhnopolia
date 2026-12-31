// The moment the mock-up opens at, round 7: the state the scene's pictures are compared at.
import type { SeatId } from '@game/rules';
import type { SceneState } from '../../src/scene/lookInput.js';

const deeds: SceneState['deeds'] = Object.fromEntries(
  [
    [11, 16, 19, 29, 5],
    [6, 8, 9, 25],
    [21, 23, 24, 31],
    [13, 15, 1, 12],
  ].flatMap((spaces, owner) =>
    spaces.map((space) => [
      space,
      { owner: owner as SeatId, floors: { 6: 1, 8: 1, 9: 2, 21: 1, 23: 1, 24: 2 }[space] ?? 0 },
    ]),
  ),
);

export const MOCKUP: SceneState = {
  seats: [
    { piece: 'varenyk', position: 11, bankrupt: false },
    { piece: 'melon', position: 22, bankrupt: false },
    { piece: 'mug', position: 34, bankrupt: false },
    { piece: 'corn', position: 1, bankrupt: false },
  ],
  deeds,
  dice: [2, 5],
};
