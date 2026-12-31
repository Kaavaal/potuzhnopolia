<!-- shortcut: the auction and the offer of a bot have no windows yet, so the person can only say no and the game goes
     on. Their tasks put their windows into the list of GameScreen in place of this one. -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { settling } from './press.js';

let { view }: { view: GameView } = $props();

const action = $derived(view.choices().find((choice) => choice.type === 'pass' || choice.type === 'declineTrade'));
</script>

{#if action}
  <button
    class="quiet"
    type="button"
    disabled={!view.ready}
    onclick={() => view.act(action)}
    {@attach settling(action.type)}
  >
    {action.type === 'pass' ? uk.button.pass : uk.button.declineOffer}
  </button>
{/if}

<style>
  .quiet {
    width: 100%;
  }
</style>
