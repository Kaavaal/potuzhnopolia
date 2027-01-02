// The one door to the scene. `three` and the look's files come by dynamic import; without WebGL, or when its context is
// lost, the same commands drive the still board, so no caller branches.
import type { Piece } from '@game/rules';
import { type BoardSpace, lookOwners, lookTiles, type SceneState } from './lookInput.js';
import { createStill } from './still.js';
import type { Look, Model, Party, Scene, SceneEvents } from './types.js';

export type { BoardSpace, Dice, SceneSeat, SceneState } from './lookInput.js';
export type { CameraMode, LabelPlace, Pad, PartyCue, Scene, SceneEvents, ZoomInfo } from './types.js';

/** The colour of a seat, by seat id. */
export const SEAT_COLORS = ['#dc321a', '#1747d1', '#c4148a', '#14191e'];

export interface SceneOptions extends SceneEvents {
  /** An element with a size; the scene fills it. */
  stage: HTMLElement;
  board: readonly BoardSpace[];
  state: SceneState;
  /** The seat of this browser, `null` for a viewer: the camera follows its piece. */
  me: number | null;
  reduced?: () => boolean;
  /** Draws the still board even where WebGL works. */
  still?: boolean;
}

/** A phone, upright or on its side: the scene is lighter there and the camera begins beside the person's piece. */
export const PHONE =
  '(max-width:599.98px),(max-width:760px) and (min-height:500.02px),(min-width:600px) and (max-height:500px)';

function hasWebGL() {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!context;
  } catch {
    return false;
  }
}

// The signs of the buildings are drawn once, when the scene is made: their fonts have to be there.
const fonts = () =>
  Promise.allSettled([
    document.fonts.load('600 20px "oswald"', 'Їжак 1₴Az'),
    document.fonts.load('700 20px "oswald"', 'Їжак 1₴Az'),
    document.fonts.load('800 20px "unbounded"', 'НОВАAz'),
  ]);

type Players = { id: number; token: Piece; pos: number }[];
type Create = (canvas: HTMLCanvasElement, options: object) => Look & { recast(): void };

async function create3d(options: SceneOptions, model: Model, reduced: () => boolean, lost: () => void): Promise<Look> {
  await fonts();
  const { create } = await import('./look/src/table-scene.js');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  options.stage.append(canvas);
  const players: Players = model.seats.map((s, id) => ({ id, token: s.piece, pos: s.position }));
  let api: ReturnType<Create>;
  try {
    api = (create as unknown as Create)(canvas, {
      tiles: lookTiles(options.board),
      players,
      colors: SEAT_COLORS,
      me: options.me,
      phone: matchMedia(PHONE).matches,
      reduced,
      onTile: options.onTile,
      onView: options.onView,
      onTown: options.onTown,
      onZoom: options.onZoom,
      onDice: options.onDice,
      onStep: options.onStep,
    });
  } catch (error) {
    canvas.remove();
    throw error;
  }
  let gone = false;
  const dispose = () => {
    if (gone) return;
    gone = true;
    api.setFast(true); // ends what is moving, so that nobody waits for it forever
    api.dispose();
    canvas.remove();
  };
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (gone) return;
    dispose();
    lost();
  });
  const recast = api.recast;
  return Object.assign(Object.create(api) as typeof api, {
    recast(pieces: readonly Piece[]) {
      players.forEach((player, seat) => {
        player.token = pieces[seat] ?? player.token;
      });
      recast();
    },
    dispose,
  });
}

export async function loadScene(options: SceneOptions): Promise<Scene> {
  const model: Model = {
    seats: options.state.seats.map((s) => ({ ...s, bankrupt: false })), // the first sync() takes them off
    dice: options.state.dice ?? [2, 5], // before the first throw they lie as in the 3D scene
    pad: { left: 0, right: 0, top: 0, bottom: 0 },
  };
  const reduced = options.reduced ?? (() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  let kind: Scene['kind'] = 'still';
  let look: Look;
  let fast = false;
  let armed = false;
  let disposed = false;
  // The party that is on, for the still board when the context is lost.
  let podium: { stands: Parameters<Party['start']>; pad: Partial<Model['pad']> } | null = null;
  const still = () => {
    kind = 'still';
    return createStill(options.stage, model, SEAT_COLORS, options, reduced);
  };
  const lost = () => {
    if (disposed) return;
    look = still();
    look.setFast(fast);
    look.armed = armed;
    options.onLost?.();
    if (!podium) return;
    void look.party.start(...podium.stands);
    look.party.skip();
    look.party.pad = podium.pad;
  };
  if (!options.still && hasWebGL()) {
    try {
      look = await create3d(options, model, reduced, lost);
      kind = '3d';
    } catch (error) {
      console.error(error);
      look = still();
    }
  } else look = still();

  const put = (seat: number, position: number | undefined) => {
    const piece = model.seats[seat];
    if (piece && position !== undefined) piece.position = position;
  };

  const party: Party = {
    get on() {
      return podium !== null;
    },
    get pad() {
      return podium?.pad ?? {};
    },
    set pad(pad) {
      if (!podium) return;
      podium.pad = pad;
      look.party.pad = pad;
    },
    start(...stands) {
      podium = { stands, pad: {} };
      return look.party.start(...stands);
    },
    fire: (cue) => look.party.fire(cue),
    skip: () => look.party.skip(),
    stop() {
      podium = null;
      look.party.stop();
    },
  };

  // The commands the wrapper has to see; every other one goes straight to the look.
  const own = {
    get kind() {
      return kind;
    },
    party,
    get armed() {
      return armed;
    },
    set armed(on: boolean) {
      armed = on;
      look.armed = on;
    },
    sync(state: SceneState) {
      state.seats.forEach((s, seat) => {
        const mine = model.seats[seat];
        if (!s.bankrupt || !mine || mine.bankrupt) return;
        mine.bankrupt = true;
        look.leaveBoard(seat);
      });
      look.sync(lookOwners(state));
    },
    reset(state: SceneState) {
      const before = fast;
      own.setFast(true);
      state.seats.forEach((s, seat) => {
        // A piece that stands right is left alone: a jump of the own one takes the camera from where the person has it.
        if (!s.bankrupt && look.tileOf(seat) !== s.position) void own.jump(seat, s.position);
      });
      own.setFast(true); // once more: it also turns the pieces as they stand on their new spaces
      if (state.dice) own.showDice(state.dice);
      own.sync(state);
      own.setFast(before);
    },
    raiseFlag(space: number, state: SceneState) {
      return look.raiseFlag(space, lookOwners(state));
    },
    recast(state: SceneState) {
      state.seats.forEach((s, seat) => {
        const mine = model.seats[seat];
        if (mine) mine.piece = s.piece;
      });
      look.recast(state.seats.map((s) => s.piece));
    },
    setFast(on: boolean) {
      fast = on;
      look.setFast(on);
    },
    move(seat: number, path: readonly number[], speed?: number) {
      put(seat, path.at(-1));
      return look.move(seat, path, speed);
    },
    jump(seat: number, space: number, speed?: number) {
      put(seat, space);
      return look.jump(seat, space, speed);
    },
    tow(seat: number, speed?: number) {
      put(seat, 10); // the pound
      return look.tow(seat, speed);
    },
    roll(dice: NonNullable<SceneState['dice']>, quick?: boolean) {
      model.dice = dice;
      return look.roll(dice, quick);
    },
    showDice(dice: NonNullable<SceneState['dice']>) {
      model.dice = dice;
      look.showDice(dice);
    },
    setPad(pad: Partial<Model['pad']>, soft?: boolean) {
      Object.assign(model.pad, pad);
      look.setPad(pad, soft);
    },
    dispose() {
      disposed = true;
      look.dispose();
    },
  };

  const handle = new Proxy(own, {
    get: (target, key) => (key in target ? target[key as keyof typeof target] : look[key as keyof Look]),
    set: (target, key, value) => Reflect.set(key in target ? target : look, key, value),
  }) as unknown as Scene;
  handle.sync(options.state);
  if (options.state.dice) handle.showDice(options.state.dice);
  return handle;
}
