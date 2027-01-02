<!-- The bar of a lost connection, of a viewer or of a person a bot has played for (design-spec.md section 13). It takes
     the place of `children`, the main button: the one spot that every layout keeps free, and there is nothing to press
     then. While the queue is played and after the end the button works without the line, so a lost one is not said. -->
<script lang="ts">
import type { Snippet } from 'svelte';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { go } from './go.js';

let {
  view,
  late = $bindable(false),
  children,
}: {
  view: GameView;
  // The line is away for longer than a short break, which is not said.
  late?: boolean;
  children: Snippet;
} = $props();

// After a minute the person may reload.
let long = $state(false);
const lost = $derived(view.connection === 'lost');
// The gathering table says it in its own window.
const needed = $derived(!view.playing && !view.gathering && view.shown?.status !== 'finished');
$effect(() => {
  if (!lost) return;
  const timers = [setTimeout(() => (late = true), 2000), setTimeout(() => (long = true), 60_000)];
  return () => {
    for (const timer of timers) clearTimeout(timer);
    late = false;
    long = false;
  };
});
</script>

{#if lost && late && needed}
  <div class="bar plate" role="status">
    <p>{uk.connection.lost}</p>
    {#if long}
      <button class="quiet" type="button" onclick={() => location.reload()}>{uk.connection.reload}</button>
    {/if}
  </div>
{:else if view.shown && view.yourSeat === null}
  <div class="bar plate">
    <p>{uk.connection.viewer}</p>
    <button class="quiet" type="button" onclick={() => go('/')}>{uk.connection.ownGame}</button>
  </div>
{:else if view.away}
  <div class="bar plate" role="status">
    <p>{uk.friends.standIn}</p>
    <button class="quiet" type="button" onclick={() => view.back()}>{uk.friends.imHere}</button>
  </div>
{:else}
  {@render children()}
{/if}

<style>
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
    padding: 6px 8px 6px 12px;
    font-weight: 600;
    line-height: 1.2;
    box-shadow: 0 4px 0 var(--color-border);
  }
  .bar .quiet {
    flex: none;
    min-height: 44px;
    padding-inline: 10px;
    font-size: 15px;
  }
</style>
