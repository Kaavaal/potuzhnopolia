<!-- What happened while the others played: until the next throw, a waited turn or the cross. -->
<script lang="ts">
import type { GameState } from '@game/rules';
import { ROUND_LIMIT } from '@game/rules';
import type { GameView } from '../game/view.js';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import Sum from './Sum.svelte';
import Token from './Token.svelte';

let { view, shown }: { view: GameView; shown: GameState } = $props();

const rows = $derived(view.recap ?? []);
const last = $derived(shown.round >= ROUND_LIMIT[shown.mode]);
</script>

<section class="recap plate" aria-label={uk.recap.title}>
  <h2>
    {#if last}<mark>{uk.head.lastRound}</mark>{/if}
    {rows.length ? uk.recap.title : uk.recap.nothing}
  </h2>
  <button type="button" aria-label={uk.recap.close} onclick={() => view.closeRecap()}>✕</button>
  {#if rows.length}
    <ul>
      {#each rows as row}
        <li>
          <Token seat={row.seat} piece={shown.seats[row.seat]?.piece ?? 'varenyk'} />
          <span><Sum say={(sum) => (sum === money ? row.text : row.full)} /></span>
          {#if row.sum}<b class={row.sum > 0 ? 'up' : 'down'}><Sum say={(sum) => `${row.sum > 0 ? '+' : '−'}${sum(Math.abs(row.sum))}`} /></b>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .recap {
    position: relative;
    width: min(372px, 100%);
    padding: 12px 14px;
    box-shadow: 0 5px 0 var(--color-border);
    animation: pop 0.3s var(--ease);
  }
  h2 {
    padding-right: 36px;
    font:
      700 15px/1.2 var(--font-display);
    letter-spacing: -0.02em;
  }
  mark {
    display: table;
    margin-bottom: 5px;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--color-accent);
    color: var(--color-text);
  }
  button {
    position: absolute;
    right: 0;
    top: 0;
    width: 44px;
    height: 44px;
    font-size: 18px;
    line-height: 1;
  }
  ul {
    max-height: 132px;
    margin-top: 5px;
    overflow: auto;
    line-height: 1.25;
  }
  li {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 0;
  }
  b {
    margin-left: auto;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
</style>
