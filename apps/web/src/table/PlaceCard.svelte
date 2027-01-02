<!-- One card for reading a space and for buying it (design-spec.md section 3); an auction puts its own lower half into it.
     While it asks, Tab stays in it and Esc does not refuse. -->
<script lang="ts">
import { canTrade, type GameState, SALARY, type SeatId } from '@game/rules';
import { type Snippet, tick } from 'svelte';
import type { GameView } from '../game/view.js';
import { bare, money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import { PLACE_TEXT } from '../talk/places.js';
import BuildButton from './BuildButton.svelte';
import { floorCard } from './build.js';
import { cardFacts } from './card.js';
import { placeName } from './places.js';
import { focusFree, settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';
import Token from './Token.svelte';
import TradeEntry from './TradeEntry.svelte';

let {
  view,
  shown,
  picture,
  space,
  buying = false,
  sold = false,
  lower,
  more = null,
  onmore,
  trade,
  ontrade,
  onbuy,
  onclose,
}: {
  view: GameView;
  shown: GameState;
  picture: ((canvas: HTMLCanvasElement, space: number, floors: number) => () => void) | undefined;
  space: number;
  buying?: boolean;
  sold?: boolean;
  lower?: Snippet;
  // A press on the name tells more, where the lower half has no room for it; null: there is room.
  more?: boolean | null;
  onmore?: () => void;
  // Why the person cannot offer a trade, null when they can; undefined: they never do.
  trade?: string | null | undefined;
  ontrade?: (to: SeatId, space: number) => void;
  onbuy?: () => void;
  onclose?: () => void;
} = $props();

const asks = $derived(buying || lower !== undefined);
const buyer = $derived(asks ? view.yourSeat : null);
const facts = $derived(cardFacts(shown, space, buyer));
const { type, id, price, fee, floorCost } = $derived(facts.space);
const owner = $derived(facts.owner === null ? undefined : shown.seats[facts.owner]);
const name = $derived(placeName(space));
const floors = $derived(shown.deeds[space]?.floors ?? 0);
// Only a card that is read says of building.
const build = $derived(asks ? null : floorCard(shown, space, view.yourSeat));
// Whom a card that is read leads to a trade with.
const partner = $derived(!asks && trade !== undefined && owner && owner.id !== view.yourSeat ? owner.id : null);
const why = (sum: (amount: number) => string) => {
  const words = uk.build;
  switch (build?.kind) {
    case 'missing':
      return words.missing(build.places.map(placeName));
    case 'later':
      return words.later;
    case 'full':
      return words.full(uk.card.floors(floors));
    case 'uneven':
      return words.uneven(placeName(build.place));
    case 'cash':
      return words.cash(sum(build.missing));
    default:
      return '';
  }
};
const dice = $derived(type === 'connection');
// A connection place: what one point of the dice costs.
const rent = (sum: (amount: number) => string) => (dice ? sum(facts.rent).replace('₴', '×') : money(facts.rent, true));

const about = $derived.by(() => {
  const words = uk.card.about;
  if (type === 'start') return words.start(money(SALARY, true));
  if (type === 'tax') return words.tax(money(fee ?? 0, true));
  return type === 'cashback' || type === 'notice' || type === 'jail' || type === 'rest' || type === 'gojail'
    ? words[type]
    : undefined;
});

const whose = $derived.by(() => {
  const { group, held } = facts;
  if (!group) return '';
  if (buyer === null)
    return owner ? (owner.id === view.yourSeat ? uk.card.yours(held, group.size) : owner.name) : uk.card.free;
  // At an auction nobody knows yet whose it will be.
  if (lower) return uk.card.haveOfGroup(held - 1, group.size);
  if (held === 1) return uk.card.firstOfGroup;
  const have = uk.card.haveOfGroup(held - 1, group.size);
  return held === group.size ? `${have}, ${uk.card.lastOfGroup}` : have;
});

const holders = $derived(
  [
    ...facts.holders.map(({ seat, count }) => `${shown.seats[seat]?.name} ${count}`),
    ...(facts.free ? [uk.card.freeCount(facts.free)] : []),
  ].join(', '),
);

const stepsTitle = $derived(
  type === 'street' ? uk.card.rentByFloors : dice ? uk.card.rentByDice : uk.card.rentByPlaces,
);

// One long word, as «Укрзалізниця», gets smaller instead of being cut.
const fit = (_name: string) => (title: HTMLElement) => {
  const measure = () => {
    title.style.fontSize = '';
    const over = title.clientWidth / title.scrollWidth;
    if (over < 1) title.style.fontSize = `${Math.floor(Number.parseFloat(getComputedStyle(title).fontSize) * over)}px`;
  };
  measure();
  void document.fonts.ready.then(measure);
  addEventListener('resize', measure);
  return () => removeEventListener('resize', measure);
};

let card = $state<HTMLElement>();

const ready = $derived(view.ready);
let lost: HTMLElement | null | undefined;
$effect.pre(() => {
  if (ready || lost === undefined) return;
  const at = document.activeElement as HTMLElement;
  lost = card?.contains(at) ? at : null;
});
function focusBuy(button: HTMLElement) {
  const first = lost === undefined;
  if (first) lost = button;
  // Again when the line is back: a button that was off has lost it.
  if (!ready || document.querySelector('dialog[open]')) return;
  if (first || focusFree(button)) lost?.focus({ preventScroll: true });
}

// The answer is given: its button goes off or goes away, and the focus stays in the window, on its title.
$effect.pre(() => {
  void [shown, view.ready, sold];
  if (!asks || !card?.querySelector('.act')?.contains(document.activeElement)) return;
  void tick().then(() => {
    const at = document.activeElement;
    if (at !== document.body && !(at instanceof HTMLButtonElement && at.disabled)) return;
    const title = card?.querySelector('h2');
    if (title) title.tabIndex = -1;
    title?.focus({ preventScroll: true });
  });
});

$effect.pre(() => {
  if (build && 'offer' in build) return;
  if (card?.querySelector('.floor')?.contains(document.activeElement)) {
    card.querySelector<HTMLElement>('.close')?.focus({ preventScroll: true });
  }
});

function key(event: KeyboardEvent) {
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && !asks && !event.defaultPrevented) {
    // Else the same key also closes the window that opens instead of the card.
    event.preventDefault();
    return onclose?.();
  }
  if (event.key !== 'Tab' || !asks) return;
  // With nothing to answer now the rest of the page is free.
  if (!card?.querySelector('.act button:enabled')) return;
  const buttons = [...card.querySelectorAll<HTMLButtonElement>('button:enabled')];
  event.preventDefault();
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons[(at + (event.shiftKey ? buttons.length - 1 : 1)) % buttons.length]?.focus();
}
</script>

<svelte:window onkeydown={key} />

{#snippet tower(floors: number)}
  <svg viewBox="0 0 34 46" aria-hidden="true">
    {#each { length: floors } as _, k}
      <path class="wall" d="M6 {37 - k * 7}h22v7.5H6z" />
      <path class="panes" d="M10 {39.2 - k * 7}h3.5v3.5H10zM15.25 {39.2 - k * 7}h3.5v3.5h-3.5zM20.5 {39.2 - k * 7}H24v3.5h-3.5z" />
    {/each}
    <path class={['roof', { gold: floors === 5 }]} d="M3.5 {44 - floors * 7}h27l-4-6h-19z" />
    <path class="wall" d="M1 45h32" />
  </svg>
{/snippet}

<section
  bind:this={card}
  class={['card', 'plate', { place: price, deal: asks, lot: lower }]}
  role={asks ? 'dialog' : 'region'}
  aria-label={lower && uk.auction.label(name)}
  aria-labelledby={lower ? undefined : 'card-title'}
  aria-describedby={buying ? 'card-sums card-left' : undefined}
  data-group={facts.group?.key}
>
  <div class="show">
    <span class="pic" style:background-position="{((space % 8) / 7) * 100}% {(Math.floor(space / 8) / 4) * 100}%"></span>
    {#if picture}<canvas {@attach (canvas) => picture(canvas, space, floors)}></canvas>{/if}
  </div>
  <div class="cap">
    {#if lower}<p class="kind">{uk.auction.title}</p>{/if}
    {#if facts.group}
      <p class="meta">
        <span class="district"><i></i>{uk.groups[facts.group.id]}</span>
        <span class="whose">
          {#if buyer === null && owner}<span class="sign"><Token seat={owner.id} piece={owner.piece} /></span>{/if}{whose}
        </span>
      </p>
    {/if}
    <h2 id="card-title" {@attach fit(name)}>
      {#if more === null}{name}{:else}<button type="button" aria-expanded={more} onclick={onmore}>{name}</button>{/if}
    </h2>
    {#if lower}<p class="about">{uk.auction.listPrice(money(price ?? 0, true))}</p>{/if}
    {#if about}<p class="about">{about}</p>{/if}
    <p class="about line">{PLACE_TEXT[id as keyof typeof PLACE_TEXT]}</p>
    {#if facts.group}<p class="about line">{uk.card.inGroup}: {holders}</p>{/if}
  </div>
  {#if lower}
    {@render lower()}
  {:else if price}
    <dl class="big" id="card-sums">
      <div>
        <dt>{uk.card.price}</dt>
        <dd>{money(price, true)}</dd>
      </div>
      <div>
        <dt>{buying ? uk.card.rentAfter : owner ? uk.card.rentNow : uk.card.rent}</dt>
        <dd><Sum say={rent} />{#if dice}&nbsp;<small>{uk.card.dice}</small>{/if}</dd>
      </div>
    </dl>
    <div class="rise">
      <h3>{stepsTitle}, ₴</h3>
      <dl class="steps">
        {#each facts.steps as step}
          <div class={{ on: step.now }}>
            {#if type === 'street'}
              <dt>
                <span aria-hidden="true">{@render tower(step.count)}{step.count}</span><span class="sr">{uk.card.floors(step.count)}</span>
              </dt>
            {:else}
              <dt>{dice ? (step.count === 1 ? uk.card.onePlace : uk.card.bothPlaces) : uk.places(step.count)}</dt>
            {/if}
            <dd><Sum short={bare} say={(sum) => sum(step.rent)} /></dd>
          </div>
        {/each}
      </dl>
    </div>
    {#if floorCost && !(build && 'offer' in build)}
      <p class="foot one">{uk.card.floorPrice(money(floorCost, true))}</p>
    {/if}
  {/if}
  {#if build || partner !== null}
    <div class="floors">
      {#if why(money)}<p id="card-floors"><Sum say={why} /></p>{/if}
      {#if build && 'offer' in build}
        <BuildButton
          {view}
          offer={build.offer}
          off={build.kind !== 'build'}
          describedby={why(money) && 'card-floors'}
        />
      {/if}
      {#if partner !== null}
        <TradeEntry
          closed={canTrade(shown, space) ? (trade ? uk.trade.closed(trade) : null) : uk.trade.floors}
          onopen={() => ontrade?.(partner, space)}
        />
      {/if}
    </div>
  {/if}
  {#if buying}
    <p class="foot" id="card-left">{uk.card.cashLeft(money(facts.cashLeft ?? 0, true))}</p>
    <div class="act" {@attach settling(view.ready)}>
      <button
        class="primary"
        type="button"
        disabled={!view.ready || sold}
        onclick={({ currentTarget }) => {
          currentTarget.focus({ preventScroll: true });
          onbuy?.();
          view.act({ type: 'buy' });
        }}
        {@attach focusBuy}
      >
        {uk.card.buy} <small><Sum say={(sum) => uk.card.buyFor(sum(price ?? 0))} />{#if view.left?.seat === view.yourSeat}{' · '}<TimeLeft {view} />{/if}</small>
      </button>
      <button
        class="quiet"
        type="button"
        disabled={!view.ready || sold}
        onclick={({ currentTarget }) => {
          currentTarget.focus({ preventScroll: true });
          view.act({ type: 'decline' });
        }}
      >
        {uk.card.decline}
      </button>
    </div>
  {:else if !lower}
    <button class="close" type="button" aria-label={uk.card.close} onclick={onclose}>✕</button>
  {/if}
</section>

<style>
  .card {
    position: relative;
    width: 100%;
    max-height: calc(100dvh - 16px);
    overflow: hidden auto;
    border-radius: 16px;
    box-shadow: 0 5px 0 var(--color-border);
    animation: pop 0.3s var(--ease);
  }
  /* a place: its name on the left, its picture on the right, then two sums, the rent by floors and the buttons; other
     spaces have the picture on top */
  .card.place {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 48%;
    grid-auto-rows: max-content;
  }
  .card.place > * {
    grid-column: 1 / 3;
  }
  .show {
    position: relative;
    aspect-ratio: 1.75;
    overflow: hidden;
    background: color-mix(in srgb, var(--color-group, var(--color-tile)) 28%, var(--color-surface));
  }
  .pic {
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    height: 100%;
    aspect-ratio: 4 / 3;
    background: url(/img/spaces.webp) 0 0 / 800% 500%;
  }
  .show canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .card.place .show {
    grid-area: 1 / 2;
    aspect-ratio: auto;
    border-radius: 0 0 0 14px;
  }
  .cap {
    padding: 14px 20px 0;
  }
  .card.place .cap {
    grid-area: 1 / 1;
    align-content: center;
    min-height: var(--head, 146px);
    padding: 14px 12px 12px 20px;
  }
  .card:not(.place) .cap {
    padding-bottom: 20px;
  }
  h2 {
    overflow: hidden;
    font:
      800 25px/1.12 var(--font-display);
    letter-spacing: -0.045em;
    white-space: nowrap;
  }
  /* the whole height of a finger around one line */
  h2:has(button) {
    margin-block: -10px;
    overflow: visible;
  }
  h2 button {
    min-height: 45px;
    margin-inline: -8px;
    padding-inline: 8px;
    font: inherit;
    letter-spacing: inherit;
  }
  h2 button:focus-visible {
    outline-offset: -7px;
    box-shadow: none;
  }
  h2 button::after {
    content: "";
    display: inline-block;
    width: 8px;
    height: 8px;
    margin: 0 4px 5px 9px;
    border: solid;
    border-width: 0 2.5px 2.5px 0;
    rotate: 45deg;
  }
  h2 button[aria-expanded="true"]::after {
    margin-bottom: 0;
    rotate: -135deg;
  }
  .kind {
    margin-bottom: 3px;
    font:
      700 15px/1.2 var(--font-display);
    letter-spacing: -0.02em;
  }
  .about {
    /* a name of one long word is broken, not cut */
    overflow-wrap: anywhere;
    margin-top: 5px;
    color: var(--color-text-muted);
    font-size: 15px;
  }
  /* a purchase is lower: the names of the rows above and below it stay in sight */
  .deal .line,
  .deal .one {
    display: none;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    margin-bottom: 5px;
    color: var(--color-text-muted);
    font-size: 14px;
    line-height: 1.2;
  }
  .district {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--color-text);
    font-weight: 600;
  }
  .district i {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    background: var(--color-group);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-border) 40%, transparent);
  }
  .whose {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }
  .sign {
    display: inline-flex;
    --tok: 18px;
  }
  .big {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 20px;
    padding: 11px 20px;
  }
  dt {
    color: var(--color-text-muted);
    font-size: 15px;
    line-height: 1.2;
  }
  .big dd {
    margin-top: 2px;
    font:
      700 28px/1.15 var(--font-text);
    letter-spacing: -0.03em;
    white-space: nowrap;
  }
  .big small {
    color: var(--color-text-muted);
    font:
      500 15px/1 var(--font-text);
    letter-spacing: 0;
  }
  .rise {
    margin: 0 14px;
    padding: 10px 6px 8px;
    border-radius: var(--radius-plate);
    background: color-mix(in srgb, var(--color-tile) 70%, var(--color-surface));
  }
  .card:not(.deal) .rise:last-of-type:not(:has(~ .foot)) {
    margin-bottom: 14px;
  }
  h3 {
    padding: 0 8px;
    font:
      600 15px/1.2 var(--font-text);
  }
  .steps {
    position: relative;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    margin-top: 6px;
  }
  .steps div {
    display: grid;
    justify-items: center;
    align-content: end;
    padding: 5px 0 4px;
    border-radius: 9px;
    text-align: center;
  }
  .steps dt,
  .steps dt > :first-child {
    display: grid;
    justify-items: center;
  }
  .steps svg {
    width: 31px;
    height: 42px;
    margin-bottom: 2px;
    stroke: var(--color-border);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .wall {
    fill: var(--color-surface);
  }
  .panes {
    fill: var(--color-group);
    stroke: none;
  }
  .roof {
    fill: var(--color-group);
  }
  .roof.gold {
    fill: var(--color-accent);
  }
  .steps dd {
    margin-top: 1px;
    font:
      600 17px/1.2 var(--font-label);
    white-space: nowrap;
  }
  .steps .on {
    background: var(--color-accent);
  }
  .steps .on dt {
    color: var(--color-text);
  }
  .foot {
    padding: 10px 20px 15px;
    color: var(--color-text-muted);
    font-size: 15px;
  }
  .deal .foot {
    padding-bottom: 0;
  }
  /* what is said of building and of a trade, and the button, stay in sight when the card scrolls */
  .floors {
    position: sticky;
    bottom: 0;
    display: grid;
    gap: 8px;
    padding: 10px 14px 16px;
    background: var(--color-surface);
    text-align: center;
    font-weight: 600;
    line-height: 1.25;
  }
  .act {
    display: grid;
    grid-template-columns: 1.6fr 1fr;
    gap: 10px;
    padding: 14px 14px 16px;
  }
  .act .primary {
    min-height: 56px;
  }
  .act small {
    display: block;
    margin-top: 2px;
    font:
      600 16px/1.2 var(--font-text);
    letter-spacing: 0;
    white-space: nowrap;
  }
  .close {
    position: absolute;
    right: 4px;
    top: 4px;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    isolation: isolate;
    border-radius: 50%;
    font-size: 17px;
    line-height: 1;
  }
  .close::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 4px;
    border: 2px solid var(--color-border);
    border-radius: 50%;
    background: var(--color-surface);
  }
  .close:hover::before {
    background: var(--color-accent);
  }

  @media (min-width: 761px) and (max-height: 800px) and (min-aspect-ratio: 115/100) {
    .card {
      --head: 104px;
    }
    .big {
      padding-block: 7px;
    }
    .rise {
      padding-block: 6px 3px;
    }
    .steps {
      margin-top: 3px;
    }
    .steps svg {
      width: 25px;
      height: 34px;
      margin-bottom: 0;
    }
    .steps div {
      padding-block: 2px;
    }
    .deal .foot {
      padding-top: 6px;
    }
    .act {
      padding-block: 10px 12px;
    }
    .act .primary {
      min-height: 50px;
    }
  }
  @media (min-width: 761px) and (max-aspect-ratio: 115/100) {
    .card {
      --head: 130px;
    }
    .big {
      padding-block: 9px;
    }
    .rise {
      padding-block: 8px 5px;
    }
    .steps svg {
      width: 28px;
      height: 38px;
      margin-bottom: 0;
    }
    .deal .foot {
      padding-top: 7px;
    }
    .act {
      padding-block: 9px 14px;
    }
    .card.lot .cap {
      min-height: 112px;
      padding-block: 10px 4px;
    }
  }
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    .card {
      max-height: calc(100dvh - 14px - var(--foot) - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    }
    .card.place .cap {
      min-height: 112px;
      padding: 12px 8px 8px 16px;
    }
    /* the sums of an auction stand in one line */
    .card.lot {
      grid-template-columns: minmax(0, 1fr) 40%;
    }
    .card.lot .cap {
      min-height: 96px;
      padding-block: 9px 4px;
    }
    h2 {
      font-size: 22px;
    }
    .big {
      gap: 0 12px;
      padding: 9px 16px 8px;
    }
    .big dd {
      font-size: 27px;
    }
    .rise {
      margin-inline: 8px;
      padding: 8px 2px 5px;
    }
    .steps {
      margin-top: 4px;
    }
    .steps svg {
      width: 28px;
      height: 38px;
      margin-bottom: 1px;
    }
    .steps dd {
      font-size: 16px;
    }
    .foot {
      padding: 8px 16px 11px;
    }
    .deal .act {
      position: sticky;
      bottom: 0;
      padding: 8px 10px 12px;
      background: var(--color-surface);
    }
  }
  /* a low window: more of the table over the card */
  @media (max-width: 599.98px) and (max-height: 760px),
    (max-width: 760px) and (min-height: 500.02px) and (max-height: 760px) {
    .steps svg {
      display: none;
    }
    .deal .cap {
      min-height: 88px;
    }
    .deal .big {
      padding-block: 5px 6px;
    }
    .deal .foot {
      padding-top: 6px;
    }
  }
  @media (max-width: 380px) {
    .card.lot {
      grid-template-columns: minmax(0, 1fr) 33%;
    }
    .big {
      padding-inline: 12px;
    }
    .big dd {
      font-size: 24px;
    }
    .big small {
      font-size: 12px;
    }
  }
  /* a phone on its side */
  @media (min-width: 600px) and (max-height: 500px) {
    .card {
      max-height: calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    }
    .card.place .cap {
      min-height: 84px;
      padding: 8px 8px 6px 14px;
    }
    .card.lot {
      grid-template-columns: minmax(0, 1fr) 36%;
    }
    h2 {
      font-size: 20px;
    }
    .about {
      font-size: 14px;
      line-height: 1.25;
    }
    .big {
      gap: 0 10px;
      padding: 5px 14px;
    }
    .big dd {
      font-size: 23px;
    }
    .rise {
      margin-inline: 8px;
      padding: 6px 2px 4px;
    }
    .steps {
      margin-top: 2px;
    }
    .steps svg {
      display: none;
    }
    .steps div {
      padding-block: 2px;
    }
    .steps dd {
      font-size: 15px;
    }
    .foot {
      padding: 5px 14px 8px;
      font-size: 14px;
    }
    .deal .act {
      position: sticky;
      bottom: 0;
      padding: 6px 10px 10px;
      background: var(--color-surface);
    }
  }
</style>
