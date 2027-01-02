<!-- The game: what stands beside the board and the windows over it (design-spec.md section 3). The board itself, the
     words on it, the toasts and the hint are not here: openGame.svelte.ts puts them in and asks this one what it needs. -->
<script lang="ts">
import { type Mode, ROUND_LIMIT, type SeatId } from '@game/rules';
import { flushSync, tick, untrack } from 'svelte';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import type { Box } from '../over/spot.js';
import { type Pad, PHONE } from '../scene/index.js';
import '../scene/still.css';
import Auction from './Auction.svelte';
import BuildBar from './BuildBar.svelte';
import { offers } from './build.js';
import CameraButtons from './CameraButtons.svelte';
import CardWindow from './CardWindow.svelte';
import ConnectionBar from './ConnectionBar.svelte';
import ConnectionPlate from './ConnectionPlate.svelte';
import type { Camera } from './camera.js';
import Finale from './Finale.svelte';
import Flight from './Flight.svelte';
import Gathering from './Gathering.svelte';
import Gift from './Gift.svelte';
import { giftOf, giftTold, markGiftTold } from './gift.js';
import { go } from './go.js';
import Journal from './Journal.svelte';
import MainButton from './MainButton.svelte';
import Menu, { type MenuItem } from './Menu.svelte';
import { mainButton } from './mainButton.js';
import { newGame } from './newGame.js';
import OfferWindow from './OfferWindow.svelte';
import PlaceCard from './PlaceCard.svelte';
import Places from './Places.svelte';
import Pound from './Pound.svelte';
import type { PlacesFilter } from './placesList.js';
import Recap from './Recap.svelte';
import Result from './Result.svelte';
import Rules from './Rules.svelte';
import SaleWindow from './SaleWindow.svelte';
import Settings from './Settings.svelte';
import SoundButton from './SoundButton.svelte';
import Standings from './Standings.svelte';
import type { Switches } from './switches.js';
import Tour from './Tour.svelte';
import TradeWindow from './TradeWindow.svelte';
import { markToured, type Step, toured } from './tour.js';
import { closedBy, partnerFor } from './trade.js';
import { zoomOf } from './zoom.js';

let {
  view,
  picture,
  gameId,
  switches,
  camera,
  flight = null,
  landed = true,
  bounds = () => null,
}: {
  view: GameView;
  gameId: string;
  // Draws a building into the canvas of its card, and stops when the returned function is called. Not there before the
  // scene is.
  picture: ((canvas: HTMLCanvasElement, space: number, floors: number) => () => void) | undefined;
  switches: Switches;
  // Not there before the 3D board is, nor over the still one.
  camera?: Camera | undefined;
  // While the flight that opens the game goes: what ends it.
  flight?: (() => void) | null;
  // The board has come and no flight is due.
  landed?: boolean;
  // Where the buildings and the words of the 3D board are in the window.
  bounds?: () => Box | null;
} = $props();

const shown = $derived(view.shown);
const last = $derived(shown ? shown.round >= ROUND_LIMIT[shown.mode] : false);

// The space whose card is read; the board gives it by `select`.
let selected = $state<number | null>(null);
export function select(space: number | null) {
  selected = space;
  listed = null;
}

// The window of the menu, and what the places open with.
let opened = $state<MenuItem | null>(null);
type From = { filter: PlacesFilter; seat: SeatId | null; space?: number };
let from = $state.raw<From>({ filter: 'all', seat: null });
// Where in the places the open card was pressed: it closes back there.
let listed: From | null = null;
// What had the focus before the places, for when they close the second time.
let opener: Element | null = null;
function openPlaces(next: From) {
  from = next;
  opened = 'places';
}
const close = () => {
  opened = null;
};
async function pick(space: number, at: From) {
  opened = null;
  select(space);
  listed = { ...at, space };
  await tick();
  opener = document.activeElement;
  // A purchase keeps its card, the space is only marked.
  root.querySelector<HTMLElement>('.card > .close')?.focus({ preventScroll: true });
}
function closeCard() {
  const back = listed;
  select(null);
  if (!back) return;
  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  openPlaces(back);
}

// The purchase: asked by the choices, and after «Купити» it stays while the purchase is shown.
let pressed = $state<number | null>(null);
const offered = $derived(
  shown && view.yourSeat !== null && view.choices().some((choice) => choice.type === 'buy')
    ? (shown.seats[view.yourSeat]?.position ?? null)
    : null,
);
const sold = $derived(pressed !== null && view.playing && !shown?.deeds[pressed] ? pressed : null);
const buying = $derived(offered ?? sold);
// The auction, drawn from the state on the screen: a new value with each bid.
const lot = $derived(shown?.auction ?? null);
// A purchase or an auction takes the place of the card that was read, and leaves none behind.
$effect(() => {
  void [buying, lot];
  selected = null;
});
// Nothing came of the press: it was refused.
$effect(() => {
  if (view.ready && !view.playing) pressed = null;
});

let late = $state(false);
// There is no game to go on with, and the plate that says so stands alone. The end of a game stays: it
// asks nothing of the room.
const over = $derived(view.connection === 'gone' || view.connection === 'outdated');
const cutOff = $derived(late || over);
const offer = $derived(view.choices().some((c) => c.type === 'declineTrade') ? (shown?.trade ?? null) : null);

// The person's own offer: why it is closed, null when it is open, undefined for who does not play.
const closed = $derived.by(() => {
  const me = view.yourSeat;
  return !shown || me === null || shown.seats[me]?.bankrupt ? undefined : closedBy(shown, me, view.playing);
});
// Whom it opens with, and the place whose card led to it.
let swap = $state.raw<{ to: SeatId; space?: number | undefined } | null>(null);
function openTrade(to?: SeatId, space?: number) {
  const other = to ?? (shown && view.yourSeat !== null ? partnerFor(shown, view.yourSeat) : undefined);
  if (closed !== null || other === undefined) return;
  select(null);
  swap = { to: other, space };
  opened = 'trade';
}
async function closeTrade() {
  opened = null;
  await tick();
  // What had the focus may be gone with the card.
  if (document.activeElement === document.body)
    controls?.querySelector<HTMLElement>('.roll')?.focus({ preventScroll: true });
}
// The turn has gone on without the person, or from another tab.
$effect(() => {
  if (closed !== null && opened === 'trade') opened = null;
});
const waitable = $derived.by(() => {
  const choices = view.choices();
  return choices.some((c) => c.type === 'payFine') && choices.some((c) => c.type === 'wait');
});

const finished = $derived(shown?.status === 'finished' && !view.playing);
let dismissed = $state(false);
let bankruptRound = $state<number | null>(null);
$effect(() => {
  if (view.sale && view.sale.bankrupt !== null) bankruptRound = view.sale.bankrupt;
});

// The podium has the whole window, and the result leaves it a part.
$effect(() => {
  if (!view.finale) return;
  select(null);
  opened = null;
});
let taken = $state.raw<Partial<Pad>>({});
export const beside = () => (view.finale ? taken : null);

// The length that is being asked for.
let creating = $state<Mode | null>(null);
let failed = $state<string | null>(null);
// Without a length it repeats the one just played.
async function again(mode = shown?.mode) {
  const me = view.yourSeat === null ? undefined : shown?.seats[view.yourSeat];
  if (!me || !mode) return go('/');
  if (creating) return;
  creating = mode;
  // With friends a new table gathers, and the others get its link.
  failed = await newGame(me, mode, view.friends);
  creating = failed === null ? mode : null;
  // With the window closed the failure has to be seen somewhere.
  if (failed) dismissed = false;
}

// The gift of a short game, once.
const gift = $derived(shown ? giftOf(shown, view.yourSeat) : null);
let told = $state(untrack(() => giftTold(gameId)));
$effect(() => {
  if (gift && !told) markGiftTold(gameId);
});

// The windows that ask, the first open one is shown and the main button is not there. `holds`: the playback waits
// for the person. A later slice adds its line here.
const windows = $derived([
  { open: gift !== null && !told, show: present, holds: true },
  { open: view.finale && view.playing, show: parade },
  { open: view.drawn !== null, show: drawnCard, holds: true },
  { open: view.sale !== null, show: sale, holds: true },
  { open: buying !== null, show: purchase },
  { open: lot !== null, show: bidding },
  { open: offer !== null && !cutOff, show: offering },
  { open: finished && !dismissed, show: result },
]);
const asking = $derived(
  windows.find((window) => window.open && (!over || window.show === parade || window.show === result)),
);
export const asks = () => asking !== undefined || opened !== null;
const holds = $derived(asking?.holds === true);
$effect(() => {
  if (holds) return view.hold();
});

// The bar of floors stands aside for a window that asks and for a card, which has its own button.
const building = $derived(shown && !asking && selected === null ? offers(shown, view.yourSeat) : []);
let buildHeight = $state(0);

// With friends nobody waits for what is only read: it closes when the person must decide. When their time has ended,
// what asked closes too, and the page shows what the room did.
// What is opened while the decision already stands stays.
let decision = '';
$effect(() => {
  if (!view.friends || !shown || view.yourSeat === null || view.choices().length === 0) return;
  const { round, turn, phase, auction, seats } = shown;
  const next = [round, turn, phase, auction?.price, seats[view.yourSeat]?.position].join();
  if (next === decision) return;
  decision = next;
  opened = null;
  select(null);
});
const away = $derived(view.away);
$effect(() => {
  if (!away && !over) return;
  opened = null;
  select(null);
});
$effect(() => {
  if (!away && !view.missed) return;
  told = true;
  if (untrack(() => opened) === 'tour') opened = null;
  if (view.sale?.bankrupt === null) view.closeSale();
  if (view.drawn) view.closeDrawn();
});

const main = $derived(
  mainButton(shown, view.yourSeat, { playing: view.playing, ready: view.ready, waits: view.stopped }),
);

function press() {
  // The keyboard is still on it: as with no focus at all, the key ends what moves.
  if (main?.off) return view.hurry();
  selected = null;
  if (opened === 'tour') opened = null;
  if (main?.kind === 'move' && main.action) view.act(main.action);
  else if (main?.kind === 'skip') view.skip();
  else if (main?.kind === 'next') view.hurry();
  else if (main?.kind === 'again') void again();
}

let root: HTMLElement;
let board: HTMLElement;
let controls = $state<HTMLElement>();
const pressMain = () => controls?.querySelector<HTMLButtonElement>('.roll')?.click();
// Space makes the person's move too, and Enter, while nothing else has the focus. In any other turn they hurry it,
// and go on to the next one when the button says so.
// Space is a press when it is let go, if nothing was dragged with it.
let spaceDown = false;
function key(event: KeyboardEvent) {
  const space = event.type === 'keyup' && event.key === ' ' && spaceDown;
  if (event.key === ' ' && !event.repeat) spaceDown = event.type === 'keydown';
  const enter = event.type === 'keydown' && event.key === 'Enter' && !event.repeat;
  // The title of a window has the focus only so that the keyboard is there: it takes no key.
  if ((!space && !enter) || !document.activeElement?.matches('body, h2')) return;
  if (document.querySelector('dialog[open]')) return;
  if (main?.kind === 'next' || (main?.kind === 'move' && !main.off)) pressMain();
  else view.hurry();
}

// Where the keyboard is, and where it was outside the card that asks. A card, a window or a button that goes takes the
// focus with it: then it is where it was, or on the main button, which comes anew. Who plays with no focus, by Space and
// Enter alone, or by the mouse, stays so.
let focused: Element | null = null;
let home: Element | null = null;
// It is, or was, on the main button.
let held = $state(false);
function keep({ target }: FocusEvent) {
  if (!(target instanceof Element) || !target.matches(':focus-visible') || target.closest('dialog')) return;
  focused = target;
  if (!target.closest('.ui, .controls, .recap')) return;
  home = target;
  held = target.matches('.roll');
}
$effect(() => {
  void [shown, asking?.show, main?.kind, main?.off, view.ready, view.recap, selected];
  void tick().then(() => {
    if (!home || document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
    // Tab has left the page.
    if (focused?.isConnected && !(focused as HTMLButtonElement).disabled) return;
    if (!home.isConnected || home.matches(':disabled')) held = true;
    // The main button may still be off.
    flushSync();
    const there = held ? controls?.querySelector('.roll') : home;
    (there as HTMLElement | undefined)?.focus({ preventScroll: true });
  });
});

// The person may throw the dice, by a press on them too: their name for the hint.
const throws = $derived(
  !away && !asking && !flight && opened !== 'tour' && selected === null && main?.action?.type === 'roll' && !main.off,
);

// The tour (Tour.svelte): what it lights, whether that stays closed, the room its card takes under the board.
const touring = $derived(opened === 'tour');
let step = $state<Step | null>(null);
let folded = $state(false);
let lift = $state(0);
const shows = (what: Step) => touring && step === what && !folded;
const bankrupt = $derived(view.yourSeat !== null && shown?.seats[view.yourSeat]?.bankrupt);
// The step of the main button: the throw, or the bots' turns that lead to it. Any other use of it has no step.
const lastStep = $derived(
  asking || !main ? null : main.action?.type === 'roll' ? 'throw' : main.kind === 'skip' && !bankrupt ? 'dice' : null,
);
// Once per browser by itself, at the person's first throw. It is remembered when it begins, from the menu too.
const welcome = $derived(throws && landed && !view.friends && opened === null);
$effect(() => {
  if (welcome && !toured()) opened = 'tour';
});
// The game stands still meanwhile; with friends it does not.
$effect(() => {
  if (!touring) return;
  markToured();
  return view.hold(!view.friends);
});
// What opens by itself meanwhile, after a snapshot, takes its place; what asked before the tour waits under it.
let under: unknown;
$effect(() => {
  const window = asking?.show;
  if (touring && (over || (window && window !== under))) opened = null;
  under = window;
});

// For the hint and the dice.
export const thrower = () => (throws && view.yourSeat !== null ? (shown?.seats[view.yourSeat]?.name ?? null) : null);
export const toss = pressMain;

// The space that is asked about: marked on the board and brought into sight.
const asked = $derived(selected ?? buying ?? lot?.space ?? null);
export const marked = () => asked;

// The scene goes in here, under everything else.
export const stage = () => board;

// What the layer over the board asks for (over/): it flies coins to a seat and keeps its notes
// off the plates. A closed table on a phone shows a seat only as its sign in the line.
export function row(seat: SeatId): Element | null {
  const listed = root.querySelector(`li[data-seat="${seat}"]`);
  return listed?.getBoundingClientRect().width ? listed : root.querySelector(`.order [data-seat="${seat}"]`);
}
export const card = (): Element | null => root.querySelector('.card');
export const plates = (): Element[] => [
  ...root.querySelectorAll('.recap, .list, .open > .drop, .build, .home, .pound, .quiet:not(.floor), .roll'),
];

let width = $state(0);
let height = $state(0);
const zoom = $derived(zoomOf(width, height));

// What the page keeps of the window for itself, by the look's numbers: beside a rail the main button lies on the edge
// of the table, else the board stands between the standings and the buttons.
let pad = $state.raw<Pad | null>(null);
let playersHeight = $state(0);
const started = $derived(shown !== null);
$effect(() => {
  void [width, height, zoom, playersHeight];
  if (!started) return;
  const box = (part: string) => (root.querySelector(part) as Element).getBoundingClientRect();
  const ui = box('.ui');
  pad =
    ui.width < innerWidth / 2
      ? { left: ui.right + 8, right: 4, top: 2, bottom: 34 }
      : { left: 0, right: 0, top: box('.players-area').bottom + 6, bottom: innerHeight - box('.menu-area').top + 6 };
});
// On a phone the board makes room for an open card, so that the piece stays in sight.
let cover = $state.raw<Partial<Pad>>({});
let middle = $state<HTMLElement>();
let middleHeight = $state(0);
// The bar of floors takes its own room, so that no price lies under it.
let barRoom = $state.raw<Partial<Pad>>({});
$effect(() => {
  void [pad, buying, selected, middleHeight, buildHeight, building.length];
  if (touring) {
    cover = barRoom = lift ? { bottom: Math.max(lift, pad?.bottom ?? 0) } : {};
    return;
  }
  const at = root.querySelector('.card') && matchMedia(PHONE).matches && middle?.getBoundingClientRect();
  const bar = root.querySelector('.build')?.getBoundingClientRect();
  // A phone on its side has it at the right edge.
  const room: Partial<Pad> = !bar
    ? {}
    : bar.left > innerWidth / 2
      ? { right: innerWidth - bar.left + 6 }
      : { bottom: innerHeight - bar.top + 6 };
  barRoom = room;
  if (!at) cover = room;
  else cover = height <= 500 ? { right: innerWidth - at.left + 6 } : { bottom: innerHeight - at.top + 6 };
});
export const room = () => ({ pad, cover, bar: barRoom, zoom });
</script>

<svelte:window
  bind:innerWidth={width}
  bind:innerHeight={height}
  onkeydown={key}
  onkeyup={key}
  onpointerdown={() => {
    spaceDown = false;
    home = null;
    held = false;
  }}
  onfocusin={keep}
/>

{#snippet present()}
  {#if gift && shown}<Gift {view} {shown} {gift} onclose={() => (told = true)} />{/if}
{/snippet}
{#snippet drawnCard()}
  {#if view.drawn}<CardWindow {view} drawn={view.drawn} {picture} />{/if}
{/snippet}
{#snippet sale()}
  {#if view.sale && shown}<SaleWindow {view} {shown} sale={view.sale} />{/if}
{/snippet}
{#snippet purchase()}
  {#if buying !== null && shown}
    {#key buying}
      <PlaceCard {view} {shown} {picture} space={buying} buying sold={sold !== null} onbuy={() => (pressed = buying)} />
    {/key}
  {/if}
{/snippet}
{#snippet bidding()}
  {#if lot && shown}
    {#key lot.space}<Auction {view} {shown} {picture} {lot} />{/key}
  {/if}
{/snippet}
{#snippet offering()}
  {#if offer && shown}<OfferWindow {view} {shown} trade={offer} />{/if}
{/snippet}
{#snippet parade()}
  <Finale {view} />
{/snippet}
{#snippet result()}
  {#if shown}
    <Result
      {view}
      {shown}
      {bankruptRound}
      error={failed}
      busy={creating}
      onagain={again}
      onplace={(pad) => (taken = pad)}
      onclose={() => {
        dismissed = true;
        view.closeFinale();
      }}
    />
  {/if}
{/snippet}

<div
  class={['table', { waitable, finale: view.finale, flying: flight, zooms: camera, moved: camera?.changed }]}
  style:--zoom={zoom}
  bind:this={root}
>
  <!-- until the scene has come the picture of the board lies here, then it goes from under it -->
  <div
    class={['still', 'stage', { ready: picture }]}
    role="img"
    aria-label={uk.board}
    inert={touring}
    bind:this={board}
    style:--left={pad && `${pad.left}px`}
    style:--right={pad && `${pad.right}px`}
    style:--top={pad && `${pad.top}px`}
    style:--bottom={pad && `${pad.bottom}px`}
  >
    <div class="still-board waiting"></div>
  </div>

  {#if shown}
    <div class="ui" inert={touring}>
      <header class="head plate">
        <h1>{uk.title}</h1>
        <p class={['round', { last }]}>
          {last ? uk.head.lastRound : uk.head.round(shown.round, ROUND_LIMIT[shown.mode])}
        </p>
        <SoundButton {switches} />
      </header>
      <div class="players-area" bind:clientHeight={playersHeight}><Standings {view} {zoom} held={shows('players')} onplaces={(seat) => openPlaces({ filter: seat, seat })} /></div>
      <div class="menu-area"><Menu
          trade={closed}
          held={shows('menu')}
          onopen={(item) => {
            if (item === 'places') return openPlaces({ filter: 'all', seat: null });
            if (item === 'trade') return openTrade();
            if (item === 'tour') select(null);
            opened = item;
          }}
        /></div>
      {#if camera && !view.finale}<div class="camera-area"><CameraButtons {camera} /></div>{/if}
    </div>
  {/if}

  <div class="controls" inert={touring && step !== 'throw'} bind:this={controls}>
    <div>
      <ConnectionBar {view} bind:late>
        {#if (!asking || asking.show === bidding) && main && !flight}
          {#if shown}<Pound {view} {shown} />{/if}
          {#if building.length}<BuildBar {view} offers={building} bind:height={buildHeight} />{/if}
          <MainButton {view} {main} {held} onpress={press} />
        {/if}
      </ConnectionBar>
    </div>
  </div>

  {#if shown}
    <div class="middle" inert={touring}>
      <div bind:this={middle} bind:clientHeight={middleHeight}>
        {#if asking?.show === purchase}
          {@render purchase()}
        {:else if asking?.show === bidding}
          {@render bidding()}
        {:else if selected !== null}
          <PlaceCard {view} {shown} {picture} space={selected} trade={closed} ontrade={openTrade} onclose={closeCard} />
        {:else if !asking && view.recap}
          <Recap {view} {shown} />
        {/if}
      </div>
    </div>

    {#if asking?.show === present}{@render present()}
    {:else if asking?.show === drawnCard}{@render drawnCard()}
    {:else if asking?.show === sale}{@render sale()}
    {:else if asking?.show === offering}{@render offering()}
    {:else if asking?.show === parade}{@render parade()}{:else if asking?.show === result}{@render result()}{/if}
    {#if opened === 'places'}
      <Places {view} {shown} {from} marked={asked} trade={closed} ontrade={openTrade} onpick={pick} onclose={close} />
    {:else if opened === 'trade' && swap && view.yourSeat !== null}
      <TradeWindow {view} {shown} me={view.yourSeat} to={swap.to} space={swap.space} onclose={closeTrade} />
    {:else if opened === 'journal'}
      <Journal {view} onclose={close} />
    {:else if opened === 'rules'}
      <Rules {view} mode={shown.mode} onclose={close} />
    {:else if opened === 'settings'}
      <Settings {view} {camera} {switches} onclose={close} />
    {:else if touring}
      <Tour
        table={() => root}
        board={bounds}
        {pad}
        camera={camera !== undefined}
        last={lastStep}
        bind:step
        bind:folded
        bind:lift
        onclose={close}
      />
    {/if}
  {/if}
  {#if view.gathering && !over}
    <Gathering {view} table={view.gathering} {gameId} />
  {/if}
  <ConnectionPlate {view} />
  {#if flight}<Flight onend={flight} />{/if}
</div>

<style>
  .table {
    /* on a phone: the main button with its margins, then with the quiet one over it */
    --foot: 82px;
    position: fixed;
    inset: 0;
  }
  .table.waitable {
    --foot: 204px;
  }
  /* in the pound with too little cash: the line over the main button */
  .table:not(.waitable):has(:global(.pound)) {
    --foot: 142px;
  }
  .table.finale > :is(.ui, .controls, .middle) {
    visibility: hidden;
  }
  .stage {
    --top: calc(114px + env(safe-area-inset-top));
    --bottom: calc(82px + env(safe-area-inset-bottom));
  }
  .stage > :global(canvas) {
    animation: come 0.5s;
  }
  .waiting {
    transform-origin: 0 0;
    transition: transform 0.35s ease-out;
  }
  .ready > .waiting {
    visibility: hidden;
    transition:
      transform 0.35s ease-out,
      visibility 0s 0.6s;
  }
  @keyframes come {
    from {
      opacity: 0;
    }
  }
  .ui {
    position: absolute;
    z-index: 2;
    inset: calc(8px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom))
      calc(8px + env(safe-area-inset-left));
    display: grid;
    grid-template:
      "head head head" auto
      "players players players" auto
      ". . ." 1fr
      ". camera menu" auto / minmax(0, 1fr) auto 72px;
    gap: 8px 0;
    zoom: var(--zoom);
    pointer-events: none;
  }
  .ui > * {
    pointer-events: auto;
  }
  .ui:has(:global([aria-expanded="true"], .tip)) {
    z-index: 7;
  }
  .head {
    grid-area: head;
    display: flex;
    align-items: center;
    gap: 8px 14px;
    min-height: 46px;
    padding: 0 14px;
  }
  h1 {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font:
      800 18px/1.3 var(--font-display);
    letter-spacing: -0.04em;
  }
  .round {
    margin-left: auto;
    font-weight: 600;
    white-space: nowrap;
  }
  .round.last {
    padding: 0 6px;
    border-radius: 6px;
    background: var(--color-accent);
  }
  .players-area {
    grid-area: players;
  }
  .menu-area {
    grid-area: menu;
    display: grid;
    margin: 0 0 4px 8px;
  }
  .camera-area {
    grid-area: camera;
    align-self: end;
    margin: 0 0 4px 8px;
  }
  /* while the camera flies there is only the land */
  .flying > :is(.ui, .controls, .middle) {
    visibility: hidden;
    opacity: 0;
  }
  /* an open card would cover what the tour lights */
  .middle[inert] {
    visibility: hidden;
  }
  .flying :global(.over-labels .behind) {
    opacity: 0;
  }
  .ui,
  .controls {
    transition: opacity 0.35s;
  }
  .controls {
    /* what the camera buttons take beside it */
    --beside: 0px;
    position: absolute;
    z-index: 2;
    left: calc(8px + env(safe-area-inset-left));
    right: calc(88px + var(--beside) + env(safe-area-inset-right));
    bottom: calc(8px + env(safe-area-inset-bottom));
    zoom: var(--zoom);
  }
  .controls > div {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .middle {
    position: absolute;
    z-index: 4;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
    zoom: var(--zoom);
  }
  .middle > div {
    display: grid;
    justify-items: center;
    width: min(500px, calc(100vw - 16px));
  }
  .middle > div > :global(*) {
    pointer-events: auto;
  }
  .middle :global(.recap) {
    translate: 0 110px;
  }
  @media (max-height: 720px) {
    .middle :global(.recap) {
      translate: none;
    }
  }

  .zooms .controls {
    --beside: 170px;
  }
  @media (min-width: 761px) and (max-aspect-ratio: 115/100) {
    /* the place of the way back is kept, so that nothing beside it moves */
    .camera-area {
      width: 162px;
    }
    .middle > div {
      width: 450px;
    }
    /* between the pieces of the far row and those of the near one */
    .middle :global(.card.lot) {
      translate: 0 32px;
    }
  }
  /* a rail beside the board on a landscape window */
  @media (min-width: 961px) and (min-aspect-ratio: 115/100), (min-width: 600px) and (max-height: 500px) {
    .stage {
      --left: calc(284px * var(--zoom) + env(safe-area-inset-left));
      --right: 4px;
      --top: 2px;
      --bottom: 34px;
    }
    .ui {
      right: auto;
      width: 268px;
      grid-template:
        "head menu" auto
        "players players" auto
        ". ." 1fr
        "camera camera" auto / minmax(0, 1fr) 60px;
      column-gap: 8px;
    }
    .head {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 2px;
      padding: 7px 12px;
    }
    h1 {
      grid-column: 1 / -1;
      font-size: 17px;
    }
    .round {
      margin: 0;
      justify-self: start;
    }
    .menu-area {
      margin: 0;
    }
    .camera-area {
      margin-left: 0;
    }
    .controls {
      left: calc(284px + env(safe-area-inset-left));
      right: calc(8px + env(safe-area-inset-right));
      display: grid;
      justify-content: center;
    }
    .controls > div {
      width: 340px;
      max-width: calc(100vw / var(--zoom) - 292px - env(safe-area-inset-left) - env(safe-area-inset-right));
    }
    .middle {
      left: calc(284px + env(safe-area-inset-left));
    }
  }
  /* a phone */
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    .stage {
      --top: calc(94px + env(safe-area-inset-top));
    }
    .ui {
      top: calc(6px + env(safe-area-inset-top));
    }
    .zooms .controls {
      --beside: 0px;
    }
    .moved .controls {
      --beside: 58px;
    }
    .head {
      gap: 8px;
      min-height: 34px;
      padding: 0 12px;
    }
    /* «Останнє коло!» and the sound stand beside it on the narrowest phone too */
    h1 {
      font-size: min(17px, 4.3vw);
    }
    /* what asks or tells stands over the button, under the thumb */
    .middle {
      top: auto;
      bottom: calc(var(--foot) + env(safe-area-inset-bottom));
    }
    .middle > div {
      width: calc(100vw - 16px);
    }
    .middle :global(.recap) {
      translate: none;
    }
  }
  /* a phone on its side: the button in the rail, the cards at the right edge */
  @media (min-width: 600px) and (max-height: 500px) {
    .ui {
      width: 250px;
      gap: 6px 8px;
    }
    .head {
      padding-block: 5px;
    }
    .controls {
      left: calc(8px + env(safe-area-inset-left));
      right: auto;
      bottom: max(6px, env(safe-area-inset-bottom));
    }
    .controls > div {
      gap: 4px;
      width: 250px;
    }
    /* the rail is full: the way back stands beside it, the right edge is for the cards and the bar of floors */
    .camera-area {
      position: fixed;
      top: calc(6px + env(safe-area-inset-top));
      left: calc(284px + env(safe-area-inset-left));
      margin: 0;
    }
    .middle {
      left: auto;
      right: calc(8px + env(safe-area-inset-right));
      top: auto;
      bottom: calc(10px + env(safe-area-inset-bottom));
    }
    .middle > div {
      width: min(330px, calc(100vw - 280px - env(safe-area-inset-left) - env(safe-area-inset-right)));
    }
    .middle :global(.recap) {
      translate: none;
    }
  }
</style>
