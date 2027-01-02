<!-- A place in the trade windows: to choose with `onpress`, or only shown in an offer. -->
<script lang="ts">
import { BOARD, GROUPS, type Seat, type Space } from '@game/rules';
import { bare, inFull } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import { placeName } from './places.js';
import Sum from './Sum.svelte';
import Token from './Token.svelte';

let {
  space,
  owner,
  floors = 0,
  trades = true,
  chosen = false,
  completesFor,
  focus = false,
  onpress,
}: {
  space: number;
  owner: Seat;
  floors?: number;
  trades?: boolean;
  chosen?: boolean;
  // The seat whose district it would make whole; 'you': the person's.
  completesFor?: Seat | 'you' | undefined;
  focus?: boolean;
  onpress?: () => void;
} = $props();

const name = $derived(placeName(space));
const price = $derived((BOARD[space] as Space).price ?? 0);
const group = $derived(GROUPS.findIndex(({ spaces }) => spaces.includes(space)));
const key = $derived(group < 8 ? String(group) : GROUPS[group]?.id);
const spoken = $derived(
  [
    name,
    uk.groups[GROUPS[group]?.id ?? ''],
    uk.trade.spoken.price(inFull(price)),
    completesFor === 'you' && uk.trade.spoken.completes,
    completesFor && completesFor !== 'you' && uk.trade.spoken.lacks(who(completesFor, null)),
    !trades && uk.trade.spoken.floors,
  ]
    .filter(Boolean)
    .join(', '),
);

// A long name gets narrower, as on the board.
const fit = (_name: string) => (word: HTMLElement) => {
  const measure = () => {
    const wide = ((word.parentElement as HTMLElement).clientWidth - 12) / word.offsetWidth;
    word.style.transform = wide < 1 && wide > 0 ? `scaleX(${wide.toFixed(3)})` : '';
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(word.parentElement as HTMLElement);
  void document.fonts.ready.then(measure);
  return () => sizes.disconnect();
};
</script>

{#snippet inside()}
  <span class="pic" style:background-position="{((space % 8) / 7) * 100}% {(Math.floor(space / 8) / 4) * 100}%"></span>
  <span class="bar"></span>
  {#if floors}<span class="floors">{uk.card.floors(floors)}</span>{/if}
  <b {@attach fit(name)}>{name}</b>
  <span class="sum">
    {#if trades}<small>{uk.trade.price}</small> <strong><Sum short={bare} say={(sum) => sum(price)} /></strong>{:else}<small>{uk.trade.untradable}</small>{/if}
  </span>
  {#if completesFor === 'you'}
    <span class="key">★ {uk.trade.completes}</span>
  {:else if completesFor}
    <!-- a person's name has no room here, the sign of their piece has -->
    <span class="key other" data-seat={completesFor.id}>
      {#if completesFor.kind === 'bot'}{uk.trade.lacks(who(completesFor, null))}{:else}
        {uk.trade.lacksSign} <Token seat={completesFor.id} piece={completesFor.piece} />
      {/if}
    </span>
  {/if}
{/snippet}

{#if onpress}
  <button
    type="button"
    class="tile"
    data-seat={owner.id}
    data-group={key}
    data-space={space}
    data-focus={focus || undefined}
    aria-label={spoken}
    aria-pressed={trades ? chosen : undefined}
    aria-disabled={!trades || undefined}
    onclick={() => trades && onpress?.()}
  >
    {@render inside()}
  </button>
{:else}
  <div class="tile" data-seat={owner.id} data-group={key} data-space={space}>{@render inside()}</div>
{/if}

<style>
  .tile {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    padding: 5px 2px 6px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--color-seat) 13%, var(--color-surface));
    box-shadow: inset 0 0 0 1px var(--color-seat);
    text-align: center;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  button.tile:hover:not([aria-disabled]) {
    box-shadow: inset 0 0 0 2px var(--color-border);
  }
  .pic {
    width: min(100%, 112px);
    aspect-ratio: 4 / 3;
    background: url(/img/spaces.webp) 0 0 / 800% 500%;
  }
  .bar {
    align-self: stretch;
    height: 6px;
    margin: 0 -2px 3px;
    background: var(--color-group);
    box-shadow:
      inset 0 1px color-mix(in srgb, var(--color-border) 30%, transparent),
      inset 0 -1px color-mix(in srgb, var(--color-border) 30%, transparent);
  }
  .floors {
    z-index: 1;
    margin: -18px 0 -2px;
    padding: 0 7px 1px;
    border-radius: 6px;
    background: var(--color-text);
    color: var(--color-surface);
    font:
      600 14px/19px var(--font-label);
  }
  b {
    font:
      600 15.5px/1.3 var(--font-label);
    letter-spacing: -0.02em;
  }
  .sum {
    line-height: 1.25;
  }
  .sum small {
    color: var(--color-text-muted);
    font:
      14px/1.25 var(--font-label);
  }
  .sum strong {
    font-size: 15.5px;
    letter-spacing: -0.03em;
  }
  .key {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-top: 3px;
    padding: 1px 7px 2px;
    border-radius: 6px;
    background: var(--color-accent);
    box-shadow: inset 0 0 0 1.5px var(--color-border);
    font:
      600 14px/18px var(--font-label);
    letter-spacing: -0.01em;
    --tok: 18px;
  }
  .key.other {
    background: var(--color-seat);
    box-shadow: none;
    color: var(--color-on-seat);
  }
  [aria-pressed="true"],
  button.tile[aria-pressed="true"]:hover {
    background: var(--color-accent);
    box-shadow: inset 0 0 0 3px var(--color-border);
  }
  [aria-pressed="true"] small {
    color: var(--color-text);
  }
  [aria-pressed="true"] .key:not(.other) {
    background: var(--color-surface);
  }
  [aria-pressed="true"]::after {
    content: "✓";
    content: "✓" / "";
    position: absolute;
    right: 5px;
    top: 5px;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--color-text);
    color: var(--color-surface);
    font:
      700 15px/1 var(--font-text);
  }
  [aria-disabled="true"] {
    background: var(--color-disabled);
    box-shadow: inset 0 0 0 1px var(--color-divider);
    color: var(--color-text-muted);
    cursor: default;
  }
  [aria-disabled="true"] .pic {
    opacity: 0.45;
  }
</style>
