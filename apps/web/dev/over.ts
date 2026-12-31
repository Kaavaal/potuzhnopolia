// Development page, not a page of the game: the scene with the layer over it.
// Without a query the moment of the mock-up, round 7. ?still (no WebGL) &pad=left,right,top,bottom &name=…
// ?recorded or ?recorded=12: the recorded game from its 12th batch; `dev.act()` sends the first of the choices.
import '../src/fonts.css';
import '../src/tokens.css';
import { BOARD, createGame, type GameState, type SeatId } from '@game/rules';
import { createSession } from '../src/game/session.js';
import { toasts } from '../src/listen/toasts.js';
import { mountOver, type Over } from '../src/over/index.js';
import { type LabelPlace, loadScene, type Pad, type Scene } from '../src/scene/index.js';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { recordedRoom } from '../test/helpers/recorded.js';

const query = new URLSearchParams(location.search);
const stage = document.getElementById('stage') as HTMLElement;

// The room the mock-up's interface takes at the three sizes of the comparison.
const PADS: Record<string, Pad> = {
  '1440x900': { left: 284, right: 4, top: 2, bottom: 34 },
  '868x1070': { left: 0, right: 0, top: 114, bottom: 82 },
  '390x844': { left: 0, right: 0, top: 94, bottom: 82 },
};
const narrow = matchMedia('(max-width:599.98px),(max-width:760px) and (min-height:500.02px)').matches;

function pad(): Partial<Pad> {
  const [left, right, top, bottom] = (query.get('pad') ?? '').split(',').map(Number);
  if (bottom !== undefined) return { left, right, top, bottom };
  return PADS[`${innerWidth}x${innerHeight}`] ?? {};
}

const name = query.get('name') ?? 'Магнат';
const fixed: GameState = {
  ...createGame({
    mode: 'long',
    deal: null,
    seats: [
      { kind: 'human', name, piece: 'varenyk' },
      { kind: 'bot', bot: 'cautious', name: 'Пампушка', piece: 'melon' },
      { kind: 'bot', bot: 'steady', name: 'Борщик', piece: 'mug' },
      { kind: 'bot', bot: 'bold', name: 'Деруник', piece: 'corn' },
    ],
  }),
  round: 7,
  dice: [2, 5],
  deeds: MOCKUP.deeds,
};
fixed.seats.forEach((seat, i) => {
  seat.position = MOCKUP.seats[i]?.position ?? 0;
});

// Stand-ins for what the page puts over the board: the rows of the standings and a card.
const rows = fixed.seats.map((seat, i) => {
  const row = document.createElement('div');
  row.className = 'row';
  row.style.top = `${80 + i * 56}px`;
  row.textContent = seat.name;
  row.hidden = !query.has('rows');
  document.body.append(row);
  return row;
});
const card = document.createElement('div');
card.className = 'card';
card.hidden = true;
document.body.append(card);

let scene: Scene | undefined;
let places: LabelPlace[] = [];
let over: Over;
const tiles: number[] = [];

function mountLayer(pace: { hurried: boolean }) {
  return mountOver({
    stage,
    pace,
    scene: () => scene,
    row: (seat: SeatId) => (rows[seat]?.hidden ? null : (rows[seat] ?? null)),
    card: () => (card.hidden ? null : card),
  });
}

async function mountScene(state: GameState, me: SeatId | null) {
  const made = await loadScene({
    stage,
    board: BOARD,
    state,
    me,
    still: query.has('still'),
    onView(next) {
      places = next;
      over.places(next);
    },
    onTile: (space) => tiles.push(space),
  });
  made.rare = null;
  made.setPad(pad());
  over.setPad(pad());
  void made.setMode(narrow ? 'follow' : 'all');
  return made;
}

export const dev = {
  tiles,
  state: fixed,
  card,
  get over() {
    return over;
  },
  get scene() {
    return scene;
  },
  get places() {
    return places;
  },
  get view() {
    return view;
  },
  act() {
    const [first] = view?.choices() ?? [];
    if (first) view?.act(first);
  },
  // The layer from nothing and back, as a game that is opened and left: the fixed state only. Not `placed`: the scene
  // is still loading.
  remount(placed = true) {
    over.dispose();
    over = mountLayer(calm);
    over.setPad(pad());
    if (placed) over.places(places);
    over.show(fixed, 0);
    over.turn(name);
    over.toast({ title: name, note: name, seat: 1, at: 'board' });
    over.heard(name);
    over.hear({ type: 'rentPaid', seat: 1, to: 0, space: 29, amount: 250_000 }, fixed);
  },
};
Object.assign(window, { dev });

const calm = { hurried: false };
let view: ReturnType<typeof createSession>['view'] | undefined;

if (query.has('recorded')) {
  const session = createSession({
    url: 'ws://recorded',
    open: recordedRoom(Number(query.get('recorded'))),
    token: () => null,
    subscribers(store, pace) {
      over = mountLayer(pace);
      const moves = {
        name: 'scene',
        hear(event: Parameters<Over['hear']>[0]) {
          if (event.type === 'rolled') return scene?.roll(event.dice);
          if (event.type !== 'moved') return;
          const steps = (event.to - event.from + 40) % 40;
          const path = Array.from({ length: steps }, (_, k) => (event.from + k + 1) % 40);
          return scene?.move(event.seat, path, pace.walk);
        },
      };
      return [moves, toasts(store, pace), over];
    },
  });
  view = session.view;
  // The page follows the view with effects; this one looks every frame.
  let board: GameState | null = null;
  let loading = false;
  let toast: unknown;
  const follow = () => {
    requestAnimationFrame(follow);
    const { shown, yourSeat } = session.view;
    if (!shown) return;
    if (!scene) {
      if (loading) return;
      loading = true;
      void mountScene(shown, yourSeat).then((made) => {
        scene = made;
        document.body.dataset.ready = 'true';
      });
    }
    if (shown !== board) {
      board = shown;
      scene?.sync(shown);
      over.show(shown, yourSeat);
    }
    if (session.view.toast !== toast) {
      toast = session.view.toast;
      over.toast(session.view.toast);
    }
    over.heard(session.view.heard);
    const canThrow = session.view.choices().some((choice) => choice.type === 'roll');
    over.turn(canThrow && yourSeat !== null ? (shown.seats[yourSeat]?.name ?? null) : null);
  };
  follow();
} else {
  over = mountLayer(calm);
  scene = await mountScene(fixed, 0);
  over.show(fixed, 0);
  over.turn(name);
  document.body.dataset.ready = 'true';
}
