<!-- An offer to the person: what they give and get, what it changes for both, yes or no (design-spec.md section 17). It is
     open while the engine asks them, so it is there again after a reload. Esc is the safe answer; the focus starts on the
     title, so that a key meant for the game accepts nothing. -->
<script lang="ts">
import type { GameState, SeatId, Trade, TradeSide } from '@game/rules';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { OFFER_LINE } from '../talk/talk.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';
import Token from './Token.svelte';
import TradeTile from './TradeTile.svelte';
import { effectOf } from './trade.js';
import Window from './Window.svelte';

let {
  view,
  shown,
  trade,
}: {
  view: GameView;
  shown: GameState;
  trade: Trade;
} = $props();

const seatOf = (id: SeatId) => shown.seats[id] as GameState['seats'][number];
const from = $derived(seatOf(trade.from));
const me = $derived(seatOf(trade.to));
// With friends the room says how long it waits for the answer.
const left = $derived(view.left?.seat === trade.to ? view.left : null);
const decline = () => view.act({ type: 'declineTrade' });
</script>

{#snippet tray(title: string, side: TradeSide, owner: GameState['seats'][number])}
  <section aria-label={title}>
    <h3>{title}</h3>
    <div class={['tray', { many: side.deeds.length > 2 }]}>
      {#each side.deeds as space (space)}<TradeTile {space} {owner} />{/each}
      {#if side.cash}<span class="chip"><Sum say={(sum) => sum(side.cash)} /></span>{/if}
      {#if !side.deeds.length && !side.cash}<p>{uk.trade.nothingHere}</p>{/if}
    </div>
  </section>
{/snippet}

<Window labelledby="offer-title" describedby="offer-deal offer-after" size="offer" asks onclose={decline}>
  <div class="offer">
    <header>
      <Token seat={from.id} piece={from.piece} />
      <div>
        <h2 id="offer-title" tabindex="-1" data-focus>{uk.trade.offered(from.name)}</h2>
        {#if from.bot}<p>«{OFFER_LINE[from.bot]}»</p>{/if}
      </div>
    </header>
    <div class="two" id="offer-deal">
      {@render tray(uk.trade.youGive, trade.take, me)}
      {@render tray(uk.trade.youGet, trade.give, from)}
    </div>
    <ul id="offer-after">
      {#each [me, from] as seat (seat.id)}
        <li><Token seat={seat.id} piece={seat.piece} /><span><Sum say={(sum) => effectOf(shown, trade, seat.id, me.id, sum)} /></span></li>
      {/each}
    </ul>
  </div>
  <div class="act" {@attach settling()}>
    <button class="primary" type="button" disabled={!view.ready} onclick={() => view.act({ type: 'acceptTrade' })}>
      {uk.trade.accept}{#if left}{' '}<small><TimeLeft {view} /></small>{/if}
    </button>
    <button class="quiet" type="button" disabled={!view.ready} onclick={decline}>{uk.trade.decline}</button>
  </div>
  <!-- the live region of the page is not heard under a window -->
  <span class="sr" aria-live="polite">{left?.soon ? uk.friends.soon : ''}</span>
</Window>

<style>
  .offer {
    padding: 16px 18px 0;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    --tok: 46px;
  }
  header div {
    min-width: 0;
  }
  h2 {
    font:
      800 21px/1.15 var(--font-display);
    letter-spacing: -0.04em;
    overflow-wrap: anywhere;
  }
  header p {
    margin-top: 2px;
    color: var(--color-text-muted);
  }
  .two {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 10px;
    margin-top: 12px;
  }
  section {
    display: flex;
    flex-direction: column;
    padding: 8px 10px 12px;
    border-radius: 14px;
    background: var(--color-tile);
  }
  h3 {
    padding: 0 2px 6px;
    font:
      700 17px/1.3 var(--font-text);
  }
  .tray {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    align-content: center;
    justify-content: center;
  }
  .tray > :global(.tile) {
    width: min(100%, 132px);
  }
  .tray.many > :global(.tile) {
    width: calc(50% - 4px);
  }
  /* narrow: the word stands over the sum */
  .tray.many :global(.sum) {
    white-space: normal;
  }
  .tray.many :global(.sum strong) {
    display: inline-block;
    white-space: nowrap;
  }
  .tray p {
    color: var(--color-text-muted);
  }
  .chip {
    padding: 13px 13px 14px;
    border: 2px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-accent);
    font:
      800 20px/1.1 var(--font-display);
    letter-spacing: -0.04em;
    white-space: nowrap;
  }
  ul {
    margin-top: 12px;
  }
  li {
    display: flex;
    gap: 9px;
    align-items: flex-start;
    padding: 4px 2px;
    font-size: 16px;
    line-height: 1.35;
    --tok: 24px;
  }
  li span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  /* many places scroll under the two answers */
  .act {
    position: sticky;
    z-index: 2;
    bottom: 0;
    display: grid;
    grid-template-columns: 1.6fr 1fr;
    gap: 10px;
    padding: 10px 18px 20px;
    background: var(--color-surface);
  }
  .act .primary {
    min-height: 56px;
  }
  .act small {
    display: inline-block;
    font-size: 16px;
  }
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    .offer {
      padding: 14px 12px 0;
    }
    header {
      gap: 9px;
      --tok: 42px;
    }
    h2 {
      font-size: min(19px, 4.8vw);
    }
    .two {
      gap: 8px;
    }
    .chip {
      padding: 12px 8px 13px;
      font-size: 17px;
    }
    .act {
      padding: 10px 12px 17px;
    }
  }
  /* a phone on its side: lower pictures, the whole offer of one place in sight */
  @media (min-width: 600px) and (max-height: 500px) {
    .offer {
      padding-top: 8px;
    }
    header {
      --tok: 34px;
    }
    h2 {
      font-size: 18px;
    }
    .two {
      margin-top: 6px;
    }
    section {
      padding: 4px 8px 6px;
    }
    h3 {
      padding-bottom: 2px;
      font-size: 15px;
    }
    .tray :global(.pic) {
      width: 76px;
    }
    ul {
      margin-top: 4px;
    }
    li {
      padding: 2px;
      font-size: 15px;
      line-height: 1.2;
    }
    .act {
      padding: 6px 18px 10px;
    }
    .act .primary,
    .act .quiet {
      min-height: 46px;
    }
  }
</style>
