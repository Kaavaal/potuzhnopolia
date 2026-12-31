<!-- Every event in one line, newest first. The bots wait while it is read. -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import Window from './Window.svelte';

let { view, onclose }: { view: GameView; onclose: () => void } = $props();

$effect(() => view.hold(false));
</script>

<Window labelledby="journal-title" {onclose}>
  <header>
    <h2 id="journal-title">{uk.menu.journal}</h2>
    <button type="button" aria-label={uk.menu.close} data-focus onclick={onclose}>✕</button>
  </header>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (a list that scrolls has to be reached by the keyboard) -->
  <div class="pane" tabindex="0" role="region" aria-labelledby="journal-title">
    {#if view.journal.length}
      <ol>
        {#each view.journal as line, i (view.journal.length - i)}
          <li>{line}</li>
        {/each}
      </ol>
    {:else}
      <p>{uk.journal.empty}</p>
    {/if}
  </div>
</Window>

<style>
  header {
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 10px 10px 6px 20px;
    background: var(--color-surface);
  }
  h2 {
    flex: 1;
    font:
      700 21px/1.2 var(--font-display);
    letter-spacing: -0.03em;
  }
  button {
    width: 48px;
    height: 48px;
    border-radius: 10px;
    font-size: 22px;
  }
  button:hover {
    background: var(--color-hover);
  }
  .pane {
    padding: 0 22px 20px;
  }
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
