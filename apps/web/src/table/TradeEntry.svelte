<!-- The way to the trade window from a player's places and from the card of somebody else's place; when it is closed the
     reason stands in its place (design-spec.md section 17). -->
<script lang="ts">
import { uk } from '../i18n/uk.js';

// `closed`: the reason as a whole line, null when the way is open.
let { closed, onopen }: { closed: string | null; onopen: () => void } = $props();
</script>

{#if closed === null}
  <button class="quiet" type="button" onclick={onopen}>{uk.trade.offer}</button>
{:else}
  <p>{closed}</p>
{/if}

<style>
  .quiet {
    width: 100%;
    min-height: 48px;
  }
  p {
    color: var(--color-text-muted);
    font-size: 15px;
    line-height: 1.25;
  }
</style>
