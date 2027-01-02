<!-- After a forced sale, or after the person's own bankruptcy: it waits for a press (design-spec.md section 10). -->
<script lang="ts">
import type { GameState } from '@game/rules';
import type { GameView, Sale } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { placeName } from './places.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';
import Window from './Window.svelte';

let { view, shown, sale }: { view: GameView; shown: GameState; sale: Sale } = $props();

const others = $derived(
  shown.status === 'active' &&
    shown.seats.some((seat) => seat.kind === 'human' && !seat.bankrupt && seat.id !== view.yourSeat),
);
</script>

<Window labelledby="sale-title" describedby="sale-why sale-rows sale-paid">
  <div class="sale">
    <h2 id="sale-title">
      {sale.bankrupt === null ? uk.sale.title : uk.sale.bankruptTitle(sale.bankrupt)}
    </h2>
    <p id="sale-why"><Sum say={(sum) => (sale.bankrupt === null ? uk.sale.missing(sum(sale.missing)) : uk.sale.notEnough)} /></p>
    {#if sale.rows.length}
      <ul id="sale-rows">
        {#each sale.rows as row}
          <li>
            <span>{row.floor ? uk.sale.floor(placeName(row.space), row.floor) : placeName(row.space)}</span>
            <b><Sum say={(sum) => `+${sum(row.amount)}`} /></b>
          </li>
        {/each}
      </ul>
    {/if}
    {#if sale.bankrupt === null}<p id="sale-paid"><Sum say={(sum) => uk.sale.paid(sum(sale.paid), sum(sale.left))} /></p>{/if}
    <div class="go">
      <TimeLeft {view} line />
      <button class="primary" type="button" data-focus onclick={() => view.closeSale()} {@attach settling()}>
        {sale.bankrupt === null ? uk.sale.ok : others ? uk.sale.watch : uk.sale.toResult}
      </button>
    </div>
  </div>
</Window>

<style>
  .sale {
    display: grid;
    gap: 12px;
    padding: 20px 20px 22px;
    font-size: 16px;
  }
  h2 {
    font:
      700 21px/1.2 var(--font-display);
    letter-spacing: -0.03em;
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 0;
    border-top: 1px solid var(--color-divider);
  }
  b {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  /* a sale of many floors scrolls: the way on stays in sight, over the rows and not among them */
  .go {
    position: sticky;
    bottom: 0;
    display: grid;
    gap: 12px;
    margin: 0 -20px -22px;
    padding: 4px 20px 22px;
    background: var(--color-surface);
  }
</style>
