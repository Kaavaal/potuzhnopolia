<!-- One floor that can be asked for, on the bar and on the card: «Аврора, поверх 2, 600 тис ₴». It keeps the focus
     while it is off, so that a second Space does not fall through to «Завершити хід». -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import type { Offer } from './build.js';
import { placeName } from './places.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';

let {
  view,
  offer,
  off = false,
  describedby,
  onpress,
}: { view: GameView; offer: Offer; off?: boolean; describedby?: string; onpress?: () => void } = $props();

const disabled = $derived(off || !view.ready || view.playing);
// A string: the wait after a change begins again only when the button says or does something else.
const changes = $derived(`${offer.space} ${offer.floor} ${disabled}`);

function press() {
  if (disabled) return;
  onpress?.();
  view.act({ type: 'build', space: offer.space });
}
</script>

<button
  class="quiet floor"
  type="button"
  aria-disabled={disabled}
  aria-describedby={describedby}
  data-space={offer.space}
  onclick={press}
  {@attach settling(changes)}
>
  <span>{placeName(offer.space)}<span class="sr">,</span></span>
  <small><Sum say={(sum) => uk.build.about(offer.floor, sum(offer.cost))} /></small>
</button>

<style>
  .floor {
    display: grid;
    align-content: center;
    width: 100%;
    min-height: 48px;
    padding: 3px 6px 4px;
    font-size: 15px;
  }
  small {
    font-weight: 500;
    font-size: 14px;
  }
  .floor[aria-disabled="true"] {
    transform: none;
    background: var(--color-disabled);
    border-color: var(--color-text-muted);
    color: var(--color-text-muted);
    box-shadow: none;
    cursor: default;
  }
</style>
