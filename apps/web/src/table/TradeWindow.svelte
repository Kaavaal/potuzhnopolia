<!-- The person offers a deal to one of the others and sees the answer before it is sent (design-spec.md section 17). -->
<script lang="ts">
import { type GameState, type SeatId, TRADE_STEP, type Trade, tradeAllowed } from '@game/rules';
import type { GameView } from '../game/view.js';
import { inFull, money } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';
import CashStepper from './CashStepper.svelte';
import { placeName } from './places.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';
import Token from './Token.svelte';
import TradeTile from './TradeTile.svelte';
import { emptyDeal, goodsOf, holderOf, mostSteps, type Side, toggled, verdict, withCash } from './trade.js';
import Window from './Window.svelte';

let {
  view,
  shown,
  me,
  to,
  space,
  onclose,
}: {
  view: GameView;
  shown: GameState;
  me: SeatId;
  // Whom it opens with, and the place whose card led here.
  to: SeatId;
  space?: number | undefined;
  onclose: () => void;
} = $props();

const SIDES: readonly Side[] = ['take', 'give'];
// svelte-ignore state_referenced_locally (it is only where the window begins)
let deal = $state.raw<Trade>(emptyDeal(me, to, space));
// On a phone one side is seen at a time.
let side = $state<Side>('take');

const seatOf = (id: SeatId) => shown.seats[id] as GameState['seats'][number];
const other = $derived(seatOf(deal.to));
const others = $derived(shown.seats.filter(({ id }) => id !== me));
const away = $derived(view.table?.seats[deal.to]?.away ?? false);
const goods = $derived({ take: goodsOf(shown, deal, 'take'), give: goodsOf(shown, deal, 'give') });
const columns = $derived(
  SIDES.map((which) => {
    const holder = seatOf(holderOf(deal, which));
    return { which, holder, they: who(holder, me) };
  }),
);
const answer = $derived(verdict(shown, deal, money, away));
const spoken = $derived(verdict(shown, deal, inFull, away));
// The first place to choose has the focus, or the one the window came with.
// svelte-ignore state_referenced_locally
const first = space ?? goods.take.flatMap((group) => group.goods).find((good) => good.trades)?.space;

const nameOf = (which: Side) => (which === 'take' ? uk.trade.want : uk.trade.give);
const chosen = (which: Side) => (sum: (amount: number) => string) =>
  [...deal[which].deeds.map(placeName), ...(deal[which].cash ? [sum(deal[which].cash)] : [])].join(' + ') ||
  uk.trade.nothingYet;

function choose(id: SeatId) {
  if (id === deal.to) return;
  deal = { ...emptyDeal(me, id), give: deal.give };
  side = 'take';
}

function send() {
  if (!view.ready || !tradeAllowed(shown, deal)) return;
  const { to, give, take } = deal;
  view.act({ type: 'proposeTrade', to, give, take });
  onclose();
}
</script>

<Window labelledby="trade-title" size="trade" {onclose}>
  <header>
    <h2 id="trade-title">{uk.trade.title}</h2>
    <div class="with" role="group" aria-label={uk.trade.partner}>
      {#each others as seat (seat.id)}
        <button
          type="button"
          aria-pressed={seat.id === deal.to}
          disabled={seat.bankrupt}
          aria-label="{seat.name}, {seat.bankrupt ? uk.standings.bankrupt : inFull(seat.cash)}"
          onclick={() => choose(seat.id)}
        >
          <Token seat={seat.id} piece={seat.piece} />
          <span class="name">{seat.name}</span>
          <small>{seat.bankrupt ? uk.standings.bankrupt : money(seat.cash)}</small>
        </button>
      {/each}
    </div>
    <button class="close" type="button" aria-label={uk.trade.close} data-focus={first === undefined || undefined} onclick={onclose}>
      ✕
    </button>
  </header>
  <TimeLeft {view} line />

  <div class="sides" role="group" aria-label={uk.trade.sides}>
    {#each SIDES as which (which)}
      <button type="button" aria-pressed={side === which} onclick={() => (side = which)}>
        {nameOf(which)}<small><Sum say={chosen(which)} /></small>
      </button>
    {/each}
  </div>

  <div class="columns">
    {#each columns as { which, holder, they } (which)}
      <section class={{ on: side === which }} aria-labelledby="trade-{which}">
        <h3><span id="trade-{which}">{nameOf(which)}</span><small><Sum say={(sum) => uk.trade.has(they, sum(holder.cash))} /></small></h3>
        <!-- another player has another list, from its top -->
        {#key holder.id}
          <div class="goods">
            {#each goods[which] as group (group.id)}
              <div
                class={['set', { four: group.goods.length > 3 }]}
                role="group"
                aria-label={uk.groups[group.id]}
                data-group={group.key}
                style:--n={group.goods.length}
              >
                <h4>{uk.groups[group.id]}</h4>
                {#each group.goods as good (good.space)}
                  <TradeTile
                    space={good.space}
                    owner={holder}
                    floors={good.floors}
                    trades={good.trades}
                    chosen={good.chosen}
                    completesFor={good.completes ? (which === 'take' ? 'you' : other) : undefined}
                    focus={which === 'take' && good.space === first}
                    onpress={() => (deal = toggled(deal, which, good.space))}
                  />
                {/each}
              </div>
            {:else}
              <p class="none">{they.you ? uk.trade.youHaveNone : uk.trade.theyHaveNone(they)}</p>
            {/each}
          </div>
        {/key}
        <CashStepper
          label={which === 'take' ? uk.trade.cashWanted(they) : uk.trade.cashGiven}
          none={uk.trade.broke(they)}
          steps={deal[which].cash / TRADE_STEP}
          most={mostSteps(shown, deal, which)}
          onset={(steps) => (deal = withCash(shown, deal, which, steps))}
        />
      </section>
    {/each}
  </div>

  <footer>
    <div class="answer" aria-hidden="true">
      <span class="face">
        <Token seat={other.id} piece={other.piece} />
        {#if answer.accepts !== null}<i class={{ no: !answer.accepts }}>{answer.accepts ? '✓' : '✕'}</i>{/if}
      </span>
      <p><b>{answer.say}</b>{#if answer.more}<small>{answer.more}</small>{/if}</p>
    </div>
    <p class="sr" role="status">{spoken.say}. {spoken.more}</p>
    <!-- The two never change places, the yellow one is the sensible next step. A double click on one that helps does
         not press what stands there after it. -->
    <button
      class={answer.accepts === false && answer.help ? 'primary' : 'quiet'}
      type="button"
      disabled={!answer.help}
      onclick={() => answer.help && (deal = answer.help.deal)}
      {@attach settling(answer.accepts)}
    >
      <Sum say={(sum) => (sum === money ? answer : spoken).help?.label ?? uk.trade.clear} />
    </button>
    <button
      class={answer.send === 'anyway' ? 'quiet' : 'primary'}
      type="button"
      disabled={answer.send === 'off' || !view.ready}
      onclick={send}
      {@attach settling(answer.send)}
    >
      {answer.send === 'anyway' ? uk.trade.sendAnyway : uk.trade.send}
    </button>
  </footer>
</Window>

<style>
  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px 18px;
    padding: 10px 10px 8px 22px;
  }
  h2 {
    font:
      700 21px/1.2 var(--font-display);
    letter-spacing: -0.03em;
  }
  .close {
    flex: none;
    width: 48px;
    height: 48px;
    margin-left: auto;
    border-radius: 10px;
    font-size: 22px;
  }
  .close:hover {
    background: var(--color-hover);
  }
  .with {
    display: flex;
    gap: 4px;
    min-width: 0;
  }
  .with button {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    min-height: 46px;
    padding: 3px 16px 3px 9px;
    border-radius: 23px;
    font-weight: 600;
    font-size: 16px;
    line-height: 1.1;
    white-space: nowrap;
    --tok: 28px;
  }
  /* the longest name takes two lines, its cash stays whole */
  .with .name {
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .with small {
    flex: none;
    font:
      14px/1.2 var(--font-label);
  }
  .with button:hover:not(:disabled) {
    background: var(--color-hover);
  }
  .with [aria-pressed="true"],
  .with [aria-pressed="true"]:hover:not(:disabled) {
    background: var(--color-text);
    color: var(--color-surface);
  }
  .with button:disabled {
    color: var(--color-text-muted);
  }
  .with button:disabled :global(.tok) {
    filter: grayscale(1);
  }
  .sides {
    display: none;
  }
  .columns {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0 18px;
    padding: 0 20px;
  }
  section {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  h3 {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 2px 4px 6px;
    font:
      700 18px/1.3 var(--font-text);
  }
  h3 > span {
    flex: none;
  }
  h3 small {
    min-width: 0;
    color: var(--color-text-muted);
    font:
      500 15px/1.3 var(--font-text);
    text-align: right;
    overflow-wrap: anywhere;
  }
  .goods {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0 10px;
    align-content: start;
    padding: 0 6px 8px;
  }
  /* a group is a tray under its places, as in the places window */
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
    inset: 0 -4px -4px;
    border-radius: 12px;
    background: var(--color-tile);
  }
  h4 {
    grid-column: 1 / -1;
    align-self: end;
    padding: 5px 3px 4px;
    font:
      600 15px/1.25 var(--font-text);
  }
  h4::before {
    content: "";
    display: inline-block;
    width: 13px;
    height: 13px;
    margin-right: 6px;
    border-radius: 4px;
    background: var(--color-group);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-border) 40%, transparent);
    vertical-align: -1px;
  }
  .none {
    grid-column: 1 / -1;
    padding: 18px 14px;
    border-radius: 12px;
    background: var(--color-tile);
    font-size: 16px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  footer {
    flex: none;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 230px 230px;
    gap: 12px;
    align-items: center;
    padding: 10px 20px 17px;
    border-top: 2px solid var(--color-border);
  }
  .answer {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 58px;
    --tok: 42px;
  }
  .answer p {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .answer b {
    display: block;
    font-size: 18px;
    line-height: 1.25;
  }
  .answer small {
    display: block;
    margin-top: 1px;
    color: var(--color-text-muted);
    font-size: 15px;
    line-height: 1.3;
  }
  .face {
    position: relative;
    flex: none;
    display: inline-flex;
  }
  .face i {
    position: absolute;
    right: -5px;
    bottom: -4px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 2px solid var(--color-surface);
    border-radius: 50%;
    background: var(--color-gain);
    color: var(--color-surface);
    font:
      700 12px/1 var(--font-text);
  }
  .face .no {
    background: var(--color-loss);
  }
  footer .primary,
  footer .quiet {
    min-height: 56px;
    padding: 4px 10px;
  }
  footer .primary {
    font-size: 16px;
    line-height: 1.15;
  }

  /* narrower: three places in a row, the answer over its buttons */
  @media (max-width: 1000px) {
    .goods {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .set.four {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-column: 1 / -1;
      column-gap: 6px;
    }
    footer {
      grid-template-columns: 1fr 1fr;
      gap: 4px 12px;
      padding-top: 6px;
    }
    .answer {
      grid-column: 1 / -1;
      min-height: 62px;
    }
    .with button {
      display: grid;
      align-content: center;
      gap: 0 7px;
      padding-right: 12px;
      grid-template-columns: auto minmax(0, 1fr);
      text-align: left;
    }
    .with button > :global(.tok) {
      grid-row: span 2;
    }
  }
  /* a phone: one side at a time, the whole screen */
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    header {
      flex-wrap: wrap;
      padding: 4px 8px 6px 16px;
    }
    .with {
      order: 1;
      width: calc(100% + 8px);
      margin-left: -8px;
    }
    .with button {
      flex: 1 1 0;
      min-height: 50px;
      gap: 0 5px;
      padding: 3px 6px;
      font-size: 14px;
      --tok: 26px;
    }
    .sides {
      flex: none;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 3px;
      margin: 0 10px 6px;
      padding: 3px;
      border-radius: 13px;
      background: var(--color-hover);
    }
    .sides button {
      min-height: 46px;
      padding: 2px 6px;
      border-radius: 10px;
      font-weight: 700;
      font-size: 16px;
      line-height: 1.15;
    }
    .sides small {
      display: block;
      overflow: hidden;
      color: var(--color-text-muted);
      font:
        14px/1.2 var(--font-label);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sides [aria-pressed="true"] {
      background: var(--color-surface);
      box-shadow: inset 0 0 0 2px var(--color-border);
    }
    .columns {
      display: block;
      padding: 0 10px;
    }
    section {
      height: 100%;
    }
    section:not(.on) {
      display: none;
    }
    /* still the name of its side for a screen reader */
    h3 {
      display: none;
    }
    .goods {
      gap: 0 8px;
    }
    footer {
      gap: 4px 10px;
      padding: 4px 12px 12px;
    }
    .answer b {
      font-size: 17px;
    }
    footer .primary {
      font-size: 15px;
    }
  }
  /* a phone on its side: both sides, the answer in one row with its buttons */
  @media (min-width: 600px) and (max-height: 500px) {
    header {
      padding: 2px 8px 0 16px;
    }
    .close {
      height: 44px;
    }
    .with button {
      min-height: 44px;
      font-size: 15px;
    }
    .columns {
      padding: 0 12px;
    }
    h3 {
      padding-bottom: 2px;
      font-size: 15px;
    }
    h3 small {
      font-size: 14px;
    }
    footer {
      grid-template-columns: minmax(0, 1fr) 176px 176px;
      gap: 8px;
      padding: 4px 12px 8px;
    }
    .answer {
      grid-column: auto;
      min-height: 48px;
      --tok: 34px;
    }
    .answer b {
      font-size: 15px;
      line-height: 1.15;
    }
    .answer small {
      font-size: 13px;
      line-height: 1.15;
    }
    footer .primary,
    footer .quiet {
      min-height: 46px;
      font-size: 14px;
    }
  }
</style>
