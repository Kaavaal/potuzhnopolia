// One open game: the session, the table, the board under it, the layer over it and the sounds, put together. The board
// comes late; until then, and without WebGL, the game goes on over the still one.
import { BOARD, type GameState } from '@game/rules';
import { flushSync, mount, unmount, untrack } from 'svelte';
import { tokenFor } from './api/client.js';
import { createSession, type SessionOptions } from './game/session.js';
import { settings } from './game/settings.svelte.js';
import { auction } from './listen/auction.js';
import { book } from './listen/book.js';
import { finale } from './listen/finale.js';
import { journal } from './listen/journal.js';
import { sceneMoves } from './listen/scene.js';
import { sound } from './listen/sound.js';
import { talk } from './listen/talk.js';
import { toasts } from './listen/toasts.js';
import { town } from './listen/town.js';
import { mountOver } from './over/index.js';
import type { Box } from './over/spot.js';
import { type CameraMode, type LabelPlace, loadScene, PHONE, type Scene, type ZoomInfo } from './scene/index.js';
import { LABELS } from './scene/stillPlaces.js';
import { pageSound } from './sound/page.js';
import type { Camera } from './table/camera.js';
import GameScreen from './table/GameScreen.svelte';
import type { Switches } from './table/switches.js';

// A press that moves further is a drag of the camera.
const DRAG = 8;
// A step of the camera's buttons and keys.
const STEP = 1.22;
// Seconds between the rare events of the world.
const RARE: Record<string, [number, number] | null> = { often: [20, 40], seldom: [105, 135], off: null };
const FLIGHT = 5300;
const FLOWN = 'flown';

// The flight is for a game that begins, once per tab, while somebody looks. Without a memory of it there is none.
function flies({ round, phase, seats }: GameState) {
  if (document.hidden || round > 1 || phase !== 'roll' || seats.some((seat) => seat.position !== 0)) return false;
  try {
    if (sessionStorage.getItem(FLOWN)) return false;
    sessionStorage.setItem(FLOWN, '1');
    return true;
  } catch {
    return false;
  }
}

// What breaks on the board or over it is said in the console and stops neither the game nor the rest of the page.
function safely(what: string, act: () => unknown) {
  try {
    act();
  } catch (error) {
    console.error(`${what} failed`, error);
  }
}

// The still picture is taken from another point than the camera's. While the scene comes up over it, it moves under what
// the camera sees, corner on corner, so that the board does not jump.
function meet(stage: HTMLElement, places: LabelPlace[]) {
  const picture = stage.querySelector<HTMLElement>('.waiting');
  const [start, pound, far] = [places[0], places[10], places[30]];
  const [from, right, up] = [LABELS[0], LABELS[10], LABELS[30]];
  if (!picture || !start || !pound || !far || !from || !right || !up) return;
  const box = picture.getBoundingClientRect();
  const zero = stage.getBoundingClientRect();
  const wide = (pound.x - start.x) / (((right[0] - from[0]) / 100) * box.width);
  const high = (far.y - start.y) / (((up[1] - from[1]) / 100) * box.height);
  const x = start.x - (box.left - zero.left) - (from[0] / 100) * box.width * wide;
  const y = start.y - (box.top - zero.top) - (from[1] / 100) * box.height * high;
  picture.style.transform = `translate(${x}px, ${y}px) scale(${wide}, ${high})`;
}

export function openGame(gameId: string, target: HTMLElement, open?: SessionOptions['open']) {
  const url = new URL(`/api/games/${gameId}/socket`, location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';

  let scene = $state.raw<Scene>();
  let left = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const walks = () => scene?.kind === '3d' && !reduced.matches;

  // The building of the open card, drawn by the scene. A new card may open before the old one has closed.
  let drawn: HTMLCanvasElement | null = null;
  function picture(canvas: HTMLCanvasElement, space: number, floors: number) {
    const density = Math.min(2, devicePixelRatio * 1.5);
    canvas.width = Math.round(canvas.offsetWidth * density);
    canvas.height = Math.round(canvas.offsetHeight * density);
    drawn = canvas;
    safely('the picture of a card', () => scene?.show(canvas, space, floors));
    return () => {
      if (drawn !== canvas) return;
      drawn = null;
      safely('the picture of a card', () => scene?.show(null));
    };
  }

  // What the 3D board says of its camera, and the quick view the person is in.
  let zoom = $state.raw<ZoomInfo | null>(null);
  let mode = $state<CameraMode>('all');
  const camera: Camera = {
    get mode() {
      return mode === 'follow' && !camera.follows ? 'all' : mode;
    },
    get follows() {
      const { shown, yourSeat } = store;
      return yourSeat !== null && !shown?.seats[yourSeat]?.bankrupt;
    },
    get changed() {
      return !!zoom && (zoom.changed || (zoom.mode === 'follow' && !camera.follows));
    },
    get farthest() {
      return zoom?.min ?? false;
    },
    get nearest() {
      return zoom?.max ?? false;
    },
    choose(next) {
      settings.set({ camera: next });
      mode = next;
      void scene?.setMode(next);
    },
    step: (direction) => scene?.zoomBy(direction > 0 ? STEP : 1 / STEP),
    hold: (direction) => scene?.holdZoom(direction),
    // From the land back to the table, else to the usual distance of the same view.
    home() {
      if (mode === 'far') camera.choose('all');
      else void scene?.setMode(camera.mode);
    },
    pan: (x, y) => scene?.pan(x, y),
    grab(on) {
      if (scene) scene.space = on;
    },
  };

  // The flight that opens the game: due until no window is open, then what ends it while it goes.
  let due = $state(false);
  // The board has come, or will not.
  let settled = $state(false);
  let land = $state.raw<(() => void) | null>(null);
  async function fly(board: Scene) {
    const release = store.hold();
    const landed = new Promise<void>((resolve) => {
      land = resolve;
    });
    // The page has taken its place first: the room of the board ends a flight.
    const placed = new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
    const flown = placed.then(() => land && board.intro(FLIGHT));
    try {
      await Promise.race([landed, flown]);
    } finally {
      // A flight that fails opens the screen and brings the camera home too; its error goes on to the console.
      land = null;
      release();
      if (!left) void board.skipIntro();
    }
    if (!left) board.worldEvent('start');
  }

  const page = pageSound();
  const switches: Switches = {
    quiet: () => parts?.voices.quiet ?? false,
    setQuiet: (on) => parts?.voices.setQuiet(on),
    sample(what) {
      if (what === 'fx') page.play('coinsIn', { n: 3 });
      else if (what === 'city') page.pass('bird');
      // The audio wakes up first.
      else setTimeout(() => page.play('turn'), 60);
    },
  };

  // The table is there before the first message, so the layer has its stage.
  function assemble(...[store, pace]: Parameters<SessionOptions['subscribers']>) {
    const props = {
      view: store,
      gameId,
      switches,
      get picture() {
        return scene && picture;
      },
      get camera() {
        return scene && zoom ? camera : undefined;
      },
      get flight() {
        return land;
      },
      get landed() {
        return settled && !due && !land;
      },
      bounds: (): Box | null => (zoom ? (parts?.over.board() ?? null) : null),
    };
    const table = mount(GameScreen, { target, props });
    // Now, not a moment later: the layer needs the elements of the table.
    flushSync();
    const over = mountOver({
      stage: table.stage(),
      pace,
      scene: () => scene,
      row: table.row,
      card: table.card,
      plates: table.plates,
    });
    const moves = sceneMoves(pace, {
      scene: () => scene,
      walks,
      light: () => settings.now.light,
      dusk: (dusk) => page.around({ dusk }),
    });
    const sounds = sound(store, pace, page, () => ({ walks: walks(), quick: pace.quick }));
    const voices = talk(store, pace, over);
    const party = finale(store, { scene: () => scene, reduced: () => reduced.matches, cheer: sounds.cheer });
    return {
      table,
      over,
      moves,
      sounds,
      voices,
      party,
      // The finale after the sounds: a hurry drops those that wait, then it tells the win.
      list: [
        book(store),
        moves,
        toasts(store, pace, moves.settled),
        auction(store, pace),
        journal(store, pace),
        voices,
        sounds,
        over,
        party,
      ],
    };
  }

  let parts: ReturnType<typeof assemble> | undefined;
  const session = createSession({
    url: url.href,
    ...(open && { open }),
    token: () => tokenFor(gameId),
    subscribers(store, pace) {
      parts = assemble(store, pace);
      return parts.list;
    },
  });
  const { table, over, moves, sounds, voices, party } = parts as ReturnType<typeof assemble>;
  const { store } = session;
  const stage = table.stage();

  // A press on the board that is not on a space nor on the dice hurries the turn that is being played.
  let press: { x: number; y: number } | null = null;
  stage.addEventListener('pointerdown', (event) => {
    press = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  });
  stage.addEventListener('click', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= DRAG) store.hurry();
  });

  const pressed = town(over.tell);
  let met = false;
  async function bring(state: GameState) {
    const made = await loadScene({
      stage,
      board: BOARD,
      state,
      get me() {
        return store.yourSeat;
      },
      onView(places: LabelPlace[]) {
        safely('the layer over the board', () => over.places(places));
        if (scene && !met && !land) {
          met = true;
          meet(stage, places);
        }
        page.around({ zoom: scene?.camera().zoom ?? null });
      },
      onTile(space) {
        press = null;
        table.select(space);
      },
      onDice() {
        press = null;
        table.toss();
      },
      onStep: sounds.step,
      onTown(thing) {
        if (!store.finale) pressed(thing);
      },
      onZoom(next) {
        zoom = next;
      },
      onLost() {
        zoom = null;
        land?.();
      },
    });
    if (left) return made.dispose();
    scene = made;
    if (made.kind !== '3d') zoom = null;
    mode = settings.now.camera ?? (matchMedia(PHONE).matches ? 'follow' : 'all');
    safely('the board', () => {
      void made.setMode(camera.mode);
      moves.arrived();
    });
    due = made.kind === '3d' && !reduced.matches && store.yourSeat !== null;
  }

  let loading = false;
  const stopEffects = $effect.root(() => {
    $effect(() => {
      const { shown, yourSeat } = store;
      if (!shown) return;
      safely('the layer over the board', () => over.show(shown, yourSeat));
      if (loading) return;
      loading = true;
      bring(shown)
        .catch((error) => console.error('the board did not load', error))
        .finally(() => (settled = true));
    });
    $effect(() => {
      const { speed, wait } = settings.now;
      untrack(() => session.choose(speed, wait));
    });
    $effect(() => {
      const { sound: on, fx, city } = settings.now;
      page.set({ on, fx, city });
    });
    $effect(() => {
      void settings.now.light;
      safely('the light', () => untrack(moves.relight));
    });
    $effect(() => {
      if (scene) scene.rare = RARE[settings.now.rare] ?? null;
    });
    // What an auction came to is read in its window; with «Чекати на мене» it outlives the window, over the board.
    const note = $derived(store.notice ?? (store.toast?.at === 'auction' && store.shown?.auction ? null : store.toast));
    $effect(() => safely('a toast', () => over.toast(note)));
    $effect(() => over.heard(store.heard));
    // The one place that arms the dice.
    $effect(() => {
      const name = table.thrower();
      safely('the hint', () => over.turn(name));
      if (scene) scene.armed = name !== null;
    });
    $effect(() => {
      document.body.classList.toggle('finale', store.finale);
      if (store.finale) return;
      untrack(() => {
        safely('the end of the finale', party.stop);
        // The party has lit its own evening.
        safely('the light', moves.relight);
      });
    });
    $effect(() => {
      const taken = table.beside();
      if (taken && scene)
        safely('the podium beside the result', () => Object.assign((scene as Scene).party, { pad: taken }));
    });
    let last: unknown;
    $effect(() => {
      const { pad, cover, bar, zoom } = table.room();
      if (!pad || land) return;
      document.body.style.setProperty('--z', String(zoom));
      safely('the room of the board', () => {
        over.setPad(pad);
        // For a card alone the camera moves over softly. The still board makes room for the bar of floors only.
        scene?.setPad(scene.kind === '3d' ? { ...pad, ...cover } : { ...pad, ...bar }, pad === last);
      });
      last = scene && pad;
      // The space of the open card, of a purchase and of an auction: marked, and in sight of the room that is left.
      const space = table.marked();
      over.select(space);
      safely('the marked space', () => {
        scene?.highlight(space);
        void (space === null ? scene?.leave() : scene?.reveal(space));
      });
    });
    $effect(() => {
      // With friends the clock of the person runs: the flight takes none of it, and ends when it begins to.
      if (store.left && store.left.seat === store.yourSeat) {
        due = false;
        land?.();
        return;
      }
      if (!due || !scene || table.asks()) return;
      due = false;
      if (store.playing || store.waiting || !store.shown || !flies(store.shown)) return;
      const board = scene;
      untrack(() => fly(board).catch((error) => console.error('the flight failed', error)));
    });
  });

  addEventListener('online', session.wake);
  document.addEventListener('visibilitychange', session.visibility);

  return {
    view: session.view,
    table,
    get scene() {
      return scene;
    },
    // Takes everything down. What breaks on the way does not keep the rest alive.
    leave() {
      left = true;
      land?.();
      removeEventListener('online', session.wake);
      document.removeEventListener('visibilitychange', session.visibility);
      for (const end of [
        session.close,
        stopEffects,
        party.stop,
        sounds.stop,
        page.stop,
        voices.stop,
        over.dispose,
        () => void unmount(table),
        () => scene?.dispose(),
      ]) {
        safely('leaving the game', end);
      }
      scene = undefined;
      document.body.style.removeProperty('--z');
      document.body.classList.remove('finale');
    },
  };
}
