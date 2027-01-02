// The camera of the board for the buttons, the keys and the settings: openGame.svelte.ts gives it while the 3D board is
// there. Over the still board there is none, and nothing of it is shown.
import type { CameraMode } from '../scene/index.js';

export interface Camera {
  // The quick view the person is in: «Усе поле» for «За фішкою» without a piece.
  readonly mode: CameraMode;
  // There is a piece of the person to go with.
  readonly follows: boolean;
  // It was turned, moved or brought nearer by hand, or the piece it went with is gone: there is something to go back to.
  readonly changed: boolean;
  // At the end of its way: the whole land, one building.
  readonly farthest: boolean;
  readonly nearest: boolean;
  choose(mode: CameraMode): void;
  // One step nearer, 1, or further, -1.
  step(direction: 1 | -1): void;
  // On and on until 0.
  hold(direction: 1 | 0 | -1): void;
  home(): void;
  // By a part of what is seen.
  pan(x: number, y: number): void;
  // While Space is held a drag moves the board instead of turning it.
  grab(on: boolean): void;
}
