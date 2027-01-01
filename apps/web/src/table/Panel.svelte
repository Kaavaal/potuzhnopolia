<!-- The one window of the menu: a head with the title and the cross, and what is read under it (design-spec.md
     section 3). In a game with one person the bots wait while it is open. -->
<script lang="ts">
import type { Snippet } from 'svelte';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import TimeLeft from './TimeLeft.svelte';
import Window from './Window.svelte';

let {
  title,
  view,
  onclose,
  size = 'panel',
  head,
  focus = true,
  children,
}: {
  title: string;
  // Not there on the start screen: no bot waits.
  view?: GameView;
  onclose: () => void;
  size?: 'panel' | 'places';
  // Stands in the head instead of the title, which is then only heard.
  head?: Snippet;
  // False when something in the window carries `data-focus` itself.
  focus?: boolean;
  children: Snippet;
} = $props();

$effect(() => view?.hold(false));
</script>

<Window labelledby="panel-title" {size} {onclose}>
  <header>
    <h2 id="panel-title" class={{ sr: head }}>{title}</h2>
    {@render head?.()}
    <button class="close" type="button" aria-label={uk.menu.close} data-focus={focus || undefined} onclick={onclose}>
      ✕
    </button>
  </header>
  {#if view}<TimeLeft {view} line />{/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (a text that scrolls has to be reached by the keyboard) -->
  <div class={['pane', size]} tabindex={size === 'panel' ? 0 : undefined} role="region" aria-labelledby="panel-title">
    {@render children()}
  </div>
</Window>

<style>
  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    padding: 10px 10px 6px 20px;
  }
  h2:not(.sr) {
    flex: 1;
    font:
      700 21px/1.2 var(--font-display);
    letter-spacing: -0.03em;
  }
  .close {
    flex: none;
    width: 48px;
    height: 48px;
    margin-left: auto;
    border-radius: 10px;
    font-size: 22px;
  }
  .close:hover {
    background: var(--color-hover);
  }
  .pane {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    padding: 0 22px 20px;
  }
  .pane.places {
    padding: 4px 16px 14px;
  }
  .pane:focus-visible {
    outline-offset: -3px;
    box-shadow: none;
  }
  @container (max-width: 699px) {
    header {
      flex-wrap: wrap;
      align-items: flex-start;
      padding-left: 16px;
    }
    h2:not(.sr) {
      align-self: center;
    }
  }
  @media (min-width: 600px) and (max-height: 500px) {
    header {
      padding-block: 6px 2px;
    }
  }
</style>
