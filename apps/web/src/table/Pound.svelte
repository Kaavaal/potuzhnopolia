<!-- The person's turn in the pound, over the main button: what the choice costs, and the quiet way out (design-spec.md
     section 11). The main button is the other one, or the only one with too little cash. -->
<script lang="ts">
import { type GameState, JAIL_FINE } from '@game/rules';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';

let { view, shown }: { view: GameView; shown: GameState } = $props();

const choices = $derived(view.choices());
const waits = $derived(choices.some((choice) => choice.type === 'wait'));
const pays = $derived(choices.some((choice) => choice.type === 'payFine'));
const cash = $derived(view.yourSeat === null ? 0 : (shown.seats[view.yourSeat]?.cash ?? 0));
</script>

{#if waits}
  <p class="pound plate" id="pound"><Sum say={(sum) => (pays ? uk.cards.waitFree : uk.cards.poor(sum(JAIL_FINE), sum(cash)))} /></p>
  {#if pays}
    <button
      class="quiet"
      type="button"
      disabled={!view.ready}
      onclick={() => view.act({ type: 'wait' })}
      {@attach settling()}
    >
      {uk.button.wait}
    </button>
  {/if}
{/if}

<style>
  .pound {
    padding: 6px 12px 7px;
    font-size: 14px;
    line-height: 1.25;
    text-align: center;
  }
  /* the narrowest phones: still two lines */
  @media (max-width: 380px) {
    .pound {
      padding: 4px 8px 5px;
      font-size: 13px;
    }
  }
  /* Beside a rail one row, the main button still in the middle: stacked they would lie on the prices of the near row. */
  @media (min-width: 961px) and (min-aspect-ratio: 115/100) and (min-height: 500.02px) {
    :global(.table .controls > div:has(> .pound)) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 300px) minmax(0, 1fr);
      width: 840px;
      max-width: calc(100vw / var(--zoom) - 292px - env(safe-area-inset-left) - env(safe-area-inset-right));
    }
    :global(.table .controls > div:has(> .pound) > .roll) {
      grid-area: 1 / 2;
    }
    /* with friends the time takes the second line, so the words have one */
    :global(.table .controls > div:has(> .pound):has(.wait)) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 320px) minmax(0, 1fr);
      width: 920px;
    }
    :global(.table .controls > div:has(> .pound) > .roll:has(.wait)) {
      font-size: 16px;
    }
    .pound {
      grid-area: 1 / 3;
      display: grid;
      align-content: center;
      margin-bottom: 4px;
    }
    .quiet {
      grid-area: 1 / 1;
      margin-bottom: 4px;
    }
  }
  /* a phone on its side: the rail is too low for three rows, so the two buttons share one */
  @media (min-width: 600px) and (max-height: 500px) {
    :global(.table .controls > div:has(> .pound):has(> .quiet)) {
      grid-template-columns: 96px minmax(0, 1fr);
    }
    :global(.table .controls > div:has(> .pound) > .roll) {
      padding: 2px 6px;
      font-size: 14px;
    }
    .pound {
      grid-column: 1 / -1;
      padding: 1px 2px 2px;
      font-size: 13px;
      line-height: 1.1;
    }
    .quiet {
      min-height: 48px;
      margin-bottom: 4px;
      padding-inline: 2px;
      font-size: 14px;
    }
  }
</style>
