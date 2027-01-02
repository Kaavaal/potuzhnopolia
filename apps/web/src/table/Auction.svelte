<!-- The auction: the place card with another lower half (design-spec.md section 8). It is open while `shown.auction` is,
     so it is right after a reload too; its buttons work only while the person is asked. -->
<script lang="ts">
import { BOARD, type GameState, nextBid, type Space } from '@game/rules';
import { MediaQuery } from 'svelte/reactivity';
import type { GameView } from '../game/view.js';
import { bare, money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import { PHONE } from '../scene/index.js';
import { bidderState, biddingOrder, opening, rentOfWhole } from './auction.js';
import { cardFacts } from './card.js';
import { clock } from './mainButton.js';
import PlaceCard from './PlaceCard.svelte';
import { focusFree, settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';
import Token from './Token.svelte';

let {
  view,
  shown,
  picture,
  lot,
}: {
  view: GameView;
  shown: GameState;
  picture: ((canvas: HTMLCanvasElement, space: number, floors: number) => () => void) | undefined;
  lot: NonNullable<GameState['auction']>;
} = $props();

const SETTLES_IN = 300;

const space = $derived(BOARD[lot.space] as Space);
const me = $derived(view.yourSeat === null ? undefined : shown.seats[view.yourSeat]);
const leader = $derived(lot.leader === null ? undefined : shown.seats[lot.leader]);
const next = $derived(nextBid(shown));
const mayBid = $derived(view.choices().some((choice) => choice.type === 'bid'));
const mayPass = $derived(view.choices().some((choice) => choice.type === 'pass'));
const question = $derived(mayPass ? next : 0);
// Every ask has a sum of its own, so the buttons wake up anew with each, and when the line is back.
const ask = $derived(view.ready ? question : 0);
// Who thinks now: nobody while the last bid or pass is being shown.
const asked = $derived(lot.seat !== lot.leader && lot.in.includes(lot.seat) ? lot.seat : null);
const still = $derived(me !== undefined && lot.in.includes(me.id));

// How it ended, while that is read.
const result = $derived(view.toast?.at === 'auction' ? view.toast : null);

type Write = (amount: number) => string;
const line = (sum: Write) => {
  if (!me || me.bankrupt) return opening(shown, space, view.yourSeat, sum);
  if (me.id === lot.leader) return uk.auction.youLead;
  if (still) return opening(shown, space, me.id, sum);
  return view.bids[me.id] === 'cash' ? uk.auction.youShort(sum(next - me.cash)) : uk.auction.youPassed;
};

// After the next bid, or after the standing one when it is the person's.
const left = $derived(me ? me.cash - (me.id === lot.leader ? lot.price : next) : 0);

// With friends the room says how long the seat that is asked may think.
const time = $derived(view.left?.seat === lot.seat ? clock(view.left.seconds) : '');

const rent = (write: Write) => {
  const now = cardFacts(shown, lot.space, view.yourSeat).rent;
  const whole = rentOfWhole(shown, lot.space, view.yourSeat ?? shown.turn);
  const dice = (sum: number) =>
    space.type === 'connection' ? `${write(sum).replace('₴', '×')} ${uk.card.dice}` : write(sum);
  const all = space.type === 'street' ? uk.auction.rentOfDistrict : uk.auction.rentOfAll;
  return [uk.auction.rent(dice(now)), ...(whole > now ? [all(dice(whole))] : [])].join(', ');
};
// A phone has no room for the rent: a press on the name puts it in the place of the line.
const phone = new MediaQuery(PHONE);
let more = $state(false);

// The title takes the focus each time the person is asked, so that a key meant for something else cannot bid.
let lastQuestion = 0;
const focusTitle = (question: number, ready: boolean) => (node: HTMLElement) => {
  const first = question !== lastQuestion;
  lastQuestion = question;
  if (!question || !ready || document.querySelector('dialog[open]')) return;
  if (!first && !focusFree(node)) return;
  const title = node.closest('.card')?.querySelector('h2') as HTMLElement;
  title.tabIndex = -1;
  (title.querySelector('button') ?? title).focus({ preventScroll: true });
};
</script>

<PlaceCard
  {view}
  {shown}
  {picture}
  space={lot.space}
  more={phone.current ? more : null}
  onmore={() => (more = !more)}
>
  {#snippet lower()}
    <div class="lot">
      {#if result}
        <p class="result" data-seat={result.seat}><Sum say={(sum) => (sum === money ? result.title : (result.full ?? result.title))} />{#if result.note}<small>{result.note}</small>{/if}</p>
      {:else}
        <p class="say"><Sum say={phone.current && more ? rent : line} /></p>
        <div class="bid">
          {#if leader}
            <span>{uk.auction.bid}</span>
            <strong>{money(lot.price, true)}</strong>
            <span class="leader"><Token seat={leader.id} piece={leader.piece} /><b>{leader.name}</b></span>
          {:else}
            <strong class="none">{uk.auction.noBids}</strong>
            <span>{uk.auction.from(money(next, true))}</span>
          {/if}
        </div>
      {/if}
      <ol class="order" aria-label={uk.auction.order}>
        {#each biddingOrder(shown) as seat (seat.id)}
          <li class={{ asked: seat.id === asked, out: !lot.in.includes(seat.id) }} aria-current={seat.id === asked || undefined}>
            <Token seat={seat.id} piece={seat.piece} />
            <span class="who">{seat.name}</span>
            <span class="state">
              <Sum
                short={bare}
                say={(sum) => bidderState(shown, view.bids, seat.id, view.yourSeat, seat.id === asked && !mayPass ? time : '', sum)}
              />
            </span>
          </li>
        {/each}
      </ol>
      {#if !phone.current}<p class="rent"><Sum say={rent} /></p>{/if}
      {#if me && still}
        <p class="left">
          {#if left < 0}<Sum say={(sum) => uk.auction.youShort(sum(-left))} />{:else}{uk.card.cashLeft(money(left, true))}{/if}
        </p>
        <div class="act" {@attach settling(ask, SETTLES_IN)} {@attach focusTitle(question, view.ready)}>
          <button class="primary" type="button" disabled={!mayBid || !view.ready} onclick={() => view.act({ type: 'bid' })}>
            <Sum say={(sum) => (leader ? uk.auction.raise : uk.auction.open)(sum(next))} />
            {#if time && mayBid}<small><TimeLeft {view} /></small>{/if}
          </button>
          <button class="quiet" type="button" disabled={!mayPass || !view.ready} onclick={() => view.act({ type: 'pass' })}>
            {uk.auction.pass}
          </button>
        </div>
      {/if}
    </div>
  {/snippet}
</PlaceCard>

<style>
  .lot {
    --end: 65px;
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
    padding: 12px 14px 16px;
  }
  .say,
  .rent,
  .left {
    padding-inline: 6px;
    color: var(--color-text-muted);
    font-size: 15px;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }
  .say {
    color: var(--color-text);
    font-weight: 600;
  }
  /* as high as the two lines it takes the place of, so that the window does not jump under the stamp */
  .result {
    display: grid;
    align-content: center;
    min-height: var(--end);
    padding: 7px 14px 8px;
    border: 2px solid var(--color-border);
    border-radius: var(--radius-plate);
    text-align: center;
    overflow-wrap: anywhere;
    font:
      700 17px/1.25 var(--font-display);
    letter-spacing: -0.02em;
  }
  .result[data-seat] {
    background: var(--color-seat);
    color: var(--color-on-seat);
  }
  .result small {
    font:
      500 15px/1.25 var(--font-text);
    letter-spacing: 0;
  }
  .bid {
    display: flex;
    align-items: baseline;
    gap: 0 9px;
    min-height: 37px;
    padding-inline: 6px;
  }
  .bid strong {
    font:
      700 30px/1.2 var(--font-text);
    letter-spacing: -0.03em;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .bid .none {
    font-size: 24px;
  }
  .bid:has(.none) {
    flex-wrap: wrap;
  }
  .leader {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    align-self: center;
  }
  .leader b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .order {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding: 5px;
    border-radius: var(--radius-plate);
    background: color-mix(in srgb, var(--color-tile) 70%, var(--color-surface));
  }
  .order li {
    display: grid;
    align-content: start;
    justify-items: center;
    padding: 6px 2px 5px;
    border-radius: 9px;
    text-align: center;
    --tok: 28px;
  }
  .order .asked {
    background: var(--color-accent);
  }
  .order .out > :global(.tok) {
    opacity: 0.45;
  }
  .order span:not(:global(.tok)) {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .who {
    margin-top: 3px;
    /* two long names side by side stay two */
    padding-inline: 3px;
    font:
      600 16px/1.25 var(--font-label);
  }
  .state {
    color: var(--color-text-muted);
    font:
      500 15px/1.25 var(--font-label);
  }
  .asked .state {
    color: var(--color-text);
  }
  /* a bid with no room in one line takes two, and stays apart from the next one */
  .order li .state {
    padding-inline: 5px;
    white-space: normal;
  }
  .act {
    display: grid;
    grid-template-columns: 1.9fr 1fr;
    gap: 10px;
  }
  .act .primary {
    min-height: 56px;
  }
  @media (min-width: 761px) and (max-aspect-ratio: 115/100) {
    .lot {
      --end: 61px;
      gap: 5px;
      padding: 6px 14px 13px;
    }
    .order li {
      padding-block: 4px 3px;
      --tok: 25px;
    }
  }
  .act small {
    display: block;
    font:
      600 15px/1.2 var(--font-text);
  }
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    .lot {
      --end: 63px;
      gap: 7px;
      padding: 8px 10px 12px;
    }
    .result {
      padding-inline: 8px;
      font-size: 16px;
    }
    .bid strong {
      font-size: 27px;
    }
    .bid .none {
      font-size: 21px;
    }
    .order li {
      padding-inline: 0;
    }
    .state {
      min-height: 2lh;
      font-size: 14px;
      letter-spacing: -0.01em;
    }
  }
  @media (max-width: 380px) {
    .order {
      padding-inline: 2px;
    }
    .state {
      font-size: 13px;
    }
    .bid {
      column-gap: 6px;
    }
    .bid strong {
      font-size: 24px;
    }
  }
  /* a phone on its side */
  @media (min-width: 600px) and (max-height: 500px) {
    .lot {
      --end: 50px;
      gap: 4px;
      padding: 6px 10px 10px;
    }
    .say,
    .rent,
    .left {
      font-size: 14px;
      line-height: 1.2;
    }
    .bid {
      min-height: 27px;
      column-gap: 6px;
    }
    .bid strong {
      font-size: 21px;
    }
    .bid .none {
      font-size: 19px;
    }
    .order {
      padding: 3px;
    }
    .order li {
      padding: 2px 0 1px;
      --tok: 22px;
    }
    .result {
      padding: 4px 8px;
      font-size: 15px;
    }
    .who {
      margin-top: 1px;
      font-size: 15px;
    }
    .state {
      min-height: 2lh;
      line-height: 1.1;
      font-size: 13px;
      letter-spacing: -0.01em;
    }
    .act {
      position: sticky;
      bottom: 0;
      background: var(--color-surface);
    }
    .act .primary,
    .act .quiet {
      min-height: 46px;
    }
  }
</style>
