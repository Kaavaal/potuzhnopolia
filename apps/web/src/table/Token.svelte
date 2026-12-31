<!-- The sign of a piece in the colour of its seat. -->
<script lang="ts">
import type { Piece, SeatId } from '@game/rules';
import { PIECE_SIGNS } from '../scene/still.js';

let { seat, piece }: { seat: SeatId; piece: Piece } = $props();
</script>

<span class="tok" data-seat={seat}>
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {#each PIECE_SIGNS[piece] as part}
      <path
        d={part.d}
        fill={part.line ? 'none' : undefined}
        stroke={part.line ? 'currentColor' : undefined}
        stroke-width={part.line ? 1.7 : undefined}
        stroke-linecap={part.line ? 'round' : undefined}
      />
    {/each}
  </svg>
</span>

<style>
  .tok {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: var(--tok, 22px);
    height: var(--tok, 22px);
    border-radius: 50%;
    background: var(--color-seat);
    color: var(--color-on-seat);
  }
  svg {
    width: 72%;
    height: 72%;
  }
</style>
