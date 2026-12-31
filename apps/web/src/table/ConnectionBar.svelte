<!-- What the page says when the game is not there or the line is not (design-spec.md section 13). -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';

let { view }: { view: GameView } = $props();

// A short break is not said; after a minute the person may reload.
let late = $state(false);
let long = $state(false);
const lost = $derived(view.connection === 'lost');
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

{#if view.connection === 'gone'}
  <div class="middle plate" role="alert">
    <h2>{uk.connection.gone}</h2>
    <p>{uk.connection.checkLink}</p>
    <button class="primary" type="button" onclick={() => location.assign('/')}>{uk.connection.home}</button>
  </div>
{:else if view.connection === 'outdated'}
  <div class="middle plate" role="alert">
    <h2>{uk.connection.outdated}</h2>
    <button class="primary" type="button" onclick={() => location.reload()}>{uk.connection.reload}</button>
  </div>
{:else}
  {#if !view.shown}
    <p class="middle plate" role="status">{uk.connection.loading}</p>
  {/if}
  <div class="bars">
    {#if lost && late}
      <div class="bar plate" role="status">
        <p>{uk.connection.lost}</p>
        {#if long}
          <button class="quiet" type="button" onclick={() => location.reload()}>{uk.connection.reload}</button>
        {/if}
      </div>
    {/if}
    {#if view.shown && view.yourSeat === null}
      <div class="bar plate">
        <p>{uk.connection.viewer}</p>
        <button class="quiet" type="button" onclick={() => location.assign('/')}>{uk.connection.ownGame}</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .middle {
    position: fixed;
    z-index: 5;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    display: grid;
    gap: 12px;
    width: min(360px, calc(100vw - 32px));
    zoom: var(--zoom);
    padding: 20px;
    text-align: center;
    font-size: 16px;
    box-shadow: 0 5px 0 var(--color-border);
  }
  h2 {
    font:
      700 19px/1.25 var(--font-display);
    letter-spacing: -0.02em;
  }
  .bars {
    position: fixed;
    z-index: 5;
    left: 50%;
    bottom: 88px;
    translate: -50% 0;
    display: grid;
    gap: 8px;
    width: min(420px, calc(100vw - 16px));
    zoom: var(--zoom);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 8px 14px;
    font-weight: 600;
    box-shadow: 0 4px 0 var(--color-border);
  }
  .bar .quiet {
    min-height: 44px;
  }
</style>
