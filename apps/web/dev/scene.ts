// Development page, not a page of the game: the scene alone with a fixed state.
// ?me=2 &time=1 (evening) &view=all|follow|far &pad=left,right,top,bottom &still (no WebGL) &empty (no scene yet)
import { BOARD } from '@game/rules';
import '../src/fonts.css';
import { loadScene, type Pad, type Scene, type SceneState } from '../src/scene/index.js';
import { MOCKUP } from '../test/fixtures/mockup.js';

const query = new URLSearchParams(location.search);
const stage = document.getElementById('stage') as HTMLElement;

// The room the mock-up's interface takes at the three sizes of the comparison, so that the camera stands where it does there.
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

async function mount(state: SceneState = MOCKUP, me: number | null = Number(query.get('me') ?? 0)) {
  const reduced = () => dev.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const onDice = () => {
    dev.presses++;
  };
  const onTile = (space: number) => {
    dev.tiles.push(space);
  };
  const still = query.has('still');
  const scene = await loadScene({ stage, board: BOARD, state, me, reduced, onDice, onTile, still });
  const view = query.get('view');
  scene.setPad(pad());
  void scene.setMode(view === 'all' || view === 'follow' || view === 'far' ? view : narrow ? 'follow' : 'all');
  void scene.day(Number(query.get('time') ?? 0));
  scene.rare = null;
  return scene;
}

export const dev = {
  board: BOARD,
  state: MOCKUP,
  mount,
  scene: undefined as Scene | undefined,
  /** A test switches motion with it in the middle of a task, where no frame can come between. */
  reduced: undefined as boolean | undefined,
  /** How many times the dice were pressed while armed. */
  presses: 0,
  /** The spaces that were pressed, in order. */
  tiles: [] as number[],
};
Object.assign(window, { dev });
if (!query.has('empty')) dev.scene = await mount();
document.body.dataset.ready = 'true';
