<!-- shortcut: the offer of a bot has no window yet, so the person can only say no and the game goes on. Its task puts
     its window into the list of GameScreen in place of this one. -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { settling } from './press.js';

let { view }: { view: GameView } = $props();
</script>

<button
  class="quiet"
  type="button"
  disabled={!view.ready}
  onclick={() => view.act({ type: 'declineTrade' })}
  {@attach settling()}
>
  {uk.button.declineOffer}
</button>

<style>
  .quiet {
    width: 100%;
  }
</style>
