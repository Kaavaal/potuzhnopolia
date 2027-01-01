<!-- How long the room still waits for a seat (design-spec.md section 18). Alone nobody is hurried, and nothing is there.
     `line`: in a window over the main button, for the person themselves; the live region of the page is not heard there. -->
<script lang="ts">
import type { SeatId } from '@game/rules';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { clock } from './mainButton.js';

let { view, seat = view.yourSeat, line = false }: { view: GameView; seat?: SeatId | null; line?: boolean } = $props();

const left = $derived(view.left?.seat === seat ? view.left : null);
</script>

{#snippet time()}{#if left}<span class={['time', { soon: left.soon }]}>{clock(left.seconds)}</span>{/if}{/snippet}

{#if !line}
  {@render time()}
{:else if view.friends}
  {#if left}<p>{uk.standings.yourTurn} · {@render time()}</p>{/if}
  <span class="sr" aria-live="polite">{left?.soon ? uk.friends.soon : ''}</span>
{/if}

<style>
  .time {
    flex: none;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .time.soon {
    font-weight: 800;
  }
  p {
    text-align: center;
    font-size: 16px;
  }
</style>
