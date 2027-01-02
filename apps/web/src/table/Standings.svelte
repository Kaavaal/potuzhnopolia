<!-- The four seats by net worth. On a phone one line that opens by a press. -->
<script lang="ts">
import type { SeatId } from '@game/rules';
import { untrack } from 'svelte';
import { flip } from 'svelte/animate';
import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';
import type { GameView } from '../game/view.js';
import { bare, inFull, money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import Counter from './Counter.svelte';
import { placeName } from './places.js';
import { type StandingRow, standingRows } from './standings.js';
import TimeLeft from './TimeLeft.svelte';
import Token from './Token.svelte';

let {
  view,
  zoom,
  held = false,
  onplaces,
}: {
  view: GameView;
  zoom: number;
  // The tour shows the table on a phone too.
  held?: boolean;
  onplaces: (seat: SeatId) => void;
} = $props();

const rows = $derived(view.shown ? standingRows(view.shown, view.table?.seats) : []);
const mine = $derived(rows.find((row) => row.seat === view.yourSeat));
const leader = $derived(rows.find((row) => row.leads));
const turn = $derived(view.shown?.status === 'active' ? view.shown.seats[view.shown.turn] : undefined);
const flipping = $derived({ duration: prefersReducedMotion.current ? 0 : 450, easing: cubicOut });

// What the person has just got or paid, for 6 s; sums that come together are added up.
let flash = $state(0);
let before: number | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
$effect(() => {
  const cash = mine?.cash;
  untrack(() => {
    if (cash === undefined || before === undefined || cash === before) {
      before = cash;
      return;
    }
    flash += cash - before;
    before = cash;
    clearTimeout(timer);
    timer = setTimeout(() => (flash = 0), 6000);
  });
});
$effect(() => () => clearTimeout(timer));
const delta = $derived(flash ? `${flash > 0 ? '+' : '−'}${bare(Math.abs(flash))}` : '');

let open = $state(false);
let line = $state<HTMLButtonElement>();
// The row whose places are told beside it, and where it stands.
let tip = $state<{ seat: SeatId; x: number; y: number } | null>(null);
const told = $derived(rows.find((row) => row.seat === tip?.seat));

// Where the styles make the table a rail.
const RAIL = '(min-width: 961px) and (min-aspect-ratio: 115/100), (min-width: 600px) and (max-height: 500px)';

function tell(event: Event, row: StandingRow) {
  const seat = event.currentTarget as HTMLElement;
  const at = seat.getBoundingClientRect();
  const all = (seat.closest('ol') as HTMLElement).getBoundingClientRect();
  // Beside a rail, under all the rows elsewhere.
  const beside = matchMedia(RAIL).matches;
  tip = {
    seat: row.seat,
    x: beside ? at.right / zoom + 10 : Math.max(8, Math.min(at.left / zoom, innerWidth / zoom - 310)),
    y: beside ? at.top / zoom : all.bottom / zoom + 6,
  };
}

// Focus first: the window gives it back to what had it, on a phone to the line, for the table closes.
function places(row: HTMLElement, seat: SeatId) {
  tip = null;
  (open ? line : row)?.focus({ preventScroll: true });
  open = false;
  onplaces(seat);
}

const names = (spaces: number[]) => spaces.map(placeName).join(', ');

const gapOf = (row: StandingRow, sum: (amount: number) => string) =>
  row.gap ? (row.leads ? uk.standings.ahead(sum(row.gap)) : uk.standings.toLeader(sum(row.gap))) : '';

// Everything a row shows and tells by a hover, in full sums.
const spoken = (row: StandingRow) =>
  [
    `${uk.standings.rank(row.place)}, ${row.name}`,
    row.leads && uk.standings.leads,
    row.mark === 'turn' && uk.standings.turnNow,
    row.mark === 'jail' && uk.standings.inJail,
    (row.mark === 'away' || row.mark === 'offline') && uk.standings[row.mark],
    row.mark === 'bankrupt' && uk.standings.bankrupt,
  ]
    .filter(Boolean)
    .join(', ') +
  `. ${[uk.standings.worthIs(inFull(row.netWorth)), uk.standings.cashIs(inFull(row.cash)), row.seat === view.yourSeat && gapOf(row, inFull)].filter(Boolean).join(', ')}. ` +
  (row.groups
    .map((g) => `${uk.groups[g.id]}${g.whole ? `, ${uk.standings.allOfGroup}` : ''}: ${names(g.spaces)}`)
    .join('. ') || uk.standings.noPlaces);

const summary = $derived(
  [
    uk.standings.label,
    mine && uk.standings.youAre(mine.place),
    mine && uk.standings.cashIs(inFull(mine.cash)),
    leader && leader.seat !== view.yourSeat && uk.standings.leader(leader.name),
    turn && (turn.id === view.yourSeat ? uk.standings.yourTurn : uk.button.friendTurn(turn.name)),
  ]
    .filter(Boolean)
    .join('. '),
);
</script>

<svelte:window
  onpointerdown={(event) => {
    if (!(event.target as Element).closest('.players')) {
      open = false;
      tip = null;
    }
  }}
  onkeydown={(event) => {
    if (event.key !== 'Escape' || (!open && !tip)) return;
    open = false;
    tip = null;
  }}
/>

{#snippet crown()}
  <svg class="crown" viewBox="0 0 20 16" aria-hidden="true"><path d="M2 14 1 3l5 4 4-6 4 6 5-4-1 11z" /></svg>
{/snippet}

<section class={['players', 'plate', { open: open || held }]} aria-label={uk.standings.label}>
  <button
    class="line"
    type="button"
    aria-expanded={open || held}
    aria-label={summary}
    bind:this={line}
    onclick={() => {
      open = !open;
      tip = null;
    }}
  >
    {#if mine}
      <b>{mine.place}</b>
      <Token seat={mine.seat} piece={mine.piece} />
      <span class="sum">
        <span><small>{uk.standings.cash}</small> <strong>{money(mine.cash)}</strong></span>
        {#if delta}<span class={['flash', { minus: flash < 0 }]}>{delta}</span>{/if}
      </span>
    {/if}
    <span class="order" aria-hidden="true">
      {#each rows as row (row.seat)}
        {#if row.leads}{@render crown()}{/if}
        <Token seat={row.seat} piece={row.piece} />
        {#if row.mark === 'turn'}<span class="turn">{uk.standings.turn}</span>{/if}
      {/each}
    </span>
  </button>
  <div class="drop">
    <header aria-hidden="true"><span>{uk.standings.players}</span><span>{uk.standings.worth}</span></header>
    <ol>
      {#each rows as row (row.seat)}
        <li animate:flip={flipping} data-seat={row.seat}>
          <button
            class={['seat', { me: row.seat === view.yourSeat, out: row.mark === 'bankrupt' }]}
            type="button"
            aria-current={row.mark === 'turn' || undefined}
            aria-label={spoken(row)}
            onclick={(event) => places(event.currentTarget, row.seat)}
            onpointerenter={(event) => event.pointerType === 'mouse' && tell(event, row)}
            onpointerleave={(event) => event.pointerType === 'mouse' && (tip = null)}
            onfocus={(event) => event.currentTarget.matches(':focus-visible') && tell(event, row)}
            onblur={() => (tip = null)}
          >
            <span class="pos">{#if row.leads}{@render crown()}{:else}{row.place}{/if}</span>
            <Token seat={row.seat} piece={row.piece} />
            <span class="top">
              <span class="who">{row.name}</span>
              <span class="worth"><Counter value={row.netWorth} /></span>
            </span>
            <span class="low">
              {#if row.seat === view.yourSeat && delta}
                <span class={['flash', { minus: flash < 0 }]}>{delta}</span>
              {:else if row.mark === 'turn' || view.left?.seat === row.seat}
                <span class="turn">{row.mark === 'turn' ? uk.standings.turn : ''} <TimeLeft {view} seat={row.seat} /></span>
              {:else if row.mark}
                <span class="held">{uk.standings[row.mark]}</span>
              {:else}
                <span class="own">
                  <span>{uk.places(row.places)}</span>
                  {#if row.stars}<span>★{row.stars > 1 ? ` ${row.stars}` : ''}</span>{/if}
                </span>
              {/if}
              <span class="cash"><span>{uk.standings.cash}</span> <b><Counter value={row.cash} /></b></span>
            </span>
          </button>
        </li>
      {/each}
    </ol>
  </div>
</section>

{#if tip && told}
  <div class="told" aria-hidden="true" style:left="{tip.x}px" style:grid-template-rows="minmax(0, {tip.y}px) auto">
    <div class="tip plate">
      <b>{told.name}</b>{gapOf(told, money) ? `, ${gapOf(told, money)}` : ''}
      {#if told.groups.length}
        <ul>
          {#each told.groups as group (group.id)}
            <li data-group={group.key}>{group.whole ? '★ ' : ''}{names(group.spaces)}</li>
          {/each}
        </ul>
      {:else}
        <br />{uk.standings.noPlaces}
      {/if}
    </div>
  </div>
{/if}

<style>
  .players {
    position: relative;
    padding: 4px 0 5px;
    --tok: 32px;
  }
  header {
    display: flex;
    justify-content: space-between;
    padding: 4px 12px 2px;
    color: var(--color-text-muted);
    font:
      14px/18px var(--font-label);
  }
  li + li .seat {
    border-top: 1px solid var(--color-divider);
  }
  .seat {
    display: grid;
    grid-template-columns: 18px 32px minmax(0, 1fr);
    grid-template-areas: "pos tok top" "pos tok low";
    column-gap: 8px;
    align-items: center;
    width: 100%;
    height: 100%;
    min-height: 44px;
    padding: 7px 12px 7px 10px;
    text-align: left;
    font-variant-numeric: tabular-nums;
  }
  .seat:hover {
    background: var(--color-hover);
  }
  .seat:focus-visible {
    outline-offset: -3px;
  }
  .seat.me {
    background: color-mix(in srgb, var(--color-seat) 9%, var(--color-surface));
    box-shadow: inset 4px 0 var(--color-seat);
  }
  .seat.me:hover {
    background: color-mix(in srgb, var(--color-seat) 16%, var(--color-surface));
  }
  .seat.out {
    filter: grayscale(1);
  }
  .out :is(.who, .worth) {
    color: var(--color-text-muted);
  }
  .pos {
    grid-area: pos;
    display: grid;
    place-items: center;
    font-weight: 700;
    font-size: 15px;
  }
  .seat > :global(.tok) {
    grid-area: tok;
  }
  .top,
  .low {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .top {
    grid-area: top;
  }
  .low {
    grid-area: low;
    color: var(--color-text-muted);
    font:
      14px/20px var(--font-label);
    white-space: nowrap;
  }
  .who {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font:
      600 17px/22px var(--font-label);
  }
  .worth {
    flex: none;
    font-weight: 700;
    font-size: 16px;
    letter-spacing: -0.02em;
    white-space: nowrap;
  }
  /* where the word has no room it wraps up out of sight, and the sum stays whole */
  .low .cash {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-end;
    justify-content: flex-end;
    column-gap: 0.25em;
    height: 1lh;
    overflow: hidden;
  }
  .low b {
    color: var(--color-text);
    font-weight: 600;
  }
  .own {
    display: flex;
    align-items: center;
    gap: 7px;
    flex: none;
  }
  .turn,
  .held,
  .flash {
    flex: none;
    padding: 0 6px 1px;
    border-radius: 5px;
    font:
      600 14px/17px var(--font-label);
    white-space: nowrap;
  }
  .turn {
    background: var(--color-text);
    color: var(--color-surface);
  }
  .held {
    background: var(--color-surface);
    box-shadow: inset 0 0 0 1.5px var(--color-loss);
    color: var(--color-loss);
  }
  .flash {
    background: var(--color-gain);
    color: var(--color-surface);
  }
  .flash.minus {
    background: var(--color-loss);
  }
  .crown {
    flex: none;
    width: 20px;
    height: 16px;
    fill: var(--color-accent);
    stroke: var(--color-border);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }

  .line {
    display: none;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 44px;
    padding: 0 9px;
    white-space: nowrap;
    --tok: 22px;
  }
  /* what was paid stands under the cash: beside it there is no room for the four pieces */
  .sum {
    display: grid;
    justify-items: start;
    line-height: 20px;
  }
  .line small {
    color: var(--color-text-muted);
    font:
      14px/1.2 var(--font-label);
  }
  .line strong {
    font-size: 16px;
    letter-spacing: -0.02em;
  }
  .order {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    --tok: 20px;
  }
  .order .turn {
    margin-left: -1px;
    padding-inline: 4px;
  }
  .line::after {
    content: "";
    flex: none;
    width: 8px;
    height: 8px;
    margin: -4px 2px 0 1px;
    border: solid;
    border-width: 0 2px 2px 0;
    rotate: 45deg;
  }
  .open .line::after {
    rotate: 225deg;
    margin-top: 4px;
  }

  /* the room over the tip gives way when the tip would not fit under it */
  .told {
    position: fixed;
    z-index: 8;
    inset-block: env(safe-area-inset-top) calc(8px + env(safe-area-inset-bottom));
    display: grid;
    align-content: start;
    pointer-events: none;
  }
  .tip {
    grid-row: 2;
    max-width: 300px;
    padding: 8px 12px 10px;
    font-size: 14px;
  }
  .tip li {
    display: grid;
    grid-template-columns: 12px 1fr;
    gap: 0 7px;
    padding-top: 5px;
  }
  .tip li::before {
    content: "";
    width: 12px;
    height: 12px;
    margin-top: 3px;
    border-radius: 4px;
    background: var(--color-group);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-border) 40%, transparent);
  }

  /* the narrowest phone: the largest cash, the four pieces and the arrow in one line */
  @media (max-width: 380px) {
    .line {
      gap: 4px;
    }
    .order {
      gap: 2px;
    }
  }

  /* above the board the four stand side by side, still in their order */
  @media (max-width: 599.98px), (min-height: 500.02px) and (not ((min-width: 961px) and (min-aspect-ratio: 115/100))) {
    .players {
      padding: 0;
    }
    header {
      display: none;
    }
    ol {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      overflow: hidden;
      border-radius: inherit;
    }
    .seat {
      grid-template-columns: 16px 26px minmax(0, 1fr);
      column-gap: 6px;
      padding: 5px 8px 5px 7px;
      --tok: 26px;
    }
    .crown {
      width: 17px;
    }
    .top,
    .low {
      gap: 5px;
    }
    .worth {
      font-size: 15px;
    }
    .own {
      gap: 3px;
    }
    .held {
      padding-inline: 4px;
      font-size: 13px;
      letter-spacing: -0.02em;
    }
    .who {
      font-size: 16px;
    }
    li + li .seat {
      border-top: 0;
      border-left: 1px solid var(--color-divider);
    }
  }
  /* four in a row are too narrow for their words on a small tablet */
  @media (min-width: 761px) and (max-width: 850px) and (min-height: 501px) {
    ol {
      grid-template-columns: 1fr 1fr;
    }
    li:nth-child(3) .seat {
      border-left: 0;
    }
    li:nth-child(n + 3) .seat {
      border-top: 1px solid var(--color-divider);
    }
  }
  /* a phone: one line, the table drops over what is below it */
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    .line {
      display: flex;
    }
    .drop {
      display: none;
      position: absolute;
      z-index: 6;
      inset: calc(100% + 4px) -2px auto;
      padding-bottom: 5px;
      border: 2px solid var(--color-border);
      border-radius: var(--radius-plate);
      background: var(--color-surface);
      box-shadow: 0 5px 0 var(--color-border);
    }
    .open .drop {
      display: block;
    }
    header {
      display: flex;
    }
    ol {
      display: block;
    }
    .seat {
      grid-template-columns: 18px 32px minmax(0, 1fr);
      column-gap: 8px;
      padding: 7px 12px 7px 10px;
      --tok: 32px;
    }
    li + li .seat {
      border-left: 0;
      border-top: 1px solid var(--color-divider);
    }
  }
  /* a phone on its side has the rail, narrower */
  @media (min-width: 600px) and (max-height: 500px) {
    .players {
      padding: 0;
      overflow: hidden;
    }
    header {
      display: none;
    }
    .seat {
      padding-block: 2px;
      column-gap: 6px;
      --tok: 26px;
    }
    .who {
      font-size: 15px;
      line-height: 18px;
    }
    .worth {
      font-size: 14px;
    }
    .low {
      font-size: 13px;
      line-height: 16px;
    }
  }
</style>
