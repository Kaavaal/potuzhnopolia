// The commands of the scene, the same for the 3D one and for the still board.
import type { Piece } from '@game/rules';
import type { Dice, SceneSeat, SceneState } from './lookInput.js';

export type CameraMode = 'all' | 'follow' | 'far';

/** Room of the stage the page keeps for itself, in CSS pixels. */
export interface Pad {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Where the words of a space lie, in pixels of the stage: the middle of their lower edge, then the plane of the board. */
export interface LabelPlace {
  x: number;
  y: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  unit: number;
  tall: number;
  /** The share of the words no building hides, 0..1. */
  open: number;
}

export interface ZoomInfo {
  mode: CameraMode;
  place: CameraMode;
  changed: boolean;
  min: boolean;
  max: boolean;
  tile: number | null;
}

/** The still board has no walk, no camera and no town: `onStep`, `onZoom` and `onTown` stay silent there. */
export interface SceneEvents {
  onView?: (places: LabelPlace[]) => void;
  onZoom?: (zoom: ZoomInfo) => void;
  onTile?: (space: number) => void;
  /** A thing of the town may say something: which one, and where its words stand now. */
  onTown?: (thing: { id: string; at: () => { x: number; y: number; foot: number } }) => void;
  onDice?: () => void;
  onStep?: (seat: number) => void;
  /** The 3D board has lost its context: the still one is there instead, for good. */
  onLost?: () => void;
}

/** What the party tells while it goes: a piece has landed on its step, the winner stands, a rocket opens. */
export type PartyCue = 'land' | 'win' | 'boom';

/** The podium on the square after the last event. */
export interface Party {
  readonly on: boolean;
  /** The room of the stage that the result takes: the podium and the fireworks keep to the rest. */
  pad: Partial<Pad>;
  /** `order`: the seats from the first to the last, `places`: theirs, equal for a draw. Kept when the winner has been seen. */
  start(order: readonly number[], places: readonly number[], cue?: (name: PartyCue) => void): Promise<void>;
  /** The fireworks; `start` lights them itself when the winner stands. */
  fire(cue?: (name: PartyCue) => void): void;
  /** Everybody stands at once. */
  skip(): void;
  /** Back to the board as it was left. */
  stop(): void;
}

export interface SceneCommands {
  roll(dice: Dice, quick?: boolean): Promise<void>;
  move(seat: number, path: readonly number[], speed?: number): Promise<void>;
  jump(seat: number, space: number, speed?: number): Promise<void> | void;
  hop(): Promise<void>;
  tow(seat: number, speed?: number): Promise<void>;
  pay(from: number, to: number | null, coins?: number): Promise<void>;
  highlight(space: number | null): void;
  turn(seat: number): void;
  showDice(dice: Dice): void;
  setFast(on: boolean): void;
  setMode(mode: CameraMode): Promise<void> | void;
  usualView(): Promise<void> | void;
  zoomBy(factor: number): void;
  holdZoom(direction: -1 | 0 | 1): void;
  pan(x: number, y: number): void;
  camera(): { mode: CameraMode; zoom: number; visit: boolean; tx?: number; tz?: number };
  setPad(pad: Partial<Pad>, soft?: boolean): void;
  reveal(space: number): Promise<void> | void;
  leave(): Promise<void> | void;
  intro(ms?: number): Promise<void>;
  skipIntro(): Promise<void> | void;
  /** 0 is morning, 1 is evening. */
  day(time: number, ms?: number): Promise<void> | void;
  /** For 'last': 'buy', 'floor' and 'tow' come by themselves with `raiseFlag`, `sync` and `tow`. */
  worldEvent(kind: string, space?: number, color?: string): void;
  /** -1 for a bankrupt seat; `head` still gives the place where its piece stood. */
  tileOf(seat: number): number;
  head(seat: number): { x: number; y: number; foot: number };
  boxes(): number[][];
  diceBox(): number[];
  dicePoint(): { x: number; y: number };
  /** The picture of a place into the canvas of its card; null stops it. */
  show(canvas: HTMLCanvasElement | null, space?: number, floors?: number): void;
  party: Party;
  stats(): Record<string, number | boolean>;
  dispose(): void;
  /** The dice may be thrown by a press. */
  armed: boolean;
  /** Seconds between the rare events of the world, from and to; null switches them off. */
  rare: [number, number] | null;
  /** The space bar is held: a drag moves the board instead of turning it. */
  space: boolean;
}

/** What the handle drives: it speaks the look's words. */
export interface Look extends SceneCommands {
  sync(owners: { owner: Record<number, number>; houses: Record<number, number> }): void;
  raiseFlag(space: number, owners: { owner: Record<number, number>; houses: Record<number, number> }): Promise<void>;
  recast(pieces: readonly Piece[]): void;
  leaveBoard(seat: number): void;
}

export interface Scene extends SceneCommands {
  readonly kind: '3d' | 'still';
  sync(state: SceneState): void;
  /** The shown state at once, without a ride: after a snapshot. */
  reset(state: SceneState): void;
  raiseFlag(space: number, state: SceneState): Promise<void>;
  recast(state: SceneState): void;
}

/** What the wrapper remembers, so that the still board can take over from a lost context. */
export interface Model {
  seats: SceneSeat[];
  dice: Dice;
  pad: Pad;
}
