<!-- The tour (design-spec.md section 19): the screen is dark, one real control stays lit, a card beside it says what it is
     for. Everything else is inert, by GameScreen; only the last step leaves the main button to the person. -->
<script lang="ts">
import { tick, untrack } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { MediaQuery } from 'svelte/reactivity';
import { uk } from '../i18n/uk.js';
import type { Box } from '../over/spot.js';
import { type Pad, PHONE } from '../scene/index.js';
import { SETTLES_IN, settling } from './press.js';
import { beside, GAP, type Side, type Step, stepsOf } from './tour.js';

let {
  table,
  board,
  pad,
  camera,
  last,
  step = $bindable(),
  folded = $bindable(),
  lift = $bindable(),
  onclose,
}: {
  // Where the controls are.
  table: () => HTMLElement;
  // The buildings and the words of the 3D board, null over the still one.
  board: () => Box | null;
  // What the page keeps of the window for itself.
  pad: Pad | null;
  // The 3D board is there, and its camera.
  camera: boolean;
  // What the main button is to the person now.
  last: 'throw' | 'dice' | null;
  // What is lit: the menu and the standings of a phone open by it.
  step: Step | null;
  // There is no room for the card beside the open list: the list stays closed.
  folded: boolean;
  // The room the card takes under the board.
  lift: number;
  onclose: () => void;
} = $props();

const fingers = new MediaQuery(`(pointer: coarse),${PHONE}`);
// A phone on its side: the board keeps its size, only a part of it is lit.
const low = new MediaQuery('(min-width: 600px) and (max-height: 500px)');

// False while something else stands in the place of the main button, such as the bar of a lost connection.
let pressable = $state(true);
const steps = $derived(stepsOf({ camera, last: pressable ? last : null }));
let at = $state(0);
const index = $derived(Math.min(at, steps.length - 1));
const now = $derived(steps[index] as Step);
const text = $derived(uk.tour.steps[now](fingers.current));
const throwing = $derived(now === 'throw');
const label = $derived(index < steps.length - 1 ? uk.tour.next : uk.tour.done);
// The whole board is lit, with the card under it.
const wide = $derived(now === 'board' || (now === 'camera' && fingers.current));

let dialog: HTMLDialogElement;
let card: HTMLElement;
let inner: HTMLElement;
let shade: HTMLElement;
let hole: HTMLElement;
let second: HTMLElement;
let onward = $state<HTMLButtonElement>();
let height = $state(0);
let [width, tall] = $state([0, 0]);
let since = 0;
// On which side of the lit thing the card stands.
let side = $state<Side | null>(null);

const SIDES: Record<Step, readonly Side[]> = {
  board: ['below'],
  players: ['right', 'below'],
  camera: ['above', 'right'],
  menu: ['right', 'left', 'above'],
  throw: ['above', 'right'],
  dice: ['above', 'right'],
};

// A step begins: what the page shows for it, the way in of the card, and the focus.
$effect.pre(() => {
  step = now;
  void [width, tall];
  folded = false;
});
$effect.pre(() => {
  lift = wide && !low.current ? height + GAP + 24 : 0;
});
$effect(() => {
  void now;
  untrack(() => void enter());
});
async function enter() {
  since = performance.now();
  inner.style.animation = 'none';
  void inner.offsetWidth;
  inner.style.animation = '';
  // The main button is given to the person first.
  await tick();
  const active = document.activeElement;
  const main = throwing ? table().querySelector<HTMLButtonElement>('.roll:enabled') : null;
  if (main) main.focus({ preventScroll: true });
  else if (!card?.contains(active) || (active as HTMLButtonElement).disabled) {
    (onward ?? card?.querySelector<HTMLElement>('button:enabled'))?.focus({ preventScroll: true });
  }
}

function around(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const [from, to] = [Math.min, Math.max];
  return [
    from(...boxes.map((box) => box[0])),
    from(...boxes.map((box) => box[1])),
    to(...boxes.map((box) => box[2])),
    to(...boxes.map((box) => box[3])),
  ];
}
const area = (selector: string) =>
  around(
    [...table().querySelectorAll(selector)]
      .map((node) => node.getBoundingClientRect())
      .filter((box) => box.width)
      .map((box) => [box.left, box.top, box.right, box.bottom] as const),
  );

// The board, or the part of it in sight over the card.
function field(): Box {
  const room: Box = [(pad?.left ?? 0) + 8, (pad?.top ?? 0) + 8, innerWidth - 12, innerHeight - height - 8 - GAP - 8];
  const all = board() ?? area('.still-board:not(.waiting)') ?? area('.still-board') ?? room;
  const seen: Box = [
    Math.max(room[0], all[0]),
    Math.max(room[1], all[1]),
    Math.min(room[2], all[2]),
    Math.min(room[3], all[3] + 10),
  ];
  // The camera may look beside it.
  return seen[2] - seen[0] < 60 || seen[3] - seen[1] < 60 ? room : seen;
}

function lit(): Box | null {
  if (wide) return field();
  if (now === 'players') return area('.players, .players .drop');
  if (now === 'camera') return area('.camera button:nth-child(-n + 2)');
  if (now === 'menu') return area('.list') ?? area('.burger');
  return area('.roll');
}

const CORNER = 16;
// A rounded rectangle as a path.
function cut([a, b, c, d]: Box) {
  const r = Math.min(CORNER, (c - a) / 2, (d - b) / 2);
  const arc = `A${r} ${r} 0 0 1 `;
  return `M${a + r} ${b}H${c - r}${arc}${c} ${b + r}V${d - r}${arc}${c - r} ${d}H${a + r}${arc}${a} ${d - r}V${b + r}${arc}${a + r} ${b}Z`;
}
function ring(node: HTMLElement, box: Box | null) {
  node.hidden = !box;
  if (!box) return;
  node.style.translate = `${box[0]}px ${box[1]}px`;
  node.style.width = `${box[2] - box[0]}px`;
  node.style.height = `${box[3] - box[1]}px`;
}

// Every frame the light glides to its thing and stays on it while the window or the camera changes; the card stands
// beside it.
$effect(() => {
  let light: Box | null = null;
  let before = performance.now();
  let frame = requestAnimationFrame(function follow(time) {
    frame = requestAnimationFrame(follow);
    pressable = table().querySelector('.roll') !== null;
    const thing = lit();
    const [far, down] = [innerWidth, innerHeight];
    const also = now === 'menu' && table().querySelector('.list') ? area('.burger') : null;
    // Two lit things side by side must not run into each other.
    const air = also ? 3 : 6;
    const grown = (box: Box): Box => [
      Math.max(4, box[0] - air),
      Math.max(4, box[1] - air),
      Math.min(far - 4, box[2] + air),
      Math.min(down - 4, box[3] + air),
    ];
    const to = thing && grown(thing);
    const two = also && grown(also);
    const share = prefersReducedMotion.current ? 1 : 1 - Math.exp(-Math.max(0, time - before) / 95);
    before = time;
    if (to) {
      const from: Box = light ?? [0, 0, far, down];
      const near = (n: 0 | 1 | 2 | 3) => Math.round((from[n] + (to[n] - from[n]) * share) * 10) / 10;
      light = [near(0), near(1), near(2), near(3)];
    } else light = null;
    ring(hole, light);
    ring(second, two);
    shade.style.clipPath = `path(evenodd, "M0 0H${far}V${down}H0Z${light ? cut(light) : ''}${two ? cut(two) : ''}")`;

    const { width: w, height: h } = card.getBoundingClientRect();
    if (!to) {
      card.style.translate = `${(far - w) / 2}px ${(down - h) / 2}px`;
      side = null;
      return;
    }
    const spot = beside(to, [w, h], [far, down], SIDES[now]);
    if (!spot.clear && !folded) folded = true;
    card.style.translate = `${Math.round(spot.x)}px ${Math.round(spot.y)}px`;
    side = spot.side;
    const flat = spot.side === 'below' || spot.side === 'above';
    const middle = flat ? (to[0] + to[2]) / 2 - spot.x : (to[1] + to[3]) / 2 - spot.y;
    card.style.setProperty('--tail', `${Math.round(Math.max(30, Math.min((flat ? w : h) - 30, middle)))}px`);
  });
  return () => cancelAnimationFrame(frame);
});

$effect(() => {
  const from = document.activeElement;
  dialog.show();
  // Not the first button, which leaves.
  onward?.focus({ preventScroll: true });
  document.body.classList.add('touring');
  return () => {
    document.body.classList.remove('touring');
    if (!left) return;
    // After what was inert is alive again.
    queueMicrotask(() => from instanceof HTMLElement && from.isConnected && from.focus({ preventScroll: true }));
  };
});

// Left by the person, not ended by the throw: the focus goes back where it was.
let left = false;
function leave() {
  left = true;
  onclose();
}
const back = () => {
  at = Math.max(0, index - 1);
};
const go = () => {
  if (index < steps.length - 1) at = index + 1;
};
const next = () => (index < steps.length - 1 ? go() : leave());

function key(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const act = { Escape: leave, ArrowRight: go, ArrowLeft: back }[event.key];
  // An Enter that is still held from the step before must not run through the tour and throw the dice.
  const enter = event.key === 'Enter' && (event.repeat || !(event.target as Element).closest?.('button'));
  if (!act && !enter) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat && event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  if (act) act();
  else if (throwing) table().querySelector<HTMLButtonElement>('.roll')?.click();
  else next();
}

// A double click on «Далі» must not throw the dice.
function click(event: MouseEvent) {
  if (!throwing || performance.now() - since >= SETTLES_IN || card.contains(event.target as Node)) return;
  event.preventDefault();
  event.stopPropagation();
}

// A press on the dark part does nothing and leaves the focus where it is.
function down(event: MouseEvent) {
  const button = (event.target as Element).closest('button');
  if (!button || !(card.contains(button) || throwing)) event.preventDefault();
}
</script>

<svelte:window
  bind:innerWidth={width}
  bind:innerHeight={tall}
  onkeydowncapture={key}
  onclickcapture={click}
  onmousedowncapture={down}
/>

<dialog aria-labelledby="tour-title" aria-describedby="tour-text" bind:this={dialog}>
  <div class="shade" bind:this={shade}></div>
  <div class="hole" bind:this={second} hidden></div>
  <div class="hole" bind:this={hole} hidden>
    {#if wide && now === 'camera'}<div class="pinch"><i></i><i></i></div>{/if}
  </div>
  <section data-side={side} bind:this={card} bind:offsetHeight={height}>
    <div class="step" bind:this={inner}>
      <header>
        <span>{uk.tour.count(index + 1, steps.length)}</span>
        <button class="skip" type="button" onclick={leave}>{uk.tour.skip}</button>
      </header>
      <div role="status">
        <h2 id="tour-title">{text.title}</h2>
        <p id="tour-text">{text.about}</p>
      </div>
      <footer>
        <button class="quiet" type="button" disabled={index === 0} onclick={back}>{uk.tour.back}</button>
        {#if !throwing}
          <button class="primary" type="button" bind:this={onward} onclick={next} {@attach settling(label)}>{label}</button>
        {/if}
      </footer>
    </div>
  </section>
</dialog>

<style>
  dialog {
    position: fixed;
    z-index: 9;
    inset: 0;
    width: auto;
    height: auto;
    max-width: none;
    max-height: none;
    padding: 0;
    overflow: hidden;
    border: 0;
    background: none;
    color: var(--color-text);
    pointer-events: none;
  }
  /* what stands over the board by itself would cover what is lit */
  :global(body.touring :is(.over-note, .over-say, .over-town, .over-values)) {
    visibility: hidden;
  }
  .shade {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--color-border) 66%, transparent);
  }
  .hole {
    position: absolute;
    left: 0;
    top: 0;
    border-radius: 16px;
    box-shadow:
      0 0 0 3px var(--color-accent),
      0 0 14px 5px color-mix(in srgb, var(--color-accent) 45%, transparent);
  }
  section {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: auto;
  }
  .step {
    position: relative;
    width: min(372px, calc(100vw / var(--zoom) - 16px));
    padding: 12px 16px 16px;
    zoom: var(--zoom);
    border: 3px solid var(--color-border);
    border-radius: 18px;
    background: var(--color-surface);
    box-shadow: 0 5px 0 var(--color-border);
    animation: pop 0.3s var(--ease);
  }
  /* the arrow */
  section::after {
    content: "";
    position: absolute;
    width: 18px;
    height: 18px;
    background: var(--color-surface);
    border: solid var(--color-border);
    border-width: 3px 0 0 3px;
  }
  section:not([data-side])::after {
    display: none;
  }
  [data-side="below"]::after {
    left: var(--tail);
    top: 1.5px;
    translate: -50% -50%;
    rotate: 45deg;
  }
  [data-side="above"]::after {
    left: var(--tail);
    top: calc(100% - 1.5px);
    translate: -50% -50%;
    rotate: 225deg;
    box-shadow: -4px -4px 0 -1px var(--color-border);
  }
  [data-side="right"]::after {
    left: 1.5px;
    top: var(--tail);
    translate: -50% -50%;
    rotate: -45deg;
  }
  [data-side="left"]::after {
    left: calc(100% - 1.5px);
    top: var(--tail);
    translate: -50% -50%;
    rotate: 135deg;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-right: -8px;
    color: var(--color-text-muted);
    font-size: 15px;
  }
  .skip {
    min-height: 44px;
    margin: -6px 0 -2px;
    padding: 0 8px;
    border-radius: 9px;
    color: var(--color-text);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .skip:hover {
    background: var(--color-hover);
  }
  h2 {
    font:
      800 20px/1.15 var(--font-display);
    letter-spacing: -0.04em;
  }
  p {
    min-height: 2.7em;
    margin: 5px 0 13px;
    font-size: 16px;
    text-wrap: balance;
  }
  footer {
    display: grid;
    grid-template-columns: 1fr 1.6fr;
    gap: 8px;
  }
  footer button {
    min-height: 48px;
    font-size: 16px;
  }
  .quiet:disabled {
    opacity: 0.4;
  }
  /* two fingers that open and close */
  .pinch {
    position: absolute;
    left: 50%;
    top: 50%;
    rotate: -35deg;
  }
  .pinch i {
    position: absolute;
    width: 52px;
    height: 52px;
    margin: -26px;
    border: 3px solid var(--color-border);
    border-radius: 50%;
    background: var(--color-accent);
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--color-surface) 75%, transparent);
    transform: translateX(74px);
    animation: apart 2.6s ease-in-out infinite;
  }
  .pinch i:first-child {
    transform: translateX(-74px);
    animation-name: apart-left;
  }
  @keyframes apart {
    0%,
    100% {
      transform: translateX(34px);
    }
    50% {
      transform: translateX(92px);
    }
  }
  @keyframes apart-left {
    0%,
    100% {
      transform: translateX(-34px);
    }
    50% {
      transform: translateX(-92px);
    }
  }
  /* a phone on its side */
  @media (min-width: 600px) and (max-height: 500px) {
    .step {
      width: 260px;
      padding: 6px 14px 12px 18px;
    }
    h2 {
      font-size: 18px;
    }
    p {
      margin-bottom: 8px;
      font-size: 15px;
    }
    footer button {
      min-height: 44px;
    }
  }
  @media (min-width: 600px) and (max-width: 760px) and (max-height: 500px) {
    .step {
      width: 240px;
    }
  }
</style>
