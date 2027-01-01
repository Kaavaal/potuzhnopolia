<!-- What stands in the middle when there is no game to show, or a newer one (design-spec.md section 13). -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { go } from './go.js';

let { view }: { view: GameView } = $props();
</script>

{#if view.connection === 'gone'}
  <div class="middle plate" role="alert">
    <h2>{uk.connection.gone}</h2>
    <p>{uk.connection.checkLink}</p>
    <button class="primary" type="button" onclick={() => go('/')}>{uk.connection.home}</button>
  </div>
{:else if view.connection === 'outdated'}
  <div class="middle plate" role="alert">
    <h2>{uk.connection.outdated}</h2>
    <button class="primary" type="button" onclick={() => location.reload()}>{uk.connection.reload}</button>
  </div>
{:else if !view.shown && !view.gathering}
  <p class="middle plate" role="status">{uk.connection.loading}</p>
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
</style>
