<!-- All 28 places by group: who holds them and one number of each (design-spec.md section 3). The pictures are cells of
     the one image that also lies under the scene in a place card, so none of them asks the scene for anything. -->
<script lang="ts">
import type { GameState, SeatId } from '@game/rules';
import type { GameView } from '../game/view.js';
import { bare, inFull } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import Panel from './Panel.svelte';
import { placeName } from './places.js';
import { countPlaces, type PlacesFilter, type PlacesGroup, type PlaceTile, placesGroups } from './placesList.js';
import Sum from './Sum.svelte';
import Token from './Token.svelte';
import TradeEntry from './TradeEntry.svelte';

let {
  view,
  shown,
  from,
  marked,
  trade,
  ontrade,
  onpick,
  onclose,
}: {
  view: GameView;
  shown: GameState;
  // What it opens with; `space` has the focus when the window comes back from the card of that place.
  from: { filter: PlacesFilter; seat: SeatId | null; space?: number };
  marked: number | null;
  // Why the person cannot offer a trade, null when they can; undefined: they never do.
  trade: string | null | undefined;
  ontrade: (to: SeatId) => void;
  onpick: (space: number, from: { filter: PlacesFilter; seat: SeatId | null }) => void;
  onclose: () => void;
} = $props();

// svelte-ignore state_referenced_locally (it is only where the window begins)
const { seat, space: back } = from;
// svelte-ignore state_referenced_locally
let filter = $state<PlacesFilter>(from.filter);
let pane = $state<HTMLElement>();

const me = $derived(view.yourSeat);
const whoOf = (id: SeatId) => who(shown.seats[id] as GameState['seats'][number], me);
const filters = $derived([
  { filter: 'all', name: uk.list.all },
  { filter: 'free', name: uk.list.free },
  ...(me === null ? [] : [{ filter: me, name: uk.list.mine }]),
  ...(seat === null || seat === me ? [] : [{ filter: seat, name: whoOf(seat).name }]),
] as { filter: PlacesFilter; name: string }[]);
const asked = $derived(typeof filter === 'number' ? filter : me);
const groups = $derived(placesGroups(shown, filter, asked));
// The other player whose places are listed.
const partner = $derived(typeof filter === 'number' && filter !== me && !shown.seats[filter]?.bankrupt ? filter : null);
const cash = $derived(me === null ? undefined : shown.seats[me]?.cash);

const spoken = (place: PlaceTile) =>
  [
    placeName(place.space),
    place.owner === null ? uk.card.free : place.owner === me ? uk.list.yours : whoOf(place.owner).name,
    `${place.owner === null ? uk.list.price : uk.list.rent} ${inFull(place.amount)}`,
    place.die && uk.list.timesDice,
    place.floors && uk.card.floors(place.floors),
  ]
    .filter(Boolean)
    .join(', ');

// A long name or sum gets narrower, as on the board, and never touches the edge of its tile.
const fit = (_groups: PlacesGroup[]) => (grid: HTMLElement) => {
  const measure = () => {
    const words = [...grid.querySelectorAll<HTMLElement>('.row > b, .sum')];
    const wide = words.map((word) => ((word.parentElement as HTMLElement).clientWidth - 12) / word.offsetWidth);
    words.forEach((word, i) => {
      word.style.transform = (wide[i] as number) < 1 ? `scaleX(${(wide[i] as number).toFixed(3)})` : '';
    });
  };
  measure();
  // In the next frame: a word that changes the grid in the middle of its own measuring is an error in WebKit's console.
  const sizes = new ResizeObserver(() => requestAnimationFrame(measure));
  sizes.observe(grid);
  void document.fonts.ready.then(measure);
  return () => sizes.disconnect();
};

function choose(next: PlacesFilter) {
  filter = next;
  pane?.parentElement?.scrollTo(0, 0);
}
</script>

{#snippet head()}
  <div class="pick" role="group" aria-label={uk.list.which}>
    {#each filters as one (one.filter)}
      <button type="button" aria-pressed={filter === one.filter} onclick={() => choose(one.filter)}>
        <span class="name">{one.name}</span>&nbsp;{countPlaces(shown, one.filter)}
      </button>
    {/each}
  </div>
  {#if partner !== null && trade !== undefined}
    <div class="swap"><TradeEntry closed={trade && uk.trade.closed(trade)} onopen={() => ontrade(partner)} /></div>
  {/if}
  {#if cash !== undefined}
    <p class="purse"><small>{uk.list.youHave}</small> <b><Sum say={(sum) => sum(cash)} /></b></p>
  {/if}
{/snippet}

<Panel title={uk.menu.places} size="places" {view} {onclose} {head} focus={back === undefined}>
  <div class="all" bind:this={pane} {@attach fit(groups)}>
    {#each groups as group (group.id)}
      <section
        class={['set', { four: group.places.length > 3 }]}
        aria-label={uk.groups[group.id]}
        data-group={group.key}
        style:--n={group.places.length}
      >
        <header>
          <h3>{uk.groups[group.id]}</h3>
          {#if group.whole !== null}
            <span class="whole" data-seat={group.whole}>★ {uk.list.whole(whoOf(group.whole))}</span>
          {:else if group.held > 0 && asked !== null}
            <span class="share">
              <span class="name">{uk.list.share(whoOf(asked).of)}</span>&nbsp;{uk.list.shareCount(group.held, group.size)}
            </span>
          {/if}
        </header>
        {#each group.places as place (place.space)}
          <button
            type="button"
            class={[
              'row',
              { own: place.owner !== null, mine: place.owner !== null && place.owner === me, sel: place.space === marked },
            ]}
            data-seat={place.owner}
            data-space={place.space}
            data-focus={place.space === back || undefined}
            aria-label={spoken(place)}
            onclick={() => onpick(place.space, { filter, seat })}
          >
            <span
              class="pic"
              style:background-position="{((place.space % 8) / 7) * 100}% {(Math.floor(place.space / 8) / 4) * 100}%"
            ></span>
            {#if place.owner !== null}
              <Token seat={place.owner} piece={(shown.seats[place.owner] as GameState['seats'][number]).piece} />
            {/if}
            {#if place.floors}<span class="up">{uk.card.floors(place.floors)}</span>{/if}
            <b>{placeName(place.space)}</b>
            <span class={['sum', { die: place.die }]}>
              <small>{place.owner === null ? uk.list.price : uk.list.rent}</small>
              <strong>{bare(place.amount)}{#if place.die}&#8239;×<i></i>{/if}</strong>
            </span>
          </button>
        {/each}
      </section>
    {:else}
      <p class="empty">{uk.list.empty}</p>
    {/each}
  </div>
</Panel>

<style>
  .pick {
    display: flex;
    flex: 1;
    gap: 4px;
    min-width: 0;
    margin-left: -8px;
  }
  .pick button {
    display: flex;
    align-items: center;
    flex: none;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 22px;
    font-weight: 600;
    font-size: 16px;
    white-space: nowrap;
  }
  /* the name of a player gives way, its number does not */
  .pick button:nth-child(4),
  .pick button:nth-child(3):last-child {
    flex: 0 1 auto;
    min-width: 44px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pick button:hover {
    background: var(--color-hover);
  }
  .pick [aria-pressed="true"],
  .pick [aria-pressed="true"]:hover {
    background: var(--color-text);
    color: var(--color-surface);
  }
  .swap {
    flex: none;
    min-width: 0;
  }
  .purse {
    flex: none;
    padding: 0 10px;
    font-size: 16px;
    white-space: nowrap;
  }
  .purse small {
    color: var(--color-text-muted);
    font:
      16px/1.2 var(--font-label);
  }

  .all {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0 8px;
    align-content: start;
  }
  .empty {
    grid-column: 1 / -1;
    padding: 16px 0;
    font-size: 16px;
  }
  /* a group is a tray under its places; heads and places of neighbours stand on common lines */
  .set {
    position: relative;
    isolation: isolate;
    display: grid;
    grid: subgrid / subgrid;
    grid-column: span var(--n);
    grid-row: span 2;
    row-gap: 0;
    margin-bottom: 11px;
  }
  .set::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0 -3px -4px;
    border-radius: 12px;
    background: var(--color-tile);
  }
  .set header {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: end;
    gap: 0 8px;
    min-width: 0;
    padding: 5px 3px 4px;
    font-size: 14px;
    line-height: 1.25;
  }
  h3 {
    /* the square stays beside the first word of a name of two lines */
    display: flex;
    flex: 1 0 auto;
    max-width: 100%;
    font:
      600 15px/1.25 var(--font-text);
  }
  h3::before {
    content: "";
    flex: none;
    width: 13px;
    height: 13px;
    margin: 3px 6px 0 0;
    border-radius: 4px;
    background: var(--color-group);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-border) 40%, transparent);
  }
  .share,
  .whole {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .share {
    display: flex;
    color: var(--color-text-muted);
  }
  .whole {
    padding: 1px 8px 2px;
    border-radius: 10px;
    background: var(--color-seat);
    color: var(--color-on-seat);
    font-weight: 600;
  }

  .row {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    padding: 4px 2px 5px;
    border-radius: 9px;
    background: var(--color-surface);
    box-shadow: inset 0 0 0 1px var(--color-divider);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .row.own {
    background: color-mix(in srgb, var(--color-seat) 13%, var(--color-surface));
    box-shadow: inset 0 0 0 1px var(--color-seat);
  }
  .row.mine {
    box-shadow: inset 0 0 0 3px var(--color-seat);
  }
  .row.sel {
    background: var(--color-accent);
    box-shadow: inset 0 0 0 3px var(--color-border);
  }
  .row.sel small {
    color: var(--color-text);
  }
  .pic {
    width: min(100%, 100px);
    aspect-ratio: 4 / 3;
    background: url(/img/spaces.webp) 0 0 / 800% 500%;
  }
  .row::before {
    content: "";
    order: 1;
    align-self: stretch;
    height: 6px;
    margin: 0 -2px 3px;
    background: var(--color-group);
    box-shadow:
      inset 0 1px color-mix(in srgb, var(--color-border) 30%, transparent),
      inset 0 -1px color-mix(in srgb, var(--color-border) 30%, transparent);
  }
  .row > b,
  .sum {
    order: 2;
    white-space: nowrap;
  }
  .row > b {
    font:
      600 14.5px/1.3 var(--font-label);
    letter-spacing: -0.03em;
  }
  .row:hover > b {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .sum {
    display: flex;
    align-items: baseline;
    justify-content: center;
    column-gap: 4px;
    line-height: 1.25;
  }
  /* the rule of the dice is longer than a sum: it has a line of its own */
  .sum.die {
    flex-wrap: wrap;
  }
  .sum small {
    color: var(--color-text-muted);
    font:
      14px/1.25 var(--font-label);
  }
  .sum strong {
    font-weight: 700;
    font-size: 15.5px;
    letter-spacing: -0.03em;
  }
  .sum i {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin-left: 2px;
    border: 1.5px solid;
    border-radius: 3px;
    background: radial-gradient(circle, currentColor 2px, transparent 2.6px);
    vertical-align: -1.5px;
  }
  .row > :global(.tok) {
    --tok: 26px;
    position: absolute;
    right: 4px;
    top: 4px;
    box-shadow: 0 0 0 2px var(--color-on-seat);
  }
  .up {
    z-index: 1;
    margin: -12px 0 -8px;
    padding: 0 7px 1px;
    border-radius: 6px;
    background: var(--color-text);
    color: var(--color-surface);
    font:
      600 14px/19px var(--font-label);
  }

  /* the sizes follow the width of the window, which is what the container is */
  @container (max-width: 380px) {
    .row > b {
      font-size: 14px;
      letter-spacing: -0.045em;
    }
    .sum {
      column-gap: 3px;
    }
    .sum small {
      letter-spacing: -0.02em;
    }
    .sum strong {
      font-size: 14.5px;
      letter-spacing: -0.045em;
    }
  }
  @container (max-width: 699px) {
    .set.four {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-column: 1 / -1;
      column-gap: 5px;
    }
    .set.four .row > b {
      font-size: 14px;
    }
    .set.four .sum {
      flex-direction: column;
      align-items: center;
    }
    .pick {
      flex-wrap: wrap;
      gap: 2px;
    }
    .purse {
      order: 1;
      flex: 1 0 100%;
      padding: 0 0 6px;
    }
    .swap {
      order: 2;
      flex: 1 0 calc(100% - 6px);
      margin: 0 6px 6px 0;
    }
    .pick button {
      padding: 0 11px;
      font-size: 15px;
    }
  }
  /* wide: tiles of one size, six in a row, on a wide window ten */
  @container (min-width: 700px) {
    .all {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      column-gap: 12px;
      padding-inline: 6px;
    }
    .set::before {
      inset: 0 -5px -5px;
    }
    .set header {
      padding-inline: 4px;
    }
    .row {
      padding-block: 5px 6px;
    }
    .row > b {
      font-size: 16px;
      letter-spacing: -0.01em;
    }
    .sum small {
      font-size: 15px;
    }
    .sum strong {
      font-size: 16px;
    }
    .pic {
      width: min(100%, 94px);
    }
  }
  @container (min-width: 1160px) {
    .all {
      grid-template-columns: repeat(10, minmax(0, 1fr));
    }
    .pic {
      width: 100%;
    }
    .row > b {
      font-size: 15px;
    }
    h3 {
      font-size: 16px;
    }
  }
  @container (min-width: 1290px) {
    .row > b {
      font-size: 16.5px;
      letter-spacing: -0.02em;
    }
  }
</style>
