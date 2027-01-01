<!-- The floors that can be built now, over the main button (design-spec.md section 9). It stays, off, while a floor is
     being shown. -->
<script lang="ts">
import { tick } from 'svelte';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import BuildButton from './BuildButton.svelte';
import type { Offer } from './build.js';

let { view, offers, height = $bindable(0) }: { view: GameView; offers: Offer[]; height?: number } = $props();

let list: HTMLElement;
// A press that had the focus in the bar: when its button goes, the focus takes the first one left.
let kept = false;
$effect(() => {
  void offers;
  if (!kept || view.playing || !view.ready) return;
  void tick().then(() => {
    kept = false;
    if (document.activeElement === document.body) list?.querySelector('button')?.focus({ preventScroll: true });
  });
});
</script>

<section class="build plate" aria-labelledby="build-title" bind:offsetHeight={height}>
  <h2 id="build-title">{uk.build.title(offers.length)}</h2>
  <ul bind:this={list}>
    {#each offers as offer (offer.space)}
      <li>
        <BuildButton {view} {offer} onpress={() => (kept = !!list.contains(document.activeElement))} />
      </li>
    {/each}
  </ul>
</section>

<style>
  .build {
    padding: 6px 6px 3px;
    box-shadow: 0 4px 0 var(--color-border);
  }
  h2 {
    padding-bottom: 5px;
    text-align: center;
    font:
      700 15px/1.2 var(--font-display);
    letter-spacing: -0.02em;
  }
  /* two rows in sight, each with room for a button of three lines; more of them scroll */
  ul {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    max-height: 172px;
    padding: 2px 2px 5px;
    overflow: auto;
    scrollbar-width: thin;
  }
  li {
    display: grid;
    flex: 1 1 124px;
    max-width: 220px;
  }
  /* beside a rail there is room for a whole district in one row */
  @media (min-width: 961px) and (min-aspect-ratio: 115/100) and (min-height: 500.02px) {
    .build {
      justify-self: center;
      width: min(540px, calc(100vw / var(--zoom) - 292px - env(safe-area-inset-left) - env(safe-area-inset-right)));
    }
  }
  /* a phone on its side: the rail is full, so the bar stands at the right edge, where the cards stand */
  @media (min-width: 600px) and (max-height: 500px) {
    .build {
      position: fixed;
      right: calc(8px + env(safe-area-inset-right));
      bottom: calc(10px + env(safe-area-inset-bottom));
      width: 190px;
    }
    ul {
      flex-direction: column;
      flex-wrap: nowrap;
      max-height: calc(100dvh - 96px);
    }
    li {
      flex: none;
    }
  }
</style>
