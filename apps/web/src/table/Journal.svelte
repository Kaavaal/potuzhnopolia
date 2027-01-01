<!-- Every event in one line, newest first. -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import Panel from './Panel.svelte';

let { view, onclose }: { view: GameView; onclose: () => void } = $props();
</script>

<Panel title={uk.menu.journal} {view} {onclose}>
  {#if view.journal.length}
    <ol>
      {#each view.journal as line, i (view.journal.length - i)}
        <li>{line}</li>
      {/each}
    </ol>
  {:else}
    <p>{uk.journal.empty}</p>
  {/if}
</Panel>

<style>
  li {
    padding: 10px 0;
    border-top: 1px solid var(--color-divider);
    font-size: 16px;
  }
  li:first-child {
    border: 0;
    font-weight: 600;
  }
  p {
    padding: 16px 0;
    font-size: 16px;
  }
</style>
